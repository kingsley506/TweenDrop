// Optional regeneration. Needs FFmpeg with libx264 and a Playwright browser.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { BOX, COUNT, FPS, FRAME, center, paint } from "../tests/fixture.js";
import { makeClip } from "../extension/lib/clip.js";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
  const page = await browser.newPage({ viewport: FRAME });
  await page.setContent('<canvas id="frame" width="800" height="450"></canvas>');
  await page.addScriptTag({ content: "window.paint = " + paint.toString() });
  const encoder = spawn(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-framerate",
      String(FPS),
      "-i",
      "pipe:0",
      "-an",
      "-vcodec",
      "libx264",
      "-crf",
      "18",
      "-g",
      "15",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "extension/demo.mp4",
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const result = once(encoder, "close");
  const frames = [];
  for (let i = 0; i < COUNT; i++) {
    const p = center(i);
    const url = await page.evaluate(
      ([point, i]) => {
        const canvas = document.querySelector("canvas");
        window.paint(canvas.getContext("2d"), point, i);
        return canvas.toDataURL();
      },
      [p, i],
    );
    if (!encoder.stdin.write(Buffer.from(url.split(",")[1], "base64")))
      await once(encoder.stdin, "drain");
    frames.push({ t: (i * 1000) / FPS, x: p.x - center(0).x, y: p.y - center(0).y });
  }
  encoder.stdin.end();
  const [code] = await result;
  if (code !== 0) throw new Error("FFmpeg failed");
  await writeFile("examples/reference.motion.json", JSON.stringify(makeClip(frames), "", 2) + "\n");
  console.log("Sample regenerated. Initial region", BOX);
} finally {
  await browser.close();
}
