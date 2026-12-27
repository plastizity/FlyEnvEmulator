# MERIDIAN — AERA 整体渲染架构统一版

离线、程序化虚拟行星探索游戏。本版将环境与载具状态、显示资源及每帧渲染需求分开，保留原来的游戏近似算法、模型、飞行/航行控制和自然环境取样。不是专业飞行训练或认证模拟器。

## 启动与运行

- 直接用支持 WebGL 2 的 Chrome / Edge / Firefox 打开 `Planet-Flight-Offline.html`，无需网络或第三方服务。
- 多文件源码运行：在本目录执行 `python3 -m http.server 8000`，浏览器访问 `http://localhost:8000/`。
- 重建单 HTML：`python3 make-standalone.py`。不需要 npm 安装、在线 CDN、外部纹理或 API key。
- 独立地形/天气种子和既有起飞位置参数仍有效：`?seed=893&weatherSeed=1234&terrainSite=alpine`。
- 性能诊断 O 键。显示分域 CPU P95、实际场景绘制数、GPU 计时可用时的异步结果；数值不能替代用户设备实测。

## 游戏操作

- 桌面按 WASD/方向键控制，Shift/Ctrl 调整推力，具体按键及支持能力见游戏内四页帮助。C 切换视角，鼠标滚轮调整镜头；手机用屏幕镜头滑块。点击小地图查看方位、红点和历史路径，导航由玩家判断。
- 手机优先采用自动设备适配：在起飞交互时请求必要的体感权限和横屏/全屏；浏览器拒绝或缺少数据时自动使用触控。可手动旋转、校准或切换输入。实际手机浏览器对 file:// 安全上下文和传感器的限制仍可能不同。
- 天气 H 键可关闭/恢复。游戏内保留环境质量选项。体感、地图、载具选择、天气、操作说明保持原有模式。

## 源码入口及职责

- `main.js`：应用组装、输入和模拟循环；不另建第二主世界渲染器。
- `terrain.js`, `weather.js`, `ocean-waves.js`, `cryosphere.js`, `particulate.js`, `solar-state.js`, `world-context.js`：权威数据与取样/算法。
- `terra-display.js`, `hydrosphere-display.js`, `marine-environment.js`, `cryosphere-display.js`, `weather-presentation.js`, `global-cloud-display.js`, `cloud-volumes.js`, `particulate-display.js`, `radiation-display.js`：独立显示资源所有权；保持当前 native 地表/水面、天空、透明云等算法。
- `vehicle-view.js`, `vehicle-presentation.js`, `vehicle-assets.js`, `effects-display.js`, `scenic-presentation.js`, `observation-style.js`：车辆/观景显示及相机处理；不负责车辆物理。
- `render-pipeline.js`, `render-demand.js`, `cloud-display-demand.js`, `vehicle-render-demand.js`, `effects-render-demand.js`, `aera-runtime.js`：统一主世界显示计划、依赖、视图/资源代、工作需求、提交、实际 CPU 账本与可用的 GPU 计时。原有 Three.js 原生提交管线仍为唯一主世界出口。
- 历史版本/测试报告中的旧构造器、Combined Visuals API 与旧物理/渲染代号只代表历史验证，不是当前入口。旧资产或旧实验不是本版可选运行路径。部分经验证的不同 LOD/云加速算法仍是明确的研究选择，不代表硬件必然更快。

## 回归与边界

独立运行（Node.js 20 或以上）：`node tests/weather.mjs`、`node tests/render-pipeline-contract.mjs`、`node tests/aera-foundation-boot.mjs`、`node tests/cloud-layers/contract.mjs`，完整入口及其他固定场景命令见随附验收报告。浏览器软件 WebGL2 比较、CPU 数值比较、实际设备测量必须分开解释。当前保持原有自然环境近似；冰雪外观不等于冰碰撞，世界是程序化生成并非实测地理，不能由游戏参数反推真实载具指标。  
