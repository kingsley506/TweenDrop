import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
const root = new URL("../extension/", import.meta.url);
const types = {
  html: "text/html",
  js: "text/javascript",
  png: "image/png",
  svg: "image/svg+xml",
  css: "text/css",
  mp4: "video/mp4",
  json: "application/json",
};

export async function serve(port = 0) {
  const server = createServer(async (req, res) => {
    try {
      const name = new URL(req.url, "http://localhost").pathname.slice(1) || "index.html";
      if (!/^[\w.-]+(\/[\w.-]+)*$/.test(name) || name.includes("..")) throw Error();
      const type = types[name.split(".").at(-1)];
      if (typeof type !== "string") throw Error();
      const buf = await readFile(fileURLToPath(new URL(name, root)));
      res.setHeader("Content-Type", type);
      res.setHeader("Cache-Control", "no-store");
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
      if (range) {
        const start = Number(range[1]),
          end = Math.min(buf.length - 1, range[2] ? Number(range[2]) : buf.length - 1);
        if (start > end) {
          res.writeHead(416);
          res.end();
          return;
        }
        res.writeHead(206, {
          "Content-Range": `bytes ${start}-${end}/${buf.length}`,
          "Content-Length": end - start + 1,
        });
        res.end(buf.subarray(start, end + 1));
      } else {
        res.setHeader("Accept-Ranges", "bytes");
        res.end(buf);
      }
    } catch {
      res.writeHead(404);
      res.end("Not found");
    }
  });
  await new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return { server, url: "http://127.0.0.1:" + server.address().port + "/" };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await serve(Number(process.env.PORT ?? 4173));
  console.log("TweenDrop · " + url);
}
