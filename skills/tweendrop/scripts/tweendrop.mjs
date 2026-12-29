#!/usr/bin/env node
// Generated from bin/ and extension/lib/. Run npm run build to regenerate.
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};

// extension/lib/clip.js
function number(n, key, min, max) {
  if (!Number.isFinite(n) || n < min || n > max)
    throw new RangeError(`Invalid ${key}. Expected a number from ${min} to ${max}.`);
  return n;
}
function makeClip(frames, source = "custom") {
  if (!Array.isArray(frames) || frames.length < 2 || frames.length > LIMITS.frames)
    throw new Error(`Expected 2\u2013${LIMITS.frames} frames.`);
  const safe = ["element", "video", "draw", "preset", "custom"].includes(source) ? source : "custom";
  let previous = -1;
  const clean = Array.from(frames, (f, i) => {
    if (!f || typeof f !== "object") throw new Error("Expected a pose object.");
    const t = round(number(f.t, "time", 0, LIMITS.duration), 3);
    if (i === 0 && t !== 0 || t <= previous)
      throw new Error("Time must begin at 0 ms and increase strictly.");
    previous = t;
    const pose = {
      t,
      x: round(number(f.x, "x", -1e5, 1e5)),
      y: round(number(f.y, "y", -1e5, 1e5)),
      sx: round(number(f.sx === void 0 ? 1 : f.sx, "scale X", 0, 100), 5),
      sy: round(number(f.sy === void 0 ? 1 : f.sy, "scale Y", 0, 100), 5),
      r: round(number(f.r === void 0 ? 0 : f.r, "rotation", -1e5, 1e5)),
      o: round(number(f.o === void 0 ? 1 : f.o, "opacity", 0, 1), 5)
    };
    if (f.q !== void 0) pose.q = round(number(f.q, "match quality", 0, 1));
    return pose;
  });
  if (last(clean).t < 1) throw new Error("The clip must be at least one millisecond long.");
  return { format: VERSION, source: safe, frames: clean };
}
function parseClip(data) {
  if (typeof data === "string") {
    if (data.length > LIMITS.bytes) throw new Error("Clip is too large.");
    data = JSON.parse(data);
  }
  if (data?.format !== VERSION) throw new Error("Expected a tweendrop/1 JSON file.");
  return makeClip(data.frames, data.source);
}
function between(a, b, t) {
  const p = (t - a.t) / (b.t - a.t);
  const f = { t };
  for (const k of CHANNELS) f[k] = a[k] + p * (b[k] - a[k]);
  if (a.q != null && b.q != null) f.q = a.q + p * (b.q - a.q);
  return f;
}
function sample(clip2, time) {
  const values = clip2.frames;
  if (time <= 0) return { ...values[0] };
  if (time >= duration(clip2)) return { ...last(values) };
  let lo = 0, hi = values.length - 1;
  while (hi - lo > 1) {
    const k = lo + hi >> 1;
    if (values[k].t <= time) lo = k;
    else hi = k;
  }
  return between(values[lo], values[hi], time);
}
function poseError(a, b) {
  return Math.max(
    Math.hypot(a.x - b.x, a.y - b.y),
    50 * Math.abs(a.sx - b.sx),
    50 * Math.abs(a.sy - b.sy),
    Math.abs(a.r - b.r) * Math.PI / 3.6,
    100 * Math.abs(a.o - b.o)
  );
}
function simplify(clip2, tolerance = 0.75) {
  number(tolerance, "tolerance", 0, 100);
  if (tolerance === 0 || clip2.frames.length <= 2) return clip2;
  const v = clip2.frames, keep = /* @__PURE__ */ new Set([0, v.length - 1]), stack = [[0, v.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    let worst = tolerance, split = -1;
    for (let k = i + 1; k < j; k++) {
      const e = poseError(v[k], between(v[i], v[j], v[k].t));
      if (e > worst) {
        worst = e;
        split = k;
      }
    }
    if (split < 0 && v[i].q !== void 0) {
      for (let k = i + 1; k < j; k++) {
        if (v[k].q < 0.55 !== v[k - 1].q < 0.55) {
          split = k;
          break;
        }
      }
    }
    if (split < 0 && j > i + 1 && Math.abs(v[i].r - v[j].r) > 150) split = i + j >> 1;
    if (split < 0) continue;
    keep.add(split);
    stack.push([i, split], [split, j]);
  }
  return { ...clip2, frames: v.filter((_, i) => keep.has(i)) };
}
function activeRange(clip2, threshold = 0.6) {
  const v = clip2.frames;
  let i = 0, j = v.length - 1;
  while (i < j && poseError(v[0], v[i + 1]) <= threshold) i++;
  while (j > i && poseError(last(v), v[j - 1]) <= threshold) j--;
  return v[j].t - v[i].t >= 1 ? [v[i].t, v[j].t] : [0, duration(clip2)];
}
function denoise(frames, ms) {
  if (!ms) return frames;
  return frames.map((f, i) => {
    if (!i || i === frames.length - 1) return f;
    const out = { ...f };
    const acc = Array(CHANNELS.length).fill(0);
    let total = 0;
    for (let j = i; j >= 0 && f.t - frames[j].t <= ms * 2; j--) add(frames[j]);
    for (let j = i + 1; j < frames.length && frames[j].t - f.t <= ms * 2; j++) add(frames[j]);
    function add(g) {
      const w = Math.exp(-0.5 * ((g.t - f.t) / ms) ** 2) * Math.max(0.1, g.q ?? 1);
      total += w;
      for (let k = 0; k < CHANNELS.length; k++) acc[k] += g[CHANNELS[k]] * w;
    }
    CHANNELS.forEach((k, n) => out[k] = acc[n] / total);
    return out;
  });
}
function edit(clip2, options2 = {}) {
  const {
    from = 0,
    to = duration(clip2),
    distance = 1,
    flipX = false,
    flipY = false,
    reverse = false,
    anchor = "start",
    smooth = 0,
    channels = CHANNELS,
    duration: ms = to - from
  } = options2;
  number(from, "in point", 0, duration(clip2));
  number(to, "out point", from + 1, duration(clip2));
  number(distance, "distance", 0, 20);
  number(ms, "duration", 1, LIMITS.duration);
  number(smooth, "smoothing", 0, 250);
  if (!["start", "end", "origin"].includes(anchor)) throw new Error("Unknown anchor.");
  if (!Array.isArray(channels) || channels.some((k) => !CHANNELS.includes(k)))
    throw new Error("Invalid channels.");
  const middle = clip2.frames.filter((f) => f.t > from && f.t < to);
  const selected = denoise([sample(clip2, from), ...middle, sample(clip2, to)], smooth);
  if (reverse) selected.reverse();
  const origin = anchor === "origin" ? { x: 0, y: 0 } : anchor === "end" ? last(selected) : selected[0];
  const out = [];
  for (const [i, f] of selected.entries()) {
    const t = round(
      i === selected.length - 1 ? ms : ms * (reverse ? to - f.t : f.t - from) / (to - from)
    );
    const pose = {
      ...f,
      t,
      x: channels.includes("x") ? (f.x - origin.x) * distance * (flipX ? -1 : 1) : 0,
      y: channels.includes("y") ? (f.y - origin.y) * distance * (flipY ? -1 : 1) : 0,
      sx: channels.includes("sx") ? f.sx : 1,
      sy: channels.includes("sy") ? f.sy : 1,
      r: channels.includes("r") ? f.r : 0,
      o: channels.includes("o") ? f.o : 1
    };
    if (out.length && last(out).t === t) {
      if (t > 0) out[out.length - 1] = pose;
    } else out.push(pose);
  }
  return makeClip(out, clip2.source);
}
function analyze(clip2) {
  const v = clip2.frames;
  const ranges = Object.fromEntries(
    CHANNELS.map((k) => {
      const a = v.map((f) => f[k]);
      return [k, [Math.min(...a), Math.max(...a)]];
    })
  );
  let path = 0, peak = 0, suspect = 0;
  for (const [i, f] of v.entries()) {
    if (f.q < 0.55) suspect++;
    if (!i) continue;
    const prev = v[i - 1], d = Math.hypot(f.x - prev.x, f.y - prev.y);
    path += d;
    peak = Math.max(peak, d * 1e3 / (f.t - prev.t));
  }
  return {
    durationMs: duration(clip2),
    frames: v.length,
    source: clip2.source,
    activeMs: activeRange(clip2),
    ranges,
    pathPx: round(path, 2),
    peakPxPerSecond: round(peak, 2),
    deltaPx: [round(last(v).x - v[0].x), round(last(v).y - v[0].y)],
    lowConfidenceFrames: suspect
  };
}
function compare(a, b, normalizeTime = false) {
  const A = duration(a), B = duration(b), end = normalizeTime ? A : Math.max(A, B);
  const factor = normalizeTime ? A / B : 1;
  const knots = [.../* @__PURE__ */ new Set([...a.frames.map((f) => f.t), ...b.frames.map((f) => f.t * factor)])].sort(
    (x, y) => x - y
  );
  let max = 0, weighted = 0, worst = 0, sum = 0, prev;
  for (const t of knots) {
    const f = sample(a, t), g = sample(b, t / factor);
    const dx = f.x - g.x, dy = f.y - g.y;
    max = Math.max(max, Math.hypot(dx, dy));
    const error = poseError(f, g);
    if (error > weighted) {
      weighted = error;
      worst = t;
    }
    if (prev) {
      const { x, y, time } = prev;
      sum += (t - time) * (dx * dx + dx * x + x * x + dy * dy + dy * y + y * y) / 3;
    }
    prev = { x: dx, y: dy, time: t };
  }
  return {
    mode: normalizeTime ? "normalized" : "realtime",
    durationDeltaMs: round(B - A),
    maxPositionPx: round(max, 5),
    rmsPositionPx: round(Math.sqrt(sum / end), 5),
    maxPoseError: round(weighted, 5),
    worstAtMs: round(worst)
  };
}
var VERSION, CHANNELS, LIMITS, clamp, round, last, duration;
var init_clip = __esm({
  "extension/lib/clip.js"() {
    VERSION = "tweendrop/1";
    CHANNELS = ["x", "y", "sx", "sy", "r", "o"];
    LIMITS = { frames: 2e3, duration: 3e4, bytes: 1e6 };
    clamp = (x, a, b) => Math.min(b, Math.max(a, x));
    round = (value, digits = 3) => Number(value.toFixed(digits)) || 0;
    last = (items) => items[items.length - 1];
    duration = (clip2) => last(clip2.frames).t;
  }
});

// extension/lib/link.js
function pack(bytes, value) {
  while (value >= 128) {
    bytes.push(value & 127 | 128);
    value >>>= 7;
  }
  bytes.push(value);
}
function motionLink(input, shape = "tile") {
  const { frames } = parseClip(input);
  const values = fields.map(
    ([key, units, initial]) => frames.map((f) => f[key] === void 0 ? initial : Math.round(f[key] * units))
  );
  const bytes = [Math.max(0, shapes.indexOf(shape)), 0];
  pack(bytes, frames.length);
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
  if (STUDIO.length + PREFIX.length + Math.ceil(bytes.length * 4 / 3) > MAX_LINK)
    throw new RangeError("Motion link is too long. Export JSON or simplify the clip.");
  const data = btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  return STUDIO + PREFIX + data;
}
function invalid() {
  throw new Error("Incomplete or invalid TweenDrop link.");
}
function readMotionLink(value) {
  if (typeof value !== "string" || value.length > MAX_LINK) invalid();
  const fragment = value.startsWith(STUDIO) ? value.slice(STUDIO.length) : value;
  if (!fragment.startsWith(PREFIX) || STUDIO.length + fragment.length > MAX_LINK) invalid();
  const text = fragment.slice(PREFIX.length);
  if (!/^[A-Za-z0-9_-]+$/.test(text) || text.length % 4 === 1) invalid();
  const bytes = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  const shape = shapes[bytes.charCodeAt(0)], mask = bytes.charCodeAt(1);
  if (!shape || !(mask & 1)) invalid();
  let cursor = 2;
  function unpack() {
    let value2 = 0;
    for (let i = 0; i < 5; i++) {
      if (cursor >= bytes.length) invalid();
      const byte = bytes.charCodeAt(cursor++);
      value2 += (byte & 127) * 128 ** i;
      if (byte < 128) return value2;
    }
    invalid();
  }
  const count = unpack();
  if (count < 2 || count > LIMITS.frames || count > bytes.length - cursor) invalid();
  const frames = Array.from({ length: count }, () => ({ x: 0, y: 0 }));
  for (const [i, [key, units, initial]] of fields.entries()) {
    if (!(mask & 1 << i)) continue;
    let n = initial;
    for (const frame of frames) {
      const delta = unpack();
      n += delta % 2 === 0 ? delta / 2 : -(delta + 1) / 2;
      if (key !== "q" || n !== -1) frame[key] = n / units;
    }
  }
  if (cursor !== bytes.length) invalid();
  const clip2 = makeClip(frames);
  if (motionLink(clip2, shape) !== STUDIO + fragment) invalid();
  return { clip: clip2, shape };
}
var STUDIO, PREFIX, MAX_LINK, shapes, fields;
var init_link = __esm({
  "extension/lib/link.js"() {
    init_clip();
    STUDIO = "https://kingsley506.github.io/TweenDrop/";
    PREFIX = "#m1.";
    MAX_LINK = 8e3;
    shapes = ["tile", "button", "plane", "ball"];
    fields = [
      ["t", 1e3, 0],
      ["x", 1e3, 0],
      ["y", 1e3, 0],
      ["sx", 1e5, 1e5],
      ["sy", 1e5, 1e5],
      ["r", 1e3, 0],
      ["o", 1e5, 1e5],
      ["q", 1e3, -1]
    ];
  }
});

// extension/lib/easing.js
function progressCurve(clip2) {
  const v = clip2.frames, a = v[0], b = last(v);
  const dx = b.x - a.x, dy = b.y - a.y, net = Math.hypot(dx, dy);
  let path = 0;
  const lengths = v.map((f, i) => {
    if (i) path += Math.hypot(f.x - v[i - 1].x, f.y - v[i - 1].y);
    return path;
  });
  let axis, values;
  if (net >= 1 && net >= path * 0.18) {
    axis = "displacement";
    values = v.map((f) => ((f.x - a.x) * dx + (f.y - a.y) * dy) / (net * net));
  } else if (path >= 1) {
    axis = "path length";
    values = lengths.map((x) => x / path);
  } else {
    const fields2 = [
      ["sx", 50],
      ["sy", 50],
      ["r", Math.PI / 3.6],
      ["o", 100]
    ];
    let score2 = 0;
    for (const [key, factor] of fields2) {
      const delta = Math.abs(b[key] - a[key]) * factor;
      if (delta > score2) {
        axis = key;
        score2 = delta;
      }
    }
    if (score2 > 1e-3) values = v.map((f) => (f[axis] - a[axis]) / (b[axis] - a[axis]));
    else {
      let sum = 0;
      values = v.map((f, i) => {
        if (i) sum += Math.hypot(...fields2.map(([k, m]) => (f[k] - v[i - 1][k]) * m));
        return sum;
      });
      if (sum < 1e-4) return null;
      axis = "pose distance";
      values = values.map((x) => x / sum);
    }
  }
  return { axis, points: v.map((f, i) => [f.t / duration(clip2), values[i]]) };
}
function parameter(x, a, b) {
  let l = 0, h = 1;
  for (let i = 0; i < 23; i++) {
    const u = (l + h) * 0.5;
    if (cubic(u, a, b) < x) l = u;
    else h = u;
  }
  return (l + h) * 0.5;
}
function resample(points, n = 64) {
  let k = 0;
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = i / n;
    while (k < points.length - 2 && points[k + 1][0] < x) k++;
    const [t, y] = points[k], [u, z] = points[k + 1];
    return [x, y + (z - y) * (x - t) / (u - t)];
  });
}
function score(data, fn) {
  let error = 0, max = 0;
  for (const [x, y] of data) {
    const delta = fn(x) - y;
    error += delta * delta;
    max = Math.max(max, Math.abs(delta));
  }
  return { rms: Math.sqrt(error / data.length), max };
}
function fitBezier(data) {
  let best = { rms: Infinity };
  function test(x1, x2) {
    const terms = [];
    let aa = 0, ab = 0, bb = 0, ac = 0, bc = 0;
    for (const [x, y] of data) {
      const t = parameter(x, x1, x2);
      const a = 3 * t * (1 - t) ** 2, b = 3 * t * t * (1 - t), c = y - t * t * t;
      aa += a * a;
      ab += a * b;
      bb += b * b;
      ac += a * c;
      bc += b * c;
      terms.push([a, b, c]);
    }
    const denom = aa * bb - ab * ab;
    if (denom < 1e-10) return;
    const y1 = (ac * bb - bc * ab) / denom, y2 = (aa * bc - ab * ac) / denom;
    let s = 0;
    for (const [a, b, c] of terms) s += (a * y1 + b * y2 - c) ** 2;
    const rms = Math.sqrt(s / terms.length);
    if (rms < best.rms) best = { x1, x2, y1, y2, rms };
  }
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) test(i / 8, j / 8);
  for (let step = 1 / 16; step >= 1 / 1024; step /= 2) {
    const { x1, x2 } = best;
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) test(clamp(x1 + i * step, 0, 1), clamp(x2 + j * step, 0, 1));
  }
  return [best.x1, best.y1, best.x2, best.y2].map((x) => round(x, 5));
}
function fitSpring(data, points, seconds) {
  if (points.length < 8 || Math.max(...data.map((p) => p[1])) < 1.01) return null;
  let best = { rms: Infinity };
  function test(a2, b2) {
    if (a2 <= 0 || b2 <= 0) return;
    const { rms } = score(data, (x) => stepResponse(x, a2, b2));
    if (rms < best.rms) best = { rms, a: a2, b: b2 };
  }
  for (let a2 = 0.5; a2 <= 20; a2 += 0.5) for (let b2 = 1; b2 <= 46; b2++) test(a2, b2);
  for (let step = 0.25; step >= 2e-3; step /= 2) {
    const { a: a2, b: b2 } = best;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) test(a2 + i * step, b2 + j * step);
  }
  const { a, b } = best;
  const { max } = score([...data, ...points], (x) => stepResponse(x, a, b));
  if (max > 0.04 || best.rms > 0.02) return null;
  return {
    mass: 1,
    stiffness: round((a * a + b * b) / (seconds * seconds), 2),
    damping: round(2 * a / seconds, 2),
    maxProgressError: round(max, 5)
  };
}
function timing(clip2) {
  const curve = progressCurve(clip2);
  if (!curve) return null;
  const { points, axis } = curve;
  const data = resample(points);
  const [a, b, c, d] = fitBezier(data);
  const { max } = score([...points, ...data], (x) => cubic(parameter(x, a, c), b, d));
  const stops = points.map(([x, y]) => `${round(y, 6)} ${round(x * 100, 7)}%`);
  return {
    axis,
    linear: "linear(" + stops.join(", ") + ")",
    bezier: `cubic-bezier(${a}, ${b}, ${c}, ${d})`,
    maxProgressError: round(max, 5),
    spring: fitSpring(data, points, duration(clip2) / 1e3)
  };
}
function easingCSS(clip2) {
  const result = timing(clip2);
  if (!result) return "/* Static clip: no easing to extract. */";
  const { axis, linear, bezier, maxProgressError, spring } = result;
  const message = `/* Timing only \xB7 ${axis}
   Best fitted ${bezier}
   Peak sampled progress error: ${round(100 * maxProgressError, 2)} percentage points${spring ? `
   Spring estimate: mass 1, stiffness ${spring.stiffness}, damping ${spring.damping}` : ""} */`;
  return `${message}
:root {
  --td-time: ${duration(clip2)}ms;
  --td-ease: ${maxProgressError <= 0.04 ? bezier : "linear"};
}
@supports (animation-timing-function: linear(0, 1)) {
  :root {
    --td-ease: ${linear};
  }
}
@media (prefers-reduced-motion: no-preference) {
  .tweendrop {
    transition: transform var(--td-time) var(--td-ease);
  }
}`;
}
var cubic, stepResponse;
var init_easing = __esm({
  "extension/lib/easing.js"() {
    init_clip();
    cubic = (t, a, b) => 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
    stepResponse = (t, decay, frequency) => 1 - Math.exp(-decay * t) * (Math.cos(frequency * t) + decay / frequency * Math.sin(frequency * t));
  }
});

// extension/lib/export.js
function webFrames(clip2) {
  const opacity = needsOpacity(clip2);
  return clip2.frames.map((f) => ({
    offset: offset(clip2, f),
    transform: transform(f),
    ...opacity ? { opacity: f.o } : {}
  }));
}
function css(c) {
  const opacity = needsOpacity(c);
  const stops = c.frames.map(
    (f) => `  ${round(f.t * 100 / duration(c), 7)}% { transform: ${transform(f)};${opacity ? ` opacity: ${f.o};` : ""} }`
  );
  return `/* Apply .tweendrop to a fresh wrapper. Keep existing transforms on its child. */
@keyframes tweendrop-move {
${stops.join("\n")}
}
@media (prefers-reduced-motion: no-preference) {
  .tweendrop {
    transform-origin: center;
    animation: tweendrop-move ${duration(c)}ms linear both;
  }
}`;
}
function waapi(c) {
  const lines = webFrames(c).map((f) => `    ${JSON.stringify(f)}`);
  return `// Pass a fresh wrapper with a centered transform origin.
function playTweenDrop(element) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  return element.animate([
${lines.join(",\n")}
  ], { duration: ${duration(c)}, easing: "linear", fill: "both" });
}
// const animation = playTweenDrop(document.querySelector(".tweendrop"));
// animation?.cancel();`;
}
function react(c) {
  const frames = webFrames(c), first = frames[0];
  const props = Object.keys(first).filter((k) => k !== "offset");
  const initial = Object.fromEntries(props.map((k) => [k, first[k]]));
  return `"use client";
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";

const start = ${JSON.stringify(initial)};
const poses = {
${props.map((k) => `  ${k}: ${JSON.stringify(frames.map((f) => f[k]))}`).join(",\n")}
};
const timing = {
  duration: ${round(duration(c) / 1e3, 6)},
  times: ${JSON.stringify(frames.map((f) => f.offset))},
  ease: "linear"
};

export function TweenDrop({ children }) {
  const reduce = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || reduce) return <div>{children}</div>;
  return (
    <motion.div initial={start} animate={poses} transition={timing}>
      {children}
    </motion.div>
  );
}`;
}
function gsap(c) {
  const props = (f) => JSON.stringify({
    x: f.x,
    y: f.y,
    rotation: f.r,
    scaleX: f.sx,
    scaleY: f.sy,
    ...needsOpacity(c) ? { opacity: f.o } : {}
  });
  return `import { gsap } from "gsap";

export function playTweenDrop(element) {
  const media = gsap.matchMedia();
  media.add("(prefers-reduced-motion: no-preference)", () => {
    const tl = gsap.timeline({ defaults: { ease: "none" } });
    tl.set(element, ${props(c.frames[0])});
${c.frames.slice(1).map(
    (f, i) => `    tl.to(element, { ...${props(f)}, duration: ${round((f.t - c.frames[i].t) / 1e3, 6)} });`
  ).join("\n")}
  });
  return () => media.revert();
}`;
}
function prompt(c, lang) {
  const { durationMs, deltaPx, lowConfidenceFrames } = analyze(c);
  const details = JSON.stringify(c.frames.map((f) => [f.t, f.x, f.y, f.sx, f.sy, f.r, f.o]));
  const q = lowConfidenceFrames;
  const head = lang === "zh" ? `\u8BF7\u628A\u6D4B\u5F97\u7684\u52A8\u6548\u5E94\u7528\u5230\u6211\u6307\u5B9A\u7684\u7EC4\u4EF6\uFF0C\u4FDD\u7559\u73B0\u6709\u89C6\u89C9\u3001\u5185\u5BB9\u3001\u4EA4\u4E92\u548C\u65E0\u969C\u788D\u884C\u4E3A\u3002\u53EA\u6539\u52A8\u52A8\u6548\u76F8\u5173\u4EE3\u7801\u3002
\u65F6\u957F ${durationMs} ms\uFF0C\u51C0\u4F4D\u79FB (${deltaPx.join(", ")}) px\u3002\u5C06\u4E0B\u5217\u6570\u636E\u4F5C\u4E3A\u8FD0\u52A8\u53C2\u6570\u3002\u6BCF\u884C\u4F9D\u6B21\u4E3A [\u6BEB\u79D2, X\u50CF\u7D20, Y\u50CF\u7D20, \u6A2A\u5411\u7F29\u653E, \u7EB5\u5411\u7F29\u653E, \u65CB\u8F6C\u89D2\u5EA6, \u4E0D\u900F\u660E\u5EA6]\u3002
\u4F7F\u7528\u72EC\u7ACB\u5305\u88F9\u5C42\uFF0C\u53D8\u6362\u539F\u70B9\u4E3A\u4E2D\u5FC3\u3002\u53D8\u6362\u987A\u5E8F\u4E3A translate(x, y) rotate(r) scale(sx, sy)\u3002\u5750\u6807\u4E3A CSS \u50CF\u7D20\uFF0C\u5411\u4E0B\u4E3A\u6B63\u3002\u5404\u5E27\u95F4\u4E25\u683C\u6309\u65F6\u95F4\u7EBF\u6027\u63D2\u503C\uFF0C\u4FDD\u7559\u505C\u987F\u548C\u56DE\u5F39\uFF0C\u4E0D\u8981\u4E8C\u6B21\u7F13\u52A8\u3002\u9ED8\u8BA4\u53EA\u64AD\u653E\u4E00\u6B21\u3002\u7528\u6237\u504F\u597D\u51CF\u5C11\u52A8\u6001\u6548\u679C\u65F6\u76F4\u63A5\u5C55\u793A\u9759\u6001\u5185\u5BB9\u3002\u6E05\u7406\u65E7\u52A8\u753B\uFF0C\u907F\u514D\u5E03\u5C40\u504F\u79FB\u3002
\u9A8C\u8BC1\u65F6\u6682\u505C\u52A8\u753B\u5E76\u9010\u70B9\u68C0\u67E5\u5B9E\u9645\u53D8\u6362\uFF0C\u62A5\u544A\u6700\u5927\u504F\u5DEE\u548C\u53D1\u751F\u65F6\u95F4\u3002${q ? `\u6709 ${q} \u4E2A\u4F4E\u7F6E\u4FE1\u5EA6\u91C7\u6837\u70B9\uFF0C\u8BF7\u6838\u5B9E\u906E\u6321\u3002` : ""}` : `Apply this measured motion to the component I specify. Keep its appearance, content, semantics and interaction intact. Limit the change to motion.
Duration ${durationMs} ms. Net travel (${deltaPx.join(", ")}) CSS px. Each row is [time_ms, x_px, y_px, scaleX, scaleY, rotation_deg, opacity].
Use a fresh centered wrapper with translate(x, y) rotate(r) scale(sx, sy), positive Y down. Interpolate linearly at the exact timestamps, preserving pauses and overshoot. Do not add a second easing curve. Run once, clean up on unmount, avoid layout shifts and show static content for prefers-reduced-motion.
Verify by pausing the animation at the supplied times and checking its computed poses. Report the largest error and when it occurs.${q ? ` Check the ${q} low-confidence sample(s) for occlusion.` : ""}`;
  return head + "\n\n" + details;
}
function html(c) {
  const {
    ranges: { x, y, sx, sy }
  } = analyze(c);
  const pad = 80 * Math.max(sx[1], sy[1], 1);
  const width = x[1] - x[0] + pad * 2, height = y[1] - y[0] + pad * 2;
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>TweenDrop \xB7 ${duration(c)} ms</title>
<style>
  * { box-sizing: border-box }
  body { margin: 0; background: #f3f2ec; font: 16px system-ui; display: grid; place-content: center; min-height: 100vh; overflow: hidden }
  #stage { width: ${width}px; height: ${height}px; position: relative }
  .tweendrop { position: absolute; left: ${pad - x[0] - 34}px; top: ${pad - y[0] - 34}px; width: 68px; height: 68px; border-radius: 20px; background: #ff532c; color: white; display: grid; place-content: center; font-size: 36px; font-weight: 700 }
  button { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); color: white; background: #17181a; border: 0; padding: 12px 24px; border-radius: 100px; cursor: pointer }
${css(c)}
</style>
<div id="stage"><div class="tweendrop">\u2197</div></div>
<button type="button">Replay \xB7 ${duration(c)} ms</button>
<script>
  const stage=document.querySelector("#stage");
  function fit(){stage.style.transform="scale("+Math.max(.001,Math.min(1,innerWidth/${width},(innerHeight-108)/${height}))+")"}
  addEventListener("resize",fit);fit();
  document.querySelector("button").onclick=()=>{
    const tile = stage.firstElementChild;
    tile.replaceWith(tile.cloneNode(true));
  };
</script></html>`;
}
function render(input, format = "css", lang = "en") {
  const c = parseClip(input);
  switch (format) {
    case "css":
      return css(c);
    case "ease":
      return easingCSS(c);
    case "waapi":
      return waapi(c);
    case "react":
      return react(c);
    case "gsap":
      return gsap(c);
    case "prompt":
      return prompt(c, lang);
    case "json":
      return JSON.stringify(c, null, 2);
    case "link":
      return motionLink(c);
    case "html":
      return html(c);
    default:
      throw new Error("Unknown format. Use " + FORMATS.join(", ") + ".");
  }
}
var FORMATS, transform, offset, needsOpacity;
var init_export = __esm({
  "extension/lib/export.js"() {
    init_clip();
    init_link();
    init_easing();
    FORMATS = ["css", "ease", "waapi", "react", "gsap", "json", "prompt", "html", "link"];
    transform = (f) => `translate(${f.x}px, ${f.y}px) rotate(${f.r}deg) scale(${f.sx}, ${f.sy})`;
    offset = (c, f) => round(f.t / duration(c), 9);
    needsOpacity = (c) => c.frames.some((f) => f.o !== 1);
  }
});

// bin/mcp.js
var mcp_exports = {};
function run2(name, a) {
  switch (name) {
    case "read_motion_link":
      return JSON.stringify(readMotionLink(a.link).clip);
    case "inspect_motion":
      return JSON.stringify(analyze(parseClip(a.clip)));
    case "compare_motion":
      return JSON.stringify(
        compare(parseClip(a.reference), parseClip(a.actual), a.normalizeTime === true)
      );
    case "fit_easing":
      return JSON.stringify(timing(parseClip(a.clip)));
    case "export_motion": {
      if (!FORMATS.includes(a.format)) throw new Error("Unknown output format.");
      if (a.edits !== void 0 && (!a.edits || typeof a.edits !== "object" || Array.isArray(a.edits)))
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
  if (id === void 0) return;
  if (typeof id !== "string" && !Number.isSafeInteger(id))
    return fail(null, -32600, "Invalid request ID");
  if (method === "initialize")
    return send({
      id,
      result: {
        protocolVersion: versions.includes(params?.protocolVersion) ? params.protocolVersion : versions[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "tweendrop", version: "1.1.0" }
      }
    });
  if (method === "ping") return send({ id, result: {} });
  if (method === "tools/list") return send({ id, result: { tools } });
  if (method !== "tools/call") return fail(id, -32601, "Method not found");
  if (!tools.some((t) => t.name === params?.name)) return fail(id, -32602, "Unknown tool");
  try {
    const text = run2(params.name, params.arguments ?? {});
    send({ id, result: { content: [{ type: "text", text }] } });
  } catch (e) {
    send({ id, result: { isError: true, content: [{ type: "text", text: e.message }] } });
  }
}
var clip, options, tools, versions, send, fail, pending, discard;
var init_mcp = __esm({
  async "bin/mcp.js"() {
    init_clip();
    init_easing();
    init_link();
    init_export();
    clip = {
      type: "object",
      description: "A tweendrop/1 clip, with numeric frames starting at t=0.",
      required: ["format", "frames"],
      properties: {
        format: { type: "string", const: "tweendrop/1" },
        source: { type: "string" },
        frames: {
          type: "array",
          minItems: 2,
          maxItems: 2e3,
          items: {
            type: "object",
            required: ["t", "x", "y"],
            properties: Object.fromEntries(
              ["t", "x", "y", "sx", "sy", "r", "o", "q"].map((k) => [k, { type: "number" }])
            )
          }
        }
      }
    };
    options = {
      duration: { type: "number", minimum: 1, maximum: 3e4 },
      distance: { type: "number", minimum: 0, maximum: 20 },
      anchor: { type: "string", enum: ["origin", "start", "end"] },
      reverse: { type: "boolean" },
      smooth: { type: "number", minimum: 0, maximum: 250 },
      from: { type: "number" },
      to: { type: "number" },
      flipX: { type: "boolean" },
      flipY: { type: "boolean" },
      channels: { type: "array", items: { type: "string", enum: ["x", "y", "sx", "sy", "r", "o"] } }
    };
    tools = [
      [
        "read_motion_link",
        "Decode a TweenDrop #m1. link into numeric keyframes locally. No URL is fetched.",
        { link: { type: "string", maxLength: MAX_LINK } },
        ["link"]
      ],
      [
        "inspect_motion",
        "Measure a clip's timing, ranges, path length and low confidence count.",
        { clip },
        ["clip"]
      ],
      [
        "fit_easing",
        "Extract progress as linear(), approximate a cubic Bezier and estimate an underdamped spring when supported by samples.",
        { clip },
        ["clip"]
      ],
      [
        "export_motion",
        "Retarget a numeric clip and generate code or a local motion link. Set tolerance=0 to preserve all samples.",
        {
          clip,
          format: { type: "string", enum: FORMATS },
          tolerance: { type: "number", minimum: 0, maximum: 100 },
          edits: { type: "object", properties: options, additionalProperties: false },
          lang: { type: "string", enum: ["en", "zh"] }
        },
        ["clip", "format"]
      ],
      [
        "compare_motion",
        "Compare two clips. Reports RMS position error and worst weighted pose drift at the union of timestamps.",
        { reference: clip, actual: clip, normalizeTime: { type: "boolean" } },
        ["reference", "actual"]
      ]
    ].map(([name, description, properties, required]) => ({
      name,
      description,
      inputSchema: { type: "object", properties, required, additionalProperties: false },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    }));
    versions = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
    send = (response) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...response }) + "\n");
    fail = (id, code, message) => send({ id, error: { code, message } });
    pending = "";
    discard = false;
    process.stdin.setEncoding("utf8");
    for await (const chunk of process.stdin) {
      const lines = chunk.split("\n");
      for (const [i, part] of lines.entries()) {
        if (!discard && pending.length + part.length > 21e5) {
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
  }
});

// bin/tweendrop.js
init_clip();
init_export();
init_easing();
init_link();
import { readFile, stat as stat2 } from "node:fs/promises";
import { parseArgs } from "node:util";

// bin/video.js
init_clip();
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { once } from "node:events";
import { resolve } from "node:path";
import { stat } from "node:fs/promises";

// extension/lib/tracker.js
init_clip();
function checkImage({ width: w, height: h, data }) {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 12 || h < 12 || w * h > 4e6 || !data || data.length !== w * h * 4)
    throw new Error("Expected a valid RGBA frame.");
}
function read(data, w, h, x, y, out) {
  x = clamp(x - 0.5, 0, w - 1.001);
  y = clamp(y - 0.5, 0, h - 1.001);
  const u = Math.floor(x), v = Math.floor(y), j = (v * w + u) * 4, k = j + w * 4;
  const a = x - u, b = y - v;
  for (let c = 0; c < 3; c++)
    out[c] = (1 - b) * ((1 - a) * data[j + c] + a * data[j + 4 + c]) + b * ((1 - a) * data[k + c] + a * data[k + 4 + c]);
}
function template(image, box, grid) {
  const { width: w, height: h, data } = image;
  const { x, y, width, height } = box;
  const points = [], rgb = [0, 0, 0];
  let mean = [0, 0, 0], energy = 0;
  for (let j = 0; j < grid; j++)
    for (let i = 0; i < grid; i++) {
      const dx = ((i + 0.5) / grid - 0.5) * width, dy = ((j + 0.5) / grid - 0.5) * height;
      read(data, w, h, x + width / 2 + dx, y + height / 2 + dy, rgb);
      points.push(dx, dy, ...rgb);
      for (let c = 0; c < 3; c++) {
        mean[c] += rgb[c];
        energy += rgb[c] * rgb[c];
      }
    }
  const n = grid * grid;
  const variance = (energy / n - mean.reduce((s, m) => s + (m / n) ** 2, 0)) / 3;
  return { points: Float32Array.from(points), contrast: Math.sqrt(Math.max(0, variance)), n };
}
function fitFrame(width, height, limit = 900) {
  const factor = Math.min(1, limit / Math.max(width, height));
  return { width: Math.round(width * factor), height: Math.round(height * factor) };
}
function mapBox(box, src, dst) {
  const a = dst.width / src.width, b = dst.height / src.height;
  return { x: box.x * a, y: box.y * b, width: box.width * a, height: box.height * b };
}
function createTracker(image, box, { zoom = false } = {}) {
  checkImage(image);
  const { width: w, height: h } = image;
  const { x, y, width: bw, height: bh } = box;
  if (![x, y, bw, bh].every(Number.isFinite) || Math.min(bw, bh) < 8 || x < 0 || y < 0 || x + bw > w + 1e-3 || y + bh > h + 1e-3)
    throw new Error("Draw a box at least 8 pixels wide and high inside the frame.");
  const rough = template(image, box, 8), fine = template(image, box, zoom ? 37 : 17);
  if (fine.contrast < 5) throw new Error("The box is too uniform. Include a distinct edge or icon.");
  const start = { x: x + bw / 2, y: y + bh / 2, scale: 1, q: 1 };
  let pos = { ...start }, vx = 0, vy = 0, misses = 0;
  const pixel = [0, 0, 0], size = Math.min(bw, bh);
  const norm = clamp(fine.contrast * 0.85, 14, 72);
  let data = image.data;
  function loss(cx, cy, s, t, quick, ceiling) {
    const p = t.points;
    let cost = 0;
    const stop = ceiling * t.n * 3;
    for (let i = 0; i < p.length; i += 5) {
      const px = cx + p[i] * s, py = cy + p[i + 1] * s;
      if (px < 0 || py < 0 || px >= w || py >= h) cost += 300;
      else if (quick) {
        const k = (Math.floor(py) * w + Math.floor(px)) * 4;
        cost += Math.abs(data[k] - p[i + 2]) + Math.abs(data[k + 1] - p[i + 3]) + Math.abs(data[k + 2] - p[i + 4]);
      } else {
        read(data, w, h, px, py, pixel);
        cost += Math.abs(pixel[0] - p[i + 2]) + Math.abs(pixel[1] - p[i + 3]) + Math.abs(pixel[2] - p[i + 4]);
      }
      if (cost > stop) return Infinity;
    }
    return cost / (t.n * 3);
  }
  function update(frame) {
    checkImage(frame);
    if (frame.width !== w || frame.height !== h)
      throw new Error("Video dimensions changed during tracking.");
    data = frame.data;
    const px = pos.x + vx, py = pos.y + vy;
    const step = clamp(Math.round(size * pos.scale / 8), 2, 7);
    const radius = clamp(Math.round(Math.max(w, h) * 0.085 + Math.hypot(vx, vy) * 0.4), 24, 140);
    const candidates = [];
    let best = { cost: Infinity };
    function propose(x2, y2, s, grid = rough, coarse = true) {
      if (x2 < 0 || y2 < 0 || x2 > w || y2 > h || s < 0.25 || s > 4) return;
      const bias = Math.min(1.6, Math.hypot(x2 - px, y2 - py) * 0.018) + Math.abs(Math.log(s / pos.scale)) * 3;
      const cap = coarse ? candidates[7]?.cost ?? Infinity : best.cost;
      const error = loss(x2, y2, s, grid, coarse, cap - bias);
      const cost = error + bias;
      if (cost >= cap) return;
      const c = { x: x2, y: y2, scale: s, error, cost };
      if (!coarse) {
        best = c;
        return;
      }
      let j = candidates.length;
      while (j && candidates[j - 1].cost > cost) j--;
      candidates.splice(j, 0, c);
      if (candidates.length > 8) candidates.pop();
    }
    function scan(left, top, right, bottom, stride) {
      for (let y2 = Math.max(0, top); y2 <= Math.min(h, bottom); y2 += stride)
        for (let x2 = Math.max(0, left); x2 <= Math.min(w, right); x2 += stride) propose(x2, y2, pos.scale);
    }
    function refine(stride) {
      propose(pos.x, pos.y, pos.scale, fine, false);
      propose(px, py, pos.scale, fine, false);
      for (const c of candidates) {
        for (let y2 = -stride; y2 <= stride; y2 += Math.max(1, stride / 2))
          for (let x2 = -stride; x2 <= stride; x2 += Math.max(1, stride / 2))
            propose(c.x + x2, c.y + y2, c.scale, fine, false);
      }
      for (let d = Math.max(0.5, stride / 4); d >= 0.1; d /= 2) {
        const a = best;
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) propose(a.x + i * d, a.y + j * d, a.scale, fine, false);
      }
    }
    propose(pos.x, pos.y, pos.scale);
    propose(px, py, pos.scale);
    scan(px - radius, py - radius, px + radius, py + radius, step);
    refine(step);
    if (best.error > norm * 0.43 || misses) {
      const globalStep = Math.max(step, Math.ceil(Math.sqrt(w * h / 35e3)));
      scan(0, 0, w, h, globalStep);
      refine(globalStep);
    }
    if (zoom) {
      for (const delta of [0.05, 0.015, 5e-3]) {
        const a = best, gap = Math.max(0.18, delta * size * pos.scale * 0.32);
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++)
            for (const mult of [-2, -1, 0, 1, 2])
              propose(a.x + i * gap, a.y + j * gap, a.scale * (1 + mult * delta), fine, false);
      }
    }
    const q = round(Math.exp(-best.error / norm));
    if (q < 0.44) {
      vx = vy = 0;
      misses++;
      return { ...pos, q };
    }
    vx = misses ? 0 : (best.x - pos.x) * 0.85 + vx * 0.15;
    vy = misses ? 0 : (best.y - pos.y) * 0.85 + vy * 0.15;
    pos = { x: best.x, y: best.y, scale: best.scale, q };
    misses = 0;
    return { ...pos };
  }
  return { start, update };
}
function poseAt(t, point, start, original, scaled) {
  return {
    t,
    x: (point.x - start.x) * original.width / scaled.width,
    y: (point.y - start.y) * original.height / scaled.height,
    sx: point.scale,
    sy: point.scale,
    q: point.q
  };
}

// bin/video.js
var run = promisify(execFile);
var inputFlags = [
  "-v",
  "error",
  "-protocol_whitelist",
  "file",
  "-format_whitelist",
  "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,gif"
];
async function probe(path) {
  const { stdout } = await run(
    "ffprobe",
    [...inputFlags, "-select_streams", "v:0", "-show_streams", "-of", "json", path],
    { timeout: 15e3, maxBuffer: 16384 }
  );
  const video = JSON.parse(stdout).streams?.[0];
  if (!video?.width || !video.height || video.width * video.height > 4e7)
    throw new Error("Expected a video up to 40 megapixels.");
  const angle = video.side_data_list?.find((d) => d.rotation != null)?.rotation ?? video.tags?.rotate ?? 0;
  const { width, height } = video;
  return Math.abs(Number(angle)) % 180 === 90 ? { width: height, height: width } : { width, height };
}
async function trackFile(filename, { box, start = 0, seconds = 5, fps = 30, zoom = false }) {
  const path = resolve(filename);
  if (!(await stat(path)).isFile()) throw new Error("Expected a local video file.");
  if (!Number.isFinite(start) || start < 0 || !Number.isFinite(seconds) || seconds <= 0 || seconds > 15 || !Number.isInteger(fps) || fps < 1 || fps > 60)
    throw new Error("Use --start \u2265 0, --seconds 0\u201315 and an integer --fps 1\u201360.");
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
      String(Math.floor(seconds * fps + 1e-5) + 1),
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
      "pipe:1"
    ],
    { stdio: ["ignore", "pipe", "pipe"], timeout: 12e4 }
  );
  let stderr = "";
  proc.stderr.on("data", (b) => {
    if (stderr.length < 4096) stderr += b;
  });
  const done = once(proc, "close").catch((e) => [1, e.message]);
  const buffer = Buffer.alloc(width * height * 4);
  const frames = [];
  let ptr = 0, tracker;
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
          frames.push(poseAt(frames.length * 1e3 / fps, point, tracker.start, original, scaled));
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

// bin/tweendrop.js
var help = `TweenDrop \xB7 capture, retarget and verify motion locally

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
async function read2(file) {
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
  const info = await stat2(file);
  if (!info.isFile() || info.size > LIMITS.bytes) throw new Error("Expected a JSON file up to 1 MB.");
  return fromText(await readFile(file, "utf8"));
}
var json = (x) => console.log(JSON.stringify(x, null, 2));
var numeric = (s, name) => {
  if (s === void 0) return void 0;
  if (!s.trim() || !Number.isFinite(Number(s))) throw new Error("Invalid number: " + name);
  return Number(s);
};
async function main() {
  const strings = "format from to duration distance smooth anchor channels tolerance lang box start seconds fps max-error max-delay".split(
    " "
  );
  const booleans = "help zoom trim-idle reverse flip-x flip-y normalize".split(" ");
  const options2 = Object.fromEntries([
    ...strings.map((k) => [k, { type: "string" }]),
    ...booleans.map((k) => [k, { type: "boolean" }])
  ]);
  const {
    values: o,
    positionals: [action, ...files]
  } = parseArgs({ options: options2, allowPositionals: true });
  const num = (k) => numeric(o[k], k);
  if (!action || o.help || action === "help") return console.log(help);
  if (action === "mcp") return init_mcp().then(() => mcp_exports);
  if (!["inspect", "timing", "export", "video", "compare"].includes(action) || files.length !== (action === "compare" ? 2 : 1))
    throw new Error("Check arguments with --help.");
  if (action === "timing") return json(timing(await read2(files[0])));
  if (action === "inspect") return json(analyze(await read2(files[0])));
  if (action === "compare") {
    const result2 = compare(await read2(files[0]), await read2(files[1]), o.normalize);
    json(result2);
    if (result2.maxPoseError > (num("max-error") ?? Infinity) || Math.abs(result2.durationDeltaMs) > (num("max-delay") ?? Infinity))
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
      zoom: o.zoom
    });
  } else input = await read2(files[0]);
  if (o["trim-idle"] && (o.from || o.to)) throw new Error("Use either explicit bounds or --trim-idle.");
  const [from, to] = o["trim-idle"] ? activeRange(input) : [num("from"), num("to")];
  const clip2 = edit(input, {
    from,
    to,
    duration: num("duration"),
    distance: num("distance"),
    smooth: num("smooth"),
    anchor: o.anchor ?? (o["trim-idle"] || o.from || o.to || o.reverse ? "start" : "origin"),
    channels: o.channels?.split(","),
    reverse: o.reverse,
    flipX: o["flip-x"],
    flipY: o["flip-y"]
  });
  const format = o.format ?? (video ? "json" : "css");
  const result = simplify(clip2, num("tolerance") ?? (format === "json" ? 0 : 0.75));
  console.log(render(result, format, o.lang ?? "en"));
}
main().catch((err) => {
  console.error(
    "TweenDrop:",
    err.code === "ENOENT" && err.syscall?.startsWith("spawn") ? "Install ffmpeg and ffprobe for video tracking." : err.message
  );
  process.exitCode = 1;
});
