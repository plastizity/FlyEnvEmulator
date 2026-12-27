# MERIDIAN V28 · 云形、浮空漫游与天际观景

## 启动

直接用 Chrome / Edge（需 WebGL 2）打开 `Planet-Flight-Offline.html`。这个单文件内含 Three.js、所有运行模块以及原始模型，不需要联网或安装依赖。
若使用源码开发，运行 `python3 -m http.server 8000`，浏览器打开 `http://localhost:8000/index.html`。修改模块后运行 `python3 make-standalone.py` 重建离线单文件。

## 新功能
- 十个 WMO 云属的可复用游戏配置、连续对流生长和特殊形态；结合原天气、风、光影与海岸。不保证所有云属均可凭任意单张飞行图独立辨认；详见验收。
- 热气球：Shift/Ctrl 火力，↑ 加热，↓/B 放气，随天气风漂流；不具备水平推进。
- LZ 127：Shift/Ctrl 动力，←/→ 转向，↑/↓ 升降舵，B 收油；历史稳态速度与游戏响应明确区分，见 `docs/aerostats.md`。
- RT-2PM：仅静态外观展品按钮；资产是上传原件，不参与飞行动力、武器功能或发射控制。
- 天际观景舱：在机库首屏点击入口，播放五幕视觉旅程，暂停/拖进度/调整播放速度，导演视角、自由环视及俯瞰地球；所有画面由原星球和当前天气生成。它是相机短片，并非驾驶实体或真实轨迹。退出恢复原玩法。

## 复现
- `node tests/aerostats/dynamics.mjs`
- `node --experimental-vm-modules tests/aerostats/entry.mjs`
- `node tests/observation-journey/journey-contract.mjs . vendor/three.module.min.js /tmp/meridian-observation-contract.json`
- `node tests/cloud-hierarchy-v19a/contract.mjs`
- `node tests/weather.mjs`
- `node --experimental-vm-modules tests/offline-entry.mjs`

实际 Chrome 图与独立完整审计见另附证据包。用户真机性能/兼容性继续待验，软件后端帧率不作硬件指标。
