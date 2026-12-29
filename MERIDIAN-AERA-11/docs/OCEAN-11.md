# MERIDIAN AERA-11 · 从船尾到礁沟

本页保留 `232eea5` 到 `147bb26` 的画面与测量。后续改动见[风浪、云影和潜航验证](SAILING-11.md)。

[六组同机位画面对照](../review-aera-11/marine.html) · [快艇](../Planet-Flight-Offline.html?seed=893&weatherSeed=893&terrainSite=coast&aircraft=speedboat&sunHour=15.85&cinema=1) · [浅礁](../Planet-Flight-Offline.html?seed=893&weatherSeed=893&terrainSite=coast&aircraft=sub&sunHour=13.4) · [夜潜](../Planet-Flight-Offline.html?seed=893&weatherSeed=893&terrainSite=coast&aircraft=sub&sunHour=22.5&cinema=1)

开快艇转一个弯，回头看两道波脊。换成潜航器，顺着浅色沙沟走，沿途可以用两侧的礁石判断高度。按 **C** 切换视角，**K** 跟拍，**P** 暂停，**R** 回到起点。潜航时用 **W / S** 上浮和下潜。

## 画面依据

下面的剧照、游戏截图、纪录片配图与实拍用于观察光线、尺度和空间分布。仓库中的对照图均由模拟器直接渲染。模型、贴图和光效由程序生成，不加载这些参考图片。

| 参考 | 从图中观察到的特征 | 在模拟器中怎样看 |
| --- | --- | --- |
| 电影《少年派的奇幻漂流》[片方页面](https://www.20thcenturystudios.com/movies/life-of-pi)与[剧照](https://www.rottentomatoes.com/m/life-of-pi#photos) | 静水保留天空和船身的颜色，迎光的碎浪在深色波面上断续发亮。 | 低太阳角度下，朝向太阳的反射面偏暖。近处短波打散倒影，背光一侧仍有较暗的船舷投影。 |
| [真实船迹航拍](https://commons.wikimedia.org/wiki/File:Fjordn_surface_wave_boat.jpg) | 螺旋桨附近白沫集中，向外张开的波脊延伸更远，中间夹着暗水。 | 从 Earthrace 船尾看，主船体与浮体分开扰动水面。减速后旧航迹留在来路上，波脊和白沫先后消散。 |
| [NOAA 佛罗里达礁区航拍](https://floridakeys.noaa.gov/corals/coralreefs.html#formations)、[Sand Key](https://floridakeys.noaa.gov/zones/spas/sandkey.html) 与[礁沟实拍](https://commons.wikimedia.org/wiki/File:GOPR0292_DK_edit.jpg) | 条状岩脊延伸进沙地，沟底比两侧平缓。局部有独立的隆起。 | 沙沟切入礁台，一些岩脊在坡脚分岔。岩面和沙地共用深度场，地貌变化也会影响潜航净空。 |
| BBC Earth [《蓝色星球 II》珊瑚礁章节](https://www.bbcearth.com/shows/blue-planet-ii)、[桌形珊瑚实拍](https://commons.wikimedia.org/wiki/File:FFS_Table_bottom.jpg) 与 [NOAA 礁区分带](https://oceanservice.noaa.gov/education/tutorial_corals/coral04_reefs.html) | 硬底上长着分枝和层叠冠面，生长边缘明亮，根部和孔洞更暗。 | 鹿角状、桌形和脑状珊瑚集中在温暖浅水的硬底，混有海绵、海草和散石。沙道保留空隙。 |
| [NOAA Cheeca Rocks 水下影像](https://sanctuaries.noaa.gov/vr/florida-keys/cheeca-rocks/) 与[海水吸收](https://oceanservice.noaa.gov/facts/oceanblue.html) | 波面把阳光聚成明暗条带。水中传播距离越长，红色通常衰减越快。 | 舷窗上方能看到透光波纹。光柱按折射后的太阳方向投射，远处岩脊逐渐融入蓝绿色水体。 |
| 游戏 [《深海迷航》开发者截图](https://store.steampowered.com/app/264710/Subnautica/) | 局部照明能把近处可辨认的物体和远处深色轮廓分开。 | 夜潜时观察两侧灯束如何掠过起伏地形。散射计算在视线遇到的表面结束，受照的珊瑚保留暖色。 |

## 实现与边界

- **航迹**　[水面显示](../marine-environment.js)记录船尾经过的位置，以深水约 19.47° 的开尔文波半角为起点，根据船速、船长、水深和海况调节张角。巡航起步时最多向后补约 3 秒的直航轨迹，检查岸线与海冰。停车后再启动沿用实际轨迹。波纹和浮力共用波浪参数，短波、船身倒影和泡沫仅影响外观。
- **飞沫**　[船首水滴](../bow-spray.js)由两侧破浪位置抛出，依照重力落回波面。每次有飞沫时增加一次绘制，标准画质最多 768 点，低画质或移动端最多 288 点。缓行、搁浅或潜入水下时停止发射。
- **海床**　[深度场](../ocean-floor.js)在部分温暖的 5 至 42 米水深区间加入礁沟和独立礁丘。显示网格为 97 × 97 点，边长 240 米。按 2.5 米和 7.5 米两圈邻点估计地形遮光。沿单轴平移 15 米只补采 582 个深度点。物理系统按连续深度和保守净空判断，珊瑚没有逐枝碰撞。
- **生物与光**　[礁体](../reef-display.js)按实际海床三角形插值扎根，六类几何分别批量绘制。[鱼群](../shoal-display.js)单独合批。首次下水生成共用的 256 × 256 石灰岩纹理，远处使用逐级缩小的纹理。[透水光与双灯](../water-optics.js)估算吸收、焦散与散射，不求解完整的光线传播或水动力学。远处的珊瑚和鱼群会淡出。
- **起点**　潜航器优先寻找适合约 4 节直航一分钟的浅礁，找不到时沿用深水泊位。在种子 893 下，潜航器初始深度 12 米，海床约 18.69 米。加 `&dive=open` 可回到[约 59 米水深的泊位](../Planet-Flight-Offline.html?seed=893&weatherSeed=893&terrainSite=coast&aircraft=sub&dive=open)。其他种子的起点和航向可能随地形调整。所有海图均为虚构，不能用于导航。

## 如何复测

下表和图集以上一笔提交 `232eea5` 为基线。该版本已包含潜航器模型、电影跟拍和第一版珊瑚礁。

| 测量 | 上一版 | 当前版 |
| --- | ---: | ---: |
| 海床网格深度绝对误差，95 分位 | 0.524 米 | 0.450 米 |
| 同一批采样点的最大误差 | 1.725 米 | 1.410 米 |
| 两侧岩肩高于沙底至少 1.5 米的剖面数 | 447 | 617 |
| 高出周围八点至少 0.25 米的岩底采样点数 | 81 | 137 |
| 快艇直航的尾流几何长度 | 91.2 米 | 170.1 米 |
| 最远一段两侧波脊的间距 | 34.1 米 | 100.1 米 |

海床取种子 893 的浅礁起点。每格比较共享对角线中点和两个三角形重心，共 27,648 个点。剖面数会重复计入同一条沟。航迹以 16 米/秒在约 60 米深的水中直航 12 秒，白浪强度 0.24。最远一段已接近透明，长度描述的是几何覆盖。尾流始终只需一次绘制，最多 42 段、3,360 个三角形。

[对照页](../review-aera-11/marine.html)使用 Chromium 的 SwiftShader 软件渲染，标准画质、1 倍渲染、960 × 540，世界与天气种子均为 893。水面组在模拟第 2.4 秒暂停，水下组在起点暂停。镜头分别为快艇跟拍、三体船近距离环绕、游艇跟拍、潜航外景、13.8 米深的驾驶舱和夜潜跟拍。相应的 `sunHour` 依次是 15.85、16.02、17.52、13.4、13.4、22.5。

三组船艇画面各增加一次飞沫绘制。三组潜航画面每帧仍为 15 次绘制。单独在 640 × 360 下固定相机，逐像素比较当前版裁剪前后的水下画面。外景、驾驶舱、环绕三个视角均为零差异。外景提交的海床三角形从 18,432 降至 7,128，礁区实例从 696 降至 155。软件渲染可以核对画面和绘制量，实际帧率仍需在目标显卡及移动设备上测量。

在云端 Linux、Node.js 24.22.3 上，对同一批 9,409 个浅礁坐标交替调用两版 `sampleOceanFloor`。预热 6 轮后取 48 轮的平均线程 CPU 时间，整块采样从 9.16 毫秒增加到 11.40 毫秒。按单轴移动时的 582 个新点折算，增加约 0.14 毫秒。此估算只覆盖深度和生境采样，纹理生成和绘制另计。

在源码目录运行以下命令。最后一项需要 Playwright、已启动的本地 HTTP 服务和指向浏览器的 `CHROMIUM_PATH` 环境变量。

```sh
node tests/reef-relief-11.mjs
node tests/reef-11.mjs
node tests/marine-wake-11.mjs
node tests/bow-spray-11.mjs
node tests/reef-browser-11.cjs http://127.0.0.1:8000/Planet-Flight-Offline.html
```
