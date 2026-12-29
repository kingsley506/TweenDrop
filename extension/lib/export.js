import { analyze, duration, parseClip, round } from "./clip.js";

import { motionLink } from "./link.js";
import { easingCSS } from "./easing.js";
export const FORMATS = ["css", "ease", "waapi", "react", "gsap", "json", "prompt", "html", "link"];
export const transform = (f) =>
  `translate(${f.x}px, ${f.y}px) rotate(${f.r}deg) scale(${f.sx}, ${f.sy})`;
const offset = (c, f) => round(f.t / duration(c), 9);
const needsOpacity = (c) => c.frames.some((f) => f.o !== 1);

export function webFrames(clip) {
  const opacity = needsOpacity(clip);
  return clip.frames.map((f) => ({
    offset: offset(clip, f),
    transform: transform(f),
    ...(opacity ? { opacity: f.o } : {}),
  }));
}

function css(c) {
  const opacity = needsOpacity(c);
  const stops = c.frames.map(
    (f) =>
      `  ${round((f.t * 100) / duration(c), 7)}% { transform: ${transform(f)};${opacity ? ` opacity: ${f.o};` : ""} }`,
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
  const frames = webFrames(c),
    first = frames[0];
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
  duration: ${round(duration(c) / 1000, 6)},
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
  const props = (f) =>
    JSON.stringify({
      x: f.x,
      y: f.y,
      rotation: f.r,
      scaleX: f.sx,
      scaleY: f.sy,
      ...(needsOpacity(c) ? { opacity: f.o } : {}),
    });
  return `import { gsap } from "gsap";

export function playTweenDrop(element) {
  const media = gsap.matchMedia();
  media.add("(prefers-reduced-motion: no-preference)", () => {
    const tl = gsap.timeline({ defaults: { ease: "none" } });
    tl.set(element, ${props(c.frames[0])});
${c.frames
  .slice(1)
  .map(
    (f, i) =>
      `    tl.to(element, { ...${props(f)}, duration: ${round((f.t - c.frames[i].t) / 1000, 6)} });`,
  )
  .join("\n")}
  });
  return () => media.revert();
}`;
}

function prompt(c, lang) {
  const { durationMs, deltaPx, lowConfidenceFrames } = analyze(c);
  const details = JSON.stringify(c.frames.map((f) => [f.t, f.x, f.y, f.sx, f.sy, f.r, f.o]));
  const q = lowConfidenceFrames;
  const head =
    lang === "zh"
      ? `请把测得的动效应用到我指定的组件，保留现有视觉、内容、交互和无障碍行为。只改动动效相关代码。
时长 ${durationMs} ms，净位移 (${deltaPx.join(", ")}) px。将下列数据作为运动参数。每行依次为 [毫秒, X像素, Y像素, 横向缩放, 纵向缩放, 旋转角度, 不透明度]。
使用独立包裹层，变换原点为中心。变换顺序为 translate(x, y) rotate(r) scale(sx, sy)。坐标为 CSS 像素，向下为正。各帧间严格按时间线性插值，保留停顿和回弹，不要二次缓动。默认只播放一次。用户偏好减少动态效果时直接展示静态内容。清理旧动画，避免布局偏移。
验证时暂停动画并逐点检查实际变换，报告最大偏差和发生时间。${q ? `有 ${q} 个低置信度采样点，请核实遮挡。` : ""}`
      : `Apply this measured motion to the component I specify. Keep its appearance, content, semantics and interaction intact. Limit the change to motion.
Duration ${durationMs} ms. Net travel (${deltaPx.join(", ")}) CSS px. Each row is [time_ms, x_px, y_px, scaleX, scaleY, rotation_deg, opacity].
Use a fresh centered wrapper with translate(x, y) rotate(r) scale(sx, sy), positive Y down. Interpolate linearly at the exact timestamps, preserving pauses and overshoot. Do not add a second easing curve. Run once, clean up on unmount, avoid layout shifts and show static content for prefers-reduced-motion.
Verify by pausing the animation at the supplied times and checking its computed poses. Report the largest error and when it occurs.${q ? ` Check the ${q} low-confidence sample(s) for occlusion.` : ""}`;
  return head + "\n\n" + details;
}

function html(c) {
  const {
    ranges: { x, y, sx, sy },
  } = analyze(c);
  const pad = 80 * Math.max(sx[1], sy[1], 1);
  const width = x[1] - x[0] + pad * 2,
    height = y[1] - y[0] + pad * 2;
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>TweenDrop · ${duration(c)} ms</title>
<style>
  * { box-sizing: border-box }
  body { margin: 0; background: #f3f2ec; font: 16px system-ui; display: grid; place-content: center; min-height: 100vh; overflow: hidden }
  #stage { width: ${width}px; height: ${height}px; position: relative }
  .tweendrop { position: absolute; left: ${pad - x[0] - 34}px; top: ${pad - y[0] - 34}px; width: 68px; height: 68px; border-radius: 20px; background: #ff532c; color: white; display: grid; place-content: center; font-size: 36px; font-weight: 700 }
  button { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); color: white; background: #17181a; border: 0; padding: 12px 24px; border-radius: 100px; cursor: pointer }
${css(c)}
</style>
<div id="stage"><div class="tweendrop">↗</div></div>
<button type="button">Replay · ${duration(c)} ms</button>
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

export function render(input, format = "css", lang = "en") {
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
