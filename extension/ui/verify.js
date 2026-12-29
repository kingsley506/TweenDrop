import { duration, sample, round } from "../lib/clip.js";
import { render } from "../lib/export.js";

/**
 * Exercise the actual browser CSS interpolation, not our own interpolator.
 * A closed shadow tree prevents keyframe-name collisions with the editor.
 * Only trusted generated numeric styles are installed.
 */
export function verifyCSS(reference, compiled) {
  const host = document.createElement("div");
  host.style.cssText =
    "position:fixed;inset:0 auto auto 0;width:1px;height:1px;visibility:hidden;pointer-events:none;overflow:hidden;contain:strict";
  const root = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style"),
    probe = document.createElement("div");
  style.textContent = render(compiled, "css");
  probe.className = "tweendrop";
  root.append(style, probe);
  document.body.append(host);
  try {
    const animation = probe.getAnimations()[0];
    if (!animation) throw new Error("CSS animation unavailable. Check reduced motion settings.");
    animation.pause();
    const poses = reference.frames,
      rows = [];
    const times = poses.flatMap((f, i) => (i ? [round((poses[i - 1].t + f.t) / 2), f.t] : [0]));
    const unique = [...new Set(times)];
    const expected = new DOMMatrix();
    for (const t of unique) {
      const f = sample(reference, t);
      animation.currentTime = t;
      const computed = getComputedStyle(probe);
      if (computed.transform === "none") throw new Error("The CSS animation did not apply.");
      const m = new DOMMatrixReadOnly(computed.transform);
      expected.setMatrixValue(`rotate(${f.r}deg) scale(${f.sx}, ${f.sy})`);
      const position = Math.hypot(m.e - f.x, m.f - f.y);
      const basis =
        Math.max(
          Math.hypot(m.a - expected.a, m.b - expected.b),
          Math.hypot(m.c - expected.c, m.d - expected.d),
        ) * 50;
      const opacity = 100 * Math.abs(Number(computed.opacity) - f.o);
      rows.push({
        t,
        position,
        basis,
        opacity,
        dx: m.e - f.x,
        dy: m.f - f.y,
        peak: Math.max(position, basis, opacity),
      });
    }
    const worst = rows.reduce((a, b) => (a.peak >= b.peak ? a : b));
    const max = (key) => round(Math.max(...rows.map((r) => r[key])), 4);
    return {
      summary: {
        method: "CSSAnimation.currentTime / computed DOMMatrix",
        durationMs: duration(reference),
        inputSamples: poses.length,
        exportedKeys: compiled.frames.length,
        probes: rows.length,
        peakPositionPx: max("position"),
        rmsPositionPx: round(
          Math.sqrt(rows.reduce((s, r) => s + r.position * r.position, 0) / rows.length),
          4,
        ),
        peakBasisAt50px: max("basis"),
        peakOpacityPoints: max("opacity"),
        worstPoseAtMs: worst.t,
        dxAtWorstPx: round(worst.dx, 4),
        dyAtWorstPx: round(worst.dy, 4),
      },
      rows,
    };
  } finally {
    host.remove();
  }
}

export function showAudit(canvas, { rows, summary: s }) {
  const { width, height } = canvas.getBoundingClientRect(),
    dpr = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const c = canvas.getContext("2d");
  c.scale(dpr, dpr);
  const left = 12,
    right = width - 12,
    top = 20,
    bottom = height - 24;
  const x = (t) => left + ((right - left) * t) / s.durationMs;
  const scale =
    (bottom - top) / Math.max(0.01, s.peakPositionPx, s.peakBasisAt50px, s.peakOpacityPoints);
  c.lineWidth = 1;
  c.strokeStyle = "#383b40";
  c.beginPath();
  for (let i = 0; i <= 4; i++) {
    c.moveTo(left, top + ((bottom - top) * i) / 4);
    c.lineTo(right, top + ((bottom - top) * i) / 4);
  }
  c.stroke();
  for (const [k, color] of [
    ["basis", "#9eadff"],
    ["opacity", "#7bd6ae"],
    ["position", "#ff784a"],
  ]) {
    c.beginPath();
    c.strokeStyle = color;
    c.lineWidth = 1.6;
    c.lineJoin = "round";
    for (const row of rows) c.lineTo(x(row.t), bottom - row[k] * scale);
    c.stroke();
  }
  c.fillStyle = "#fafafa";
  c.fillRect(x(s.worstPoseAtMs), 8, 1, bottom - 8);
  c.fillStyle = "#b4b5ba";
  c.font = "11px monospace";
  c.fillText("0 ms", left, height - 7);
  c.textAlign = "right";
  c.fillText(s.durationMs + " ms", right, height - 7);
}
