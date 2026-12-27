# MERIDIAN · AERA-11 · 云层、流域与植被

在一颗程序生成的行星上飞行、航行和观察天气。当前版本有 25 款载具。AERA 统一安排每帧工作，地形、水体、天气、云层、光照与载具分别持有自己的状态和显示资源。

## 直接体验

用开启硬件加速、支持 WebGL 2 的浏览器打开 [Planet-Flight-Offline.html](Planet-Flight-Offline.html)。离线文件内含 Three.js、原生 JavaScript 模块和着色器。首次打开需要编译材质，时间取决于显卡和驱动。

- 普通打开和刷新都会重新随机选取地貌、附近坐标与航向。没有计时分组或存档。展开起飞点可点「随机换一处」或手选地点。手选只对本次加载生效，按 R 复飞会回到本次起点。
- 普通飞机以当前位置半径 6 公里内的估算最高海拔加 100 米起飞。没有航路筛选，远处仍会遇到更高的山峰。船艇沿用海岸泊位，近空间巡航器沿用 20 公里初始高度。
- 想看地形和光照，选公务机起飞，进入「控制 → 开关 → 当地光照」，切换晨光、正午、夕照和夜航。时间预设按当前位置转动太阳，保留航行进度和天气。
- 想观察水面，选 Earthrace 出航。近处的碎波、船尾泡沫和远处的反光带会随视角改变。
- 想看高空，选 [Hypersonic Cruiser](README-CRUISER.md)，加速后拉升，按 C 切到环绕视角。
- 打开[云层对照与地貌实景](review-aera-11/index.html)，点每张飞行实景的链接可载入对应起点。也可在地址末尾加 `?seed=893&terrainSite=snowpeaks&weatherSeed=136&sunHour=17.18`。手工指定的链接保留场景参数，方便复测。

## 在地图上找水系

点开起飞点，16 个地点按海岸与旱地、山地与冰雪、河谷与湖群、河流下游与浅海分组。起飞后点右下角的小地图，在移动端点导航区的小地图。用滚轮或滑杆放大，拖动观察局部地貌。选择「回到红点」重新跟随。关闭地图会恢复打开前的暂停状态。

从[沙漠盐湖](Planet-Flight-Offline.html?seed=893&terrainSite=saltlake&weatherSeed=136&sunHour=15.1)看盐壳与干河沟，或从[辫状河谷](Planet-Flight-Offline.html?seed=893&terrainSite=braids&weatherSeed=136&sunHour=15.1)观察河道和砾石滩。新版地图会先显示概览，再在视野范围内细化，最多放大至 8192 倍。十字线处显示地貌和海拔，红点表示载具。采样间距随窗口大小和纬度变化。

## 低空植被

在[群岛](Planet-Flight-Offline.html?seed=893&terrainSite=archipelago&weatherSeed=527&sunHour=17.15)低飞时，留意海边的弯干棕榈和坡地林线。减速接近海岸可以看清独立的草丛和灌木。

保留原有八种轮廓。新增芦苇、红树林、盐生灌丛、旱生丛草、平顶金合欢、桦树、垂柳与高山矮桧，共 16 个程序化图集单元。可查看[运行时图集预览](review-aera-11/images/plants.png)。地表纹理为远处的草地和林地提供底色。近处实例根据坡度、海拔、温度带和水域分布生成，风会带动叶梢。棕榈集中在温暖的海岸低地。

| 植被 | 桌面最远距离 | 移动端最远距离 | 速度影响 |
| --- | ---: | ---: | --- |
| 独立草丛 | 132 m | 76 m | 约 76–245 km/h 分批淡出 |
| 灌木与近处苇丛 | 480 m | 265 m | 约 259–648 km/h 分批淡出 |
| 乔木及棕榈 | 5.25 km | 2.95 km | 高速时保留林线，过滤细叶 |

表内为上限。地块加载进度、海拔、可见距离和实例余量都会影响实际密度。跨越速度区间时，单株逐渐缩小，距离范围也会收缩。减速时同一块地形按相同种子恢复。

## 观察云层

保留十种云的天气分类。低、中、高云均有独立的云底和云顶，近处按视线方向采样体积密度。局部积云和积雨云保留原有体积云团。随机起点会随天气出现晴空或厚云。

打开[云层对照](review-aera-11/index.html)，拖动白线查看同一地点、同一时刻的前后画面。想体验穿云，在[三角洲雨区](Planet-Flight-Offline.html?seed=893&weatherSeed=893&terrainSite=delta&sunHour=16.02)用公务机爬升。1,080 米附近可观察低云，3,100 米左右会进入两层云之间，4,800 米附近可能进入厚云。实际位置随航向、风和时间变化。

- 在 [海岸](Planet-Flight-Offline.html?seed=893&weatherSeed=893&terrainSite=coast&sunHour=16.02) 用公务机看积雨云的阴影和云砧。按 H 切换天气，可以同时观察云层和水面直射光。
- 在 [沙丘](Planet-Flight-Offline.html?seed=893&weatherSeed=1003&terrainSite=dunes&sunHour=16.82) 看浮尘和斜射光。
- 在 [海岸黄昏](Planet-Flight-Offline.html?seed=893&weatherSeed=893&terrainSite=coast&sunHour=18.5) 选 Hypersonic Cruiser，从 20 公里俯瞰云带。

## 操作与画质

桌面使用方向键或 WASD 控制飞行，Shift 和 Ctrl 调整推力，C 切换视角，滚轮调整镜头，P 暂停，H 切换天气。不同载具的按键可在「操作」页查看。

移动端推荐横屏。左手摇杆、右侧动力键与底部缩放滑条可同时使用。体感控制依赖浏览器权限和设备传感器，无法使用时可选触控。若手机系统文件预览器无法运行本地 HTML，可将本目录作为静态站点提供，通过浏览器打开。体感功能建议使用 HTTPS。

「自动 30」优先保持载具画质和近处地形的精度。按 O 查看实际画布、环境分辨率、载具面数和慢帧数据。前景和环境共用相机与地形深度。仪表、文字和控件独立于三维画幅。手动选择低、标准或高可以固定环境细节，分辨率可单独调整。桌面默认请求边缘多重采样，移动端默认关闭。可在打开页面时用 `?msaa=0` 或 `?msaa=1` 覆盖。开启后是否生效取决于浏览器与硬件。

## 架构和验证

[地形规则与限制](docs/TERRAIN-AERA-11.md)说明大陆、流域、地图、植被和后台计算之间的数据关系。地貌种类按形成过程理解，世界种子个数不等于地貌种类数。

- `main.js` 负责组装和输入。`render-pipeline.js` 拥有主渲染器，相机和原生 WebGL 2 提交路径。`render-budget.js` 分配环境画幅、近景和后台地形工作的时间。`flight-layers.js` 在同一次显示提交内绘制环境，再按深度合成载具和近身特效。画质等级不会改变天气种子、船体浮力或其他机型的飞行参数。
- `natural-light.js`、`radiation-display.js` 和 `solar-state.js` 提供太阳、月亮和大气透射。`cloud-optics.js` 生成液态云厚度、坡向、冰晶云丝与近景三维细节纹理。`atmosphere.js`、`global-cloud-display.js`、`cloud-volumes.js` 和 `cloud-shadow.js` 负责云层、近处体积云与云影。
- `terra-display.js` 将地表和海面合在同一次地表绘制中。`hydrosphere-display.js` 维护水面波谱，`marine-environment.js` 负责艇尾泡沫及水下表现。地表起伏、云场、波纹均程序生成。
- `departure.js` 只负责选择起点和估算当地最高点。`terrain.js` 统一提供地形高度，机体、地表、遮光和地图共用一套地形。
- `vegetation-atlas.js` 生成共用的植被图集。`forest-display.js` 按地块缓存三层植被，优先提交树冠，再利用剩余实例容量绘制灌木和草丛。`terrain-horizon.js` 将局部山影和谷地遮蔽分帧写入双缓冲纹理。太阳方向改变时可复用高程。
- [实测报告](review-aera-11/REPORT.md) 记录核显帧率、内部画幅、触控测试和复现步骤。[渲染架构](docs/RENDERING-AERA-10.md) 说明显示决策、资源生命周期和兼容路径。[旧版架构说明](docs/README-AERA-06.md) 留作历史记录。

在源码根目录可以执行下面的命令。多文件开发入口为 `http://localhost:8000/`。离线版和合约测试不依赖 npm。浏览器自动测试额外需要 Playwright 和本机 Edge。

```powershell
python make-standalone.py
node tests/verify-aera-11.mjs ..\aera-11-checks
python -m http.server 8000 --bind 127.0.0.1
```

游戏使用程序化地貌、合成天气和近似光学。机型性能与仪表示数仅供游戏体验。
