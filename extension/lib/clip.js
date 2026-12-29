/**
 * A motion clip is a list of timed poses. No HTML, instructions, URLs, selectors or pixels.
 * All public ingestion points reconstruct the record from a numeric allowlist.
 */
export const VERSION = "tweendrop/1";
export const CHANNELS = ["x", "y", "sx", "sy", "r", "o"];
export const LIMITS = { frames: 2000, duration: 30000, bytes: 1_000_000 };
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const round = (value, digits = 3) => Number(value.toFixed(digits)) || 0;
export const last = (items) => items[items.length - 1];
export const duration = (clip) => last(clip.frames).t;

function number(n, key, min, max) {
  if (!Number.isFinite(n) || n < min || n > max)
    throw new RangeError(`Invalid ${key}. Expected a number from ${min} to ${max}.`);
  return n;
}

export function makeClip(frames, source = "custom") {
  if (!Array.isArray(frames) || frames.length < 2 || frames.length > LIMITS.frames)
    throw new Error(`Expected 2–${LIMITS.frames} frames.`);
  const safe = ["element", "video", "draw", "preset", "custom"].includes(source) ? source : "custom";
  let previous = -1;
  const clean = Array.from(frames, (f, i) => {
    if (!f || typeof f !== "object") throw new Error("Expected a pose object.");
    const t = round(number(f.t, "time", 0, LIMITS.duration), 3);
    if ((i === 0 && t !== 0) || t <= previous)
      throw new Error("Time must begin at 0 ms and increase strictly.");
    previous = t;
    const pose = {
      t,
      x: round(number(f.x, "x", -100000, 100000)),
      y: round(number(f.y, "y", -100000, 100000)),
      sx: round(number(f.sx === undefined ? 1 : f.sx, "scale X", 0, 100), 5),
      sy: round(number(f.sy === undefined ? 1 : f.sy, "scale Y", 0, 100), 5),
      r: round(number(f.r === undefined ? 0 : f.r, "rotation", -100000, 100000)),
      o: round(number(f.o === undefined ? 1 : f.o, "opacity", 0, 1), 5),
    };
    if (f.q !== undefined) pose.q = round(number(f.q, "match quality", 0, 1));
    return pose;
  });
  if (last(clean).t < 1) throw new Error("The clip must be at least one millisecond long.");
  return { format: VERSION, source: safe, frames: clean };
}

export function parseClip(data) {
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

export function sample(clip, time) {
  const values = clip.frames;
  if (time <= 0) return { ...values[0] };
  if (time >= duration(clip)) return { ...last(values) };
  let lo = 0,
    hi = values.length - 1;
  while (hi - lo > 1) {
    const k = (lo + hi) >> 1;
    if (values[k].t <= time) lo = k;
    else hi = k;
  }
  return between(values[lo], values[hi], time);
}

// A visual error budget for a point about 50 px away from the transform origin.
// Rotation is in degrees. A 1% opacity change costs one unit.
export function poseError(a, b) {
  return Math.max(
    Math.hypot(a.x - b.x, a.y - b.y),
    50 * Math.abs(a.sx - b.sx),
    50 * Math.abs(a.sy - b.sy),
    (Math.abs(a.r - b.r) * Math.PI) / 3.6,
    100 * Math.abs(a.o - b.o),
  );
}

// The time coordinate is fixed. Spatial RDP would throw away pauses and easing.
export function simplify(clip, tolerance = 0.75) {
  number(tolerance, "tolerance", 0, 100);
  if (tolerance === 0 || clip.frames.length <= 2) return clip;
  const v = clip.frames,
    keep = new Set([0, v.length - 1]),
    stack = [[0, v.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    let worst = tolerance,
      split = -1;
    for (let k = i + 1; k < j; k++) {
      const e = poseError(v[k], between(v[i], v[j], v[k].t));
      if (e > worst) {
        worst = e;
        split = k;
      }
    }
    if (split < 0 && v[i].q !== undefined) {
      for (let k = i + 1; k < j; k++) {
        if (v[k].q < 0.55 !== v[k - 1].q < 0.55) {
          split = k;
          break;
        }
      }
    }
    if (split < 0 && j > i + 1 && Math.abs(v[i].r - v[j].r) > 150) split = (i + j) >> 1;
    if (split < 0) continue;
    keep.add(split);
    stack.push([i, split], [split, j]);
  }
  return { ...clip, frames: v.filter((_, i) => keep.has(i)) };
}

export function activeRange(clip, threshold = 0.6) {
  const v = clip.frames;
  let i = 0,
    j = v.length - 1;
  while (i < j && poseError(v[0], v[i + 1]) <= threshold) i++;
  while (j > i && poseError(last(v), v[j - 1]) <= threshold) j--;
  return v[j].t - v[i].t >= 1 ? [v[i].t, v[j].t] : [0, duration(clip)];
}

// A symmetric time-domain filter. Preserve both endpoints, including exact rest poses.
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
    CHANNELS.forEach((k, n) => (out[k] = acc[n] / total));
    return out;
  });
}

/**
 * Edits always start from the original samples. A resting anchor changes the
 * position origin only. Scale, rotation and opacity are absolute 2D channels.
 */
export function edit(clip, options = {}) {
  const {
    from = 0,
    to = duration(clip),
    distance = 1,
    flipX = false,
    flipY = false,
    reverse = false,
    anchor = "start",
    smooth = 0,
    channels = CHANNELS,
    duration: ms = to - from,
  } = options;
  number(from, "in point", 0, duration(clip));
  number(to, "out point", from + 1, duration(clip));
  number(distance, "distance", 0, 20);
  number(ms, "duration", 1, LIMITS.duration);
  number(smooth, "smoothing", 0, 250);
  if (!["start", "end", "origin"].includes(anchor)) throw new Error("Unknown anchor.");
  if (!Array.isArray(channels) || channels.some((k) => !CHANNELS.includes(k)))
    throw new Error("Invalid channels.");
  const middle = clip.frames.filter((f) => f.t > from && f.t < to);
  const selected = denoise([sample(clip, from), ...middle, sample(clip, to)], smooth);
  if (reverse) selected.reverse();
  const origin = anchor === "origin" ? { x: 0, y: 0 } : anchor === "end" ? last(selected) : selected[0];
  const out = [];
  for (const [i, f] of selected.entries()) {
    const t = round(
      i === selected.length - 1 ? ms : (ms * (reverse ? to - f.t : f.t - from)) / (to - from),
    );
    const pose = {
      ...f,
      t,
      x: channels.includes("x") ? (f.x - origin.x) * distance * (flipX ? -1 : 1) : 0,
      y: channels.includes("y") ? (f.y - origin.y) * distance * (flipY ? -1 : 1) : 0,
      sx: channels.includes("sx") ? f.sx : 1,
      sy: channels.includes("sy") ? f.sy : 1,
      r: channels.includes("r") ? f.r : 0,
      o: channels.includes("o") ? f.o : 1,
    };
    if (out.length && last(out).t === t) {
      if (t > 0) out[out.length - 1] = pose;
    } else out.push(pose);
  }
  return makeClip(out, clip.source);
}

export function analyze(clip) {
  const v = clip.frames;
  const ranges = Object.fromEntries(
    CHANNELS.map((k) => {
      const a = v.map((f) => f[k]);
      return [k, [Math.min(...a), Math.max(...a)]];
    }),
  );
  let path = 0,
    peak = 0,
    suspect = 0;
  for (const [i, f] of v.entries()) {
    if (f.q < 0.55) suspect++;
    if (!i) continue;
    const prev = v[i - 1],
      d = Math.hypot(f.x - prev.x, f.y - prev.y);
    path += d;
    peak = Math.max(peak, (d * 1000) / (f.t - prev.t));
  }
  return {
    durationMs: duration(clip),
    frames: v.length,
    source: clip.source,
    activeMs: activeRange(clip),
    ranges,
    pathPx: round(path, 2),
    peakPxPerSecond: round(peak, 2),
    deltaPx: [round(last(v).x - v[0].x), round(last(v).y - v[0].y)],
    lowConfidenceFrames: suspect,
  };
}

/**
 * Compare continuous piecewise-linear signals exactly at the union of knots.
 * Squared position error is integrated analytically over each interval.
 */
export function compare(a, b, normalizeTime = false) {
  const A = duration(a),
    B = duration(b),
    end = normalizeTime ? A : Math.max(A, B);
  const factor = normalizeTime ? A / B : 1;
  const knots = [...new Set([...a.frames.map((f) => f.t), ...b.frames.map((f) => f.t * factor)])].sort(
    (x, y) => x - y,
  );
  let max = 0,
    weighted = 0,
    worst = 0,
    sum = 0,
    prev;
  for (const t of knots) {
    const f = sample(a, t),
      g = sample(b, t / factor);
    const dx = f.x - g.x,
      dy = f.y - g.y;
    max = Math.max(max, Math.hypot(dx, dy));
    const error = poseError(f, g);
    if (error > weighted) {
      weighted = error;
      worst = t;
    }
    if (prev) {
      const { x, y, time } = prev;
      sum += ((t - time) * (dx * dx + dx * x + x * x + dy * dy + dy * y + y * y)) / 3;
    }
    prev = { x: dx, y: dy, time: t };
  }
  return {
    mode: normalizeTime ? "normalized" : "realtime",
    durationDeltaMs: round(B - A),
    maxPositionPx: round(max, 5),
    rmsPositionPx: round(Math.sqrt(sum / end), 5),
    maxPoseError: round(weighted, 5),
    worstAtMs: round(worst),
  };
}
