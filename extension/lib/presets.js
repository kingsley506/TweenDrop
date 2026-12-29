import { makeClip, clamp } from "./clip.js";

function build(ms, fn) {
  const n = Math.ceil((ms * 60) / 1000);
  return makeClip(
    Array.from({ length: n + 1 }, (_, i) => ({ t: (ms * i) / n, ...fn(i / n) })),
    "preset",
  );
}

function cubic(a, b, c, d, t) {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
}

function flight() {
  // A paper plane banks around a loop. Follow the tangent continuously through 360°.
  const curves = [
    [
      [0, 0],
      [122, -4],
      [195, -156],
      [310, -156],
    ],
    [
      [310, -156],
      [438, -156],
      [282, 75],
      [218, -11],
    ],
    [
      [218, -11],
      [143, -112],
      [447, -63],
      [558, -206],
    ],
  ];
  let lastAngle = 0;
  function point(u) {
    const i = u < 0.36 ? 0 : u < 0.67 ? 1 : 2;
    const t = i === 0 ? u / 0.36 : i === 1 ? (u - 0.36) / 0.31 : (u - 0.67) / 0.33;
    return [0, 1].map((k) => cubic(...curves[i].map((p) => p[k]), t));
  }
  return build(2200, (t) => {
    const u = 0.65 * t + 0.35 * t * t * (3 - 2 * t);
    const [x, y] = point(u);
    const [a, b] = point(u + 0.0001),
      [c, d] = point(u - 0.0001);
    let angle = (Math.atan2(b - d, a - c) * 180) / Math.PI;
    while (angle - lastAngle > 180) angle -= 360;
    while (angle - lastAngle < -180) angle += 360;
    lastAngle = angle;
    const s = 1 - 0.32 * Math.sin(Math.PI * t) ** 4;
    return { x, y, sx: s, sy: s, r: angle };
  });
}
function bounce() {
  const edges = [0, 0.38, 0.68, 0.86, 0.96, 1],
    heights = [220, 94, 32, 9, 2];
  return build(1600, (t) => {
    const i = clamp(edges.findIndex((k) => k >= t) - 1, 0, 4);
    const u = (t - edges[i]) / (edges[i + 1] - edges[i]);
    const y = 220 - heights[i] * (i === 0 ? 1 - u * u : 4 * u * (1 - u));
    const squash = edges
      .slice(1, -1)
      .reduce((s, k, j) => s + (0.23 / (j + 1)) * Math.exp(-(((t - k) / 0.016) ** 2)), 0);
    return { x: 440 * (1 - (1 - t) ** 1.4), y, sx: 1 + squash, sy: 1 - squash, r: 540 * t };
  });
}
function spring() {
  return build(1200, (p) => {
    const t = p * 1.2;
    const amount = 1 - Math.exp(-6 * t) * (Math.cos(14 * t) + (6 / 14) * Math.sin(14 * t));
    const s = 0.8 + 0.2 * amount;
    return { x: 325 * amount, y: 0, sx: s, sy: s, r: 0 };
  });
}
function reveal() {
  return build(780, (t) => {
    const s = 1 - 0.18 * (1 - t) ** 4 + 0.08 * Math.sin(3 * Math.PI * t) * (1 - t) ** 2;
    return {
      x: 0,
      y: -152 * (1 - (1 - t) ** 4),
      sx: s,
      sy: s,
      r: -6 * (1 - t) ** 3,
      o: Math.min(1, t * 2.6),
    };
  });
}
export const PRESETS = { flight, bounce, spring, reveal };
