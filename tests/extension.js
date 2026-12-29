// Optional full-toolbar smoke test: Chrome for Testing >=149, puppeteer-core >=26.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import puppeteer from "puppeteer-core";
import { serve } from "../scripts/serve.js";
import { analyze } from "../extension/lib/clip.js";

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH,
  pipe: true,
  headless: true,
  enableExtensions: [resolve("extension")],
});
const { server, url } = await serve();
try {
  const ext = [...(await browser.extensions()).values()].find((x) => x.name.startsWith("TweenDrop"));
  assert.ok(ext?.enabled);
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(url);
  await page.setContent(`<style>body{padding:100px}button{width:100px;height:60px}
    #target{margin-top:180px;transform:translateX(3px)}</style>
    <button id="sample">local-only-label</button><br><button id="target">Target</button>`);
  await page.evaluate(() => {
    window.hits = 0;
    for (const el of document.querySelectorAll("button")) el.onclick = () => window.hits++;
  });
  async function openPopup() {
    await page.bringToFront();
    await ext.triggerAction(page);
    const t = await browser.waitForTarget((t) => t.url().includes(ext.id + "/popup.html"), {
      timeout: 6000,
    });
    const p = await t.asPage();
    await p.waitForSelector("#capture");
    return p;
  }
  let popup = await openPopup();
  await popup.select("#length", "2 s");
  await popup.click("#capture");
  await page.waitForSelector("[data-tweendrop]");
  await page.click("#sample");
  assert.equal(await page.evaluate(() => window.hits), 0, "selection click must not activate the page");
  await page.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 850));
    const anim = document.querySelector("#sample").animate(
      [
        { transform: "translate(0px,0px) rotate(0deg) scale(1)", opacity: 1 },
        { transform: "translate(200px,60px) rotate(220deg) scale(1.3)", opacity: 0.5 },
      ],
      { duration: 700, fill: "forwards" },
    );
    await anim.finished;
  });
  const studioTarget = await browser.waitForTarget((t) => t.url().endsWith("/index.html#capture"), {
    timeout: 6000,
  });
  const studio = await studioTarget.asPage();
  await studio.waitForSelector("#send:not([hidden])");
  const { raw, clipboard } = await studio.evaluate(() =>
    chrome.storage.session.get(["raw", "clipboard"]),
  );
  const stats = analyze(raw);
  console.log("Sampled", stats.frames, "frames", stats.deltaPx, stats.ranges.r, stats.ranges.o);
  assert.ok(!JSON.stringify(raw).includes("local-only-label"));
  assert.ok(Math.abs(stats.deltaPx[0] - 200) < 0.1 && Math.abs(stats.deltaPx[1] - 60) < 0.1);
  assert.ok(Math.abs(stats.ranges.r[1] - 220) < 0.1);
  assert.ok(Math.abs(stats.ranges.sx[1] - 1.3) < 0.01);
  assert.deepEqual(stats.ranges.o, [0.5, 1]);
  assert.ok(clipboard.frames.at(-1).t < raw.frames.at(-1).t);
  await studio.waitForFunction(() => document.querySelector("#preset").value === "custom");
  await studio.click("#send");
  await studio.waitForSelector("#toast:not([hidden])");
  popup = await openPopup();
  await popup.waitForSelector("#paste:enabled");
  await popup.click("#paste");
  await page.waitForSelector("[data-tweendrop]");
  await page.click("#target");
  await page.waitForFunction(() => document.querySelector("#target").getAnimations().length > 0);
  const mid = await page.evaluate(() => {
    const el = document.querySelector("#target");
    for (const animation of el.getAnimations())
      animation.currentTime = animation.effect.getTiming().duration * 0.5;
    return {
      x: new DOMMatrix(getComputedStyle(el).transform).e,
      opacity: Number(getComputedStyle(el).opacity),
    };
  });
  console.log("Preview at half time", mid);
  assert.ok(Math.abs(mid.x - 103) < 20);
  assert.ok(mid.opacity < 0.94 && mid.opacity > 0.55);
  await page.waitForSelector("[data-tweendrop]", { hidden: true });
  const end = await page.evaluate(() => {
    const el = document.querySelector("#target");
    return [
      window.hits,
      new DOMMatrix(getComputedStyle(el).transform).e,
      el.getAnimations().length,
      getComputedStyle(el).opacity,
    ];
  });
  assert.deepEqual(end, [0, 3, 0, "1"]);
  popup = await openPopup();
  await popup.click("#capture");
  await page.waitForSelector("[data-tweendrop]");
  await page.keyboard.press("Escape");
  await page.waitForSelector("[data-tweendrop]", { hidden: true });
  await page.click("#target");
  assert.equal(await page.evaluate(() => window.hits), 1);
  console.log("✓ Toolbar → activeTab → sample → edit → preview → restore → cancel");
} finally {
  server.close();
  await browser.close();
}
