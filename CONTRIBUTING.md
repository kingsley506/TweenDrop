# Contributing

The standalone studio, unpacked extension and CLI work from a checkout. Development tools require Node.js 22.12+. FFmpeg and FFprobe enable the optional video integration test.

```sh
npm ci
npm start
```

Open the printed localhost URL. Edit `extension/ui/` for the studio and `extension/lib/` for the shared clip, tracking and export logic. Reload the extension in `chrome://extensions` after changing its manifest, popup or service worker.

## Check a change

```sh
npm test
npx playwright install chromium
npm run build
npm run test:browser
npm run benchmark
```

- `npm test` uses the built-in Node test runner. It skips the compressed video test if the FFmpeg tools are unavailable.
- `npm run build` generates `TweenDrop.html` and `skills/tweendrop/scripts/tweendrop.mjs`. Include both generated files when their sources change. Edit the source files directly.
- `npm run test:browser` checks the real editor, offline local files, video selection, drawing, playback, export, reduced motion and responsive layouts. Its recorder input is a generated canvas stream. It never records your desktop.
- `npm run benchmark` needs FFmpeg. [Measurement notes](docs/motion.md#reproduce-the-measurement) explain the three reference comparisons.
- To test the toolbar, set `CHROME_PATH` to a **Chrome for Testing 149+** executable and run `npm run test:extension`. Puppeteer loads the actual extension in a fresh profile, triggers its toolbar action on a local page, captures a known transform and tests restoration. The test does not add host privileges to the manifest.

When reporting tracking problems, include the browser, video dimensions, selected region, timestamps, and a small synthetic reproduction or a clip you can share. Keep personal recordings, page content, tokens and unrelated files out of issues and pull requests.

The core contribution constraints are reproducible measurements, a usable offline app and explicit user control over capture. New export formats should have a runnable example or playback test. Changes to the clip schema should document compatibility.

## Rebuild the public downloads

In a Git checkout with the development dependencies installed, run `npm run package`. This also needs Python 3.9+ with its standard library. It rebuilds the studio and skill, then writes the static site, three ZIPs and `SHA256SUMS` under `dist/`. It makes no deployment or network request. The packager only includes tracked paths from the extension and skill folders, plus the license and offline app. Stage new source files before packaging a local change.

Run `cd dist && shasum -a 256 -c SHA256SUMS` on macOS, or `cd dist && sha256sum -c SHA256SUMS` on Linux. To compare with published downloads, use the [published checksums](https://kingsley506.github.io/TweenDrop/SHA256SUMS). ZIP timestamps and modes are fixed. Different compression libraries may produce different ZIP bytes, so compare individual files if the local encoder differs.
