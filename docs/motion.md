# Motion format and measurement notes

A `tweendrop/1` clip is a piecewise-linear signal with one pose at each strictly increasing timestamp. The first sample starts at zero. The last timestamp gives the total duration. Unknown fields are discarded when a clip is ingested.

```json
{
  "format": "tweendrop/1",
  "source": "custom",
  "frames": [
    {"t": 0, "x": 0, "y": 0, "sx": 1, "sy": 1, "r": 0, "o": 1},
    {"t": 200, "x": 96, "y": -8, "sx": 1.1, "sy": 1.1, "r": 8, "o": 1},
    {"t": 310, "x": 88, "y": 0}
  ]
}
```

| Key | Meaning | Default |
| --- | --- | --- |
| `t` | Time in milliseconds, rounded to 0.001 ms | Required |
| `x`, `y` | Center translation in CSS pixels, positive right and down | Required |
| `sx`, `sy` | Nonnegative scale factors | 1 |
| `r` | Continuous clockwise degrees. Turns may exceed 360°. | 0 |
| `o` | Opacity in [0,1] | 1 |
| `q` | Optional template similarity in [0,1]. It is a heuristic score. | Omitted |

Each clip contains 2–2,000 frames and lasts 1–30,000 ms. The CLI file limit is 1 MB. Translation is limited to ±100,000 pixels, scale to 0–100 and rotation to ±100,000 degrees. Sources are `element`, `video`, `draw`, `preset` or `custom`. The data model carries no image, selector, executable callback or user text.

**Coordinate systems.** The extension samples the selected element's bounding-box center and reads its own computed 2D transform, individual scale and rotation, and opacity. Window scroll is compensated for non-fixed elements. Parent transforms, skew, reflection, nested scroll and perspective can distort the decomposition. The video tracker measures in source pixels. Convert a retina capture to layout units with `--distance 0.5` when appropriate.

**Editing.** Trim boundaries interpolate poses between samples. Smoothing uses a symmetric time-domain Gaussian filter with reduced weight for weak matches and fixed endpoints. Reverse changes time order. A start or end anchor subtracts that pose's translation. Original preserves the existing origin. Other channels remain absolute. Wrap the destination if it already has transforms.

**Simplification.** The algorithm tests every interior sample against a linear interpolation at its original timestamp. It splits at the largest error until the budget is met. This keeps pauses, reversals and overshoot that a geometry-only path reducer could drop. The weighted pose error is the maximum of

- Euclidean translation error in pixels
- 50 times the largest absolute scale error
- 50 times the absolute angle error in radians
- 100 times the absolute opacity error

Tolerance is a weighted pose metric. Its translation component is in pixels. A value of 0 retains all frames. Interpolation always uses a linear time function between neighboring keys.

## Motion links

A motion link opens the studio with a snapshot of the exported keys. The first load sets tolerance to zero and keeps the original coordinate origin, so the receiver can copy the same CSS without a second simplification pass. A custom image falls back to a built-in tile. The recording, page, filename, source type, undo history and image data are omitted.

The link is generated locally. The browser excludes the fragment from the HTTP request to the static site. Anyone with the complete URL can decode it, including applications that handle your clipboard, messages or browser history. Use **Import → Open link** in the offline app when offline. To preserve every raw sample, set the sender's tolerance to zero before generating the link or saving JSON.

The [codec](../extension/lib/link.js) uses `#m1.` followed by unpadded base64url. The first two bytes identify the built-in shape and the present numeric channels. A variable length integer gives the frame count. Each active column stores signed integer deltas in chronological order, with the same precision as the JSON format. Optional quality uses a separate sentinel for omitted samples. The decoder validates clip bounds and requires a canonical round trip. Unknown links are never fetched.

The complete link is limited to 8,000 characters. Some chat clients truncate long messages. For more than 2,048 characters, the studio suggests keeping a JSON file as a fallback. The exporter never discards extra keys just to fit a link.

## Tracking video

A crop around the target becomes an RGB template. Each sample is decoded at up to 900 pixels on the longest side. A sparse local search around predicted motion selects candidates. Bilinear sampling on a denser grid refines the best positions, including fractional pixel offsets. A weak local match triggers a wider search. Optional scale estimation considers a sequence of uniform multipliers. Results are converted back to source pixels.

The match score decays with color error relative to template contrast. The tracker holds its last position below 0.44 and highlights scores below 0.55. A wrong but similar-looking object can score highly. Check visually. In the review view, click the correct center to fix just the displayed sample. Re-run with a different box if a whole segment drifts. The tracker assumes one mostly stable appearance and does not estimate 3D pose, separate camera motion or recover hidden objects.

Studio video seeks use an evenly spaced time grid. Variable-frame-rate footage and compressed keyframe seeking depend on the decoder. The CLI uses FFmpeg's fps filter. Both sample the end time when a frame is available, up to 15 seconds per pass. For a clip with more than one target, process each one with common time bounds and retain the leading holds.

## Extracting timing

**Ease** projects motion onto the start-to-end displacement. Near-closed paths use cumulative arc length. With negligible travel, the strongest endpoint change in scale, rotation or opacity provides a scalar. A returning pulse uses cumulative pose distance. A static clip has no inferred timing curve.

The CSS `linear()` output keeps the projected samples. A separate cubic Bézier fit searches the two X handles, then solves least squares for the Y handles, preserving possible overshoot. The reported peak error is evaluated at the input knots and a uniform grid. One scalar curve cannot describe a looping 2D path.

For a curve with overshoot, the optional spring fit searches the decaying sinusoidal unit-step response for a unit mass with zero initial velocity. It reports a candidate only if the sampled peak residual is ≤4 percentage points and RMS residual is ≤2 points. Parameters approximate the observed curve and may differ from an author's original physics.

## Reproduce the measurement

Use Node.js 22.12+ for the development tools, a Chromium browser and FFmpeg with FFprobe.

```sh
npm ci
npx playwright install chromium
npm run benchmark
```

Set `CHROME_PATH` to a local Chrome for Testing executable to use that instead. The [benchmark](../scripts/benchmark.js) reads the [sample video](../extension/demo.mp4) and tracks `68,295,78,78` at 30 Hz from 0 through 2 seconds. It compares against the known positions produced by [the independent fixture](../tests/fixture.js), then measures a real CSS animation at those 61 times. `npm run sample` regenerates both assets using a browser canvas and the FFmpeg libx264 encoder.

| Measurement | Peak px | RMS px |
| --- | ---: | ---: |
| Raw track against known centers | 0.24324 | 0.10503 |
| 40 keys against the raw track | 0.71163 | 0.27209 |
| CSS playback against known centers | 0.81765 | 0.28727 |

Reference run on macOS arm64 with Chrome for Testing 153.0.8010.36 and FFmpeg 4.4. This is a deterministic synthetic demonstration with a contrasting tile. It is not a general accuracy guarantee.

**CLI comparison** uses the union of both sets of knots. The shorter signal holds its last value. Squared translation error is integrated exactly over each linear interval. `--normalize` aligns durations before comparison. The duration delta is still reported. `--max-error` checks the weighted pose metric and `--max-delay` checks the absolute duration difference in milliseconds. The process exits 0 for success, 1 for invalid input or an operational error and 2 for exceeded thresholds.

**Studio verification** installs the generated CSS on an isolated element, pauses its animation and reads the computed matrix at every edited input time and each midpoint. It reports translation, changes of the two 50-pixel basis vectors, and opacity percentage points separately. Its RMS is the arithmetic RMS of those probes. The reference here is the edited clip before simplification. Video tracking quality is a separate question.
