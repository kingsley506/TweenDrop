#!/usr/bin/env node
/**
 * Local JSON-RPC over stdio. Only accepts inline numeric clips.
 * No eval, file access, browser automation or model connection.
 */
import { analyze, compare, edit, parseClip, simplify } from "../extension/lib/clip.js";
import { timing } from "../extension/lib/easing.js";
import { readMotionLink, MAX_LINK } from "../extension/lib/link.js";
import { FORMATS, render } from "../extension/lib/export.js";

const clip = {
  type: "object",
  description: "A tweendrop/1 clip, with numeric frames starting at t=0.",
  required: ["format", "frames"],
  properties: {
    format: { type: "string", const: "tweendrop/1" },
    source: { type: "string" },
    frames: {
      type: "array",
      minItems: 2,
      maxItems: 2000,
      items: {
        type: "object",
        required: ["t", "x", "y"],
        properties: Object.fromEntries(
          ["t", "x", "y", "sx", "sy", "r", "o", "q"].map((k) => [k, { type: "number" }]),
        ),
      },
    },
  },
};
const options = {
  duration: { type: "number", minimum: 1, maximum: 30000 },
  distance: { type: "number", minimum: 0, maximum: 20 },
  anchor: { type: "string", enum: ["origin", "start", "end"] },
  reverse: { type: "boolean" },
  smooth: { type: "number", minimum: 0, maximum: 250 },
  from: { type: "number" },
  to: { type: "number" },
  flipX: { type: "boolean" },
  flipY: { type: "boolean" },
  channels: { type: "array", items: { type: "string", enum: ["x", "y", "sx", "sy", "r", "o"] } },
};
const tools = [
  [
    "read_motion_link",
    "Decode a TweenDrop #m1. link into numeric keyframes locally. No URL is fetched.",
    { link: { type: "string", maxLength: MAX_LINK } },
    ["link"],
  ],
  [
    "inspect_motion",
    "Measure a clip's timing, ranges, path length and low confidence count.",
    { clip },
    ["clip"],
  ],
  [
    "fit_easing",
    "Extract progress as linear(), approximate a cubic Bezier and estimate an underdamped spring when supported by samples.",
    { clip },
    ["clip"],
  ],
  [
    "export_motion",
    "Retarget a numeric clip and generate code or a local motion link. Set tolerance=0 to preserve all samples.",
    {
      clip,
      format: { type: "string", enum: FORMATS },
      tolerance: { type: "number", minimum: 0, maximum: 100 },
      edits: { type: "object", properties: options, additionalProperties: false },
      lang: { type: "string", enum: ["en", "zh"] },
    },
    ["clip", "format"],
  ],
  [
    "compare_motion",
    "Compare two clips. Reports RMS position error and worst weighted pose drift at the union of timestamps.",
    { reference: clip, actual: clip, normalizeTime: { type: "boolean" } },
    ["reference", "actual"],
  ],
].map(([name, description, properties, required]) => ({
  name,
  description,
  inputSchema: { type: "object", properties, required, additionalProperties: false },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
}));

function run(name, a) {
  switch (name) {
    case "read_motion_link":
      return JSON.stringify(readMotionLink(a.link).clip);
    case "inspect_motion":
      return JSON.stringify(analyze(parseClip(a.clip)));
    case "compare_motion":
      return JSON.stringify(
        compare(parseClip(a.reference), parseClip(a.actual), a.normalizeTime === true),
      );
    case "fit_easing":
      return JSON.stringify(timing(parseClip(a.clip)));
    case "export_motion": {
      if (!FORMATS.includes(a.format)) throw new Error("Unknown output format.");
      if (a.edits !== undefined && (!a.edits || typeof a.edits !== "object" || Array.isArray(a.edits)))
        throw new Error("Invalid edits.");
      for (const [key, value] of Object.entries(a.edits ?? {})) {
        const spec = Object.hasOwn(options, key) && options[key];
        if (!spec || (spec.type === "array" ? !Array.isArray(value) : typeof value !== spec.type))
          throw new Error("Invalid edit option.");
      }
      const out = edit(parseClip(a.clip), { anchor: "origin", ...a.edits });
      return render(simplify(out, a.tolerance ?? 0.75), a.format, a.lang);
    }
    default:
      throw new Error("Unknown tool");
  }
}

const versions = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const send = (response) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...response }) + "\n");
const fail = (id, code, message) => send({ id, error: { code, message } });
function request(line) {
  let r;
  try {
    r = JSON.parse(line);
  } catch {
    return fail(null, -32700, "Parse error");
  }
  if (r?.jsonrpc !== "2.0" || typeof r?.method !== "string")
    return fail(null, -32600, "Invalid request");
  const { id, params = {}, method } = r;
  if (id === undefined) return;
  if (typeof id !== "string" && !Number.isSafeInteger(id))
    return fail(null, -32600, "Invalid request ID");
  if (method === "initialize")
    return send({
      id,
      result: {
        protocolVersion: versions.includes(params?.protocolVersion)
          ? params.protocolVersion
          : versions[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "tweendrop", version: "1.1.0" },
      },
    });
  if (method === "ping") return send({ id, result: {} });
  if (method === "tools/list") return send({ id, result: { tools } });
  if (method !== "tools/call") return fail(id, -32601, "Method not found");
  if (!tools.some((t) => t.name === params?.name)) return fail(id, -32602, "Unknown tool");
  try {
    const text = run(params.name, params.arguments ?? {});
    send({ id, result: { content: [{ type: "text", text }] } });
  } catch (e) {
    send({ id, result: { isError: true, content: [{ type: "text", text: e.message }] } });
  }
}

// Cap incomplete messages too. Oversized inputs are dropped through the next newline.
let pending = "",
  discard = false;
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) {
  const lines = chunk.split("\n");
  for (const [i, part] of lines.entries()) {
    if (!discard && pending.length + part.length > 2_100_000) {
      pending = "";
      discard = true;
      fail(null, -32600, "Message too large");
    }
    if (!discard) pending += part;
    if (i < lines.length - 1) {
      if (!discard && pending.trim()) request(pending);
      pending = "";
      discard = false;
    }
  }
}
