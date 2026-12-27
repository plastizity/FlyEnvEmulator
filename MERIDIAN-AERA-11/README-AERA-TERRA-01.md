# MERIDIAN — AERA-TERRA-01 候选评审版

**不替代冻结的 V28Q-P1 正式版。** 这是 AERA 建设和 Terra 管理模块的首个实现候选，非新地貌正式发行版。

- 直接双击 Planet-Flight-Offline.html：使用原原生地形生成执行路径；AERA 组合根及观测能力已接入。
- 在文件地址末尾添加 `?terra=cooperative`：启用协作地形生成研究配置，软 CPU 时间 2.4 ms / 140 quanta / 2 组；降低 CPU 单调用长尾，但可能延迟细节。
- 添加 `?terra=cooperative&terraBudget=balanced`：显式选用 4 ms / 420 quanta / 3 组研究配置；不是硬实时承诺或设备自动调参。
- `?terra=legacy` 回到原地形路径。只有 terraBudget 不改变模式。
- 若浏览器不处理本地文件查询串，可在解压源码目录执行 `python3 -m http.server 8000`，再访问 `http://localhost:8000/Planet-Flight-Offline.html?terra=cooperative&terraBudget=balanced`。无需外网。

源码静态入口和现有玩法保持原架构。离线构建：在此目录执行 `python3 make-standalone.py`，生成 Planet-Flight-Offline.html；57 内嵌模块。最终 HTML SHA-256：19264c1194f9ab7094d0478ba54cf38ec79d8728d9bfd9ea05de057943ba79ca。

本轮未改变权威海拔、地质参数、载具、控制及天气海洋基础。研究 ZIP 单独包含未获接受的地貌、LOD、法线及光照候选和反例。不能把它们当作本候选实际生效的功能。冻结基线请保留原文件。真实 Chrome WebGL2 软件路径已测；硬件帧率、真实 Android/iOS/Edge 与驱动显存仍待验证。
