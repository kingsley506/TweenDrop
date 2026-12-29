import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const output = await build({
  entryPoints: ["extension/ui/studio.js"],
  bundle: true,
  minify: true,
  write: false,
  format: "iife",
  target: ["chrome109", "safari16.4", "firefox115"],
  legalComments: "none",
});
const text = (name) => readFile("extension/" + name, "utf8");
const data = async (name, mime) =>
  "data:" + mime + ";base64," + (await readFile("extension/" + name)).toString("base64");
const icon = await data("icons/mark.svg", "image/svg+xml");
const source = output.outputFiles[0].text;
if (!source.includes('"demo.mp4"')) throw new Error("Missing demo asset");
const js = source
  .replace('"demo.mp4"', JSON.stringify(await data("demo.mp4", "video/mp4")))
  .replace(/<\/script/gi, "<\\/script");
const css = await text("ui/studio.css");
const page = (await text("index.html"))
  .replace("default-src 'self';", "default-src 'none'; script-src 'unsafe-inline';")
  .replaceAll("icons/mark.svg", icon)
  .replace('<link rel="stylesheet" href="ui/studio.css">', () => "<style>" + css + "</style>")
  .replace('<script type="module" src="ui/studio.js"></script>', () => "<script>" + js + "</script>");
await writeFile("TweenDrop.html", page);
console.log(
  "Wrote TweenDrop.html · " +
    Math.ceil(Buffer.byteLength(page) / 1024) +
    " KiB · offline, sample included",
);

await build({
  entryPoints: ["bin/tweendrop.js"],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  outfile: "skills/tweendrop/scripts/tweendrop.mjs",
  banner: { js: "// Generated from bin/ and extension/lib/. Run npm run build to regenerate." },
  legalComments: "none",
});
console.log("Bundled the standalone agent skill CLI.");
