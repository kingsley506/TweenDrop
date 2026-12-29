// End-to-end CPU tracking → exported CSS → browser-computed coordinates.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { trackFile } from "../bin/video.js";
import { compare, makeClip, parseClip, simplify } from "../extension/lib/clip.js";
import { render } from "../extension/lib/export.js";
import { BOX, FPS } from "../tests/fixture.js";

const truth = parseClip(await readFile("examples/reference.motion.json", "utf8"));
const raw = await trackFile("extension/demo.mp4", { box: BOX, fps: FPS, seconds: 2 });
const output = simplify(raw, 0.75);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
  const page = await browser.newPage({ reducedMotion: "no-preference" });
  await page.setContent(render(output, "html"));
  const frames = await page.evaluate(
    (times) => {
      const element = document.querySelector(".tweendrop");
      const [animation] = element.getAnimations();
      animation.pause();
      return times.map((t) => {
        animation.currentTime = t;
        const m = new DOMMatrixReadOnly(getComputedStyle(element).transform);
        return { t, x: m.e, y: m.f };
      });
    },
    truth.frames.map((f) => f.t),
  );
  const played = makeClip(frames);
  const result = {
    browser: browser.version(),
    frames: raw.frames.length,
    keys: output.frames.length,
    tracking: compare(truth, raw),
    simplification: compare(raw, output),
    replayedAtSourceTimes: compare(truth, played),
  };
  console.log(JSON.stringify(result, null, 2));
  assert.equal(result.tracking.durationDeltaMs, 0);
  assert.ok(result.tracking.maxPositionPx < 1);
  assert.ok(result.simplification.maxPositionPx <= 0.751);
  assert.ok(result.replayedAtSourceTimes.maxPositionPx < 1.75);
} finally {
  await browser.close();
}
