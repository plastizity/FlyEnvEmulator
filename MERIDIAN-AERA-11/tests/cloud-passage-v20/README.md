# V20 · 局地积云与穿云光学反馈

本组只修改 `cloud-volumes.js`，不读取或改动任何载具模型、飞控或喷流。游戏入口传入可选的场景参与者世界坐标 `passageWorld`。飞机和相机分离：仅旋转/拉近外部相机不会造出一条轨迹。

- **穿云：**采样真实局地密度；仅在雾中移动时在当前渲染云体内暂时降低一段光学厚度。两段连续的软椭球以解析区间与已有步长求重叠，不增加基础光线采样数，也不产生持续的穿孔。0–8 个池化、随当地风漂移的薄雾四边形共用一次绘制（低/中/高画质上限 2/5/8）。不修改原云密度、天气、物理、远处云群和太阳照明。`worldSeconds` 停止时效果冻结；在无云区、天气关闭、潜水、极远自由视角或轨道不会凭空生成。相机正对前方时回望不到身后的雾，不承诺所有视角有相同强度。
- **形态：**V19b 的浓积云沿用中积云形状放大；V20 新增独立的多塔状 3D 密度模板。局地模板图集从 648 KiB 到 864 KiB（+216 KiB），其余薄云层沿用各自表现。非固定局地云有种子化的形成、发展、成熟、侵蚀与消散，几何和光学演化分开。晚期侵蚀按三维空间连续改变密度，允许云团分裂，不是突然调低整个模型透明度。
- **观测：**`describeCenters()` 的 `coreDensity` 属于单一云体，含地区湿度、淡出、内部密度；`lifecyclePhase` 是该云一生的相位，固定沿海天气锚点为 `null` 且 `lifecycleStage='anchored'`。包络尺寸包括生命周期伸缩，但在侵蚀期可能大于真实可见边缘，所以另标 `sizeBasis`。穿云视觉统计位于 `cloudVolumes.passage.stats`。
- **结果：**`review-v20/cloud-interaction/` 内含三视角穿云 A/B、同一云体五阶段对照、底层统计和回归。穿云是**局地视觉近似**，并不模拟真实尾流或大气动力学。五阶段图在同一真实种子云体、同距离、同太阳角下跟随云基取景；数值测试至少 12 体素的连通块，不将噪声孤点算作碎块。
- **验证边界：**这里的图来自生产着色器 + 实际 EGL/GLES3 Mesa 软件渲染，与真实浏览器主入口的 DOM 回归分开。它们不是硬件 GPU 帧率，也不能代替浏览器视觉验收。

从项目根运行（视觉测试另需 EGL/GLES3、NumPy、Pillow）：

```sh
node tests/cloud-passage-v20/fixtures.mjs /tmp/meridian-cloud-v20
python3 tests/cloud-passage-v20/render.py /tmp/meridian-cloud-v20
node tests/cloud-passage-v20/lifecycle.mjs /tmp/meridian-cloud-v20
python3 tests/cloud-passage-v20/lifecycle.py /tmp/meridian-cloud-v20
node --experimental-vm-modules tests/environment-entry-v18.mjs
node tests/cloud-hierarchy-v19a/contract.mjs
node tests/cloud-hierarchy-v19a/coverage.mjs
```
