/**
 * Reduce a multi-channel pose sequence to one reusable timing curve.
 * The curve describes progress, not the original geometry. Keep overshoot.
 */
import { clamp, duration, last, round } from "./clip.js";

export function progressCurve(clip) {
  const v = clip.frames,
    a = v[0],
    b = last(v);
  const dx = b.x - a.x,
    dy = b.y - a.y,
    net = Math.hypot(dx, dy);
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
    const fields = [
      ["sx", 50],
      ["sy", 50],
      ["r", Math.PI / 3.6],
      ["o", 100],
    ];
    let score = 0;
    for (const [key, factor] of fields) {
      const delta = Math.abs(b[key] - a[key]) * factor;
      if (delta > score) {
        axis = key;
        score = delta;
      }
    }
    if (score > 0.001) values = v.map((f) => (f[axis] - a[axis]) / (b[axis] - a[axis]));
    else {
      // For a pulse whose first and last values match, use travelled pose distance.
      let sum = 0;
      values = v.map((f, i) => {
        if (i) sum += Math.hypot(...fields.map(([k, m]) => (f[k] - v[i - 1][k]) * m));
        return sum;
      });
      if (sum < 0.0001) return null;
      axis = "pose distance";
      values = values.map((x) => x / sum);
    }
  }
  return { axis, points: v.map((f, i) => [f.t / duration(clip), values[i]]) };
}

const cubic = (t, a, b) => 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
function parameter(x, a, b) {
  let l = 0,
    h = 1;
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
    const [t, y] = points[k],
      [u, z] = points[k + 1];
    return [x, y + ((z - y) * (x - t)) / (u - t)];
  });
}
function score(data, fn) {
  let error = 0,
    max = 0;
  for (const [x, y] of data) {
    const delta = fn(x) - y;
    error += delta * delta;
    max = Math.max(max, Math.abs(delta));
  }
  return { rms: Math.sqrt(error / data.length), max };
}

// For fixed Bezier x handles, y is linear in the two unknown y handles.
// Solve the 2x2 normal equations; only two parameters need a bounded search.
function fitBezier(data) {
  let best = { rms: Infinity };
  function test(x1, x2) {
    const terms = [];
    let aa = 0,
      ab = 0,
      bb = 0,
      ac = 0,
      bc = 0;
    for (const [x, y] of data) {
      const t = parameter(x, x1, x2);
      const a = 3 * t * (1 - t) ** 2,
        b = 3 * t * t * (1 - t),
        c = y - t * t * t;
      aa += a * a;
      ab += a * b;
      bb += b * b;
      ac += a * c;
      bc += b * c;
      terms.push([a, b, c]);
    }
    const denom = aa * bb - ab * ab;
    if (denom < 1e-10) return;
    const y1 = (ac * bb - bc * ab) / denom,
      y2 = (aa * bc - ab * ac) / denom;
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

const stepResponse = (t, decay, frequency) =>
  1 - Math.exp(-decay * t) * (Math.cos(frequency * t) + (decay / frequency) * Math.sin(frequency * t));
function fitSpring(data, points, seconds) {
  if (points.length < 8 || Math.max(...data.map((p) => p[1])) < 1.01) return null;
  let best = { rms: Infinity };
  function test(a, b) {
    if (a <= 0 || b <= 0) return;
    const { rms } = score(data, (x) => stepResponse(x, a, b));
    if (rms < best.rms) best = { rms, a, b };
  }
  for (let a = 0.5; a <= 20; a += 0.5) for (let b = 1; b <= 46; b++) test(a, b);
  for (let step = 0.25; step >= 0.002; step /= 2) {
    const { a, b } = best;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) test(a + i * step, b + j * step);
  }
  const { a, b } = best;
  const { max } = score([...data, ...points], (x) => stepResponse(x, a, b));
  if (max > 0.04 || best.rms > 0.02) return null;
  return {
    mass: 1,
    stiffness: round((a * a + b * b) / (seconds * seconds), 2),
    damping: round((2 * a) / seconds, 2),
    maxProgressError: round(max, 5),
  };
}

export function timing(clip) {
  const curve = progressCurve(clip);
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
    spring: fitSpring(data, points, duration(clip) / 1000),
  };
}

export function easingCSS(clip) {
  const result = timing(clip);
  if (!result) return "/* Static clip: no easing to extract. */";
  const { axis, linear, bezier, maxProgressError, spring } = result;
  const message = `/* Timing only · ${axis}\n   Best fitted ${bezier}\n   Peak sampled progress error: ${round(100 * maxProgressError, 2)} percentage points${spring ? `\n   Spring estimate: mass 1, stiffness ${spring.stiffness}, damping ${spring.damping}` : ""} */`;
  return `${message}
:root {
  --td-time: ${duration(clip)}ms;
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
