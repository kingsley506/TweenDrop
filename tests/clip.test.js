import { test } from "node:test";
import assert from "node:assert/strict";
import {
  makeClip,
  parseClip,
  sample,
  simplify,
  edit,
  compare,
  activeRange,
  analyze,
  CHANNELS,
  duration,
} from "../extension/lib/clip.js";
import { FORMATS, render, webFrames } from "../extension/lib/export.js";
import { PRESETS } from "../extension/lib/presets.js";
import { timing, progressCurve } from "../extension/lib/easing.js";

const line = makeClip([
  { t: 0, x: 0, y: 0 },
  { t: 400, x: 60, y: 80 },
]);
const pause = makeClip([
  { t: 0, x: 0, y: 0 },
  { t: 50, x: 0, y: 0 },
  { t: 500, x: 40, y: 0 },
  { t: 650, x: 40, y: 0 },
]);
const close = (actual, expected, tol = 1e-4) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${actual} ≠ ${expected} ± ${tol}`);

test("ingress whitelists numeric poses, strips text fields and rejects malformed times", () => {
  const raw = structuredClone(line);
  raw.source = "<script>bad</script>";
  raw.text = "do something";
  raw.frames[0].selector = "secret";
  const clean = parseClip(JSON.stringify(raw));
  assert.deepEqual(clean, line);
  for (const bad of [
    null,
    {},
    { format: "future", frames: line.frames },
    { format: line.format, frames: [] },
  ])
    assert.throws(() => parseClip(bad));
  for (const patch of [
    { x: Infinity },
    { o: 2 },
    { t: 0 },
    { t: NaN },
    { y: null },
    { sx: -1 },
    { q: "1" },
    { t: 30001 },
    { x: "3" },
    { r: 1e9 },
  ]) {
    assert.throws(() => makeClip([line.frames[0], { ...line.frames[1], ...patch }]));
  }
  assert.throws(() => makeClip([line.frames[1], line.frames[0]]));
  assert.throws(() => makeClip(Array(2001).fill({ t: 0, x: 0, y: 0 })));
  assert.throws(() => parseClip(" ".repeat(1_000_001)));
});
test("sample clamps to endpoints and interpolates nonuniform times", () => {
  assert.equal(sample(pause, -1).x, 0);
  close(sample(pause, 275).x, 20);
  assert.equal(sample(pause, 800).x, 40);
  assert.equal(sample(pause, 50).o, 1);
});
test("idle removal and simplification keep holds and easing, even on a straight line", () => {
  assert.deepEqual(activeRange(pause), [50, 500]);
  assert.equal(simplify(pause, 0.1).frames.length, 4);
  assert.deepEqual(
    activeRange(
      makeClip([
        { t: 0, x: 0, y: 0 },
        { t: 25, x: 0, y: 0 },
      ]),
    ),
    [0, 25],
  );
  assert.deepEqual(analyze(line).deltaPx, [60, 80]);
  assert.equal(analyze(line).peakPxPerSecond, 250);
});
test("trim takes exact interpolated boundaries, mirrors and retimes from the anchor", () => {
  const clip = edit(line, {
    from: 50,
    to: 350,
    flipX: true,
    distance: 2,
    reverse: true,
    duration: 800,
    anchor: "end",
  });
  assert.deepEqual(
    clip.frames.map((f) => [f.t, f.x, f.y]),
    [
      [0, -90, 120],
      [800, 0, 0],
    ],
  );
  assert.deepEqual(
    edit(line, { channels: ["x"] }).frames.map((f) => f.y),
    [0, 0],
  );
  assert.equal(edit(pause, { duration: 1 }).frames.at(-1).t, 1);
  assert.throws(() => edit(line, { duration: Infinity }));
  assert.throws(() => edit(line, { from: 400, to: 400 }));
  assert.throws(() => edit(line, { channels: ["url"] }));
  assert.deepEqual(edit(line, { reverse: true, anchor: "origin" }).frames[0], {
    ...line.frames[1],
    t: 0,
  });
});
test("symmetric smoothing preserves endpoints and attenuates a single outlier", () => {
  const noisy = makeClip([
    { t: 0, x: 0, y: 0 },
    { t: 10, x: 60, y: 0, q: 0.2 },
    { t: 20, x: 20, y: 0 },
  ]);
  const out = edit(noisy, { smooth: 14 });
  assert.equal(out.frames[0].x, 0);
  assert.equal(out.frames.at(-1).x, 20);
  assert.ok(out.frames[1].x < 25);
});
test("continuous comparison integrates linear errors instead of averaging sparse frames", () => {
  const still = edit(line, { distance: 0 });
  const d = compare(still, line);
  close(d.rmsPositionPx, 100 / Math.sqrt(3));
  assert.equal(d.maxPositionPx, 100);
  assert.equal(d.worstAtMs, 400);
  assert.equal(compare(line, edit(line, { duration: 800 }), true).maxPositionPx, 0);
  assert.equal(compare(line, edit(line, { duration: 800 })).maxPositionPx, 50);
});
test("seeded random trajectories satisfy the error budget on all channels", () => {
  let seed = 2026;
  const random = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32;
  for (let i = 0; i < 75; i++) {
    const tolerance = random() * 12;
    const data = Array.from({ length: 60 }, (_, j) => ({
      t: j * 12 + (j ? random() : 0),
      x: j + random() * 3,
      y: 20 * Math.sin(j / 8) + random(),
      r: 4 * j + random(),
      sx: 1 + random() * 0.09,
      sy: 1 + random() * 0.05,
      o: random() * 0.12 + 0.5,
    }));
    const clip = makeClip(data),
      small = simplify(clip, tolerance);
    assert.ok(compare(clip, small).maxPoseError <= tolerance + 0.00001);
    assert.deepEqual(clip.frames[0], small.frames[0]);
    assert.deepEqual(clip.frames.at(-1), small.frames.at(-1));
  }
});
test("all examples roundtrip and every export is self contained", () => {
  for (const build of Object.values(PRESETS)) {
    const clip = build();
    assert.deepEqual(parseClip(render(clip, "json")), clip);
    assert.equal(duration(clip), duration(simplify(clip)));
    for (const format of FORMATS) {
      const value = render(clip, format);
      assert.ok(value.length > 50);
      assert.doesNotMatch(value, /NaN|Infinity|undefined/);
      if (format !== "link") assert.doesNotMatch(value, /https?:\/\//);
    }
    const keys = webFrames(clip);
    assert.equal(keys[0].offset, 0);
    assert.equal(keys.at(-1).offset, 1);
    assert.ok(keys.slice(1).every((k, i) => k.offset > keys[i].offset));
    assert.deepEqual(edit(clip, { channels: CHANNELS, anchor: "origin" }), clip);
  }
  assert.throws(() => render(line, "bad"));
});
test("code generators respect reduced motion and use the full timeline", () => {
  for (const f of ["css", "waapi", "gsap", "html", "ease"])
    assert.match(render(line, f), /prefers-reduced-motion/);
  assert.match(render(line, "react"), /useReducedMotion/);
  assert.match(render(pause, "css"), /7\.6923077%/);
  assert.match(render(pause, "prompt", "zh"), /650 ms/);
  assert.doesNotMatch(render(line, "css"), /opacity:/);
});
test("easing retains overshoot, recovers a mass-one spring and rejects non-springs", () => {
  const clip = PRESETS.spring(),
    t = timing(clip);
  assert.equal(t.axis, "displacement");
  assert.ok(progressCurve(clip).points.some(([, v]) => v > 1.1));
  close(t.spring.stiffness, 232, 2);
  close(t.spring.damping, 12, 0.3);
  assert.ok(t.spring.maxProgressError < 0.01);
  assert.equal(timing(PRESETS.bounce()).spring, null);
  assert.equal(timing(edit(line, { distance: 0 })), null);
});
test("fit a known ease, pure opacity and closed path without dividing by zero", () => {
  const out = timing(PRESETS.reveal());
  assert.ok(out.maxProgressError < 0.003);
  assert.equal(
    timing(
      makeClip([
        { t: 0, x: 0, y: 0, o: 0 },
        { t: 500, x: 0, y: 0, o: 1 },
      ]),
    ).axis,
    "o",
  );
  const loop = makeClip([
    { t: 0, x: 0, y: 0 },
    { t: 300, x: 60, y: 0 },
    { t: 400, x: 0, y: 0 },
  ]);
  assert.equal(timing(loop).axis, "path length");
  assert.deepEqual(progressCurve(loop).points, [
    [0, 0],
    [0.75, 0.5],
    [1, 1],
  ]);
});
