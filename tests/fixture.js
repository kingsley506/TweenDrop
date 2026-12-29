// Known positions at 30 fps, independent of the tracking code.
export const FRAME = { width: 800, height: 450 };
export const BOX = { x: 68, y: 295, width: 78, height: 78 };
export const FPS = 30,
  COUNT = 61;

export function center(i) {
  const u = i / (COUNT - 1);
  const t = u * u * (3 - 2 * u);
  return {
    x: 107 + 584 * t,
    y: 334 - 162 * Math.sin(Math.PI * t) - 138 * t + 28 * Math.sin(4 * Math.PI * t),
  };
}

export function paint(ctx, point, i) {
  const c = ctx;
  const roundRect = (x, y, w, h, r, fill) => {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fillStyle = fill;
    c.fill();
  };
  function ring(x, y, r, color, width = 1) {
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  c.fillStyle = "#eaeae3";
  c.fillRect(0, 0, 800, 450);
  c.fillStyle = "#c8c8c0";
  for (let x = 20; x < 800; x += 20) for (let y = 20; y < 450; y += 20) c.fillRect(x, y, 1.2, 1.2);
  roundRect(30, 28, 107, 26, 13, "#252622");
  c.fillStyle = "#fafaf7";
  c.font = "bold 12px monospace";
  c.fillText("TAKE   /   01", 43, 45);
  c.font = "bold 13px monospace";
  c.fillStyle = "#565651";
  c.fillText("TD   /   30 FPS", 642, 45);
  for (const [x, y, label] of [
    [107, 334, "01"],
    [691, 196, "02"],
  ]) {
    ring(x, y, 53, "#abaca4", 1.3);
    ring(x, y, 60, "#c0c1b9");
    c.fillStyle = "#676963";
    c.fillText(label, x - 8, y + 83);
  }
  // A moving distractor below the path.
  roundRect(245, 405, 310, 4, 2, "#d7d7cf");
  roundRect(245, 405, Math.max(4, (i / 60) * 310), 4, 2, "#343631");
  c.save();
  c.translate(point.x, point.y);
  c.shadowOffsetY = 6;
  c.shadowColor = "#55240036";
  c.shadowBlur = 11;
  const grad = c.createLinearGradient(0, -34, 0, 34);
  grad.addColorStop(0, "#ff812e");
  grad.addColorStop(0.98, "#f24419");
  roundRect(-34, -34, 68, 68, 20, grad);
  c.shadowColor = "transparent";
  c.fillStyle = "white";
  c.beginPath();
  for (let k = 0; k < 16; k++) {
    const r = k % 2 ? 10 : k % 4 ? 17 : 23;
    const a = (k * Math.PI) / 8;
    c.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  c.closePath();
  c.fill();
  c.restore();
}
