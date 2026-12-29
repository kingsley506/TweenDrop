import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { parseClip, compare, edit } from "../extension/lib/clip.js";
import { PRESETS } from "../extension/lib/presets.js";

const cli = (args, input) =>
  spawnSync(process.execPath, ["bin/tweendrop.js", ...args], {
    input,
    encoding: "utf8",
    timeout: 10000,
  });
const clip = PRESETS.spring();
const reference = "examples/reference.motion.json";
test("CLI retargets stdin without any install", () => {
  const out = cli(
    ["export", "-", "--format", "json", "--duration", "500", "--anchor", "end", "--distance", "0.5"],
    JSON.stringify(clip),
  );
  assert.equal(out.status, 0, out.stderr);
  const expected = edit(clip, { duration: 500, distance: 0.5, anchor: "end" });
  assert.equal(compare(parseClip(out.stdout), expected).maxPoseError, 0);
});
test("CLI nonzero exits distinguish bad data from motion drift", () => {
  assert.equal(cli(["inspect", "-"], "not json").status, 1);
  assert.equal(cli(["compare", reference, reference, "--max-error", "0"]).status, 0);
  const result = cli(["compare", reference, "-", "--max-error", "1"], JSON.stringify(clip));
  assert.equal(result.status, 2);
  assert.ok(JSON.parse(result.stdout).maxPositionPx > 1);
  assert.equal(cli(["export", reference, "--format", "bogus"]).status, 1);
  assert.equal(cli(["video", "demo.mp4", "--box", "0,1,2"]).status, 1);
});
test("MCP handshake, list, four numeric tools, invalid inputs and protocol errors", () => {
  const msg = (id, method, params) => JSON.stringify({ jsonrpc: "2.0", id, method, params });
  const call = (id, name, args) => msg(id, "tools/call", { name, arguments: args });
  const lines = [
    msg(1, "initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "tests", version: "1" },
    }),
    msg(undefined, "notifications/initialized"),
    msg(2, "tools/list"),
    call(3, "inspect_motion", { clip }),
    call(4, "fit_easing", { clip }),
    call(5, "export_motion", { clip, format: "css", edits: { duration: 750 } }),
    call(6, "compare_motion", { reference: clip, actual: clip }),
    call(7, "export_motion", { clip: null, format: "json" }),
    call(8, "export_motion", { clip, format: "css", edits: { reverse: "no" } }),
    call(9, "not_a_tool", {}),
    "{",
    msg(10, "ping"),
  ];
  const result = cli(["mcp"], lines.join("\n") + "\n");
  assert.equal(result.status, 0, result.stderr);
  const out = result.stdout.trim().split("\n").map(JSON.parse);
  assert.equal(out.length, 11);
  const answer = (i) => out[i - 1].result.content[0].text;
  assert.equal(out[0].result.protocolVersion, "2025-06-18");
  assert.equal(out[1].result.tools.length, 4);
  assert.equal(JSON.parse(answer(3)).frames, clip.frames.length);
  assert.ok(JSON.parse(answer(4)).spring.stiffness > 200);
  assert.match(answer(5), /750ms/);
  assert.equal(JSON.parse(answer(6)).maxPoseError, 0);
  assert.ok(out[6].result.isError && out[7].result.isError);
  assert.equal(out[8].error.code, -32602);
  assert.equal(out[9].error.code, -32700);
  assert.deepEqual(out[10].result, {});
});
