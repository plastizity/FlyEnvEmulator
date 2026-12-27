# 天际观景舱 · V28

这是暂停当前载具后可进入的五幕**相机短片**。地理方向在进入时冻结，整个展示都沿同一个径向柱观看已有地球，使用原来的太阳、云、大气、海洋和 WebGL renderer。舷窗是无功能的抽象装饰，没有载具模型、发动机输入、可驾驶的飞行物、物理轨迹或导航。归来时两道细窄琥珀色流纹是虚构的玻璃装饰，仅由电影进度驱动，不代表空气受热或物理等离子体。

## 接口

```js
import {createObservationJourney} from './observation-journey.js';
const journey=createObservationJourney(THREE,scene,{
  siteDirection:()=>localGeodeticDirection, // ECEF单位向量；仅在进入时取样
  elevation:unit=>terrainElevation(unit),   // SI metres MSL
  planetRadius:6371000,
  onStart:()=>saveGameStateAndHideFlightHud(),
  onExit:()=>restorePreviousGameState()
});
journey.mount(welcomeActions);               // 仅一次；按钮在那里，面板独立挂在 body
```

* 活动时冻结物理更新，使用 `journey.advance(elapsedSeconds)`；原本的飞行/船舶状态、输入和时钟不要写回。电影时钟 `journey.visualTime` 仅供展示取样，可暂停/反向拖动。退出时恢复原位置和时间。
* `journey.view.position`、`.target` 为 ECEF 米，`.up` 为该点径向，`.fov` 为度。按现有三维场景的相对原点更新同一台相机、天空朝向 uniforms 和 LOD；随后 `journey.applyDecor(camera,origin)`。不要先把 ECEF 坐标乘成单精度；不要从相机局部位置再减一次原点。
* 只渲染同一份大气和地形一次。观景期间隐藏游戏中的载具、座舱、尾焰、尾流和 HUD；它们不是观景舱资产。归来暖光由固定片段驱动，不改变全局光照、可见度、天气或飞行状态。
* 状态：`active`, `playing`, `progress`, `stage`（0–4）, `chapter`（含标题和文案）, `visualTime`, `duration`。操作：`start()`, `togglePause()`, `seekNormalized(0..1)`, `exit()`。结尾停在最后一帧；「重播」从头开始；Escape 退出，返回原按钮焦点。后台标签页自动暂停观景。
* 页面不得叠加另一套场景或复制 Three.js。单 HTML打包时按普通ESM模块内嵌，正常游戏未启用时舷窗完全隐藏。

数值检查 `journey-contract.mjs <module-dir> <bundled-three-file> <result.json>`；真实 Chromium DOM/着色器独立检查 `journey-browser.cjs <module-dir> <bundled-three-file> <output-dir>`，后者需 Playwright 和 Chromium。真实集成场景的截图、恢复当前对局的复测以统一 V28 独立验收包为准，此处的独立测试不声称手机真机验证。
