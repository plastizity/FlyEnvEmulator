# MERIDIAN AERA-11

[中文](#中文) · [English](#english) · [操作 / Controls](#controls) · [MIT](LICENSE)

**2026-12-27 首发 / Original release**　[单文件 HTML][html] · [Source ZIP][zip] · [`97273be`][release]

## 中文

一个轻量、开源的浏览器模拟器。在同一颗程序生成的星球上，驾驶飞机穿云、沿海岸航行，或换乘科考潜航器观察海床。首发版提供 **25 款载具、16 个可选起点**，界面为中文。

**运行**　下载上方 HTML，用支持 WebGL 2 和导入映射的现代浏览器打开，建议开启硬件加速。选择载具，点「起飞」「出航」或「开始潜航」。Three.js 和着色器已内嵌，运行无需联网、账号或安装依赖。首次载入需要编译着色器。

**环境与架构**　原生 JavaScript 模块分别处理载具、地形和天气。AERA 按同一模拟时间和相机视角组织每帧，Three.js 通过 WebGL 2 绘制。地形和天气使用独立种子。地表按视距细分，部分流域按需计算汇水和河道。坡度、温湿条件和水域影响植被分布。天气系统区分十类云，近处云层和局部积云使用体积采样。

**边界**　地貌和天气均为合成数据。河网只在部分区域细化，涨退水主要改变外观，碰撞使用静态地表。部分植被近看可见平面。帧率取决于场景和硬件。载具参数仅供体验，请勿用于训练或导航。

**首发之后**　[当前分支的离线版](MERIDIAN-AERA-11.html)共有 **34 款载具**，可按飞行、水面和水下筛选。新增的 9 款各有独立模型、驾驶台和操控设定。试试滑翔机收油、水翼渡船加速、微潜艇绕礁。沿岸可见红杉林与鱼群，风浪推动船身，云影改变水面反光和海床光斑。[场景指南](MERIDIAN-AERA-11/README.md)提供起点链接。后续计划改善远景地貌和低性能设备的帧时间稳定性。

**当前分支的驾驶舱**　在首页打开「天气 → 雨雪驾驶舱 → 峡湾除冰」，观察涡桨机的翼冰指数和失速参考速度。18 款固定翼飞机都能在湿冷云中积冰，升力、阻力和操纵响应会随[自动除冰](MERIDIAN-AERA-11/docs/WING-ICING-11.md)逐渐恢复。按 C 切换视角。雨刷会扫开水珠，玻璃边缘的湿雪在降水结束后逐渐消退。[画面与适用范围](MERIDIAN-AERA-11/docs/AUTOMATION-11.md#驾驶舱里的雨和雪)

仪表默认自动精简，可在「设置 → 仪表显示」恢复完整布局。随机起点会检查前方地形或航道，画质会根据视角和慢帧调整。想观察上游降雨对水色的影响，可在出发前展开「设置 → 河口联动试验」。该试验默认关闭，仍待目标显卡验证。

## English

A lightweight, open-source browser simulator. Fly through clouds, follow the coast by boat or explore the seabed in a research sub on one procedurally generated planet. The original release offers **25 vehicles and 16 starting areas**. The interface is in Chinese.

**Run**　Download the [standalone HTML][html] and open it in a modern browser with WebGL 2 and import map support. Enable hardware acceleration. Select a vehicle and click **起飞** (fly), **出航** (sail) or **开始潜航** (dive). Three.js and the shaders are bundled. No network, account or installation is required. Shaders compile on first launch.

**How it works**　Native JavaScript modules handle vehicles, terrain and weather. AERA coordinates each frame around a shared simulation clock and camera. Three.js renders through WebGL 2. Separate seeds drive terrain and weather. Terrain detail follows the camera. Selected catchments compute drainage on demand. Slope, climate and water shape vegetation. The weather model distinguishes ten cloud genera and samples nearby layers and local convection volumetrically.

**Limits**　Geography and weather are synthetic. Detailed drainage is regional. Water-level changes are mostly visual and collisions use static terrain. Some vegetation uses flat cards. Performance varies by scene and device. Vehicle models are for recreation only. Do not use them for training or navigation.

**Since release**　The [current build](MERIDIAN-AERA-11.html) offers **34 vehicles**, grouped by air, surface and underwater travel. Each of the nine additions has its own model, cockpit and handling. Cut power in the glider, bring the ferry up on its foils or steer a one-seat sub around a reef. Watch for redwoods and fish, wind-driven hull motion and cloud shadows on the water and seabed. Further work on distant terrain and steadier frame times on slower devices is planned.

**Cockpits on this branch**　Choose 天气 → 雨雪驾驶舱 → 峡湾除冰 to watch the wing ice indicator and estimated stall speed on a turboprop. All 18 fixed-wing aircraft can accumulate ice in cold, wet clouds. Ice reduces lift and control response and increases drag. Automatic ice protection gradually restores performance. Press C to change views. Wipers clear droplets on equipped vehicles, and wet snow lingers at the edges of the windshield.

The HUD becomes compact automatically. Select 完整 under 设置 → 仪表显示 for the full layout. Random starts check the terrain or water ahead. Automatic quality responds to camera changes and slow frames. To try rainfall-driven water colour, open 设置 → 河口联动试验 before departure. This experiment stays off by default pending hardware tests.

[自动与手动功能 / Automatic features and controls](MERIDIAN-AERA-11/docs/AUTOMATION-11.md) · [河口实测 / Estuary tests](MERIDIAN-AERA-11/docs/ESTUARY-11.md) · [环境设计 / Environment design](MERIDIAN-AERA-11/docs/ENVIRONMENT-GENERATION.md)

[九款载具与驾驶台对照 / Nine vehicles and cockpits](MERIDIAN-AERA-11/review-aera-11/fleet.html) · [操控实测 / Handling tests](MERIDIAN-AERA-11/docs/FLEET-11.md) · [任务表 / Work log](MERIDIAN-AERA-11/docs/NIGHT-11.md)

[风浪与潜航对照 / Sailing and diving](MERIDIAN-AERA-11/review-aera-11/sailing.html) · [光影与性能实测 / Light and performance](MERIDIAN-AERA-11/docs/SAILING-11.md) · [画面参考 / Visual references](MERIDIAN-AERA-11/docs/OCEAN-11.md)

<a id="controls"></a>
## 操作 / Controls

| 默认按键 / QWERTY | 中文 | English |
| --- | --- | --- |
| ↑ ↓ / W S | 俯仰，潜航器上浮或下潜 | Pitch, or rise and dive in the sub |
| ← → / A D | 滚转或转舵 | Roll or steer |
| Q / E | 飞机偏航 | Aircraft yaw |
| Shift / Ctrl · B | 增减动力 · 减速 | Increase / decrease power · brake |
| C · 拖动 / Drag · 滚轮 / Wheel | 切换视角 · 环绕旋转 · 缩放 | Change view · orbit · zoom |
| P / R | 暂停或继续 / 回到本次起点 | Pause or resume / reset to this start |
| H / F / O | 区域天气 / 飞行气流 / 性能面板 | Regional weather / airflow / performance |
| K | 电影跟拍，仅当前分支 | Cinematic tracking, current branch only |

触屏建议横屏，按「操作」页提示使用摇杆和按钮。<br>
On touchscreens, use landscape mode. **操作** shows vehicle-specific controls.

## 源码运行 / Run from source

解压 [ZIP][zip] 或克隆本分支，在 `MERIDIAN-AERA-11/` 内运行。<br>
Extract the [ZIP][zip] or clone this branch. Run inside `MERIDIAN-AERA-11/` with Python 3.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

打开 / Open [http://127.0.0.1:8000/](http://127.0.0.1:8000/).<br>
三角洲示例 / Reproducible delta start　`?seed=893&terrainSite=delta&weatherSeed=893&sunHour=16.02`<br>
生成离线版 / Build the standalone file　`python3 make-standalone.py` → `Planet-Flight-Offline.html`

构建时若能运行 `node`，脚本会提前生成并压缩云模板，缩短启动时间。没有 Node.js 时，浏览器会在启动时生成模板。<br>
When `node` is available at build time, the script embeds compressed cloud templates for faster startup. Otherwise, the browser generates them on launch.

## 许可 / License

[MIT](LICENSE) © 2026 plastizity. 再分发时请保留项目和 [Three.js][three] 的许可声明。<br>
Keep both MIT notices when redistributing. The HTML includes the Three.js notice.

[release]: https://github.com/plastizity/FlyEnvEmulator/tree/97273bedab9adea3717a05c96b81f306f11b2417
[html]: https://github.com/plastizity/FlyEnvEmulator/raw/97273bedab9adea3717a05c96b81f306f11b2417/MERIDIAN-AERA-11.html
[zip]: https://github.com/plastizity/FlyEnvEmulator/raw/97273bedab9adea3717a05c96b81f306f11b2417/MERIDIAN-AERA-11-source.zip
[three]: MERIDIAN-AERA-11/vendor/THREE-LICENSE.txt
