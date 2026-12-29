# TweenDrop for coding agents

[English overview](../README.md) · [中文说明](../README.zh-CN.md)

## Paste a measured brief

In the studio, click the arrow next to **Copy for AI** to inspect the brief. The button copies an instruction and rows of numbers. The row order is `[t_ms, x_px, y_px, scaleX, scaleY, rotation_deg, opacity]`. Tell the agent what to animate and when to trigger it.

> Apply this to the new-item badge in CartButton. Keep the button clickable. Wrap the badge so its own transform survives. Report replay drift at the supplied times.

In the CLI, `node bin/tweendrop.js export examples/reference.motion.json --format prompt` produces the same representation. Add `--lang zh` for a Chinese brief.

## Receive a motion link

The CLI, the bundled skill and MCP all decode TweenDrop links on the device. A link carries exported keyframes. It omits the original recording, page, file name, custom artwork and the sender's edit history. Keep the full link private if the motion is sensitive.

```sh
node bin/tweendrop.js export examples/reference.motion.json --format link > motion-link.txt
node bin/tweendrop.js inspect - < motion-link.txt
node bin/tweendrop.js export - --format react --tolerance 0 < motion-link.txt > TweenDrop.jsx
```

You can also pass a quoted link directly in place of the input file. For an agent reading an issue, use `read_motion_link` with `{"link":"…"}`, then feed the returned clip to `export_motion`. Use `tolerance: 0` to preserve every shared key. To create another editable link, set the export format to `link`. Generating a link does not post it anywhere.

## Give an agent the skill

The [tweendrop skill](../skills/tweendrop) is self-contained. [Download the skill ZIP](https://kingsley506.github.io/TweenDrop/TweenDrop-Skill.zip) or use a source checkout. Copy the whole `skills/tweendrop` directory, including its `scripts` folder, into your client's skills directory. For a single repository, use `.agents/skills/tweendrop/` for Codex or `.claude/skills/tweendrop/` for Claude Code. Open the project in a new session so the client can discover it. The bundled script runs with Node.js 20+. Decoding recordings also needs FFmpeg and FFprobe.

Try this from a checkout of the repo.

> Use the tweendrop skill. Measure the moving tile in extension/demo.mp4. Start at 0 seconds, select x=68, y=295, width=78, height=78 and track for 2 seconds at 30 fps. Generate a standalone HTML preview. Compare the measured clip with examples/reference.motion.json.

To check the bundled script independently, run `node skills/tweendrop/scripts/tweendrop.mjs --help`. It is built from the same code as `bin/tweendrop.js`.

## Local MCP server

Use the direct Node command for stdio. The server reads JSON-RPC from stdin and writes responses to stdout. It accepts inline numeric clips and TweenDrop motion links. It has no file-reading tool, network listener or automatic browser access. The host agent can read a user-selected JSON file and pass its object as an argument. Keep video decoding in the CLI or studio.

### Codex TOML

```toml
[mcp_servers.tweendrop]
command = "node"
args = ["/absolute/path/to/TweenDrop/bin/mcp.js"]
```

### Clients with an `mcpServers` JSON configuration

```json
{
  "mcpServers": {
    "tweendrop": {
      "command": "node",
      "args": ["/absolute/path/to/TweenDrop/bin/mcp.js"]
    }
  }
}
```

Replace the path with your local checkout. The [bundled CLI](../skills/tweendrop/scripts/tweendrop.mjs) also accepts `mcp` as a subcommand. Use one launch method.

| Tool | Inputs | Result |
| --- | --- | --- |
| `read_motion_link` | `link` | Numeric clip decoded locally, no HTTP request |
| `inspect_motion` | `clip` | Duration, range, total travel, speed and weak matches |
| `fit_easing` | `clip` | Scalar projection, CSS timing curve, fitted cubic Bézier error, optional underdamped spring estimate |
| `export_motion` | `clip`, `format`, optional `edits`, `tolerance`, `lang` | Code, JSON or a numeric brief |
| `compare_motion` | `reference`, `actual`, optional `normalizeTime` | Peak and time-integrated RMS position error, worst pose time and duration delta |

Example arguments for `export_motion`

```json
{
  "clip": {
    "format": "tweendrop/1",
    "frames": [
      {"t": 0, "x": 0, "y": 0, "o": 0},
      {"t": 240, "x": 0, "y": -35, "o": 1},
      {"t": 360, "x": 0, "y": -32, "o": 1}
    ]
  },
  "format": "css",
  "edits": {"anchor": "end", "duration": 500},
  "tolerance": 0
}
```

Supported formats are `css`, `ease`, `react`, `waapi`, `gsap`, `json`, `html`, `link` and `prompt`. The MCP export default tolerance is 0.75. Specify 0 for sample-preserving output. Transforms use a centered origin and the order `translate → rotate → scale`. See the [format and measurement notes](motion.md).

## 中文快速配置

[下载技能压缩包](https://kingsley506.github.io/TweenDrop/TweenDrop-Skill.zip)并解压，或使用仓库里的 `skills/tweendrop`。将整个 `tweendrop` 目录复制到目标项目的 `.agents/skills/` 或 `.claude/skills/`，保留 `scripts` 子目录。在新会话中让助手使用 tweendrop 技能分析指定视频。只需 Node.js 20+，读取视频另需 FFmpeg 和 FFprobe。

也可以直接在客户端使用上方 MCP 配置，把 `/absolute/path/to/TweenDrop/bin/mcp.js` 换成本地项目的真实绝对路径。MCP 工具接收数值对象或动效链接。把链接传给 `read_motion_link` 可以在本地还原全部共享关键帧。视频由本地 CLI 或网页工作台处理。向其他服务粘贴动效或授权助手读取文件时，请自行确认分享范围。
