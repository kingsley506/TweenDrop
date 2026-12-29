<div align="center">

# TweenDrop

**Copy motion from a screen recording or a live web element. Paste it into code or an AI coding assistant.**

**[Open studio ↗](https://kingsley506.github.io/TweenDrop/?lang=en)** · **[Try the sample video](https://kingsley506.github.io/TweenDrop/?lang=en#demo)** · [Chrome extension](https://kingsley506.github.io/TweenDrop/TweenDrop-Chrome.zip) · [Agent skill & MCP](docs/agents.md) · [中文说明](README.zh-CN.md)

![An orange tile in a recording and a Send button animated by the exported CSS travel along the same path, side by side.](docs/transfer.gif)

</div>

“Make it feel like this” is a hard prompt. **At 833 ms, move 220 px right and 230 px up** gives your coding assistant something it can implement and check.

TweenDrop tracks a target, turns its motion into editable keyframes and measures how closely the exported CSS plays back. The tracker runs locally. No account, API key, model download or backend.

[Edit the Send button from the GIF ↗](https://kingsley506.github.io/TweenDrop/#m1.AYcoAOqIBNaRCMCaDNaRCOqIBOqIBNaRCOqIBOyIBOqIBOqIBOyIBOqIBMCaDOqIBOyIBOqIBOqIBOyIBOqIBOqIBOyIBKqjEOqIBOyIBNSRCNaRCNaRCOqIBNaRCOqIBNaRCNSRCMCaDNaRCOqIBNaRCNaRCOqIBADsBug5hLwB_rsB3nLedrqSAtSVAeCdAaKoAeCwAai0AYi-AcLWBOzRAdLXAYbaAfrcAZTeAczfAeLiAdjkAbCMB-jgAcTeAaq0A4ysA-qVA7DBAdbzAtquAarEAqyiApTvAoa7AcxKlHLaPJAFALUDnx2bYtVrm0bFU6neAaePAeuqAe_EAd3gAfX4Aa-RAtXhBoGIAp_wAb_EAbWYAe1gjyvABZ4otNMCoD66I4kF01bbW6sdwgS2K5CQAdTWAfzuAurZAdhdyosBgEnsBtIPXwI5FAkCAAEAIhUKBAsWEwgEEh0BAggEEAsFAwoRAgQLDA0ZFhAo) · Open the link and press **Space** to replay the 40 measured keyframes.

## Try it in 30 seconds

1. [Open the studio](https://kingsley506.github.io/TweenDrop/?lang=en) or [download the offline app](https://kingsley506.github.io/TweenDrop/TweenDrop-Offline.zip). For the offline version, unzip and open **`TweenDrop.html`**.
2. Click **Try video tracking → Track motion → Use motion**. The sample comes with a target already selected.
3. Swap the icon for a button. Press **Space**. Change the duration, mirror the path or anchor it at the end.
4. Copy the CSS, open **Ease** for just the timing curve, or use **Copy for AI**. Click **Verify CSS** to check the browser's actual interpolation.

![TweenDrop studio with a paper plane, motion trail, timeline, channel controls and generated CSS](docs/studio.png)

## Three ways in

| Input | What you get |
| --- | --- |
| **Video or screen capture** | Draw a box around one object. Track X/Y, optionally estimate uniform scale, scrub weak matches and click to repair individual samples. |
| **Live web element** | Use the Chrome extension to sample center position, 2D scale, rotation and opacity. Preview the result on another element, even on a different site. |
| **Your own gesture** | Click Draw and drag. Your pauses, accelerations and turns become keyframes. Drop a previous motion JSON back in to continue editing. |

### Pick a web element

1. [Download the extension](https://kingsley506.github.io/TweenDrop/TweenDrop-Chrome.zip) and unzip it. Go to `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select the folder containing `manifest.json`. In a source checkout this is **`extension/`**.
2. On an ordinary web page, open TweenDrop and click **Pick & record**. Hover to highlight. Use ↑/↓ to move through nested elements. Click to select, then trigger the animation after the short countdown. Press **Enter** to finish early or **Esc** to cancel.
3. The studio opens automatically. Edit, then choose **Send to extension clipboard**. On a target page, choose **Preview on this page** and click the destination. The temporary effect clears after one play.

The extension requests `activeTab`, `scripting` and `storage`. It has no standing host permissions. It keeps the latest numeric take and preview in browser-session storage. Browser-internal pages and extension stores restrict injection.

## Put an editable motion in an issue

Click **Share → Copy link**. A teammate can open the motion, tweak it and export working code. With the offline file open, choose **Import → Open link**. The keyframes live after the `#` in the link. There is no upload step. Anyone with the link can read the motion, so keep private links out of public issues. Your recording, file paths and custom preview image stay out.

[How sharing works](docs/motion.md#motion-links) · [Reproducible CLI handoff](docs/agents.md#receive-a-motion-link)

## Use it with an agent

Click the arrow beside **Copy for AI** to inspect the brief. It contains timed numeric poses, transform order and replay checks. Paste it with a concrete target.

> Apply this to the cart badge when a product is added. Keep its current colors and click handler. Verify the replay at the supplied timestamps.

The [standalone skill](https://kingsley506.github.io/TweenDrop/TweenDrop-Skill.zip) lets an agent measure local recordings directly. The [stdio MCP server](docs/agents.md) offers `read_motion_link`, `inspect_motion`, `fit_easing`, `export_motion` and `compare_motion`. Both share the editor's motion format.

[Skill instructions](skills/tweendrop/SKILL.md) · [Download source](https://github.com/kingsley506/TweenDrop/archive/refs/heads/main.zip) · [ZIP checksums](https://kingsley506.github.io/TweenDrop/SHA256SUMS)

## Use the CLI

Node.js 20+ runs the CLI directly. Only video decoding requires `ffmpeg` and `ffprobe` on your PATH. No npm install for these commands.

```sh
git clone --depth 1 https://github.com/kingsley506/TweenDrop.git
cd TweenDrop

# The bundled two-second recording. Box = left, top, width, height in source pixels.
node bin/tweendrop.js video extension/demo.mp4 --box 68,295,78,78 --seconds 2 > take.json
node bin/tweendrop.js inspect take.json

# Reuse the same flight at half the distance in a standalone preview.
node bin/tweendrop.js export take.json --format html --distance 0.5 > preview.html
node bin/tweendrop.js export take.json --format css > motion.css
node bin/tweendrop.js export take.json --format ease > timing.css

# Check against the independent reference. Exit 2 if either limit is exceeded.
node bin/tweendrop.js compare examples/reference.motion.json take.json --max-error 1 --max-delay 1
```

No FFmpeg handy? Substitute [`examples/reference.motion.json`](examples/reference.motion.json) for `take.json` in the export commands.

| Output | Use it for |
| --- | --- |
| `css` · `waapi` | CSS keyframes on a fresh `.tweendrop` wrapper, or a cancellable Web Animations function. |
| `ease` | Reuse the feel on a different property. Get CSS `linear()`, an approximate cubic Bézier with its error, and a spring estimate when the samples support one. |
| `react` · `gsap` | A Motion for React component or a GSAP timeline with cleanup. Install `motion` or `gsap` in the consuming app. |
| `link` | Share the exported keyframes in a link anyone can edit. |
| `json` · `html` · `prompt` | Portable numeric clip, standalone runnable preview, or compact coding brief in English or Chinese. |

Run `node bin/tweendrop.js --help` for trim, channel selection, anchor, direction, smoothing and export options.

## How close is the replay?

The GIF above uses the [included MP4](extension/demo.mp4). A separate rendering function supplies [61 known centers](examples/reference.motion.json). The benchmark decodes the video, tracks the tile, simplifies 61 samples to 40 keys, then pauses the generated CSS animation at every reference timestamp and reads its computed transform.

| Stage | Largest position error |
| --- | ---: |
| Tracked video vs. known centers | 0.24 px |
| Simplified keys vs. tracked data | 0.71 px |
| Browser CSS replay vs. known centers | **0.82 px** |

One clean, synthetic test clip on Chrome for Testing 153 and FFmpeg 4.4. Results vary with the decoder, motion and selection. [Reproduce the benchmark and read the error definitions](docs/motion.md#reproduce-the-measurement).

## Where it works best

- Choose a distinct object that stays visible. The RGB tracker can lose a target during occlusion, strong rotation, shape changes or a cut. Similar-looking objects can fool it. Review the overlay.
- The studio handles one target per take and up to 15 seconds of video per pass. Video positions are in source pixels. For a 2× recording, start with **Distance = 50%**.
- The picker measures visible 2D motion. Perspective, skew, nested coordinate systems, scrolling and layout changes may need manual adjustment. Use a fresh wrapper to protect existing transforms.
- Your preview image, page text and source video stay out of exports. **Copy for AI** only writes to your clipboard. You decide what to share. Use recordings and pages you have permission to analyze.

[Motion format & algorithms](docs/motion.md) · [Agent setup](docs/agents.md) · [Development and tests](CONTRIBUTING.md) · [MIT](LICENSE)
