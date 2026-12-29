import { installPicker } from "./lib/picker.js";
import { parseClip, duration } from "./lib/clip.js";
import { webFrames } from "./lib/export.js";
const $ = (id) => document.getElementById(id);
const zh = (localStorage.getItem("td-lang") || navigator.language).startsWith("zh");
if (zh) {
  document.documentElement.lang = "zh-CN";
  const labels = {
    privacy: "本地处理",
    tip: "先点选一个元素，再触发它的动效。",
    capture: "选取并录制",
    label: "动效剪贴板",
    paste: "在此页面试播",
    studio: "打开工作台 ↗",
  };
  for (const [key, s] of Object.entries(labels)) $(key).textContent = s;
  $("length").setAttribute("aria-label", "录制时长");
}
const { clipboard } = await chrome.storage.session.get("clipboard");
const clip = clipboard ? parseClip(clipboard) : null;
if (clip) {
  $("stats").textContent =
    `${Math.round(duration(clip))} ms · ${clip.frames.length} ${zh ? "帧" : "keys"}`;
  $("paste").disabled = false;
}
async function pick(mode) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!/^https?:\/\//i.test(tab?.url || "")) throw new Error("Unsupported page");
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: installPicker,
      args: [
        mode,
        parseInt($("length").value, 10),
        clip ? webFrames(clip) : [],
        clip ? duration(clip) : 0,
        zh,
      ],
    });
    window.close();
  } catch {
    $("status").textContent = zh
      ? "请在普通网页中使用。浏览器内置页面和扩展商店不支持选取。"
      : "Open a regular web page. Browser pages and extension stores are restricted.";
  }
}
$("capture").onclick = () => pick("record");
$("paste").onclick = () => pick("paste");
$("studio").onclick = () =>
  chrome.tabs.create({ url: chrome.runtime.getURL("index.html" + (clip ? "#clipboard" : "")) });
