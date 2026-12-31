# MERIDIAN · AERA-11 · 云层、地貌与海洋

在一颗程序生成的行星上飞行、航行和观察天气。当前版本有 **34 款可驾驶载具**，包括 21 款飞行载具、9 款水面载具和 4 款潜航器。AERA 统一安排每帧工作，地形、水体、天气、云层、光照与载具分别持有自己的状态和显示资源。

## 直接体验

用开启硬件加速、支持 WebGL 2 的浏览器打开 [Planet-Flight-Offline.html](Planet-Flight-Offline.html)。离线文件内含 Three.js、原生 JavaScript 模块和着色器。首次打开需要编译材质，时间取决于显卡和驱动。

- 普通打开和刷新都会重新随机选取地貌、附近坐标与航向。没有计时分组或存档。展开起飞点可点「随机换一处」或手选地点。手选只对本次加载生效，按 R 复飞会回到本次起点。
- 普通飞机以当前位置半径 6 公里内的估算最高海拔加 100 米起飞。随机出发时加密前方采样，远处仍会遇到更高的山峰。船艇在随机出发时检查航道净空。近空间巡航器沿用 20 公里初始高度。
- 想看机翼积冰，选[峡湾除冰](Planet-Flight-Offline.html?seed=893&terrainSite=fjord&weatherSeed=11&aircraft=turboprop&sunHour=14.25&view=cockpit)，点「起飞」。留意仪表上的翼冰指数、自动除冰和失速参考速度。按 **P** 暂停观察。[模型与实测](docs/WING-ICING-11.md)
- 想看雨刷和积雪，在首页展开「天气 → 雨雪驾驶舱」。可选[群岛阵雨](Planet-Flight-Offline.html?seed=893&terrainSite=archipelago&weatherSeed=638&aircraft=business&sunHour=15.75&view=cockpit)、[雪峰降雪](Planet-Flight-Offline.html?seed=893&terrainSite=snowpeaks&weatherSeed=571&aircraft=business&sunHour=10.5&view=cockpit)或[风暴驾驶台](Planet-Flight-Offline.html?seed=893&terrainSite=coast&weatherSeed=35&aircraft=yacht&sea=storm&sunHour=13.4&view=cockpit)。重新载入后点「起飞」或「出航」。[效果与限制](docs/AUTOMATION-11.md#驾驶舱里的雨和雪)
- 想看地形和光照，选公务机起飞，进入「控制 → 设置 → 气流与光照」，切换晨光、正午、夕照和夜航。时间预设按当前位置转动太阳，保留航行进度和天气。
- 想观察水面，选 Earthrace 出航。近处的碎波、船尾泡沫和远处的反光带会随视角改变。
- 想看高空，选 [Hypersonic Cruiser](README-CRUISER.md)，加速后拉升，按 C 切到环绕视角。
- 打开[云层对照与地貌实景](review-aera-11/index.html)，点每张飞行实景的链接可载入对应起点。也可在地址末尾加 `?seed=893&terrainSite=snowpeaks&weatherSeed=136&sunHour=17.18`。手工指定的链接保留场景参数，方便复测。

## 机库与驾驶位

[九款新载具的外观、驾驶台和试驾入口](review-aera-11/fleet.html) · [操控数据与性能实测](docs/FLEET-11.md) · [任务表](docs/NIGHT-11.md)

起始页或控制面板里可按「飞行」「水面」「水下」筛选载具，原 1–25 号保持不变。选择后可以查看动力、尺寸和操控参数。链接里加 `view=cockpit`，点击开始后直接进入驾驶位。按 **C** 轮换视角。

- [长弧 · 电动滑翔机](Planet-Flight-Offline.html?seed=893&terrainSite=coast&weatherSeed=893&sunHour=16.02&aircraft=sailplane&view=cockpit)　按住 **Ctrl** 收功率，观察折桨、偏航线和升降表。**B** 展开扰流板。
- [银梭 · 水翼渡船](Planet-Flight-Offline.html?seed=893&terrainSite=coast&weatherSeed=893&sunHour=16.02&aircraft=foil&view=cockpit)　用 **Shift** 加速后，观察驾驶台上的升程读数，再转舵减速。
- [海萤 · 单人微潜艇](Planet-Flight-Offline.html?seed=893&terrainSite=coast&weatherSeed=893&sunHour=13.4&aircraft=reefpod&view=cockpit)　贴近珊瑚礁时先用 **B** 减速。换乘「静渊」后再下潜，比较松键后的惯性。

## 航行与潜航

[快艇出航](Planet-Flight-Offline.html?seed=893&terrainSite=coast&weatherSeed=893&aircraft=speedboat&sunHour=15.85) · [珊瑚礁潜航](Planet-Flight-Offline.html?seed=893&terrainSite=coast&weatherSeed=893&aircraft=sub&sunHour=13.4) · [夜潜跟拍](Planet-Flight-Offline.html?seed=893&terrainSite=coast&weatherSeed=893&aircraft=sub&sunHour=22.5&cinema=1) · [深水泊位](Planet-Flight-Offline.html?seed=893&terrainSite=coast&weatherSeed=893&aircraft=sub&dive=open)

船艇用 **A / D** 转舵，**Shift / Ctrl** 调节动力。转弯后回看船尾，白沫会沿来路逐渐散开。潜航器优先从浅礁附近的水下 12 米处出发，按 **C** 进入驾驶舱，**W** 上浮，**S** 下潜。**K** 开关电影跟拍，**P** 暂停，**R** 重新出发，世界时钟继续走。

试试[迎向雨带](Planet-Flight-Offline.html?seed=893&terrainSite=coast&weatherSeed=35&aircraft=yacht&sunHour=16.4&sea=front)或[风暴涌浪](Planet-Flight-Offline.html?seed=893&terrainSite=coast&weatherSeed=35&aircraft=earthrace&sunHour=13.4&sea=storm)。按 **H** 切换天气，留意海面反光和涌浪回落的时间差。这两条航线在重新出发时按当前风暴位置寻找起点，仍需手动掌舵避岸。

[风浪与潜航对照](review-aera-11/sailing.html) · [光影、波形与性能检查](docs/SAILING-11.md) · [早期航迹与礁区图集](review-aera-11/marine.html) · [电影、游戏、实拍与纪录片参考](docs/OCEAN-11.md)

## 山脊与林地

[拖动对比海岸、雪谷和低空林地](review-aera-11/terrain.html) · [查看网格实现、五地高程误差与飞行帧时](docs/TERRAIN-DETAIL-11.md)

普通飞行和驾驶舱共用按山势细分的地形。海岸右侧的山脊适合观察远景轮廓。低空掠过林地时，附近的冷杉、桦树等会长出有厚度的树干和折起的枝叶。高速飞过或距离拉远时，枝干逐渐淡出。

## 海岸飞行

[载入海岸公务机](Planet-Flight-Offline.html?seed=893&terrainSite=coast&weatherSeed=893&aircraft=business&sunHour=16.02) · [对比转弯、翼尖和驾驶舱](review-aera-11/coast.html) · [海岸帧时与渲染说明](docs/COAST-FLIGHT-11.md)

选「气流特效 → 触发时机 → 提前」，按住 **Shift** 加速，向左滚转并拉升。已经脱离机翼的气流会沿释放时的航迹漂移。按 **C** 切入驾驶舱，观察右侧山脊和云底。远处积云与机身分开采样，穿云时恢复环境原有的采样精度。

## 普通飞行画质

[拖动对比五组实拍](review-aera-11/light.html) · [地形、气流和渲染实测](docs/RELIEF-FLIGHT-11.md) · [前期画面对照](review-aera-11/flight.html)

普通飞行和驾驶舱共用新地形、林带、体积云和方向性反射光。按 **C** 切换驾驶舱，按 **K** 可选用独立的电影跟拍。

在「气流特效 → 气流粗细」可选纤细、加粗、醒目，外视角对应 1、1.85、2.7 倍宽度，默认加粗。气流超过触发空速后出现。想在巡航时观察，选「触发时机 → 提前」。按 **F** 开关显示。拉升时的载荷会让可见流线展开，驾驶舱仅在两侧显示。

- [红杉林](Planet-Flight-Offline.html?seed=893&terrainSite=redwood&aircraft=trainer&weatherSeed=893&sunHour=14.7)起飞后爬升至海拔约 880 米，可观察单株树冠如何过渡到成片林带。
- [冰蚀山谷](Planet-Flight-Offline.html?seed=893&terrainSite=alpine&aircraft=business&weatherSeed=893&sunHour=16.02)会优先细分画面中的陡峭远山。机腹和山壁能接收到积雪反光。
- [海岸](Planet-Flight-Offline.html?seed=893&terrainSite=coast&aircraft=business&weatherSeed=893&sunHour=16.02)的云瓣随阳光方向出现明暗层次，云底接收地表反射光。支持分层渲染的桌面设备在白天普通外视角也会计算机身自身的阴影。

[前期普通飞行实测](docs/NORMAL-FLIGHT-11.md)保留了上版的山地高度误差和帧耗时。新地形会改变部分地区的海拔和红杉林起点。

## 电影跟拍

[查看三组飞行实景与可拖动的同机位对照](review-aera-11/cinema.html)。起飞前打开「开关 → 电影跟拍」，选择场景，重新载入后点「起飞」。也可以直接打开下列离线入口。

| 起点 | 机型 | 观察重点 |
| --- | --- | --- |
| [晨雾红杉林](Planet-Flight-Offline.html?seed=893&terrainSite=redwood&aircraft=trainer&weatherSeed=56&sunHour=5.75&cinema=1) | 高翼教练机 | 掠过林冠，观察晨雾、投影和近处枝条 |
| [群岛夕照](Planet-Flight-Offline.html?seed=893&terrainSite=archipelago&aircraft=airliner&weatherSeed=527&sunHour=17.62&cinema=1) | 窄体客机 | 海面反光、背光机翼和远山 |
| [海岸山脊](Planet-Flight-Offline.html?seed=893&terrainSite=coast&aircraft=business&weatherSeed=893&sunHour=16.02&cinema=1) | 公务机 | 山脊、海湾和机身反射 |

普通固定翼飞机、船艇和潜航器出发后按 **K** 或打开「控制 → 开关 → 电影跟拍」。跟拍会隐藏仪表和触屏摇杆，模拟继续运行。按 **P** 可暂停取景，拖动调整方位，滚轮调节距离。轻点画面、按 **K** 或 **Esc** 回到原视角。横竖屏均可使用。重置、切换机型或撞地时会退出跟拍。

详见[画面原理、性能测量和适用范围](docs/CINEMA-11.md)。

## 低空飞行

从[红杉林](Planet-Flight-Offline.html?seed=893&terrainSite=redwood&weatherSeed=893&sunHour=14.7)选择教练机，保持平飞，观察林冠高度和风中摇动的树梢。也可以在起飞点菜单选择「红杉林」。种子 893 的起点距地面约 107 米，可查看[教练机低空飞行实景](review-aera-11/images/redwood.png)。仪表中的离地高度以地面为准，经过树梢时实际间距更小。

教练机、涡桨机、公务机、客机和协和式飞机使用当地气温与湿度估算空气密度和音速。沿坡面吹来的风会带动飞机上升或下沉。机翼靠近地面时，诱导阻力减小。打开天气面板可查看逆风或顺风、侧风来向、地形产生的垂直气流、空气密度和地效。按 H 关闭天气时回到原有标准大气，地效仍随离地高度变化。

## 在地图上找水系

点开起飞点，17 个地点分成「海岸、森林与旱地」「山地与冰雪」「河谷与湖群」「河流下游与浅海」四组。起飞后点右下角的小地图，在移动端点导航区的小地图。用滚轮或滑杆放大，拖动观察局部地貌。选择「回到红点」重新跟随。关闭地图会恢复打开前的暂停状态。

从[沙漠盐湖](Planet-Flight-Offline.html?seed=893&terrainSite=saltlake&weatherSeed=136&sunHour=15.1)看盐壳与干河沟，或从[辫状河谷](Planet-Flight-Offline.html?seed=893&terrainSite=braids&weatherSeed=136&sunHour=15.1)观察河道和砾石滩。新版地图会先显示概览，再在视野范围内细化，最多放大至 8192 倍。十字线处显示地貌和海拔，红点表示载具。采样间距随窗口大小和纬度变化。

## 低空植被

在[群岛](Planet-Flight-Offline.html?seed=893&terrainSite=archipelago&weatherSeed=527&sunHour=17.15)低飞时，留意海边的弯干棕榈和坡地林线。减速接近海岸可以看清独立的草丛和灌木。

[植被图谱](review-aera-11/images/plants-26.png)收录了 26 种程序化植被。本次新增落叶松、柱形杨、榕树、伞松、竹丛、蕨类、龙舌兰、香蒲、海岸红杉与巨杉。温带近海可见 48–94 米的海岸红杉，较高的山坡上可见 42–81 米的巨杉。两种巨树都使用两种侧面轮廓，飞到树冠上方时会平滑过渡到俯视轮廓。它们共用原有的植被绘制批次。

树木的位置取决于世界种子、地形和生境，开关天气不会重排森林。树木用于视觉表现，尚未加入单株碰撞。

| 植被 | 桌面最远距离 | 移动端最远距离 | 速度影响 |
| --- | ---: | ---: | --- |
| 独立草丛 | 132 m | 76 m | 约 76–245 km/h 分批淡出 |
| 灌木与近处苇丛 | 480 m | 265 m | 约 259–648 km/h 分批淡出 |
| 单株乔木及棕榈 | 3.57 km | 2.006 km | 高速时保留林线，过滤细叶 |
| 远处混合林群 | 15.6 km | 8.7 km | 按投影大小、能见度和实例预算淡出 |

表内为普通飞行的上限。桌面电影跟拍时单株最远可到 5.25 km。地块加载进度、海拔、可见距离和实例余量都会影响实际密度。跨越速度区间时，单株逐渐缩小，距离范围也会收缩。减速时同一块地形按相同种子恢复。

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
- `terra-display.js` 合并地表与远海绘制。船艇在开阔水面航行时，`vessel-surface.js` 用一次额外绘制细化近处海浪。`ocean-waves.js` 为船体和海面提供同一组波，`marine-light.js` 计算太阳穿云后的光强。`marine-environment.js` 负责航迹与水下环境。
- `departure.js` 只负责选择起点和估算当地最高点。`terrain.js` 统一提供地形高度，机体、地表、遮光和地图共用一套地形。
- `vegetation-atlas.js` 生成共用的植被图集。`forest-display.js` 按地块缓存植被，优先提交树冠，再利用剩余实例容量绘制灌木和草丛。远景林群单独合批。`terrain-horizon.js` 将局部山影和谷地遮蔽分帧写入双缓冲纹理。太阳方向改变时可复用高程，飞机移动时只补算网格中新进入的区域，切换网格尺度时重采样。
- [飞行模型和启动性能测量](docs/FLIGHT-PERFORMANCE-11.md)记录云端软件渲染对照、验证方法和适用范围。
- [此前的实测报告](review-aera-11/REPORT.md) 记录核显帧率、内部画幅、触控测试和复现步骤。[渲染架构](docs/RENDERING-AERA-10.md) 说明显示决策、资源生命周期和兼容路径。[旧版架构说明](docs/README-AERA-06.md) 留作历史记录。

在源码根目录可以执行下面的命令。多文件开发入口为 `http://localhost:8000/`。离线版和合约测试不依赖 npm。浏览器自动测试额外需要 Playwright 和本机 Edge。

```powershell
python make-standalone.py
node tests/verify-aera-11.mjs ..\aera-11-checks
python -m http.server 8000 --bind 127.0.0.1
```

游戏使用程序化地貌、合成天气和近似光学。机型性能与仪表示数仅供游戏体验。
