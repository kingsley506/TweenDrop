import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { serve } from "../scripts/serve.js";
import { compare, parseClip, sample } from "../extension/lib/clip.js";
import { motionLink, readMotionLink } from "../extension/lib/link.js";
import { PRESETS } from "../extension/lib/presets.js";
import { render } from "../extension/lib/export.js";
import { transform } from "esbuild";

const { server, url } = await serve();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const offline = pathToFileURL(resolve("TweenDrop.html")).href;
const errors = [];
const reference = parseClip(await readFile("examples/reference.motion.json", "utf8"));
const log = (text) => console.log("✓ " + text);
const pageFor = async (opts = {}) => {
  const page = await browser.newPage({ locale: "en", viewport: { width: 1280, height: 800 }, ...opts });
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 256));
  });
  page.on("request", (r) => {
    if (/^https?:/.test(r.url()) && !r.url().startsWith(url))
      errors.push("Unexpected request " + r.url());
  });
  return page;
};
async function json(page) {
  await page.click('[data-format="json"]');
  await page.click("#inspect");
  const input = await page.textContent("#fullCode");
  await page.keyboard.press("Escape");
  return parseClip(input);
}
async function change(page, id, value) {
  await page.fill("#" + id, String(value));
  await page.press("#" + id, "Enter");
}
async function makeStroke(page, id, points) {
  const b = await page.locator(id).boundingBox();
  const map = ([x, y]) => [b.x + b.width * x, b.y + b.height * y];
  await page.mouse.move(...map(points[0]));
  await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(...map(point), { steps: 5 });
  await page.mouse.up();
}
try {
  const p = await pageFor();
  await p
    .context()
    .grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(url).origin });
  await p.goto(url);
  assert.match(await p.textContent("#stats"), /keys/);
  await p.click("#agent");
  const brief = await p.evaluate(() => navigator.clipboard.readText());
  assert.match(brief, /2200 ms/);
  assert.doesNotMatch(brief, /http|file:|data:image/);
  await p.click("#start");
  await p.click("#play");
  await p.waitForFunction(() => parseFloat(document.querySelector("#clock").value) > 0.1);
  await p.click("#play");
  await p.click("#end");
  await change(p, "duration", 850);
  await change(p, "distance", 60);
  await p.click("#reverse");
  await p.click('[data-anchor="end"]');
  const out = await json(p);
  assert.equal(out.frames.at(-1).t, 850);
  assert.equal(out.frames.at(-1).x, 0);
  assert.ok(Math.abs(out.frames[0].x - 558 * 0.6) < 0.01);
  await p.click("#undo");
  assert.equal(await p.getAttribute('[data-anchor="start"]', "aria-pressed"), "true");
  await p.click("#redo");
  assert.equal(await p.getAttribute('[data-anchor="end"]', "aria-pressed"), "true");
  await p.click("#reset");
  assert.equal(await p.inputValue("#duration"), "2200");
  await p.click('[data-channel="y"]');
  assert.ok((await json(p)).frames.every((f) => f.y === 0));
  await p.click("#reset");
  const [download] = await Promise.all([p.waitForEvent("download"), p.click("#download")]);
  const saved = parseClip(await readFile(await download.path(), "utf8"));
  assert.deepEqual(saved, await json(p));
  log("Clipboard, playback, retiming, direction, channel toggles, history and JSON download");
  for (const id of ["flight", "bounce", "spring", "reveal"]) {
    await p.selectOption("#preset", id);
    await p.click("#verify");
    assert.ok(parseFloat(await p.textContent("#peakPosition")) <= 0.76);
    await p.click("#accurate");
    const err = parseFloat(await p.textContent("#peakPosition"));
    assert.ok(err < 0.02, `${id} CSS error: ${err}`);
    await p.keyboard.press("Escape");
  }
  await p.selectOption("#preset", "spring");
  await p.click('[data-format="ease"]');
  await p.click("#inspect");
  assert.match(await p.textContent("#fullCode"), /Spring estimate/);
  await p.keyboard.press("Escape");
  log("Actual CSS interpolation at all source times and midpoints across four presets");
  await p.click("#draw");
  await makeStroke(p, "#preview", [
    [0.1, 0.6],
    [0.25, 0.3],
    [0.48, 0.45],
    [0.7, 0.7],
    [0.9, 0.4],
  ]);
  const drawn = await json(p);
  assert.equal(drawn.source, "draw");
  assert.ok(drawn.frames.length >= 4);
  await p.click("#language");
  assert.equal(await p.getAttribute("html", "lang"), "zh-CN");
  await p.click("#language");
  await p.click("#expand");
  await p.keyboard.press("Escape");
  assert.equal(await p.locator(".focus").count(), 0);
  await p.setInputFiles("#file", "examples/reference.motion.json");
  await p.waitForFunction(() => document.querySelector("#duration").value === "2000");
  await makeStroke(p, "#graph", [
    [0.017, 0.58],
    [0.21, 0.58],
  ]);
  assert.ok(Number(await p.inputValue("#duration")) < 1800);
  await p.click("#undo");
  assert.equal(await p.inputValue("#duration"), "2000");
  await p.setInputFiles("#art", "extension/icons/128.png");
  await p.waitForSelector('[data-shape="custom"][aria-pressed=true]');
  assert.ok(!(await p.textContent("#code")).includes("data:image"));
  const sent = await json(p);
  await p.click("#share");
  const urlText = await p.inputValue("#motionURL");
  assert.deepEqual(readMotionLink(urlText).clip.frames, sent.frames);
  assert.equal(readMotionLink(urlText).shape, "tile");
  await p.click("#linkCopy");
  await p.waitForSelector("#linkDialog", { state: "hidden" });
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), urlText);
  const receiver = await pageFor({ locale: "zh-CN", viewport: { width: 320, height: 640 } });
  await receiver.context().setOffline(true);
  await receiver.goto(offline + new URL(urlText).hash);
  assert.deepEqual((await json(receiver)).frames, sent.frames);
  assert.equal(await receiver.inputValue("#tolerance"), "0");
  await receiver.click("#share");
  assert.equal(await receiver.inputValue("#motionURL"), urlText);
  assert.equal(
    await receiver.evaluate(
      () =>
        document.querySelector("#linkDialog").scrollWidth <=
        document.querySelector("#linkDialog").clientWidth,
    ),
    true,
  );
  await receiver.keyboard.press("Escape");
  await receiver.click("#import");
  await receiver.fill("#importURL", "https://example.org/invalid");
  await receiver.click("#readLink");
  assert.match(await receiver.textContent("#toast"), /无法打开/);
  assert.equal(await receiver.isVisible("#openDialog"), true);
  const spring = PRESETS.spring();
  await receiver.fill("#importURL", motionLink(spring, "button"));
  await receiver.press("#importURL", "Enter");
  assert.deepEqual((await json(receiver)).frames, spring.frames);
  assert.equal(await receiver.getAttribute('[data-shape="button"]', "aria-pressed"), "true");
  await receiver.close();
  log("Share exact exported keys, leave custom artwork out, and open the link offline on mobile");

  await p.setInputFiles("#file", {
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"html":"<script>"}'),
  });
  await p.waitForFunction(() =>
    document.querySelector("#toast").textContent.startsWith("Cannot import"),
  );
  log(
    "Drawing, language switch, trim handles, custom preview, local import and invalid JSON rejection",
  );
  await p.close();

  const demo = await pageFor();
  await demo.goto(offline);
  await demo.context().setOffline(true);
  await demo.click("#import");
  await demo.click("#tryDemo");
  await demo.click("#track");
  await demo.waitForSelector("#useTake:visible", { timeout: 25000 });
  assert.match(await demo.textContent("#feedback"), /61 samples · 0 weak/);
  await demo.click("#useTake");
  await demo.click("#verify");
  await demo.click("#accurate");
  await demo.keyboard.press("Escape");
  const actual = await json(demo),
    err = compare(reference, actual);
  console.log("Offline MP4", err);
  assert.equal(actual.frames.length, 61);
  assert.ok(err.maxPositionPx < 1);
  await demo.setInputFiles("#file", "extension/demo.mp4");
  await demo.waitForFunction(() =>
    document.querySelector("#feedback").textContent.includes("Drag to select"),
  );
  await makeStroke(demo, "#overlay", [
    [68 / 800, 295 / 450],
    [146 / 800, 373 / 450],
  ]);
  await demo.click("#track");
  await demo.waitForSelector("#useTake:visible", { timeout: 25000 });
  await demo.click("#vprev");
  const overlay = await demo.locator("#overlay").boundingBox();
  await demo.mouse.click(overlay.x + 0.8 * overlay.width, overlay.y + 0.5 * overlay.height);
  await demo.click("#again");
  await demo.keyboard.press("Escape");
  assert.ok(await demo.locator("#mediaDialog").isHidden());
  log("Standalone offline MP4, manual region, sample repair, retry, cleanup");
  await demo.close();

  // Synthetic 30fps tab video exercises the actual browser MediaRecorder and
  // duration recovery without asking to capture the tester's desktop.
  const rec = await pageFor();
  await rec.addInitScript(() => {
    navigator.mediaDevices.getDisplayMedia = async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 400;
      canvas.height = 200;
      const c = canvas.getContext("2d");
      let n = 0;
      const id = setInterval(() => {
        c.fillStyle = "#fff";
        c.fillRect(0, 0, 400, 200);
        c.fillStyle = "#ec5e34";
        c.fillRect(20 + (n++ % 80), 80, 32, 32);
      }, 33);
      const stream = canvas.captureStream(30);
      window.mockStream = stream;
      setTimeout(() => clearInterval(id), 4000);
      return stream;
    };
  });
  await rec.goto(url);
  await rec.click("#record");
  await rec.waitForFunction(() => document.querySelector("#record").textContent.includes("14s"));
  await rec.click("#record");
  await rec.waitForFunction(
    () => document.querySelector("#feedback").textContent.includes("Drag to select"),
    null,
    { timeout: 18000 },
  );
  assert.ok(
    await rec.evaluate(() => window.mockStream.getTracks().every((t) => t.readyState === "ended")),
  );
  await rec.keyboard.press("Escape");
  await rec.close();
  log("Screen recorder on a synthetic stream, track shutdown and WebM decode");

  for (const [width, height, locale] of [
    [320, 670, "zh-CN"],
    [390, 840, "en"],
    [768, 1024, "zh-CN"],
    [960, 720, "en"],
    [1280, 800, "zh-CN"],
    [1440, 900, "en"],
  ]) {
    const page = await pageFor({ viewport: { width, height }, locale, reducedMotion: "reduce" });
    await page.goto(offline);
    const overflow = await page.evaluate(() =>
      [
        document.body,
        ...document.querySelectorAll(
          ".toolbar,.time,.formats,.timeline,main,.settings,.desk,.transport,.legend,.stage-top",
        ),
      ]
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.className || el.tagName),
    );
    assert.deepEqual(overflow, [], `${width} overflow: ${overflow}`);
    await page.click("#play");
    assert.ok(await page.isVisible("#toast"));
    await page.close();
  }
  log("Six responsive layouts and reduced motion");
  const preview = await pageFor();
  const clip = PRESETS.flight();
  await preview.setContent(render(clip, "html"));
  const result = await preview.evaluate(() => {
    const el = document.querySelector(".tweendrop"),
      a = el.getAnimations()[0];
    a.pause();
    a.currentTime = 1300;
    const m = new DOMMatrix(getComputedStyle(el).transform);
    return [m.e, m.f];
  });
  const point = sample(clip, 1300);
  assert.ok(Math.hypot(result[0] - point.x, result[1] - point.y) < 0.01);
  await preview.addScriptTag({ content: render(clip, "waapi") });
  assert.equal(
    await preview.evaluate(
      () => window.playTweenDrop(document.querySelector("#stage")).effect.getTiming().duration,
    ),
    2200,
  );
  await transform(render(clip, "react"), { loader: "jsx" });
  await transform(render(clip, "gsap"), { loader: "js" });
  await preview.close();
  log("Standalone HTML and Web Animations playback, React and GSAP syntax");
  assert.deepEqual(errors, []);
  log("No uncaught page errors or unexpected HTTP requests");
} finally {
  await browser.close();
  server.close();
}
