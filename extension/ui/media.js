import { clamp, round, makeClip, analyze, last } from "../lib/clip.js";
import { createTracker, fitFrame, mapBox, poseAt } from "../lib/tracker.js";
import { surface } from "./paint.js";
import { BOX as demoBox } from "./sample-box.js";

const DEMO = "demo.mp4";
const $ = (id) => document.getElementById(id);
function waitMedia(el, type, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => end(new Error("Video decode timed out.")), 12000);
    const ready = () => end(),
      error = () => end(new Error("The browser cannot play this video.")),
      abort = () => end(new DOMException("Cancelled", "AbortError"));
    function end(e) {
      clearTimeout(timer);
      el.removeEventListener(type, ready);
      el.removeEventListener("error", error);
      signal.removeEventListener("abort", abort);
      e ? reject(e) : resolve();
    }
    if (signal.aborted) return abort();
    el.addEventListener(type, ready);
    el.addEventListener("error", error);
    signal.addEventListener("abort", abort);
  });
}

export function createMediaPanel({ tr, toast, onTake, pause }) {
  const dialog = $("mediaDialog"),
    video = $("video"),
    overlay = $("overlay"),
    seek = $("seek");
  const feedback = $("feedback"),
    track = $("track"),
    again = $("again"),
    use = $("useTake");
  const start = $("vstart"),
    length = $("vlength"),
    fps = $("fps"),
    zoom = $("zoom");
  let box = null,
    drag = null,
    results = null,
    busy = false,
    url = null,
    session = null,
    dur = 0,
    actual = null;
  const info = (msg, warning = false) => {
    feedback.textContent = msg;
    feedback.classList.toggle("warn", warning);
  };
  const seconds = (v) => round(v, 3);
  function configure() {
    const locked = busy || !!results;
    for (const el of [start, length, fps, zoom]) el.disabled = locked;
    for (const el of [seek, $("vprev"), $("vnext")]) el.disabled = busy;
    track.disabled = busy || !box;
    track.hidden = !!results;
    again.hidden = use.hidden = !results;
    $("progress").hidden = !busy;
    overlay.style.cursor = locked ? (results ? "crosshair" : "wait") : "crosshair";
    $("trackerTip").textContent = results
      ? tr(
          "Scrub to inspect. Click the correct center to repair one sample. Orange marks weak matches.",
          "拖动查看轨迹。点击正确的中心可校正当前采样点。橙色代表弱匹配。",
        )
      : tr(
          "Choose a start time. Drag a box around a distinctive object and a little of its edge.",
          "选好起点，框住目标及少量边缘。适合清晰、无遮挡、外观稳定的物体。",
        );
  }
  function meter(t) {
    seek.value = t;
    seek.style.setProperty("--fill", `${(t / Math.max(0.001, dur)) * 100}%`);
    $("vclock").textContent = t.toFixed(2) + "s";
  }
  function currentIndex() {
    return clamp(
      Math.round((+seek.value - Number(start.value)) * Number(fps.value)),
      0,
      results.frames.length - 1,
    );
  }
  function draw(point) {
    const { ctx: c, w, h } = surface(overlay);
    if (!w || !h || !actual || !box) return;
    const kx = w / actual.width,
      ky = h / actual.height;
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    if (results) {
      c.beginPath();
      c.strokeStyle = "#252a2dcc";
      c.lineWidth = 2;
      c.setLineDash([3, 4]);
      for (const f of results.frames) c.lineTo((x + f.x) * kx, (y + f.y) * ky);
      c.stroke();
      c.setLineDash([]);
      for (const f of results.frames) {
        if (f.q < 0.55) {
          c.fillStyle = "#ff581f";
          c.fillRect((x + f.x) * kx - 2, (y + f.y) * ky - 2, 5, 5);
        }
      }
      point = results.frames[currentIndex()];
    }
    const cx = (x + (point?.x || 0)) * kx,
      cy = (y + (point?.y || 0)) * ky;
    const bw = box.width * kx * (point?.sx ?? 1),
      bh = box.height * ky * (point?.sy ?? 1);
    c.fillStyle = "#17192330";
    c.beginPath();
    c.rect(0, 0, w, h);
    c.rect(cx - bw / 2, cy - bh / 2, bw, bh);
    c.fill("evenodd");
    c.lineWidth = 3;
    c.strokeStyle = "#131416a3";
    c.strokeRect(cx - bw / 2, cy - bh / 2, bw, bh);
    const color = point?.q < 0.55 ? "#ff8e52" : "#a4ffbd";
    c.lineWidth = 1.6;
    c.strokeStyle = color;
    c.strokeRect(cx - bw / 2, cy - bh / 2, bw, bh);
    c.fillStyle = color;
    for (const dx of [-1, 1])
      for (const dy of [-1, 1]) c.fillRect(cx + (dx * bw) / 2 - 3, cy + (dy * bh) / 2 - 3, 6, 6);
    c.fillRect(cx - 5, cy - 0.75, 10, 1.5);
    c.fillRect(cx - 0.75, cy - 5, 1.5, 10);
  }
  function point(e) {
    const r = overlay.getBoundingClientRect();
    return {
      x: clamp((e.clientX - r.left) / r.width, 0, 1) * actual.width,
      y: clamp((e.clientY - r.top) / r.height, 0, 1) * actual.height,
    };
  }
  function summary() {
    const a = analyze(results),
      n = a.lowConfidenceFrames;
    info(
      tr(
        `${a.frames} samples · ${n} weak matches · ${a.pathPx} px path`,
        `${a.frames} 个采样点 · ${n} 个弱匹配 · 路径 ${a.pathPx} px`,
      ),
      n > 0,
    );
  }
  overlay.onpointerdown = (e) => {
    if (busy || !actual || e.button !== 0) return;
    const p = point(e);
    if (results) {
      const i = currentIndex(),
        f = results.frames[i];
      f.x = p.x - box.x - box.width / 2;
      f.y = p.y - box.y - box.height / 2;
      delete f.q;
      summary();
      draw();
      return;
    }
    drag = p;
    overlay.setPointerCapture(e.pointerId);
  };
  function move(e) {
    if (!drag) return;
    const p = point(e);
    box = {
      x: Math.min(drag.x, p.x),
      y: Math.min(drag.y, p.y),
      width: Math.abs(drag.x - p.x),
      height: Math.abs(drag.y - p.y),
    };
    draw();
    info(`${Math.round(box.width)} × ${Math.round(box.height)} px`);
  }
  overlay.onpointermove = move;
  overlay.onpointerup = (e) => {
    if (!drag) return;
    move(e);
    drag = null;
    const b = mapBox(box, actual, fitFrame(actual.width, actual.height));
    if (Math.min(b.width, b.height) < 8) {
      box = null;
      info(tr("Select a larger region.", "选区太小，请重新框选。"), true);
      draw();
    }
    configure();
  };
  overlay.onpointercancel = () => {
    drag = null;
  };
  function setStart(t) {
    if (!actual || busy) return;
    if (results) {
      const i = clamp(
        Math.round((t - Number(start.value)) * Number(fps.value)),
        0,
        results.frames.length - 1,
      );
      t = Number(start.value) + i / Number(fps.value);
    } else {
      t = clamp(t, 0, Math.max(0, dur - 0.1));
      start.value = seconds(t);
      length.max = seconds(Math.min(15, dur - t));
      length.value = seconds(clamp(+length.value, 0.1, Math.max(0.1, +length.max)));
    }
    video.currentTime = Math.min(t + 0.0001, Math.max(0, dur - 0.001));
    meter(t);
    draw();
  }
  seek.oninput = () => setStart(+seek.value);
  start.onchange = () => setStart(+start.value);
  length.onchange = () => setStart(+start.value);
  $("vprev").onclick = () => setStart(+seek.value - 1 / Number(fps.value));
  $("vnext").onclick = () => setStart(+seek.value + 1 / Number(fps.value));

  async function open(file) {
    pause();
    const demo = !file;
    session?.abort();
    session = new AbortController();
    const signal = session.signal;
    box = drag = results = actual = null;
    busy = true;
    configure();
    dialog.showModal();
    info(tr("Loading local video…", "正在读取本地视频…"));
    if (url) URL.revokeObjectURL(url);
    url = demo ? null : URL.createObjectURL(file);
    try {
      const ready = waitMedia(video, "loadeddata", signal);
      video.src = demo ? DEMO : url;
      video.load();
      await ready;
      if (!Number.isFinite(video.duration)) {
        const done = waitMedia(video, "seeked", signal);
        video.currentTime = 1e9;
        await done;
      }
      dur = video.duration;
      if (
        !Number.isFinite(dur) ||
        dur < 0.1 ||
        !video.videoWidth ||
        !video.videoHeight ||
        video.videoWidth * video.videoHeight > 40e6
      )
        throw new Error("Choose a playable clip of at least 0.1 seconds.");
      actual = { width: video.videoWidth, height: video.videoHeight };
      fps.value = "30";
      zoom.checked = false;
      seek.min = 0;
      seek.max = dur;
      start.max = Math.max(0, dur - 0.1);
      length.value = demo ? 2 : seconds(Math.min(5, dur));
      busy = false;
      box = demo ? { ...demoBox } : null;
      configure();
      setStart(0);
      info(
        demo
          ? tr("Sample region selected. Click Track motion.", "已选中示例目标，点击跟踪运动。")
          : tr("Drag to select a target. Up to 15 seconds.", "拖动框选目标，最长跟踪 15 秒。"),
      );
    } catch (e) {
      if (!signal.aborted) {
        dialog.close();
        toast(
          tr(
            "Cannot decode this video. Try H.264 MP4 or WebM.",
            "无法解码这段视频，请尝试 H.264 MP4 或 WebM。",
          ),
        );
      }
    }
  }

  track.onclick = async () => {
    if (!box || busy) return;
    const signal = session.signal;
    const begin = clamp(+start.value, 0, dur - 0.05),
      rate = Number(fps.value);
    const total = Math.floor(Math.min(+length.value, 15, dur - begin - 0.0005) * rate + 0.00001);
    if (total < 1) {
      info(tr("Choose a longer range.", "请延长跟踪时长。"), true);
      return;
    }
    const scaled = fitFrame(actual.width, actual.height);
    const canvas = document.createElement("canvas");
    canvas.width = scaled.width;
    canvas.height = scaled.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const frames = [];
    busy = true;
    configure();
    $("progress").value = 0;
    try {
      let tracker;
      for (let i = 0; i <= total; i++) {
        if (signal.aborted) return;
        const t = begin + i / rate;
        const seeked = waitMedia(video, "seeked", signal);
        video.currentTime = Math.min(t + 0.0001, dur - 0.0001);
        await seeked;
        ctx.drawImage(video, 0, 0, scaled.width, scaled.height);
        const frame = ctx.getImageData(0, 0, scaled.width, scaled.height);
        if (!i) tracker = createTracker(frame, mapBox(box, actual, scaled), { zoom: zoom.checked });
        const p = i ? tracker.update(frame) : tracker.start;
        const pose = poseAt((1000 * i) / rate, p, tracker.start, actual, scaled);
        frames.push(pose);
        meter(t);
        draw(pose);
        $("progress").value = i / total;
        info(tr(`Tracking ${i + 1} / ${total + 1}`, `跟踪中 ${i + 1} / ${total + 1}`));
      }
      results = makeClip(frames, "video");
      summary();
      seek.min = begin;
      seek.max = begin + last(results.frames).t / 1000;
    } catch (e) {
      if (!signal.aborted)
        info(tr(e.message, "跟踪失败。请框选对比明显的边缘，并适当扩大选区。"), true);
    } finally {
      if (!signal.aborted) {
        busy = false;
        configure();
        setStart(results ? +seek.max : begin);
      }
    }
  };
  again.onclick = () => {
    results = null;
    seek.min = 0;
    seek.max = dur;
    configure();
    setStart(+start.value);
    info(tr("Adjust the box or time range.", "重新选择目标或调整时间范围。"));
  };
  use.onclick = () => {
    if (!results) return;
    const clip = makeClip(results.frames, "video");
    dialog.close();
    onTake(clip);
  };
  dialog.addEventListener("close", () => {
    session?.abort();
    busy = false;
    box = drag = results = actual = null;
    video.pause();
    video.removeAttribute("src");
    video.load();
    if (url) {
      URL.revokeObjectURL(url);
      url = null;
    }
  });
  new ResizeObserver(() => draw()).observe(overlay);
  return { open };
}

export function setupRecording({ tr, toast, pause, open }) {
  const button = $("record");
  let recorder = null,
    timer = null,
    stream = null;
  function release() {
    clearInterval(timer);
    stream?.getTracks().forEach((t) => t.stop());
    stream = recorder = null;
    button.disabled = false;
    button.classList.remove("recording");
    button.querySelector("span").textContent = tr("Record", "录屏");
  }
  const stop = () => {
    if (recorder?.state === "recording") recorder.stop();
  };
  button.onclick = async () => {
    if (recorder) {
      stop();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === "undefined") {
      toast(
        tr(
          "Screen capture needs a supported desktop browser. Import a video instead.",
          "浏览器不支持录屏，请直接导入视频。",
        ),
      );
      return;
    }
    pause();
    button.disabled = true;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30 } },
        audio: false,
      });
      const parts = [];
      const type = ["video/webm;codecs=vp9", "video/webm", "video/mp4"].find((s) =>
        MediaRecorder.isTypeSupported(s),
      );
      recorder = new MediaRecorder(stream, type ? { mimeType: type } : {});
      const mime = recorder.mimeType || type;
      recorder.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      recorder.onstop = () => {
        release();
        if (parts.length) open(new Blob(parts, { type: mime }));
        else toast(tr("No video captured.", "没有录制到视频。"));
      };
      recorder.onerror = () => {
        release();
        toast(tr("Recording interrupted.", "录制中断。"));
      };
      stream.getVideoTracks()[0].addEventListener("ended", stop, { once: true });
      recorder.start();
      button.disabled = false;
      button.classList.add("recording");
      const started = performance.now();
      const tick = () => {
        const left = Math.ceil(15 - (performance.now() - started) / 1000);
        button.querySelector("span").textContent = tr("Stop ", "停止 ") + Math.max(0, left) + "s";
        if (left <= 0) stop();
      };
      tick();
      timer = setInterval(tick, 200);
    } catch (e) {
      release();
      toast(tr("Recording canceled or unavailable.", "录屏已取消或不可用。"));
    }
  };
  window.addEventListener("pagehide", () => {
    stop();
    release();
  });
}
