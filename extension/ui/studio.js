import {
  CHANNELS,
  LIMITS,
  clamp,
  round,
  last,
  makeClip,
  duration,
  parseClip,
  analyze,
  activeRange,
  compare,
  edit,
  simplify,
} from "../lib/clip.js";
import { motionLink, readMotionLink, PREFIX } from "../lib/link.js";
import { PRESETS } from "../lib/presets.js";
import { render } from "../lib/export.js";
import { icon, initIcons } from "./icons.js";
import { createMediaPanel, setupRecording } from "./media.js";
import { verifyCSS, showAudit } from "./verify.js";
import { showStage, showGraph, COLORS, GUTTER } from "./paint.js";

const $ = (id) => document.getElementById(id);
const all = (sel) => [...document.querySelectorAll(sel)];
const pressed = (el, value) => el.setAttribute("aria-pressed", String(value));
const inExtension = location.protocol === "chrome-extension:" && !!globalThis.chrome?.storage?.session;
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const graph = $("graph"),
  stage = $("preview"),
  preset = $("preset");
const sourceNames = {
  element: ["Web element", "网页元素"],
  video: ["Video track", "视频跟踪"],
  draw: ["Freehand", "手绘轨迹"],
  preset: ["Example", "示例"],
  custom: ["Imported clip", "已导入"],
};
const fileNames = {
  ease: "easing.css",
  css: "motion.css",
  waapi: "motion.js",
  react: "TweenDrop.jsx",
  gsap: "motion.gsap.js",
  json: "clip.motion.json",
  html: "motion.html",
  prompt: "motion-brief.md",
};
const names = {
  ease: "Ease",
  css: "CSS",
  react: "React",
  waapi: "JS",
  gsap: "GSAP",
  json: "JSON",
  html: "HTML",
  prompt: "AI brief",
};
const view = { type: "plane", art: null, trail: true, ghost: true, sketch: null, playing: false };
const plots = new Set(["x", "y"]);
let lang = navigator.language.startsWith("zh") ? "zh" : "en";
try {
  lang = localStorage.getItem("td-lang") || lang;
} catch {}
const requestedLanguage = new URLSearchParams(location.search).get("lang");
if (["zh", "en"].includes(requestedLanguage)) lang = requestedLanguage;
const tr = (en, zh) => (lang === "zh" ? zh : en);
let raw,
  output,
  edited,
  opts,
  initial,
  sourceStats,
  code = "",
  time = 0,
  format = "css",
  dialogFormat = "css";
let history = [],
  future = [],
  sketchMode = false,
  loop = true,
  animation = 0,
  lastTick = 0;
let toastTimer,
  drag = null,
  handle = null;
initIcons();
function translate() {
  document.documentElement.lang = tr("en", "zh-CN");
  for (const el of all("[data-zh]")) {
    if (!el.dataset.en) el.dataset.en = el.textContent;
    el.textContent = tr(el.dataset.en, el.dataset.zh);
  }
  for (const el of all("[data-hint]")) {
    el.title = tr(...el.dataset.hint.split("|"));
    el.setAttribute("aria-label", el.title);
  }
  $("language").textContent = tr("中文", "EN");
}
translate();
function toast(v) {
  clearTimeout(toastTimer);
  const el = $("toast"),
    container = document.querySelector("dialog[open]") || document.body;
  container.append(el);
  el.textContent = v;
  el.hidden = false;
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 3000);
}
function showDialog(id) {
  pause();
  if (!$(id).open) $(id).showModal();
}
for (const el of all("[data-close]")) el.onclick = () => el.closest("dialog").close();
for (const d of all("dialog"))
  d.addEventListener("click", (e) => {
    const b = d.getBoundingClientRect();
    if (
      e.target === d &&
      (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
    )
      d.close();
  });
$("help").onclick = $("guide").onclick = () => showDialog("helpDialog");
$("language").onclick = () => {
  lang = tr("zh", "en");
  try {
    localStorage.setItem("td-lang", lang);
  } catch {}
  translate();
  refresh();
};

function load(clip, { name = "custom", shape = "tile", trim = false, shared = false } = {}) {
  pause();
  cancelSketch();
  raw = parseClip(clip);
  sourceStats = analyze(raw);
  preset.value = name;
  const [from, to] = trim ? activeRange(raw) : [0, duration(raw)];
  initial = {
    from,
    to,
    duration: round(to - from),
    distance: 1,
    smooth: 0,
    anchor: trim || name !== "custom" ? "start" : "origin",
    reverse: false,
    flipX: false,
    flipY: false,
    channels: [...CHANNELS],
    // A shared link contains the sender's exported keys. Do not simplify them twice.
    tolerance: shared ? 0 : 0.75,
  };
  opts = structuredClone(initial);
  history = [];
  future = [];
  view.type = shape;
  $("sampleLink").hidden = clip.source !== "preset";
  $("sourceLabel").hidden = clip.source === "preset";
  time =
    opts.duration *
    (name === "flight" ? 0.963 : name === "bounce" ? 0.59 : name === "spring" ? 0.35 : 1);
  refresh();
  if (sourceStats.lowConfidenceFrames)
    toast(
      tr("Some matches are weak. Review the orange markers.", "部分采样点匹配较弱，请检查橙色标记。"),
    );
  else if (Object.values(sourceStats.ranges).every(([lo, hi]) => lo === hi))
    toast(
      tr(
        "No movement detected. Try another layer or interval.",
        "没有检测到运动，请换一个元素或时间段。",
      ),
    );
}
function remember(old) {
  if (JSON.stringify(old) === JSON.stringify(opts)) return;
  history.push(old);
  if (history.length > 50) history.shift();
  future = [];
}
function change(patch, record = true, keepTime = true) {
  pause();
  const old = opts,
    ratio = time / opts.duration;
  const next = { ...opts, ...patch };
  try {
    edit(raw, next);
  } catch (e) {
    toast(e.message);
    refresh();
    return false;
  }
  opts = next;
  if (record) remember(old);
  time = keepTime ? ratio * opts.duration : clamp(time, 0, opts.duration);
  refresh();
  return true;
}
function undo(forward = false) {
  const before = forward ? future : history,
    after = forward ? history : future;
  if (!before.length) return;
  after.push(opts);
  change(before.pop(), false);
}
$("undo").onclick = () => undo();
$("redo").onclick = () => undo(true);
$("reset").onclick = () => change(structuredClone(initial));

function colorCode(container, value) {
  const tokens =
    /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|("(?:[^"\\]|\\.)*")|(@[\w-]+|\b(?:export|const|return|function|import|from|if|true|false|null|let)\b)|(-?\d+(?:\.\d+)?(?:ms|px|deg|%)?)|([a-zA-Z-]+(?=:|\())/g;
  const fragment = document.createDocumentFragment();
  let cursor = 0;
  for (const m of value.matchAll(tokens)) {
    if (m.index > cursor) fragment.append(value.slice(cursor, m.index));
    const span = document.createElement("span");
    span.className = m[1] ? "comment" : m[2] ? "str" : m[3] ? "kw" : m[4] ? "num" : "prop";
    span.textContent = m[0];
    fragment.append(span);
    cursor = m.index + m[0].length;
  }
  fragment.append(value.slice(cursor));
  container.replaceChildren(fragment);
}
function updateCode() {
  for (const el of all("[data-format]")) pressed(el, el.dataset.format === format);
  $("copyLabel").textContent = tr("Copy ", "复制 ") + names[format];
  code = render(output, format, lang);
  const shown =
    format === "ease" ? code : code.replace(/^\/\*[^\n]*\*\/\n/, "").replace(/^\/\/[^\n]*\n/, "");
  colorCode($("code"), shown.length > 4500 ? shown.slice(0, 4500) + "\n…" : shown);
  $("code").scrollTop = 0;
}
function refresh() {
  edited = edit(raw, opts);
  output = simplify(edited, opts.tolerance);
  const stats = analyze(edited),
    error = compare(edited, output);
  view.distance = opts.distance;
  const n = output.frames.length,
    src = tr(...sourceNames[raw.source]);
  preset.querySelector('[value="custom"]').textContent = src;
  $("sourceLabel").textContent = `${src}  /  ${raw.frames.length} ${tr("samples", "采样点")}`;
  $("stats").textContent = tr(
    `${stats.pathPx} px travel  ·  ${n} keys  ·  ${round(error.maxPositionPx, 2)} px max simplification drift`,
    `路径 ${stats.pathPx} px  ·  ${n} 个关键帧  ·  简化最大位置偏差 ${round(error.maxPositionPx, 2)} px`,
  );
  $("keyCount").textContent = `${edited.frames.length} → ${n} ${tr("keys", "帧")}`;
  $("stageNote").textContent = stats.lowConfidenceFrames
    ? tr("Check weak matches", "请检查弱匹配")
    : "";
  $("duration").value = round(opts.duration, 3);
  $("distance").value = round(opts.distance * 100, 1);
  for (const key of ["smooth", "tolerance"]) {
    const el = $(key);
    el.value = opts[key];
    el.style.setProperty("--fill", (100 * +el.value) / +el.max + "%");
  }
  $("smoothVal").textContent = opts.smooth + " ms";
  $("toleranceVal").textContent = opts.tolerance.toFixed(2);
  for (const el of all("[data-anchor]")) pressed(el, opts.anchor === el.dataset.anchor);
  for (const key of ["flipX", "flipY", "reverse"]) pressed($(key), opts[key]);
  for (const el of all("[data-channel]"))
    pressed(el, opts.channels.includes(el.dataset.channel.split(",")[0]));
  $("undo").disabled = !history.length;
  $("redo").disabled = !future.length;
  $("reset").disabled = JSON.stringify(initial) === JSON.stringify(opts);
  $("total").textContent = (opts.duration / 1000).toFixed(2) + " s";
  $("range").textContent = `${(opts.from / 1000).toFixed(2)} – ${(opts.to / 1000).toFixed(2)} s`;
  updateCode();
  paint();
}
function paint() {
  if (!output) return;
  time = clamp(time, 0, opts.duration);
  const at = showStage(stage, output, time, view);
  if (at) $("coords").textContent = `X ${round(at.x, 1)}  Y ${round(at.y, 1)} px`;
  $("clock").value = (time / 1000).toFixed(2);
  showGraph(graph, raw, opts, time, plots);
  for (const el of all("[data-shape]")) pressed(el, view.type === el.dataset.shape);
}
new ResizeObserver(paint).observe(stage);
new ResizeObserver(paint).observe(graph);

function pause() {
  cancelAnimationFrame(animation);
  view.playing = false;
  icon($("play").firstElementChild, "play");
}
function tick(now) {
  if (!view.playing) return;
  time += (now - lastTick) * Number($("rate").value);
  lastTick = now;
  if (time >= opts.duration) {
    if (loop) time %= opts.duration;
    else {
      time = opts.duration;
      pause();
    }
  }
  paint();
  if (view.playing) animation = requestAnimationFrame(tick);
}
function toggle() {
  if (view.playing) {
    pause();
    paint();
    return;
  }
  if (reduce.matches) {
    toast(
      tr("Reduced motion is on. Scrub manually to inspect.", "已开启减少动态效果，请拖动时间线查看。"),
    );
    return;
  }
  cancelSketch();
  if (time >= opts.duration - 0.1) time = 0;
  view.playing = true;
  icon($("play").firstElementChild, "pause");
  lastTick = performance.now();
  animation = requestAnimationFrame(tick);
}
function seek(t) {
  pause();
  time = clamp(t, 0, opts.duration);
  paint();
}
$("play").onclick = toggle;
$("start").onclick = () => seek(0);
$("end").onclick = () => seek(opts.duration);
$("loop").onclick = () => {
  loop = !loop;
  pressed($("loop"), loop);
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause();
});
reduce.addEventListener("change", () => {
  if (reduce.matches) pause();
});
for (const key of ["trail", "ghost", "actual"])
  $(key).onclick = () => {
    view[key] = !view[key];
    pressed($(key), view[key]);
    paint();
  };
function focusStage(on) {
  $("stage").classList.toggle("focus", on);
  icon($("expand").firstElementChild, on ? "collapse" : "expand");
}
$("expand").onclick = () => focusStage(!$("stage").classList.contains("focus"));
for (const el of all("[data-shape]"))
  el.onclick = () => {
    if (el.dataset.shape === "custom") {
      $("art").click();
      return;
    }
    view.type = el.dataset.shape;
    paint();
  };
$("art").onchange = async () => {
  const file = $("art").files[0];
  $("art").value = "";
  if (!file) return;
  try {
    if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type) || file.size > 16e6) throw new Error();
    const image = await createImageBitmap(file);
    if (image.width * image.height > 40e6) {
      image.close();
      throw new Error();
    }
    view.art?.close();
    view.art = image;
    view.type = "custom";
    paint();
  } catch {
    toast(
      tr(
        "Use a PNG, JPEG, AVIF or WebP under 16 MB.",
        "请选择小于 16 MB 的 PNG、JPEG、AVIF 或 WebP 图片。",
      ),
    );
  }
};
preset.onchange = () => {
  const k = preset.value;
  if (k === "demo") {
    preset.value = currentPreset;
    media.open();
    return;
  }
  if (Object.hasOwn(PRESETS, k)) selectPreset(k);
};
let currentPreset = "flight";
function selectPreset(k) {
  currentPreset = k;
  load(PRESETS[k](), {
    name: k,
    shape: { flight: "plane", bounce: "ball", spring: "tile", reveal: "button" }[k],
  });
}
function useClip(c, trim = false) {
  currentPreset = "custom";
  focusStage(false);
  load(c, { trim, shape: c.source === "draw" ? "ball" : "tile" });
}
for (const el of all("[data-plot]")) {
  const k = el.dataset.plot;
  el.style.setProperty("--color", COLORS[k]);
  el.onclick = () => {
    plots.has(k) ? plots.delete(k) : plots.add(k);
    pressed(el, plots.has(k));
    paint();
  };
}
for (const key of ["distance", "duration"]) {
  const el = $(key);
  el.onchange = () => {
    const value = el.value === "" ? NaN : clamp(Number(el.value), Number(el.min), Number(el.max));
    if (!Number.isFinite(value)) {
      refresh();
      return;
    }
    change({ [key]: key === "distance" ? value / 100 : value });
  };
  el.onkeydown = (e) => {
    if (e.key === "Enter") el.blur();
  };
}
for (const key of ["smooth", "tolerance"]) {
  let before;
  $(key).oninput = () => {
    before ??= opts;
    change({ [key]: Number($(key).value) }, false);
  };
  $(key).onchange = () => {
    if (before) {
      remember(before);
      before = null;
      refresh();
    }
  };
}
for (const k of ["flipX", "flipY", "reverse"]) $(k).onclick = () => change({ [k]: !opts[k] });
for (const el of all("[data-anchor]")) el.onclick = () => change({ anchor: el.dataset.anchor });
for (const el of all("[data-channel]"))
  el.onclick = () => {
    const keys = el.dataset.channel.split(",");
    const channels = opts.channels.includes(keys[0])
      ? opts.channels.filter((k) => !keys.includes(k))
      : CHANNELS.filter((k) => opts.channels.includes(k) || keys.includes(k));
    change({ channels });
  };
function setBounds(from, to, record = true) {
  const length = round(((to - from) * opts.duration) / (opts.to - opts.from));
  return change(
    {
      from: round(from),
      to: round(to),
      duration: clamp(length, 1, LIMITS.duration),
      anchor: opts.anchor === "origin" ? "start" : opts.anchor,
    },
    record,
  );
}
function sourceTime() {
  const p = time / opts.duration;
  return opts.from + (opts.reverse ? 1 - p : p) * (opts.to - opts.from);
}
function trimAt(side) {
  const t = round(sourceTime());
  if (side === "in" && t <= opts.to - 1) {
    setBounds(t, opts.to);
    seek(opts.reverse ? opts.duration : 0);
  } else if (side === "out" && t >= opts.from + 1) {
    setBounds(opts.from, t);
    seek(opts.reverse ? 0 : opts.duration);
  }
}
$("setIn").onclick = () => trimAt("in");
$("setOut").onclick = () => trimAt("out");
$("autoTrim").onclick = () => {
  const [a, b] = activeRange(raw);
  if (a === 0 && b === duration(raw)) {
    toast(tr("No idle edges found.", "首尾没有检测到静止段。"));
    return;
  }
  setBounds(a, b);
};
function graphPos(e) {
  const rect = graph.getBoundingClientRect(),
    x = e.clientX - rect.left - GUTTER,
    span = rect.width - 2 * GUTTER;
  const t = clamp(x / span, 0, 1) * duration(raw);
  const distIn = Math.abs(x - (span * opts.from) / duration(raw)),
    distOut = Math.abs(x - (span * opts.to) / duration(raw));
  const side =
    e.clientY - rect.top > 28 && Math.min(distIn, distOut) <= 11
      ? distIn <= distOut
        ? "in"
        : "out"
      : "seek";
  return { t, side };
}
function graphMove(e) {
  const { t, side } = graphPos(e);
  graph.style.cursor = side === "seek" ? "ew-resize" : "col-resize";
  if (!handle) return;
  if (handle.side === "seek") {
    const p = clamp((t - opts.from) / (opts.to - opts.from), 0, 1);
    seek((opts.reverse ? 1 - p : p) * opts.duration);
  } else if (handle.side === "in") setBounds(Math.min(opts.to - 1, t), opts.to, false);
  else setBounds(opts.from, Math.max(opts.from + 1, t), false);
}
graph.onpointerdown = (e) => {
  if (e.button !== 0) return;
  pause();
  graph.setPointerCapture(e.pointerId);
  handle = { side: graphPos(e).side, before: opts };
  graphMove(e);
};
graph.onpointermove = graphMove;
graph.onlostpointercapture = () => {
  if (handle) {
    remember(handle.before);
    handle = null;
    refresh();
  }
};
function cancelSketch() {
  drag = null;
  sketchMode = false;
  view.sketch = null;
  $("drawNote").hidden = true;
  pressed($("draw"), false);
  stage.classList.remove("drawing");
}
$("draw").onclick = () => {
  pause();
  if (sketchMode) {
    cancelSketch();
    paint();
    return;
  }
  sketchMode = true;
  $("drawNote").hidden = false;
  pressed($("draw"), true);
  stage.classList.add("drawing");
};
function drawPoint(e) {
  const rect = stage.getBoundingClientRect();
  return {
    x: clamp(e.clientX - rect.left, 0, rect.width),
    y: clamp(e.clientY - rect.top, 0, rect.height),
    t: Math.min(LIMITS.duration, Math.max(0, e.timeStamp - drag.start)),
  };
}
stage.onpointerdown = (e) => {
  if (e.button !== 0 || drag) return;
  pause();
  stage.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, time, start: e.timeStamp };
  if (sketchMode) {
    view.sketch = [drawPoint(e)];
    $("drawNote").hidden = true;
    paint();
  }
};
stage.onpointermove = (e) => {
  if (!drag) return;
  if (sketchMode) {
    const p = drawPoint(e);
    if (view.sketch.length < LIMITS.frames - 1 && p.t - last(view.sketch).t >= 8) view.sketch.push(p);
    showStage(stage, output, time, view);
  } else seek(drag.time + ((e.clientX - drag.x) / stage.clientWidth) * opts.duration);
};
stage.onpointerup = (e) => {
  if (!drag) return;
  if (sketchMode) {
    const v = view.sketch,
      p = drawPoint(e);
    if (p.t - last(v).t > 0.01) v.push(p);
    cancelSketch();
    if (v.length >= 2 && last(v).t >= 1 && v.some((f) => Math.hypot(f.x - v[0].x, f.y - v[0].y) > 3)) {
      const c = makeClip(
        v.map((f) => ({ t: f.t, x: f.x - v[0].x, y: f.y - v[0].y })),
        "draw",
      );
      useClip(c);
    } else {
      paint();
      toast(tr("Drag farther to draw a motion.", "请拖动一段距离来绘制轨迹。"));
    }
  }
  drag = null;
};
stage.onpointercancel = () => {
  cancelSketch();
  paint();
};

function full(format) {
  pause();
  dialogFormat = format;
  $("codeTitle").textContent = names[format] + " · " + fileNames[format];
  const value = render(output, format, lang);
  if (value.length < 50000 && format !== "prompt") colorCode($("fullCode"), value);
  else $("fullCode").textContent = value;
  showDialog("codeDialog");
}
function save(format) {
  download(render(output, format, lang), fileNames[format]);
}
function download(content, name) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function copy(kind) {
  const content = kind === "link" ? $("motionURL").value : render(output, kind, lang);
  try {
    await navigator.clipboard.writeText(content);
  } catch {
    const field = document.createElement("textarea");
    field.value = content;
    field.style.cssText = "position:fixed;left:-9999px";
    (document.querySelector("dialog[open]") || document.body).append(field);
    field.focus();
    field.select();
    let success = false;
    try {
      success = document.execCommand("copy");
    } catch {
    } finally {
      field.remove();
    }
    if (!success) {
      if (kind === "link") {
        $("motionURL").focus();
        $("motionURL").select();
        toast(tr("Press Ctrl / ⌘ C to copy.", "按 Ctrl / ⌘ C 复制。"));
        return;
      }
      full(kind);
      const range = document.createRange();
      range.selectNodeContents($("fullCode"));
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      toast(tr("Press Ctrl / ⌘ C to copy.", "按 Ctrl / ⌘ C 复制。"));
      return;
    }
  }
  if (kind === "link") {
    $("linkDialog").close();
    toast(tr("Motion link copied.", "动效链接已复制。"));
    return;
  }
  toast(
    kind === "prompt"
      ? tr(
          "AI brief copied. Paste it and name your target component.",
          "已复制动效说明，粘贴给 AI 并指定目标组件即可。",
        )
      : tr(names[kind] + " copied.", "已复制 " + names[kind] + "。"),
  );
}
for (const el of all("[data-format]"))
  el.onclick = () => {
    format = el.dataset.format;
    updateCode();
  };
$("readBrief").onclick = () => full("prompt");
$("inspect").onclick = () => full(format);
$("agent").onclick = () => copy("prompt");
$("copy").onclick = () => copy(format);
$("download").onclick = () => save(format);
$("fullCopy").onclick = () => copy(dialogFormat);
$("fullDownload").onclick = () => save(dialogFormat);

$("share").onclick = () => {
  const field = $("motionURL"),
    info = $("linkInfo");
  field.value = "";
  try {
    field.value = motionLink(output, view.type);
    const n = output.frames.length,
      length = field.value.length,
      long = length > 2048;
    info.classList.toggle("warn", long);
    info.textContent = tr(
      `${n} keyframes · ${length} characters` +
        (long ? ". Some apps shorten long links. Save JSON if needed." : ""),
      `${n} 个关键帧 · ${length} 个字符` + (long ? "。部分应用会截断长链接，可改用 JSON 文件。" : ""),
    );
  } catch {
    info.classList.add("warn");
    info.textContent = tr(
      "Too many keyframes for a link. Save as JSON, trim the clip or increase tolerance.",
      "关键帧太多，链接过长。可保存为 JSON，或者裁剪片段、调高容差。",
    );
  }
  field.hidden = $("linkCopy").hidden = !field.value;
  showDialog("linkDialog");
};
$("motionURL").onclick = () => $("motionURL").select();
$("linkCopy").onclick = () => copy("link");
$("linkJSON").onclick = () => save("json");

function openShared(text) {
  let data;
  try {
    data = readMotionLink(text.trim());
  } catch {
    toast(tr("Check the link. It may be incomplete.", "无法打开，请检查动效链接是否完整。"));
    return;
  }
  if ($("openDialog").open) $("openDialog").close();
  $("importURL").value = "";
  currentPreset = "custom";
  focusStage(false);
  load(data.clip, { shape: data.shape, shared: true });
  if (!sourceStats.lowConfidenceFrames)
    toast(tr("Motion loaded. Press play to preview.", "已载入动效，点击播放即可预览。"));
}
$("readLink").onclick = () => openShared($("importURL").value);
$("importURL").onkeydown = (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    event.stopPropagation();
    $("readLink").click();
  }
};
window.addEventListener("hashchange", () => {
  if (location.hash.startsWith(PREFIX) && !document.querySelector("dialog[open]"))
    openShared(location.hash);
});

const media = createMediaPanel({ tr, toast, onTake: useClip, pause });
setupRecording({ tr, toast, pause, open: (file) => media.open(file) });
$("import").onclick = () => showDialog("openDialog");
$("choose").onclick = () => $("file").click();
function closeDialogs() {
  for (const d of all("dialog[open]")) d.close();
}
$("sampleLink").onclick =
  $("tryDemo").onclick =
  $("helpDemo").onclick =
    () => {
      closeDialogs();
      media.open();
    };
async function openFile(file) {
  if (!file) return;
  pause();
  closeDialogs();
  try {
    if (/\.json$/i.test(file.name) || file.type === "application/json") {
      if (file.size > LIMITS.bytes) throw new Error("File exceeds 1 MB.");
      useClip(parseClip(await file.text()));
    } else if (file.type.startsWith("video/") || /\.(webm|m4v|mp4|mov)$/i.test(file.name)) {
      await media.open(file);
    } else toast(tr("Choose a video or motion JSON.", "请选择视频或动效 JSON。"));
  } catch (e) {
    toast(tr("Cannot import: " + e.message, "无法导入，请检查文件。" + e.message));
  }
}
$("file").onchange = () => {
  const f = $("file").files[0];
  $("file").value = "";
  openFile(f);
};
let enters = 0;
window.addEventListener("dragenter", (e) => {
  if (e.dataTransfer.types.includes("Files")) {
    e.preventDefault();
    enters++;
    $("drop").hidden = false;
  }
});
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("dragleave", () => {
  enters = Math.max(0, enters - 1);
  if (!enters) $("drop").hidden = true;
});
window.addEventListener("drop", (e) => {
  e.preventDefault();
  enters = 0;
  $("drop").hidden = true;
  if (!$("mediaDialog").open) openFile(e.dataTransfer.files[0]);
});
window.addEventListener("keydown", (e) => {
  if (document.querySelector("dialog[open]") || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  const key = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    if (key === "z") {
      e.preventDefault();
      undo(e.shiftKey);
    }
    return;
  }
  if (e.altKey) return;
  if (key === "escape") {
    cancelSketch();
    focusStage(false);
    paint();
    return;
  }
  if (key === " " && e.target.matches("button:focus-visible")) return;
  const action = {
    " ": toggle,
    home: () => seek(0),
    end: () => seek(opts.duration),
    arrowleft: () => seek(time - (e.shiftKey ? 100 : 1000 / 60)),
    arrowright: () => seek(time + (e.shiftKey ? 100 : 1000 / 60)),
    i: () => trimAt("in"),
    o: () => trimAt("out"),
    f: () => $("expand").click(),
    "?": () => $("help").click(),
  }[key];
  if (typeof action === "function") {
    e.preventDefault();
    action();
  }
});

async function boot() {
  const example = location.hash.slice(1);
  selectPreset(Object.hasOwn(PRESETS, example) ? example : "flight");
  if (location.hash.startsWith(PREFIX)) openShared(location.hash);
  else if (example === "demo") await media.open();
  if (!inExtension) return;
  $("send").hidden = false;
  $("send").onclick = async () => {
    await chrome.storage.session.set({ clipboard: output });
    toast(
      tr(
        "Ready. Open the extension on your target page to preview.",
        "已存入剪贴板。在目标网页打开扩展即可试播。",
      ),
    );
  };
  const key =
    location.hash === "#capture" ? "raw" : location.hash === "#clipboard" ? "clipboard" : null;
  if (key) {
    const saved = await chrome.storage.session.get(key);
    if (saved[key]) useClip(parseClip(saved[key]), key === "raw");
  }
}
boot().catch((e) => toast(e.message));

let lastReport;
function audit() {
  pause();
  if (reduce.matches) {
    toast(
      tr(
        "Reduced motion is enabled. The exported CSS stays static.",
        "已开启减少动态效果，导出的 CSS 将保持静态。",
      ),
    );
    return;
  }
  try {
    const result = verifyCSS(edited, output);
    lastReport = result;
    const s = result.summary;
    $("verifyCounts").textContent = tr(
      `Measured the exported CSS at ${s.probes} timestamps in this browser, including midpoints between source samples.`,
      `已在当前浏览器实测导出的 CSS，共 ${s.probes} 个时间点，包含相邻采样点的中点。`,
    );
    $("peakPosition").textContent = s.peakPositionPx + " px";
    $("peakBasis").textContent = s.peakBasisAt50px + " px";
    $("peakOpacity").textContent = s.peakOpacityPoints + " pp";
    $("worst").textContent = tr(
      `Largest reading at ${s.worstPoseAtMs} ms · Position RMS ${s.rmsPositionPx} px`,
      `最大读数发生在 ${s.worstPoseAtMs} ms · 位置均方根偏差 ${s.rmsPositionPx} px`,
    );
    $("accurate").disabled = opts.tolerance === 0;
    showDialog("verifyDialog");
    showAudit($("auditGraph"), result);
  } catch (e) {
    toast(e.message);
  }
}
$("verify").onclick = audit;
$("accurate").onclick = () => {
  change({ tolerance: 0 });
  audit();
};
$("report").onclick = () => download(JSON.stringify(lastReport, null, 2), "tweendrop-check.json");
new ResizeObserver(() => {
  if ($("verifyDialog").open && lastReport) showAudit($("auditGraph"), lastReport);
}).observe($("auditGraph"));
