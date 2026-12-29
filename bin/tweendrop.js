#!/usr/bin/env node
import { readFile, stat } from "node:fs/promises";
import { parseArgs } from "node:util";
import {
  LIMITS,
  parseClip,
  analyze,
  simplify,
  compare,
  edit,
  activeRange,
} from "../extension/lib/clip.js";
import { FORMATS, render } from "../extension/lib/export.js";
import { timing } from "../extension/lib/easing.js";
import { STUDIO, PREFIX, readMotionLink } from "../extension/lib/link.js";
import { trackFile } from "./video.js";

const help = `TweenDrop · capture, retarget and verify motion locally

  tweendrop video CLIP.mp4 --box x,y,width,height [--start 0 --seconds 5 --fps 30 --zoom]
  tweendrop inspect CLIP.json
  tweendrop timing CLIP.json
  tweendrop export CLIP.json --format ${FORMATS.join("|")}
  tweendrop compare REFERENCE.json ACTUAL.json [--normalize --max-error 1 --max-delay 20]
  tweendrop mcp

Edit flags for export or video:
  --from MS --to MS or --trim-idle   --duration MS   --distance FACTOR
  --anchor start|end|origin          --reverse       --flip-x --flip-y
  --smooth MS   --channels x,y,sx,sy,r,o   --tolerance 0.75   --lang en|zh

Use a quoted TweenDrop link in place of a JSON file. Links are decoded locally.
Use "-" for JSON or link stdin. Output goes to stdout. Video needs local ffmpeg and ffprobe.
Times are milliseconds except --start and --seconds. Video box uses source pixels.
Export defaults to CSS and 0.75 tolerance. Video defaults to unsimplified JSON.
Comparison exits 2 if a specified maximum pose error or time difference is exceeded.`;

function fromText(text) {
  const value = text.trim();
  if (value.startsWith(STUDIO) || value.startsWith(PREFIX)) return readMotionLink(value).clip;
  return parseClip(value);
}

async function read(file) {
  if (file.startsWith(STUDIO) || file.startsWith(PREFIX)) return readMotionLink(file).clip;
  if (/^[a-z]+:\/\//i.test(file))
    throw new Error("Only local clips and TweenDrop links are supported.");
  if (file === "-") {
    const chunks = [];
    let size = 0;
    for await (const data of process.stdin) {
      if ((size += data.length) > LIMITS.bytes) throw new Error("Clip too large.");
      chunks.push(data);
    }
    return fromText(Buffer.concat(chunks).toString("utf8"));
  }
  const info = await stat(file);
  if (!info.isFile() || info.size > LIMITS.bytes) throw new Error("Expected a JSON file up to 1 MB.");
  return fromText(await readFile(file, "utf8"));
}
const json = (x) => console.log(JSON.stringify(x, null, 2));
const numeric = (s, name) => {
  if (s === undefined) return undefined;
  if (!s.trim() || !Number.isFinite(Number(s))) throw new Error("Invalid number: " + name);
  return Number(s);
};
async function main() {
  const strings =
    "format from to duration distance smooth anchor channels tolerance lang box start seconds fps max-error max-delay".split(
      " ",
    );
  const booleans = "help zoom trim-idle reverse flip-x flip-y normalize".split(" ");
  const options = Object.fromEntries([
    ...strings.map((k) => [k, { type: "string" }]),
    ...booleans.map((k) => [k, { type: "boolean" }]),
  ]);
  const {
    values: o,
    positionals: [action, ...files],
  } = parseArgs({ options, allowPositionals: true });
  const num = (k) => numeric(o[k], k);
  if (!action || o.help || action === "help") return console.log(help);
  if (action === "mcp") return import("./mcp.js");
  if (
    !["inspect", "timing", "export", "video", "compare"].includes(action) ||
    files.length !== (action === "compare" ? 2 : 1)
  )
    throw new Error("Check arguments with --help.");
  if (action === "timing") return json(timing(await read(files[0])));
  if (action === "inspect") return json(analyze(await read(files[0])));
  if (action === "compare") {
    const result = compare(await read(files[0]), await read(files[1]), o.normalize);
    json(result);
    if (
      result.maxPoseError > (num("max-error") ?? Infinity) ||
      Math.abs(result.durationDeltaMs) > (num("max-delay") ?? Infinity)
    )
      process.exitCode = 2;
    return;
  }
  let input;
  const video = action === "video";
  if (video) {
    const values = o.box?.split(",").map((v) => numeric(v, "box"));
    if (values?.length !== 4) throw new Error("Use --box x,y,width,height.");
    const [x, y, width, height] = values;
    input = await trackFile(files[0], {
      box: { x, y, width, height },
      start: num("start"),
      seconds: num("seconds"),
      fps: num("fps"),
      zoom: o.zoom,
    });
  } else input = await read(files[0]);
  if (o["trim-idle"] && (o.from || o.to)) throw new Error("Use either explicit bounds or --trim-idle.");
  const [from, to] = o["trim-idle"] ? activeRange(input) : [num("from"), num("to")];
  const clip = edit(input, {
    from,
    to,
    duration: num("duration"),
    distance: num("distance"),
    smooth: num("smooth"),
    anchor: o.anchor ?? (o["trim-idle"] || o.from || o.to || o.reverse ? "start" : "origin"),
    channels: o.channels?.split(","),
    reverse: o.reverse,
    flipX: o["flip-x"],
    flipY: o["flip-y"],
  });
  const format = o.format ?? (video ? "json" : "css");
  const result = simplify(clip, num("tolerance") ?? (format === "json" ? 0 : 0.75));
  console.log(render(result, format, o.lang ?? "en"));
}
main().catch((err) => {
  console.error(
    "TweenDrop:",
    err.code === "ENOENT" && err.syscall?.startsWith("spawn")
      ? "Install ffmpeg and ffprobe for video tracking."
      : err.message,
  );
  process.exitCode = 1;
});
