import { test } from "node:test";
import assert from "node:assert/strict";
import { createTracker, fitFrame, mapBox, poseAt } from "../extension/lib/tracker.js";
import { parseClip, compare } from "../extension/lib/clip.js";
import { trackFile } from "../bin/video.js";
import { readFile } from "node:fs/promises";
import { BOX } from "./fixture.js";

// A moving tile with contrasting interior detail over a faint patterned background.
function tile(cx, cy, scale = 1, occluded = false) {
  const width = 340,
    height = 180,
    data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const dx = Math.abs((x + 0.5 - cx) / scale),
        dy = Math.abs((y + 0.5 - cy) / scale);
      const i = (y * width + x) * 4;
      const bg = 220 + ((x + y) % 11);
      data[i] = data[i + 1] = data[i + 2] = bg;
      data[i + 3] = 255;
      if (occluded || dx >= 18 || dy >= 18) continue;
      const dark = dx < 5 || dy < 3;
      data[i] = dark ? 16 : 249;
      data[i + 1] = dark ? 13 : 97;
      data[i + 2] = dark ? 23 : 45;
    }
  return { width, height, data };
}
const box = { x: 30, y: 70, width: 40, height: 40 };
const create = (zoom) => createTracker(tile(50, 90), box, { zoom });

test("local tracking follows two axes and reversals without cumulative drift", () => {
  const tracker = create(false);
  for (let i = 0; i <= 50; i++) {
    const cx = 50 + Math.round(220 * Math.sin((Math.PI * i) / 50)),
      cy = 90 + Math.round(45 * Math.sin((2 * Math.PI * i) / 50));
    const p = tracker.update(tile(cx, cy));
    assert.ok(Math.hypot(p.x - cx, p.y - cy) < 0.6, JSON.stringify({ i, cx, cy, p }));
    assert.ok(p.q > 0.85);
  }
});
test("a one-frame jump across the scene falls back to a global search", () => {
  const p = create(false).update(tile(304, 152));
  assert.ok(Math.hypot(p.x - 304, p.y - 152) < 0.6, JSON.stringify(p));
});
test("lost target is flagged, held, then reacquired", () => {
  const t = create(false),
    p = t.update(tile(60, 88));
  const lost = t.update(tile(70, 80, 1, true));
  assert.ok(lost.q < 0.44);
  assert.equal(lost.x, p.x);
  assert.equal(lost.y, p.y);
  const back = t.update(tile(197, 51));
  assert.ok(Math.hypot(back.x - 197, back.y - 51) < 0.6);
});
test("optional uniform scale tracks a growing high-contrast icon", () => {
  const tracker = create(true);
  for (let i = 1; i <= 12; i++) {
    const scale = 1 + i * 0.05;
    const p = tracker.update(tile(50 + i * 4, 90, scale));
    assert.ok(Math.abs(p.scale - scale) < 0.065, JSON.stringify({ p, scale }));
    assert.ok(Math.abs(p.x - (50 + i * 4)) < 1);
  }
});
test("flat selections and bad dimensions produce useful failures", () => {
  assert.throws(() => createTracker(tile(0, 0), box), /uniform/);
  assert.throws(() => createTracker(tile(50, 90), { ...box, width: 4 }), /8 pixels/);
  assert.throws(() => createTracker({ data: [], width: 200, height: 120 }, box), /RGBA/);
  const tracker = create(false);
  assert.throws(
    () => tracker.update({ data: new Uint8Array(4 * 30 * 30), width: 30, height: 30 }),
    /changed/,
  );
});
test("rescaling back to source pixels retains the original units", () => {
  const source = { width: 3840, height: 2160 },
    scaled = fitFrame(source.width, source.height);
  const region = mapBox(box, source, scaled);
  const p = poseAt(0, { x: region.x, y: region.y, scale: 1, q: 0.9 }, { x: 0, y: 0 }, source, scaled);
  assert.deepEqual([p.x, p.y], [30, 70]);
  assert.equal(scaled.width, 900);
});
test("real MP4 from FFmpeg agrees with the independent coordinates", async (t) => {
  let tracked;
  try {
    tracked = await trackFile("extension/demo.mp4", { box: BOX, seconds: 2 });
  } catch (e) {
    if (e.code === "ENOENT" && e.syscall?.startsWith("spawn")) {
      t.skip("Install ffmpeg and ffprobe for the video integration test.");
      return;
    }
    throw e;
  }
  const reference = parseClip(await readFile("examples/reference.motion.json", "utf8"));
  const error = compare(reference, tracked);
  assert.equal(error.durationDeltaMs, 0);
  assert.ok(error.maxPositionPx < 1, JSON.stringify(error));
  t.diagnostic(JSON.stringify(error));
});
