/**
 * Injected as one isolated-world function by chrome.scripting.executeScript.
 * Keep it self-contained. It only samples the selected element's geometry.
 */
export function installPicker(mode, seconds, frames, duration, zh) {
  const previous = globalThis.__tweenDropCleanup;
  if (typeof previous === "function") previous();
  const text = (en, cn) => (zh ? cn : en);
  const host = document.createElement("div");
  host.setAttribute("data-tweendrop", "picker");
  host.style.cssText =
    "all:initial!important;pointer-events:none!important;position:fixed!important;inset:0!important;z-index:2147483647!important;display:block!important";
  const root = host.attachShadow({ mode: "closed" });
  const hud = document.createElement("div"),
    box = document.createElement("div");
  hud.style.cssText =
    "position:fixed;top:16px;left:50%;transform:translateX(-50%);font:600 13px/20px system-ui,sans-serif;letter-spacing:0;background:#191b1e;color:#fff;box-shadow:0 4px 16px #0003;padding:10px 17px;border:1px solid #ffffff30;border-radius:12px;max-width:80vw;text-align:center;width:max-content";
  box.style.cssText =
    "position:fixed;background:#ff602615;outline:2px solid #ff572c;border-radius:3px;display:none";
  root.append(box, hud);
  document.documentElement.append(host);
  const controller = new AbortController(),
    events = { capture: true, signal: controller.signal };
  let raf = 0,
    timer,
    selected = null,
    pointed = null,
    base = null,
    anim = null,
    fade = null,
    stage = "pick",
    down = false;
  function cleanup() {
    controller.abort();
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    if (anim) {
      anim.onfinish = anim.oncancel = null;
      anim.cancel();
    }
    if (fade) fade.cancel();
    host.remove();
    delete globalThis.__tweenDropCleanup;
  }
  globalThis.__tweenDropCleanup = cleanup;
  function message(s) {
    stage = "done";
    box.style.display = "none";
    hud.textContent = s;
    clearTimeout(timer);
    timer = setTimeout(cleanup, 2400);
  }
  const help =
    mode === "record"
      ? text("Click a layer to record", "点击元素开始采集")
      : text("Click a layer to preview once", "点击元素试播一次");
  hud.textContent = `TweenDrop   ·   ${help}    ↑/↓   ·   Esc`;
  function mark(el) {
    if (!(el instanceof Element)) return;
    selected = el;
    const b = el.getBoundingClientRect();
    Object.assign(box.style, {
      display: "block",
      left: b.left + "px",
      top: b.top + "px",
      width: b.width + "px",
      height: b.height + "px",
    });
  }
  function stop(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  window.addEventListener(
    "pointermove",
    (e) => {
      if (stage !== "pick" || down) return;
      pointed = e.composedPath()[0];
      mark(pointed);
    },
    events,
  );
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") {
        stop(e);
        cleanup();
        return;
      }
      if (stage === "pick") {
        if (e.key === "ArrowUp" && selected?.parentElement) {
          stop(e);
          mark(selected.parentElement);
        }
        if (e.key === "ArrowDown" && pointed && selected?.contains(pointed)) {
          let el = pointed;
          while (el.parentElement && el.parentElement !== selected && el !== selected)
            el = el.parentElement;
          stop(e);
          mark(el);
        }
        if (e.key === "Enter" && selected) {
          stop(e);
          start();
        }
      } else if (stage === "record" && e.key === "Enter") {
        stop(e);
        finish();
      }
    },
    events,
  );
  for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
    window.addEventListener(
      type,
      (e) => {
        if (stage !== "pick" || e.button !== 0 || !e.isTrusted) return;
        stop(e);
        if (!down) {
          down = true;
          if (!selected || !selected.contains(e.composedPath()[0])) mark(e.composedPath()[0]);
        }
        if (type === "click") {
          down = false;
          start();
        }
      },
      events,
    );
  }
  function start() {
    if (!selected || !selected.isConnected) return message(text("Layer disappeared", "元素已消失"));
    box.style.display = "none";
    if (mode === "paste") {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches)
        return message(
          text("Reduced motion is on. Preview skipped.", "已开启减少动态效果，已跳过试播。"),
        );
      stage = "paste";
      hud.textContent = text("Preview only  ·  Esc to stop", "临时试播  ·  Esc 停止");
      try {
        const timing = { duration, iterations: 1, easing: "linear", fill: "none" };
        anim = selected.animate(
          frames.map(({ offset, transform }) => ({ offset, transform })),
          { ...timing, composite: "add" },
        );
        // Additive opacity would clamp almost every preview to 1. Modulate
        // the element's own opacity in a separate, synchronized animation.
        if (frames[0].opacity !== undefined) {
          const baseOpacity = Number(getComputedStyle(selected).opacity);
          fade = selected.animate(
            frames.map(({ offset, opacity }) => ({ offset, opacity: opacity * baseOpacity })),
            timing,
          );
        }
        anim.onfinish = cleanup;
        anim.oncancel = () => {
          anim = null;
          cleanup();
        };
      } catch {
        message(text("This layer cannot be animated.", "无法在这个元素上试播。"));
      }
      return;
    }
    stage = "ready";
    hud.textContent = text(
      "Ready  ·  Move away, then hover or interact",
      "准备  ·  先移开鼠标，再悬停或操作",
    );
    timer = setTimeout(() => {
      stage = "record";
      raf = requestAnimationFrame(tick);
    }, 600);
  }

  const values = [];
  let t0 = 0,
    angle;
  function rotation(value) {
    if (!value || value === "none") return 0;
    const a = value.split(/\s+/).pop();
    const n = parseFloat(a);
    if (!Number.isFinite(n)) return 0;
    return a.endsWith("turn")
      ? n * 360
      : a.endsWith("grad")
        ? n * 0.9
        : a.endsWith("rad")
          ? (n * 180) / Math.PI
          : n;
  }
  function tick(now) {
    if (stage !== "record") return;
    if (!selected.isConnected || document.hidden) return finish();
    const rect = selected.getBoundingClientRect(),
      style = getComputedStyle(selected);
    const matrix =
      style.transform === "none" ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(style.transform);
    const scales =
      style.scale === "none"
        ? [1]
        : style.scale.split(/\s+/).map((v) => parseFloat(v) / (v.endsWith("%") ? 100 : 1));
    const sx = Math.hypot(matrix.a, matrix.b) * Math.abs(scales[0]);
    const sy = Math.hypot(matrix.c, matrix.d) * Math.abs(scales[1] ?? scales[0]);
    let r = rotation(style.rotate) + (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI;
    if (angle !== undefined) {
      r += 360 * Math.round((angle - r) / 360);
    }
    angle = r;
    const fixed = style.position === "fixed";
    const x = rect.left + rect.width / 2 + (fixed ? 0 : window.scrollX);
    const y = rect.top + rect.height / 2 + (fixed ? 0 : window.scrollY);
    if (!base) {
      base = { x, y };
      t0 = now;
    }
    const t = Math.min(now - t0, seconds * 1000);
    if (!values.length || t - values.at(-1).t >= 7 || t === seconds * 1000) {
      if (!values.length || t - values.at(-1).t >= 0.01)
        values.push({ t, x: x - base.x, y: y - base.y, sx, sy, r, o: Number(style.opacity) });
    }
    hud.textContent = `●  ${((seconds * 1000 - t) / 1000).toFixed(1)} s   ·   ${text("Enter to finish", "回车结束")}   ·   Esc`;
    if (t >= seconds * 1000 || values.length >= 1900) finish();
    else raf = requestAnimationFrame(tick);
  }
  async function finish() {
    if (stage !== "record") return;
    stage = "done";
    cancelAnimationFrame(raf);
    if (values.length < 2) return message(text("Take too short", "采集时间过短"));
    try {
      const reply = await chrome.runtime.sendMessage({ type: "tweendrop-capture", frames: values });
      if (!reply?.ok) throw new Error(reply?.error);
      cleanup();
    } catch {
      message(text("Capture failed. Try a different layer.", "采集失败，请换一个元素。"));
    }
  }
}
