/**
 * TweenDrop motion links use a URL fragment. No fetch or persistent storage.
 * The only transferable values are numeric keyframes and a built-in shape ID.
 */
import { LIMITS, makeClip, parseClip } from "./clip.js";

export const STUDIO = "https://kingsley506.github.io/TweenDrop/";
export const PREFIX = "#m1.";
export const MAX_LINK = 8000;
const shapes = ["tile", "button", "plane", "ball"];
// key, integer units per native unit, default in integer units.
// A missing quality sample is distinct from zero confidence.
const fields = [
  ["t", 1000, 0],
  ["x", 1000, 0],
  ["y", 1000, 0],
  ["sx", 100000, 100000],
  ["sy", 100000, 100000],
  ["r", 1000, 0],
  ["o", 100000, 100000],
  ["q", 1000, -1],
];

function pack(bytes, value) {
  while (value >= 128) {
    bytes.push((value & 127) | 128);
    value >>>= 7;
  }
  bytes.push(value);
}

export function motionLink(input, shape = "tile") {
  const { frames } = parseClip(input);
  const values = fields.map(([key, units, initial]) =>
    frames.map((f) => (f[key] === undefined ? initial : Math.round(f[key] * units))),
  );
  const bytes = [Math.max(0, shapes.indexOf(shape)), 0];
  pack(bytes, frames.length);
  // A channel that never changes from its default costs no payload bytes.
  for (const [i, column] of values.entries()) {
    let previous = fields[i][2];
    if (column.every((n) => n === previous)) continue;
    bytes[1] |= 1 << i;
    for (const n of column) {
      const delta = n - previous;
      pack(bytes, delta >= 0 ? 2 * delta : -2 * delta - 1);
      previous = n;
    }
  }
  if (STUDIO.length + PREFIX.length + Math.ceil((bytes.length * 4) / 3) > MAX_LINK)
    throw new RangeError("Motion link is too long. Export JSON or simplify the clip.");
  const data = btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
  return STUDIO + PREFIX + data;
}

function invalid() {
  throw new Error("Incomplete or invalid TweenDrop link.");
}

export function readMotionLink(value) {
  if (typeof value !== "string" || value.length > MAX_LINK) invalid();
  const fragment = value.startsWith(STUDIO) ? value.slice(STUDIO.length) : value;
  if (!fragment.startsWith(PREFIX) || STUDIO.length + fragment.length > MAX_LINK) invalid();
  const text = fragment.slice(PREFIX.length);
  if (!/^[A-Za-z0-9_-]+$/.test(text) || text.length % 4 === 1) invalid();
  const bytes = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  const shape = shapes[bytes.charCodeAt(0)],
    mask = bytes.charCodeAt(1);
  if (!shape || !(mask & 1)) invalid();
  let cursor = 2;
  function unpack() {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      if (cursor >= bytes.length) invalid();
      const byte = bytes.charCodeAt(cursor++);
      value += (byte & 127) * 128 ** i;
      if (byte < 128) return value;
    }
    invalid();
  }
  const count = unpack();
  if (count < 2 || count > LIMITS.frames || count > bytes.length - cursor) invalid();
  const frames = Array.from({ length: count }, () => ({ x: 0, y: 0 }));
  for (const [i, [key, units, initial]] of fields.entries()) {
    if (!(mask & (1 << i))) continue;
    let n = initial;
    for (const frame of frames) {
      const delta = unpack();
      n += delta % 2 === 0 ? delta / 2 : -(delta + 1) / 2;
      if (key !== "q" || n !== -1) frame[key] = n / units;
    }
  }
  if (cursor !== bytes.length) invalid();
  const clip = makeClip(frames);
  // Reject redundant channels, overlong varints and non-canonical trailing bits.
  if (motionLink(clip, shape) !== STUDIO + fragment) invalid();
  return { clip, shape };
}
