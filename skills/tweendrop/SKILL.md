---
name: tweendrop
description: Extract measured UI motion from a local screen recording, TweenDrop motion link or JSON clip. Use to reproduce a transition, infer its easing or spring, retarget it to a different component, or check animation drift against a reference.
---

# TweenDrop

Resolve `scripts/tweendrop.mjs` relative to this skill. It runs on Node.js 20+ without npm packages. Video input also needs `ffmpeg` and `ffprobe` on PATH. Use a temporary working directory for intermediate files.

## Measure

For a `tweendrop/1` JSON clip or a TweenDrop `#m1.` link, start with `inspect`. Pass the link via stdin or as a quoted input in place of a filename. The script decodes it offline. Use `--tolerance 0` to keep every shared key. For a recording, locate the requested time range and inspect the first frame of that range. Choose a tight box around one distinct object, including a sliver of its boundary. Use source pixels in `left,top,width,height` order. The values below illustrate the syntax.

```sh
ffmpeg -loglevel error -ss 0.5 -i input.mp4 -frames:v 1 frame.png
node "$TD" video input.mp4 --start 0.5 --seconds 2 --fps 30 --box 68,295,78,78 > take.json
node "$TD" inspect take.json
node "$TD" timing take.json
```

`TD` denotes the absolute path to the bundled script. Video measures translation. Add `--zoom` for approximate uniform scale. Track multiple objects separately with the same start time. Sample windows are limited to 15 seconds. Low-confidence segments, occlusion and repeated icons warrant a visual check. A weak match can hold the last position. Change the initial region or split the shot if the track slips. Never infer text, rotation or opacity from the position samples.

## Transfer

```sh
node "$TD" export take.json --anchor end --trim-idle --format css
node "$TD" export take.json --format html > preview.html
```

Use `--anchor end` for entrances and `--anchor start` for departures. Preserve synchronized delays across several layers by keeping their original durations and leading holds. Use `--distance` to convert source pixels to CSS pixels when the recording is scaled. Use `--format ease` for timing alone, or `css`, `waapi`, `react` and `gsap` for the actual trajectory. Keep the measured nonuniform timestamps with linear interpolation. The optional spring estimate and fitted Bézier approximate a scalar projection, so check their fit before substituting them for a curved path.

When asked for a shareable result, `--format link` encodes the exported numeric motion in a URL. Anyone with that URL can read the keys. Return the link to the requester and keep private motion out of public posts.

Apply to the requested component in its existing framework. Keep existing layout, transforms and interactions intact by adding a centered wrapper where appropriate. Respect reduced motion and dispose of transient animations.

## Verify

Compare clips with the same units and origin. If testing a rendered browser animation, pause it and sample actual computed poses at the reference timestamps. Compare with the edited reference, including any requested retiming or distance changes.

```sh
node "$TD" compare reference.json measured.json
```

Report the peak position error and time of worst pose only when measured. Distinguish video tracking uncertainty from replay drift. `--normalize` compares the shapes of curves independently of duration. `--max-error` and `--max-delay` are optional gates that exit with status 2 when exceeded.
