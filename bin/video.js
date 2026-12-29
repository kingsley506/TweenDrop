import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { once } from "node:events";
import { resolve } from "node:path";
import { stat } from "node:fs/promises";
import { makeClip } from "../extension/lib/clip.js";
import { createTracker, fitFrame, mapBox, poseAt } from "../extension/lib/tracker.js";

const run = promisify(execFile);
const inputFlags = [
  "-v",
  "error",
  "-protocol_whitelist",
  "file",
  "-format_whitelist",
  "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,gif",
];
async function probe(path) {
  const { stdout } = await run(
    "ffprobe",
    [...inputFlags, "-select_streams", "v:0", "-show_streams", "-of", "json", path],
    { timeout: 15000, maxBuffer: 16384 },
  );
  const video = JSON.parse(stdout).streams?.[0];
  if (!video?.width || !video.height || video.width * video.height > 40e6)
    throw new Error("Expected a video up to 40 megapixels.");
  const angle =
    video.side_data_list?.find((d) => d.rotation != null)?.rotation ?? video.tags?.rotate ?? 0;
  const { width, height } = video;
  return Math.abs(Number(angle)) % 180 === 90 ? { width: height, height: width } : { width, height };
}

export async function trackFile(filename, { box, start = 0, seconds = 5, fps = 30, zoom = false }) {
  const path = resolve(filename);
  if (!(await stat(path)).isFile()) throw new Error("Expected a local video file.");
  if (
    !Number.isFinite(start) ||
    start < 0 ||
    !Number.isFinite(seconds) ||
    seconds <= 0 ||
    seconds > 15 ||
    !Number.isInteger(fps) ||
    fps < 1 ||
    fps > 60
  )
    throw new Error("Use --start ≥ 0, --seconds 0–15 and an integer --fps 1–60.");
  const original = await probe(path);
  const scaled = fitFrame(original.width, original.height);
  const { width, height } = scaled;
  const region = mapBox(box, original, scaled);
  const proc = spawn(
    "ffmpeg",
    [
      "-nostdin",
      ...inputFlags,
      "-ss",
      String(start),
      "-i",
      path,
      "-frames:v",
      String(Math.floor(seconds * fps + 0.00001) + 1),
      "-map",
      "0:v:0",
      "-an",
      "-sn",
      "-dn",
      "-vf",
      `fps=${fps}:round=near,scale=${width}:${height}:flags=bilinear`,
      "-pix_fmt",
      "rgba",
      "-f",
      "rawvideo",
      "pipe:1",
    ],
    { stdio: ["ignore", "pipe", "pipe"], timeout: 120000 },
  );
  let stderr = "";
  proc.stderr.on("data", (b) => {
    if (stderr.length < 4096) stderr += b;
  });
  const done = once(proc, "close").catch((e) => [1, e.message]);
  const buffer = Buffer.alloc(width * height * 4);
  const frames = [];
  let ptr = 0,
    tracker;
  try {
    for await (const chunk of proc.stdout) {
      let pos = 0;
      while (pos < chunk.length) {
        const n = chunk.copy(buffer, ptr, pos, pos + buffer.length - ptr);
        ptr += n;
        pos += n;
        if (ptr === buffer.length) {
          const frame = { ...scaled, data: buffer };
          if (!tracker) tracker = createTracker(frame, region, { zoom });
          const point = frames.length ? tracker.update(frame) : tracker.start;
          frames.push(poseAt((frames.length * 1000) / fps, point, tracker.start, original, scaled));
          ptr = 0;
        }
      }
    }
    const [code, reason] = await done;
    if (code !== 0) throw new Error(stderr.trim() || reason || "FFmpeg failed.");
    if (frames.length < 2) throw new Error("Need at least two video frames. Check the time range.");
    return makeClip(frames, "video");
  } finally {
    if (proc.exitCode === null && !proc.killed) proc.kill();
  }
}
