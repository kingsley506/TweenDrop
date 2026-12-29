// Original, stroke-based 24px symbols. SVG markup only comes from this table.
const paths = {
  link: "M10 13a5 5 0 0 0 7 .3l3.4-3.4a4.8 4.8 0 0 0-6.8-6.8L11.7 5M14 11a5 5 0 0 0-7-.3l-3.4 3.4a4.8 4.8 0 0 0 6.8 6.8l1.9-1.9",
  lock: "M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2M7 10V7a5 5 0 0 1 10 0v3m-5 4v3",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3.1 3.1 0 1 1 5 2.4c-1.5 1-2 1.2-2 2.6m0 3v.25",
  github:
    "M9 21c-4 1.2-4-1.8-6-2m12 3v-3.2c0-1-.2-1.6-.7-2.1 3.4-.4 6.8-1.7 6.8-7 0-1.6-.6-2.9-1.6-3.9.2-.7.4-2-.2-3.7-1.4-.3-3.8 1.2-4.2 1.5a15 15 0 0 0-6.2 0C8.5 3.3 6.1 1.8 4.7 2.1c-.6 1.7-.4 3-.2 3.7a5.6 5.6 0 0 0-1.6 3.9c0 5.3 3.4 6.6 6.8 7-.5.5-.7 1.1-.7 2.1V22",
  spark: "M10 3C9 10 8 11 2 12c6 1 7 2 8 9 1-7 2-8 8-9-6-1-7-2-8-9zm9-2v6m-3-3h6m-3 12v5m-2.5-2.5h5",
  upload: "M12 16V3m-5 5 5-5 5 5M3 15v4q0 2 2 2h14q2 0 2-2v-4",
  download: "M12 3v13m-5-5 5 5 5-5M3 16v3q0 2 2 2h14q2 0 2-2v-3",
  draw: "M3 21l1-5L17 3a2.8 2.8 0 0 1 4 4L8 20l-5 1zm11-15 4 4M13 21h8",
  stack: "M3 8l9-5 9 5-9 5-9-5zm0 4 9 5 9-5M3 16l9 5 9-5",
  down: "M6 9l6 6 6-6",
  right: "M9 6l6 6-6 6",
  left: "M15 6l-6 6 6 6",
  plane: "M21 3 3 10l8 3 3 8 7-18zm0 0L11 13",
  ball: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M7 10q.7-2.7 3-3",
  pill: "M7 6h10a6 6 0 0 1 0 12H7A6 6 0 0 1 7 6zm3 6h4",
  tile: "M8 3h8q5 0 5 5v8q0 5-5 5H8q-5 0-5-5V8q0-5 5-5Z",
  image:
    "M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 17l5-5 4 4 4-4 5 5m-5-9a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
  route:
    "M7 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0zm15-12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM7 18h7a3 3 0 1 0 0-6h-4a3 3 0 1 1 0-6h7",
  layers: "M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2ZM6 16H5q-2 0-2-2V5q0-2 2-2h9q2 0 2 2v1",
  expand: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
  collapse: "M9 3v6H3m18 0h-6V3m0 18v-6h6m-18 0h6v6",
  start: "M5 5v14M19 5 9 12l10 7Z",
  end: "M19 5v14M5 5l10 7-10 7Z",
  play: "M6 3.5 20 12 6 20.5Z",
  pause: "M6 4h4v16H6Zm8 0h4v16h-4Z",
  repeat: "M4 10V8q0-3 3-3h13m-3-3 3 3-3 3m3 6v2q0 3-3 3H4m3 3-3-3 3-3",
  trim: "M7 7l13 13M7 17 20 4M8 5.5a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm0 13a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  undo: "M9 5 3 11l6 6m-6-6h11q6 0 6 7v1",
  redo: "M15 5l6 6-6 6m6-6H10q-6 0-6 7v1",
  reset: "M3 5v6h6M3 11a9 9 0 1 1 2.4 7",
  flipx: "M12 2v20M3 18h6V6L3 18zm18 0h-6V6l6 12z",
  flipy: "M2 12h20M6 3v6h12L6 3Zm0 18v-6h12L6 21Z",
  reverse: "M3 12l8-7v14l-8-7zm10 0 8-7v14l-8-7z",
  scale: "M9 4H4v16h16v-5m-7-11h7v7m0-7L9 15",
  rotate: "M3 5v6h6M3 11a9 9 0 1 1 2.4 7M12 12h.1",
  opacity: "M12 2C9 6 5 10 5 14a7 7 0 0 0 14 0c0-4-4-8-7-12Zm0 19V2",
  copy: "M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2ZM5 16q-2 0-2-2V5q0-2 2-2h9q2 0 2 2",
  send: "M21 3 3 10l8 3 3 8 7-18zm0 0L11 13",
  keys: "M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2Zm2 4h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M8 15h8",
  close: "M5 5l14 14M5 19 19 5",
  film: "M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM7 3v18m10-18v18M3 8h4m10 0h4M3 16h4m10 0h4",
  target: "M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
};
export function icon(element, name) {
  if (element.dataset.current === name) return;
  element.dataset.current = name;
  element.setAttribute("aria-hidden", "true");
  element.innerHTML = `<svg viewBox="0 0 24 24" fill="${["play", "pause"].includes(name) ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}
export function initIcons() {
  document.querySelectorAll("[data-icon]").forEach((el) => icon(el, el.dataset.icon));
}
