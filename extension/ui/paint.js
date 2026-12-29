import { clamp, duration, sample, last, round } from "../lib/clip.js";

export const COLORS = {
  x: "#ff8254",
  y: "#8dafff",
  sx: "#86d8ac",
  sy: "#7db59d",
  r: "#ddb1ff",
  o: "#efd57b",
};
export const GUTTER = 17;
const TAU = Math.PI * 2;
const mono = 'ui-monospace,"SFMono-Regular",Consolas,monospace';

export function surface(canvas) {
  const { width: w, height: h } = canvas.getBoundingClientRect();
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

function poly(c, points, fill) {
  c.fillStyle = fill;
  c.beginPath();
  for (const [x, y] of points) c.lineTo(x, y);
  c.closePath();
  c.fill();
}
function circle(c, x, y, r, color) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}
function linear(c, x, y, a, b, ...stops) {
  const g = c.createLinearGradient(x, y, a, b);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  return g;
}

function plane(c) {
  // Four folded surfaces share a single vanishing point.
  const tip = [79, -9],
    tail = [-41, 4];
  poly(c, [[-70, -51], tip, tail], linear(c, -50, -42, 28, 12, "#ff9b4a", "#ff692a", "#ff4e16"));
  poly(c, [tail, tip, [-43, 42]], linear(c, -35, 7, 17, 15, "#d93509", "#a71a00", "#ff4a18"));
  poly(c, [[-43, 42], tip, [-30, 15]], "#ff7d36");
  poly(c, [[-30, 15], tip, [-49, 63]], linear(c, -35, 11, -12, 52, "#ff672a", "#ff4a0e", "#ec370b"));
  poly(c, [tail, [-70, -51], [-68, -49]], "#ffb262");
  poly(c, [tip, [-30, 15], [-30, 16.5]], "#ffaf76");
}
function tile(c) {
  c.fillStyle = linear(c, 0, -44, 0, 43, "#ff8a3b", "#fa481c");
  c.beginPath();
  c.roundRect(-44, -44, 88, 88, 25);
  c.fill();
  c.beginPath();
  for (let k = 0; k < 16; k++) {
    const r = k % 2 ? 12 : k % 4 ? 22 : 30;
    c.lineTo(Math.cos((k * Math.PI) / 8) * r, Math.sin((k * Math.PI) / 8) * r);
  }
  c.closePath();
  c.fillStyle = "#fff";
  c.fill();
}
function ball(c) {
  const grad = c.createRadialGradient(-17, -22, 3, 0, 0, 43);
  grad.addColorStop(0, "#ffb577");
  grad.addColorStop(0.38, "#ff7b32");
  grad.addColorStop(0.85, "#ef4214");
  grad.addColorStop(1, "#bb2b08");
  circle(c, 0, 0, 42, grad);
  c.lineWidth = 2.5;
  c.strokeStyle = "#912b0a99";
  c.beginPath();
  c.moveTo(-41, -8);
  c.bezierCurveTo(-10, 6, -6, 39, 5, 41);
  c.stroke();
  c.beginPath();
  c.moveTo(-6, -41);
  c.bezierCurveTo(8, -17, 18, -7, 41, 3);
  c.stroke();
}
function button(c) {
  c.fillStyle = "#fefefe";
  c.beginPath();
  c.roundRect(-79, -33, 158, 66, 33);
  c.fill();
  c.strokeStyle = "#25262440";
  c.lineWidth = 1.25;
  c.stroke();
  c.fillStyle = "#17181a";
  c.font = "650 25px system-ui";
  c.textBaseline = "middle";
  c.textAlign = "center";
  c.fillText("Send", -21, 0);
  poly(
    c,
    [
      [23, -3],
      [51, -14],
      [39, 15],
      [35, 1],
    ],
    "#ff5e25",
  );
  poly(
    c,
    [
      [35, 1],
      [51, -14],
      [33, 0],
    ],
    "#c6330d",
  );
}
function shape(c, type, art) {
  if (type === "plane") plane(c);
  if (type === "tile") tile(c);
  if (type === "ball") ball(c);
  if (type === "button") button(c);
  if (type === "custom" && art) {
    const size = 140 / Math.max(art.width, art.height);
    c.drawImage(
      art,
      (-art.width * size) / 2,
      (-art.height * size) / 2,
      art.width * size,
      art.height * size,
    );
  }
}

function extents(v, key) {
  let min = Infinity,
    max = -Infinity;
  for (const f of v) {
    min = Math.min(min, f[key]);
    max = Math.max(max, f[key]);
  }
  return [min, max];
}
export function showStage(
  canvas,
  clip,
  ms,
  { type, art, trail, ghost, sketch, playing, actual, distance = 1 },
) {
  const { ctx: c, w, h } = surface(canvas);
  if (w < 1 || h < 1) return;
  if (sketch?.length) {
    c.lineCap = "round";
    c.strokeStyle = "#ff5829";
    c.lineWidth = 3;
    c.beginPath();
    for (const f of sketch) c.lineTo(f.x, f.y);
    c.stroke();
    circle(c, last(sketch).x, last(sketch).y, 6, "#ff5829");
    return;
  }
  const v = clip.frames,
    [minX, maxX] = extents(v, "x"),
    [minY, maxY] = extents(v, "y");
  const maxScale = Math.max(...v.map((f) => Math.max(f.sx, f.sy)), 1);
  const radius = { plane: 87, button: 87, ball: 48, tile: 59, custom: 99 }[type];
  const left = 20,
    top = 57,
    bottom = 31;
  const usableW = w - left * 2,
    usableH = h - top - bottom;
  const size = Math.max(0.16, Math.min(1.23, w / 785, h / 415, usableH / (2 * radius))) / maxScale;
  const pad = radius * size * maxScale * 0.8;
  // Keep the camera steady as travel is reduced. Fit the full path if it grows.
  const scale = actual
    ? 1
    : Math.max(
        0.00001,
        Math.min(1, distance) *
          Math.min(
            (usableW - 2 * pad) / Math.max(1, maxX - minX),
            (usableH - 2 * pad) / Math.max(1, maxY - minY),
          ),
      );
  const xOf = (f) => w / 2 + (f.x - (minX + maxX) / 2) * scale;
  const yOf = (f) => top + usableH / 2 + (f.y - (minY + maxY) / 2) * scale;
  const at = sample(clip, ms);
  if (trail) {
    c.lineCap = "round";
    c.lineWidth = w < 550 ? 1.25 : 1.65;
    c.setLineDash(w < 550 ? [3, 5] : [5, 7]);
    c.strokeStyle = "#343632ac";
    c.beginPath();
    for (const f of v) c.lineTo(xOf(f), yOf(f));
    c.stroke();
    c.setLineDash([]);
    for (const f of [v[0], last(v)]) {
      const x = xOf(f),
        y = yOf(f);
      circle(c, x, y, 6.5, "#34352f");
      circle(c, x, y, 4.8, "#efefe8");
      circle(c, x, y, 2.5, "#34352f");
    }
    // Show the reference origin if it lives outside the start and end positions.
    if (Math.hypot(v[0].x, v[0].y) > 1 && Math.hypot(last(v).x, last(v).y) > 1) {
      const x = xOf({ x: 0 }),
        y = yOf({ y: 0 });
      c.fillStyle = "#666860";
      c.fillRect(x - 5, y, 11, 1);
      c.fillRect(x, y - 5, 1, 11);
    }
    for (const f of v) if (f.q < 0.55) circle(c, xOf(f), yOf(f), 3.4, "#d4451d");
  }
  function stamp(f, alpha) {
    c.save();
    c.translate(xOf(f), yOf(f));
    c.rotate((f.r * Math.PI) / 180);
    c.scale(f.sx * size, f.sy * size);
    c.globalAlpha = f.o * alpha;
    if (alpha === 1 && !playing) {
      c.shadowBlur = 18 * size;
      c.shadowColor = "#5521081a";
      c.shadowOffsetY = 9 * size;
    }
    shape(c, type, art);
    c.restore();
  }
  if (ghost) {
    for (let k = 4; k > 0; k--) {
      const t = ms - k * duration(clip) * 0.036;
      if (t < 0) continue;
      const f = sample(clip, t);
      if (Math.hypot(at.x - f.x, at.y - f.y) * scale > 7) stamp(f, [0, 0.32, 0.2, 0.115, 0.06][k]);
    }
  }
  stamp(at, 1);
  return at;
}

export function showGraph(canvas, clip, settings, ms, plots) {
  const { ctx: c, w, h } = surface(canvas);
  if (w < 2 || h < 2) return;
  const d = duration(clip),
    v = clip.frames;
  const top = 32,
    bottom = h - 14,
    span = w - 2 * GUTTER;
  const x = (t) => GUTTER + (span * t) / d;
  const a = x(settings.from),
    b = x(settings.to);
  const timeline =
    (settings.reverse ? 1 - ms / settings.duration : ms / settings.duration) *
      (settings.to - settings.from) +
    settings.from;
  const position = x(timeline);
  c.font = `10px ${mono}`;
  c.textBaseline = "middle";
  const divisions = clamp(Math.floor(w / 110), 3, 12);
  for (let i = 0; i <= divisions * 5; i++) {
    const X = Math.floor(x((i * d) / (divisions * 5))) + 0.5;
    const major = i % 5 === 0;
    c.fillStyle = major ? "#52555b" : "#393b40";
    c.fillRect(X, 21, 1, major ? 7 : 4);
    if (!major) continue;
    c.fillStyle = "#9b9fa7";
    c.textAlign = i === 0 ? "left" : i === divisions * 5 ? "right" : "center";
    c.fillText(((i * d) / (divisions * 5) / 1000).toFixed(2) + "s", X, 12);
    c.fillStyle = "#34363b";
    c.fillRect(X, 28, 1, h - 28);
  }
  for (let i = 0; i < 3; i++) {
    c.fillStyle = "#33353a";
    c.fillRect(GUTTER, Math.round(top + (i * (bottom - top)) / 2), span, 1);
  }
  c.lineJoin = "round";
  c.lineCap = "round";
  for (const k of plots) {
    const [lo, hi] = extents(v, k);
    c.strokeStyle = COLORS[k];
    c.lineWidth = 1.8;
    c.globalAlpha = hi === lo ? 0.45 : 1;
    c.beginPath();
    for (const f of v)
      c.lineTo(x(f.t), top + (bottom - top) * (hi === lo ? 0.5 : 1 - (f[k] - lo) / (hi - lo)));
    c.stroke();
    c.globalAlpha = 1;
  }
  for (const f of v) if (f.q < 0.55) ((c.fillStyle = "#ff936d"), c.fillRect(x(f.t) - 1, h - 6, 3, 3));
  c.fillStyle = "#0d0e12a6";
  c.fillRect(0, 0, a, h);
  c.fillRect(b, 0, w - b, h);
  for (const [X, dir] of [
    [a, -1],
    [b, 1],
  ]) {
    c.fillStyle = "#90949d";
    c.fillRect(X, 26, dir * 1.5, h - 26);
    c.beginPath();
    c.roundRect(X + (dir < 0 ? -8 : 0), h / 2 + 1, 8, 22, 2);
    c.fill();
    c.fillStyle = "#34363d";
    c.fillRect(X + dir * 4, h / 2 + 7, 1, 10);
  }
  c.fillStyle = "#f7f7f3";
  c.fillRect(position - 0.7, 21, 1.4, h - 21);
  poly(
    c,
    [
      [position - 5, 17],
      [position + 5, 17],
      [position + 5, 23],
      [position, 28],
      [position - 5, 23],
    ],
    "#f7f7f3",
  );
  canvas.setAttribute("aria-valuenow", String(round((timeline / d) * 100)));
}
