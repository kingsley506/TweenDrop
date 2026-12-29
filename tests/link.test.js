import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { makeClip, simplify } from "../extension/lib/clip.js";
import { motionLink, readMotionLink, STUDIO, PREFIX, MAX_LINK } from "../extension/lib/link.js";
import { PRESETS } from "../extension/lib/presets.js";

const example = makeClip([
  { t: 0, x: 99999.999, y: -100000, sx: 100, sy: 0, o: 0, r: -100000 },
  { t: 0.001, x: -100000, y: 100000, sx: 0, sy: 100, r: 100000, o: 0.43217, q: 0 },
  { t: 30000, x: -0.001, y: -20.012, sx: 1.00001, sy: 0.99999, o: 1, r: 0.001, q: 0.137 },
]);

test("link codec preserves signed limits, sample precision and missing confidence", () => {
  for (const clip of [example, ...Object.values(PRESETS).map((fn) => fn())]) {
    for (const shape of ["tile", "button", "plane", "ball"]) {
      const url = motionLink(clip, shape);
      assert.ok(url.startsWith(STUDIO + PREFIX));
      assert.equal(new URL(url).search, "");
      assert.equal(new URL(url).href, url);
      const shared = readMotionLink(url);
      assert.equal(shared.shape, shape);
      assert.deepEqual(shared.clip.frames, clip.frames);
      assert.deepEqual(readMotionLink(new URL(url).hash), shared);
    }
    assert.ok(motionLink(simplify(clip)).length < 2048);
  }
});
test("only measured keys and a built-in preview cross the sharing boundary", () => {
  const input = structuredClone(example);
  input.source = "element";
  input.privateUrl = "https://example.org/private";
  input.art = "data:image/png,hidden";
  input.frames[0].note = "not numeric";
  assert.equal(motionLink(input, "custom"), motionLink(example, "tile"));
  assert.equal(readMotionLink(motionLink(input)).clip.source, "custom");
});
test("incomplete or oversized links are rejected without partial recovery", () => {
  const link = motionLink(example);
  for (let n = 0; n < link.length; n++) assert.throws(() => readMotionLink(link.slice(0, n)));
  for (const value of [
    "https://example.org/" + new URL(link).hash,
    "data:,x",
    link + "=",
    link + "AA",
    PREFIX + "A",
    PREFIX + "!?",
    PREFIX + "A".repeat(MAX_LINK),
    PREFIX + "______",
    PREFIX + Buffer.from([1, 1, 128, 128, 128, 128, 128, 0, 0]).toString("base64url"),
    PREFIX + Buffer.from([1, 1, 2, 0, 0]).toString("base64url"),
  ])
    assert.throws(() => readMotionLink(value));
  const dense = makeClip(Array.from({ length: 2000 }, (_, i) => ({ t: i * 10, x: i * 10, y: -i * 5 })));
  assert.throws(() => motionLink(dense), /too long/);
  assert.deepEqual(readMotionLink(motionLink(simplify(dense))).clip.frames, simplify(dense).frames);
});
test("CLI reads a share URL as an argument or stdin, and MCP generates matching links", () => {
  function run(args, input) {
    const p = spawnSync(process.execPath, ["bin/tweendrop.js", ...args], {
      encoding: "utf8",
      timeout: 10000,
      input,
    });
    assert.equal(p.status, 0, p.stderr);
    return p.stdout.trim();
  }
  const clip = PRESETS.spring();
  const link = run(["export", "-", "--format", "link", "--tolerance", "0"], JSON.stringify(clip));
  assert.equal(link, motionLink(clip));
  assert.equal(JSON.parse(run(["inspect", link])).durationMs, 1200);
  assert.deepEqual(
    JSON.parse(run(["export", "-", "--format", "json"], link + "\n")).frames,
    clip.frames,
  );
  const msg = {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "export_motion", arguments: { clip, format: "link", tolerance: 0 } },
  };
  const out = JSON.parse(run(["mcp"], JSON.stringify(msg) + "\n"));
  assert.equal(out.result.content[0].text, link);
  const read = (link) =>
    JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "read_motion_link", arguments: { link } },
    });
  const answers = run(["mcp"], read(link) + "\n" + read("https://example.org/") + "\n")
    .split("\n")
    .map(JSON.parse);
  assert.deepEqual(JSON.parse(answers[0].result.content[0].text).frames, clip.frames);
  assert.equal(answers[1].result.isError, true);
});
