import { makeClip, edit, activeRange, simplify } from "./lib/clip.js";

// Only the most recent take is kept, in browser-session storage.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !sender.tab || msg?.type !== "tweendrop-capture") return;
  (async () => {
    const raw = makeClip(msg.frames, "element");
    const [from, to] = activeRange(raw);
    const clipboard = simplify(edit(raw, { from, to }), 0.75);
    await chrome.storage.session.set({ raw, clipboard });
    await chrome.tabs.create({ url: chrome.runtime.getURL("index.html#capture") });
    reply({ ok: true });
  })().catch((e) => reply({ ok: false, error: e.message }));
  return true;
});
