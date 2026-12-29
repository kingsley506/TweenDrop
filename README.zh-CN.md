<div align="center">

# TweenDrop

**从一段录屏、一个网页元素里提取动效，换到自己的组件上，或直接复制给 AI。**

**[打开中文工作台 ↗](https://kingsley506.github.io/TweenDrop/?lang=zh)** · **[试试样片](https://kingsley506.github.io/TweenDrop/?lang=zh#demo)** · [下载 Chrome 扩展](https://kingsley506.github.io/TweenDrop/TweenDrop-Chrome.zip) · [编码助手与 MCP](docs/agents.md) · [English](README.md)

![从左边录屏中提取橙色图标的运动，给右边的发送按钮套上同一条轨迹](docs/transfer.gif)

</div>

你想让 AI 做一个“先冲出去、再轻轻弹回来”的按钮。来回改了几次提示词，还是和参考视频差一点。

试试直接把运动测出来。上图左边是录屏，右边是浏览器用导出的 CSS 播放的按钮。图标没有复制过去，按钮沿着相同的路线、按相同的节奏移动。

[直接编辑上图的发送按钮 ↗](https://kingsley506.github.io/TweenDrop/#m1.AYcoAOqIBNaRCMCaDNaRCOqIBOqIBNaRCOqIBOyIBOqIBOqIBOyIBOqIBMCaDOqIBOyIBOqIBOqIBOyIBOqIBOqIBOyIBKqjEOqIBOyIBNSRCNaRCNaRCOqIBNaRCOqIBNaRCNSRCMCaDNaRCOqIBNaRCNaRCOqIBADsBug5hLwB_rsB3nLedrqSAtSVAeCdAaKoAeCwAai0AYi-AcLWBOzRAdLXAYbaAfrcAZTeAczfAeLiAdjkAbCMB-jgAcTeAaq0A4ysA-qVA7DBAdbzAtquAarEAqyiApTvAoa7AcxKlHLaPJAFALUDnx2bYtVrm0bFU6neAaePAeuqAe_EAd3gAfX4Aa-RAtXhBoGIAp_wAb_EAbWYAe1gjyvABZ4otNMCoD66I4kF01bbW6sdwgS2K5CQAdTWAfzuAurZAdhdyosBgEnsBtIPXwI5FAkCAAEAIhUKBAsWEwgEEh0BAggEEAsFAwoRAgQLDA0ZFhAo)，打开后按空格，可以回放从样片中提取的 40 个关键帧。

## 30 秒上手

1. [在线打开工作台](https://kingsley506.github.io/TweenDrop/?lang=zh)，或[下载离线版](https://kingsley506.github.io/TweenDrop/TweenDrop-Offline.zip)，解压并双击 **`TweenDrop.html`**。无需注册、安装依赖或配置 API Key，断网也能用。
2. 点击 **试试视频跟踪 → 跟踪运动 → 使用此动效**。内置样片已经框好了目标。
3. 点击画布左上角的按钮图标，按空格播放。试试改时长、反向播放，或把结束位置设成锚点。
4. 点 **复制给 AI**，粘贴到编码助手里，补上一句“把这个动效用在加入购物车后的角标上，保留原来的样式和点击事件”。旁边的下拉箭头可以预览说明。
5. 想直接用代码，就在右边选一种格式。点 **校验 CSS**，可以看到浏览器实际播放时的偏差。

![TweenDrop 中文工作台](docs/studio-zh.png)

## 可以从哪里提取动效

| 来源 | 用法 |
| --- | --- |
| 录屏、本地视频 | 框选一个物体，跟踪横向、纵向位移，也可以估算等比缩放。橙色标记代表匹配较弱，拖动时间线后点击正确的中心即可修正当前采样点。 |
| 网页元素 | 扩展直接采集中心位置、二维缩放、旋转和透明度。可以跨页面临时试播。 |
| 鼠标、触摸笔、手指 | 点“绘制”后按住拖动。手停顿的时间、转弯和加速都会保留。 |
| 已保存的动效 | 导入 `.motion.json` 继续编辑。要保留全部采样点，导出前把容差调成 0。 |

### 采集网页元素

1. [下载并解压扩展](https://kingsley506.github.io/TweenDrop/TweenDrop-Chrome.zip)。在 Chrome 打开 `chrome://extensions`，启用**开发者模式**，点**加载已解压的扩展程序**，选择包含 `manifest.json` 的文件夹。如果拿到的是完整源码，就选 **`extension/`**。
2. 在普通网页打开扩展，点**选取并录制**。悬停高亮目标，用 ↑/↓ 切换嵌套层级。点击选中，等短暂倒计时结束，再触发动效。回车提前结束，Esc 取消。
3. 录完会打开工作台。调整后点**存入扩展剪贴板**，切到另一个网页，点扩展里的**在此页面试播**，再选目标元素。播完后临时动效自动清除。

扩展使用 `activeTab`、`scripting` 和 `storage` 权限，无需长期读取所有站点。浏览器内置页和扩展商店限制脚本注入。最近一次采集和试播数据只保存在浏览器会话中。

## 用一个链接把动效发给同事

点 **分享 → 复制链接**。对方打开后可以改节奏、换组件、导出代码。也可以在离线版点 **导入**，粘贴后点 **打开链接**。关键帧放在网址 `#` 后面，生成链接无需联网。链接里没有录屏、网页内容、文件路径或自定义图片。拿到链接的人都能读取动效，私密内容请勿发到公开讨论区。

[链接格式和长度限制](docs/motion.md#motion-links) · [在命令行读取链接](docs/agents.md#receive-a-motion-link)

## 交给 AI，或者直接拿代码

| 格式 | 适用场景 |
| --- | --- |
| CSS、JS | 将 `.tweendrop` 用在独立包裹层上，或使用可取消的 Web Animations 函数。 |
| Ease | 只取运动节奏。输出 `linear()`、拟合的贝塞尔曲线及其误差。数据符合欠阻尼弹簧模型时还会给出刚度和阻尼估计。 |
| React、GSAP | 生成 Motion for React 组件或 GSAP 时间线。目标项目分别需要 `motion` 或 `gsap` 依赖。 |
| 共享链接 | 把关键帧直接发给同事，或交给支持 TweenDrop 的编码助手。 |
| HTML、JSON | HTML 双击即可预览，JSON 可在工作台、命令行和编码助手之间传递。 |

项目还带有[可独立使用的技能](https://kingsley506.github.io/TweenDrop/TweenDrop-Skill.zip)和[本地 MCP 服务](docs/agents.md)。`read_motion_link` 在本地解码动效链接，`inspect_motion` 读取运动参数，`fit_easing` 拟合缓动曲线，`export_motion` 生成代码，`compare_motion` 比较两条轨迹。复制给 AI 只会写入剪贴板，由你决定是否发送。

[技能说明](skills/tweendrop/SKILL.md) · [完整源码](https://github.com/kingsley506/TweenDrop/archive/refs/heads/main.zip) · [下载包校验值](https://kingsley506.github.io/TweenDrop/SHA256SUMS)

## 命令行示例

需要 Node.js 20 或更新版本。读取视频另外需要 `ffmpeg` 和 `ffprobe`。下面的命令不需要执行 `npm install`。

```sh
git clone --depth 1 https://github.com/kingsley506/TweenDrop.git
cd TweenDrop

# 选框参数依次是左上角 X、Y、宽、高，单位为原视频像素
node bin/tweendrop.js video extension/demo.mp4 --box 68,295,78,78 --seconds 2 > take.json
node bin/tweendrop.js inspect take.json

# 保留运动节奏，把位移缩短一半，导出可直接打开的预览
node bin/tweendrop.js export take.json --distance 0.5 --format html > preview.html
node bin/tweendrop.js export take.json --format css > motion.css
node bin/tweendrop.js export take.json --format prompt --lang zh > motion.md
node bin/tweendrop.js export take.json --format link > motion-link.txt

# 与已知坐标比较，误差超出任一限值时返回退出码 2
node bin/tweendrop.js compare examples/reference.motion.json take.json --max-error 1 --max-delay 1
```

如果没有 FFmpeg，把导出命令中的 `take.json` 换成仓库里的 [`examples/reference.motion.json`](examples/reference.motion.json) 就能体验。

## 实测精度

[样片](extension/demo.mp4)共 61 帧，生成视频时单独保留了每帧的中心坐标。命令行从压缩视频中跟踪目标，简化成 40 个关键帧。最后让浏览器运行生成的 CSS，逐帧读取实际变换矩阵。

| 对照项 | 最大位置偏差 |
| --- | ---: |
| 视频跟踪坐标与已知中心 | 0.24 px |
| 简化后的关键帧与跟踪坐标 | 0.71 px |
| 浏览器实际播放与已知中心 | **0.82 px** |

以上来自一段清晰、无遮挡的合成样片，测试环境为 Chrome for Testing 153 和 FFmpeg 4.4。其他视频会因选框、遮挡、压缩方式和解码器而异。[复测步骤](docs/motion.md#reproduce-the-measurement)

## 使用边界

- 每次跟踪一个目标，视频单次最长 15 秒。请选边缘清晰、外观稳定的对象。遮挡、相似图标、快速旋转和镜头切换都可能造成误跟踪。
- 位移使用原视频像素。若录屏是页面尺寸的两倍，可以把“位移”设为 50%。网页采集适合常见二维变换，复杂透视、嵌套变换和滚动需要人工检查。
- 原视频、网页正文和预览图片不会写入导出的动效数据。请使用你有权分析的素材。

[数据格式和算法](docs/motion.md) · [开发与测试](CONTRIBUTING.md) · [MIT 开源许可](LICENSE)
