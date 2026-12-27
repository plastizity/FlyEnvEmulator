# MERIDIAN · AERA-11 验证记录

[离线版](../Planet-Flight-Offline.html)　[云层前后对照、流域实景、植被和地图](index.html)　[地形规则及局限](../docs/TERRAIN-AERA-11.md)　[改动清单](data/release.json)

## 实时飞行

测试机使用 Intel UHD Graphics 620，通过 Edge 159 无头模式、WebGL 2 和 Direct3D 11 运行。窗口及最终输出为 1366 × 768。自动画质可单独调整环境绘制分辨率，载具在前景合成。表中显示采样结束时的环境尺寸。每次切换后预热 10 秒，海岸每段采集 12 秒，三角洲采集 16 秒。

| 地点与载具 | 平均 FPS | 中位帧间隔 | P95 帧间隔 | 超过 50 ms | 环境尺寸 | 载具三角面 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 海岸 · 公务机 | 35.15 | 28.2 ms | 33.9 ms | 2 | 819 × 460 | 21,522 |
| 海岸 · F-35 | 34.92 | 26.8 ms | 39.6 ms | 9 | 751 × 422 | 32,766 |
| 海岸 · Earthrace | 39.50 | 25.0 ms | 34.1 ms | 0 | 819 × 460 | 24,124 |
| 海岸 · Hypersonic Cruiser | 34.28 | 28.9 ms | 40.9 ms | 8 | 983 × 552 | 89,888 |
| 三角洲 · 公务机 | 36.30 | 27.5 ms | 32.4 ms | 4 | 819 × 460 | 21,522 |

五段测试的平均帧率均达到 30 FPS，仍有慢帧。 FPS 按 AERA 提交次数除以实测秒数，帧间隔取浏览器动画回调的相邻时间差。P95 表示 95% 的间隔在该数值以内。测试是短时抽样，包含地形加载和自动调节，不能证明所有视角都达到 30 FPS。首次加载和材质编译没有计入这些数据。海岸依次切换四款载具，三角洲使用独立页面，在开始飞行时把公务机高度设为 3,100 米，此后按正常飞行更新。

[海岸原始数据](data/final-a11-desktop-893.json)　[三角洲原始数据](data/layered-a11-desktop-893.json)　[F-35 实机画面](images/game-f35.png)　[三角洲实机画面](images/game-delta.png)

## 为什么有些云看起来像平面

原先低云和高云分别画在一张弯曲的球面上。第一圈网格距中心约 23.9 公里，近处无法表现小尺度云顶。中云已有上下两面，积云与积雨云另有局部体积采样。云面原先从内圈向外提交，透明表面不写入深度时，远处的亮面会盖住近处暗部。

当前低云和高云共用同一个双面网格，中心第一圈在 180 米处。中云第一圈在 450 米处。三层都将云顶和云底分别放在随气流移动的高度上，透明面从外向内绘制。层积云的顶部起伏大于层云，卷云的边缘受高空风切变影响。低云与中云的穿云判断读取渲染使用的同一份噪声数据和相应的高度公式。潮湿的云层上方现在可出现独立积云。低层的世界网格按种子选取候选位置，湿度、气流、地形和生命周期决定是否可见。候选积云在已有的本地体积云绘制上限内竞争，节省档最多 2 个本地云团，高档最多 8 个。云底附近额外的高度渐变模拟下层云对这些积云的遮挡。

树冠与地表共用能见度，避免在云中只看见一排黑点。

[近场光学](../cloud-optics.js)沿视线对一段有厚度的云采样，按档位使用 2、3 或 5 个积分点，另有团块和遮光采样。低档到 15.5 公里、高档和中档到 32 公里逐步省去积分。三层云与本地体积云共用一张 64³ 的 RGBA 三维纹理，约 1 MiB。没有为此增加全屏渲染步骤。[绘制顺序和网格](../atmosphere.js)、[中云与纹理生命周期](../global-cloud-display.js)、[相机入云判断](../weather-presentation.js)各自独立。

这些是面向飞行画面的近似。没有为整颗行星计算三维流体和多次散射，远方云带、连续层云和接近平视时仍会有层状外观。极近处可见插值痕迹，透明层的顺序按环带和海拔处理，高云没有逐体素的座舱浸入模拟。天气分类、飞行物理及机体几何保持原样。

## 验证范围

- [40 项离线检查](data/checks.json)全部通过。检查覆盖流域、植被、地图、地形线程、云层几何朝向、三维纹理共用及单次释放、载具、天气、飞行和船舶回归。生成的单文件 SHA-256 为 `bc3774fe58368b5920311189b40aeeecb00bff37626255bdb134e886dade69f0`。
- Edge 使用相同的世界种子 893、天气种子 893 和太阳时间 16.02。海岸 7 组和三角洲 9 组机位均检查暂停、相机高度、渲染提交和脚本错误。画廊展示其中六组。对照基线为本轮云层改动前的 AERA-11。两次都使用 1080 × 608 窗口，使用标准环境、锁定画幅和隐藏仪表的测试机位。[海岸改前](data/cloud-before.json) / [改后](data/finished-coast.json)　[三角洲改前](data/delta-before.json) / [改后](data/finished-delta.json)
- 附加的[积云抽查](../tests/cloud-crests-11.mjs)在天气种子 893 的 96 处世界坐标上运行。3,100 米高度时有 41 处选中新增积云，降至 450 米后，新增积云完全被屏蔽。三个档位都未超过本地云团上限，降档保留的云团高度不变。这里的计数是渲染候选，部分云团可能位于镜头外。
- [触控记录](data/mobile.json)使用同一台电脑的 Edge 手机模拟，检查摇杆按下和回中、横竖屏切换、载具切换与推力响应。手机真机的 GPU、能耗、热降频和传感器仍待实测。
- [静态站点](data/terrain-hosted-archipelago.json)和[单文件](data/terrain-offline-snowpeaks.json)都成功使用地形线程。地图的[桌面](data/tuned-desktop.json)和[触屏](data/tuned-touch.json)序列都覆盖 16 个入口、缩放、拖动及重新跟随。首次完成分别耗时 3.52 和 4.84 秒，缓存回到原位耗时 94 和 44 毫秒。复杂视野的桌面精细采样最慢仍达 21.48 秒，计算期间先显示低分辨率预览。
- 画廊的八条新增路线使用世界种子 893、天气种子 136、太阳时间 15.1。地形队列清空后拍摄，分辨率 1366 × 768。水文、地图与图集画面是在各功能验收阶段记录的，早于最后一次云层优化。云层对照的改后画面与实时飞行数据来自最终的网页文件。
- [流域检查](data/drainage11.json)覆盖种子 893 的 12 个详细流域，125,388 个网格单元，14,712 个干流检查点，逆坡流向连接为 0。[全球抽样](data/audit11.json)的 98,304 个点中，内陆水面命中 776 个，775 个位于详细区域外。这是约 72 公里间隔的抽样点数，无法据此推算湖泊数量。
- [图集与生境测试](data/forest11.json)覆盖 16 种轮廓和八组受控生境。[实地地块抽样](data/stands11.json)验证了盐湖周边的旱生灌草、潮滩红树林、河漫滩芦苇和河岸垂柳。抽样记录的是候选植株，实际可见数量还会受高度、距离、速度和设备预算限制。

## 复现

在源码目录中运行以下命令。前三条只需 Python 3 和 Node.js，后续脚本需要可供 Node.js 加载的 Playwright 和本机 Edge。浏览器输出保存在单独目录。

```powershell
python make-standalone.py
node tests/verify-aera-11.mjs ../checks-aera-11
node tests/cloud-crests-11.mjs
New-Item -ItemType Directory -Force ../replay-aera-11
Set-Location ../replay-aera-11
$tests = '../MERIDIAN-AERA-11/tests'
node "$tests/measure-aera-11.cjs" a11 desktop 893 'business,f35,earthrace,hypersonic-cruiser' final 10 12 terrainSite=coast
node "$tests/measure-aera-11.cjs" a11 desktop 893 business layered 10 16 'terrainSite=delta&sunHour=16.02' 3100
node "$tests/deck-view-11.cjs" finished-coast coast 893 '640,1350,1750,2310,5100,5900,11400'
node "$tests/deck-view-11.cjs" finished-delta delta 893 '510,1080,1500,1870,2430,3100,4800,6200,10500'
node "$tests/touch-aera-10.cjs" mobile mobile
node "$tests/browser-terra-11.cjs" archipelago 127 hosted
node "$tests/ui-atlas-11.cjs" tuned saltlake both
node "$tests/views-water-11.cjs" 'delta,reef,marsh,braids,lakes,falls,meltwater,saltlake' final-view 893 136
```

文件名保留历史版本号的测试仍以当前目录的网页为入口。基线截图和当时的记录可在画廊及数据目录中查看。重跑命令读取当前源码生成的页面。

