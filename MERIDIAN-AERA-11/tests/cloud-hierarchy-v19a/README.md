# V19a 局地积云：实测、图例与复现

`cloud-volumes.js` 是静态项目中的生产模块。此目录仅验证近场三维云体，不把纬度云层、冰晶薄云或屏幕上的蓝色天区误算作局地积云。

- `contract.mjs`：五组世界种子、3,500 个视点；记录入选云体的**实际三维密度等值面**尺寸（密度 0.12，按体素中心计），并独立对浅积云模板做六连通分量洪泛。
- `coverage.mjs`：固定种子 `1234` 与 600 秒，在 2,800 个全球均匀位置按同一标准画质取样；同时验证真正的零云区域、邻近区域的相关性、风向漂移、运动视差、单朵晴天积云与孤立的积雨云。直方图是**视锥裁剪前**本地入选的云组数量，不能解释为天空云量百分比。
- `gallery.mjs` 与 `gallery.py`：直接取生产模块选出的云，调用同一 GPU 着色器；每图独立取景，使整朵云均在框内，并标注云中心深度处的水平比例尺。不是同距离对比图；测试背景不代表整场天气。渲染器为离屏 GLES3/Mesa llvmpipe，不能据此声称设备达到 60 FPS。

从项目根目录运行（Node.js；视觉测试另需可用的 EGL/GLES3、Python、NumPy、Pillow）：

```sh
mkdir -p /tmp/meridian-cloud-review
node tests/cloud-hierarchy-v19a/contract.mjs /tmp/meridian-cloud-review/hierarchy.json
node tests/cloud-hierarchy-v19a/coverage.mjs /tmp/meridian-cloud-review/coverage.json
node tests/cloud-hierarchy-v19a/gallery.mjs /tmp/meridian-cloud-review/gallery
python3 tests/cloud-hierarchy-v19a/gallery.py /tmp/meridian-cloud-review/gallery
```

本版的确定性结果见 `review-v19a/clouds/`。`nonuniform-coverage.json` 的 24.4 km 环、三个高度 72 个点均无局地密度，说明该积雨云没有邻近积云群，并**不**等于每个方位或高层都晴空。另一处 100 km 半径的干区 37 个探针湿度均低于 0.08、局地云组为零。近场云组、三种高空云层和高空合并云层的覆盖验证应分别阅读。

**参考与边界：**参照 [WMO《国际云图》从飞机观测的积云](https://cloudatlas.wmo.int/en/observation-of-clouds-from-aircraft-descriptions-cumulus.html) 和 [积雨云](https://cloudatlas.wmo.int/en/observation-of-clouds-from-aircraft-descriptions-cumulonimbus.html) 对相对垂直发展与外形的描述；[NOAA/NWS 雷暴说明](https://www.noaa.gov/sites/default/files/2023-04/prepare_ttl.pdf#page=3) 给出普通单体雷暴约 15 英里**水平直径**。这是数量级依据，不是所有云体尺寸；分布频率、生命周期和光照是为游戏生成选择的近似，并非真实气候统计或云微物理模拟。
