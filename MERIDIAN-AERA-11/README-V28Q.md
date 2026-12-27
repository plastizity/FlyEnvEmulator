# MERIDIAN V28Q · 现有云与光影质量修订
V28Q 是 V28 的视觉质量修订，不是新环境系统。保留 V28 的启动方式、离线运行、载具资产与玩法、天气及环境状态、地形高程和海洋波浪基础。
 
## 使用方式
- 直接用支持 WebGL 2 的 Chrome / Edge 打开 `Planet-Flight-Offline.html`，不需要联网。
- 源码开发：在本目录运行 `python3 -m http.server 8000`，打开 `http://localhost:8000/index.html`。
- 如需重新打包：`python3 make-standalone.py`。
 
## 变更范围
- `cloud-volumes.js`：原密度模板、体积光学采样与阴影的局部修订；保留原密度 atlas、分类、生命周期与天气数据。
- `cloud-deck-regimes.js` / `atmosphere.js` / `visuals.js` 的云材质：原低中高云层的光学质量、丝状形态以及受光层次。
- `natural-light.js` / `main.js` / `visuals.js` / `terrain.js` / `cloud-shadow.js` 的环境光照部分：共享太阳光谱、大气路径、原投影及地面海面光照；不新增渲染 pass、贴图或天气功能。
 
## 证据
交付只含一个可玩版本。原 V28 为冻结基线，另外的云单项和光照单项中间版本仅作试验原因归属。
独立审计与实拍、种子/镜位/照明记录及复现脚本另行提供。
真实 Chrome WebGL 2 软件渲染仅证明功能和取证画面，不等同于用户设备的帧率、兼容性或真实气象标定。
