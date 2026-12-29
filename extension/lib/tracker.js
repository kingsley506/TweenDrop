/**
 * Small, deterministic RGB template tracker. Works on ImageData in the browser
 * and raw FFmpeg RGBA frames in Node. No model, canvas, DOM, or native library.
 * Coordinates are pixel edges: the centre of the top-left pixel is (0.5, 0.5).
 */
import { clamp, round } from "./clip.js";

function checkImage({ width: w, height: h, data }) {
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 12 ||
    h < 12 ||
    w * h > 4_000_000 ||
    !data ||
    data.length !== w * h * 4
  )
    throw new Error("Expected a valid RGBA frame.");
}

function read(data, w, h, x, y, out) {
  x = clamp(x - 0.5, 0, w - 1.001);
  y = clamp(y - 0.5, 0, h - 1.001);
  const u = Math.floor(x),
    v = Math.floor(y),
    j = (v * w + u) * 4,
    k = j + w * 4;
  const a = x - u,
    b = y - v;
  for (let c = 0; c < 3; c++)
    out[c] =
      (1 - b) * ((1 - a) * data[j + c] + a * data[j + 4 + c]) +
      b * ((1 - a) * data[k + c] + a * data[k + 4 + c]);
}

function template(image, box, grid) {
  const { width: w, height: h, data } = image;
  const { x, y, width, height } = box;
  const points = [],
    rgb = [0, 0, 0];
  let mean = [0, 0, 0],
    energy = 0;
  for (let j = 0; j < grid; j++)
    for (let i = 0; i < grid; i++) {
      const dx = ((i + 0.5) / grid - 0.5) * width,
        dy = ((j + 0.5) / grid - 0.5) * height;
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

export function fitFrame(width, height, limit = 900) {
  const factor = Math.min(1, limit / Math.max(width, height));
  return { width: Math.round(width * factor), height: Math.round(height * factor) };
}
export function mapBox(box, src, dst) {
  const a = dst.width / src.width,
    b = dst.height / src.height;
  return { x: box.x * a, y: box.y * b, width: box.width * a, height: box.height * b };
}

export function createTracker(image, box, { zoom = false } = {}) {
  checkImage(image);
  const { width: w, height: h } = image;
  const { x, y, width: bw, height: bh } = box;
  if (
    ![x, y, bw, bh].every(Number.isFinite) ||
    Math.min(bw, bh) < 8 ||
    x < 0 ||
    y < 0 ||
    x + bw > w + 0.001 ||
    y + bh > h + 0.001
  )
    throw new Error("Draw a box at least 8 pixels wide and high inside the frame.");
  // Denser sampling keeps scale estimates stable on small, flat-edged icons.
  const rough = template(image, box, 8),
    fine = template(image, box, zoom ? 37 : 17);
  if (fine.contrast < 5) throw new Error("The box is too uniform. Include a distinct edge or icon.");
  const start = { x: x + bw / 2, y: y + bh / 2, scale: 1, q: 1 };
  let pos = { ...start },
    vx = 0,
    vy = 0,
    misses = 0;
  const pixel = [0, 0, 0],
    size = Math.min(bw, bh);
  const norm = clamp(fine.contrast * 0.85, 14, 72);
  let data = image.data;

  // Coarse search skips interpolation. Fine passes use the same bilinear
  // sampling as the original template to avoid integer-pixel stair steps.
  function loss(cx, cy, s, t, quick, ceiling) {
    const p = t.points;
    let cost = 0;
    const stop = ceiling * t.n * 3;
    for (let i = 0; i < p.length; i += 5) {
      const px = cx + p[i] * s,
        py = cy + p[i + 1] * s;
      if (px < 0 || py < 0 || px >= w || py >= h) cost += 300;
      else if (quick) {
        const k = (Math.floor(py) * w + Math.floor(px)) * 4;
        cost +=
          Math.abs(data[k] - p[i + 2]) +
          Math.abs(data[k + 1] - p[i + 3]) +
          Math.abs(data[k + 2] - p[i + 4]);
      } else {
        read(data, w, h, px, py, pixel);
        cost +=
          Math.abs(pixel[0] - p[i + 2]) + Math.abs(pixel[1] - p[i + 3]) + Math.abs(pixel[2] - p[i + 4]);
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
    const px = pos.x + vx,
      py = pos.y + vy;
    const step = clamp(Math.round((size * pos.scale) / 8), 2, 7);
    const radius = clamp(Math.round(Math.max(w, h) * 0.085 + Math.hypot(vx, vy) * 0.4), 24, 140);
    const candidates = [];
    let best = { cost: Infinity };
    function propose(x, y, s, grid = rough, coarse = true) {
      if (x < 0 || y < 0 || x > w || y > h || s < 0.25 || s > 4) return;
      const bias =
        Math.min(1.6, Math.hypot(x - px, y - py) * 0.018) + Math.abs(Math.log(s / pos.scale)) * 3;
      const cap = coarse ? (candidates[7]?.cost ?? Infinity) : best.cost;
      const error = loss(x, y, s, grid, coarse, cap - bias);
      const cost = error + bias;
      if (cost >= cap) return;
      const c = { x, y, scale: s, error, cost };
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
      for (let y = Math.max(0, top); y <= Math.min(h, bottom); y += stride)
        for (let x = Math.max(0, left); x <= Math.min(w, right); x += stride) propose(x, y, pos.scale);
    }
    function refine(stride) {
      propose(pos.x, pos.y, pos.scale, fine, false);
      propose(px, py, pos.scale, fine, false);
      for (const c of candidates) {
        for (let y = -stride; y <= stride; y += Math.max(1, stride / 2))
          for (let x = -stride; x <= stride; x += Math.max(1, stride / 2))
            propose(c.x + x, c.y + y, c.scale, fine, false);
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
    // A local miss may be a fast jump, a dropped frame or occlusion.
    if (best.error > norm * 0.43 || misses) {
      const globalStep = Math.max(step, Math.ceil(Math.sqrt((w * h) / 35000)));
      scan(0, 0, w, h, globalStep);
      refine(globalStep);
    }
    if (zoom) {
      for (const delta of [0.05, 0.015, 0.005]) {
        const a = best,
          gap = Math.max(0.18, delta * size * pos.scale * 0.32);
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

export function poseAt(t, point, start, original, scaled) {
  return {
    t,
    x: ((point.x - start.x) * original.width) / scaled.width,
    y: ((point.y - start.y) * original.height) / scaled.height,
    sx: point.scale,
    sy: point.scale,
    q: point.q,
  };
}
