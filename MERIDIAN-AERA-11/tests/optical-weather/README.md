# V18：天空、锋面与云内光学

**边界。** 这是可实时运行的光学近似，不是数值天气预报或多次散射求解。车辆几何、飞行模型和风速公式不由本模块修改。云层没有任何在线纹理，散射复用本地生成的同一张 256² 云密度图。

- 海岸局地锋与球面全局天气连续；HUD 的晴、少云、阴天、阵雨、雷暴、低地雾是连续标量场的标签，不拿标签开关颜色。
- 以相机而非载具为准，按占据率/消光平滑过渡进、出云：低层/中层直接在现有云层位置和纹理上取样，并与近场云团的占据率合并。稀薄边缘不过早洗白；高云仅表现冰晶丝，不模拟冰晶晕。低地雾取决于湿度、移动气团、海拔，不是每个低空镜头都泛雾。
- 云、天空、地表、对象直射照明使用同一时刻的太阳方向。中等品质在低太阳角、碎云天气向太阳的局部天空采一次云阴影，高品质采两处；每处是同一云贴图的 3 轴投影。低品质关闭，无额外全屏 pass 或纹理资产。投影处湿度使用观察点近似，不等同于真正体积光线追踪。
- 切换 H / 水下或进入太空时不保留先前的雾；轨道镜头不会因地面的飞机遇雨而同步下雨。镜头暂停时，大气滤波也不偷偷追赶；手动移动观察点时仍根据移动距离更新。

复现（需要 Node、Python + NumPy/Pillow、Mesa EGL/GLES）：

```sh
root="$PWD"
tmp="$(mktemp -d)"
node tests/weather.mjs && node tests/visuals.mjs
node tests/optical-weather/verify.mjs "$tmp/contract.json"
node tests/optical-weather/sky-fixtures.mjs "$tmp" "$tmp/contract.json"
(cd "$tmp" && python3 "$root/tests/environment-experience/render.py" \
  clear-midday broken-shafts broken-flat fog-actual fog-off dense-core dense-off \
  glow-dusk before-storm storm orbital orbital-off fog-night clouds-above)
python3 tests/optical-weather/screens.py "$tmp" "$tmp/result"
```

单天空试验只画地平线以上，不含地形或近场云团；用于判断天气是否真正改变来自 GPU 的像素，不能作为飞行截图、物理真实性或整机帧率证据。对照均固定位置、视场与太阳，GLES 采用独立纹理单元绑定星图与云图。项目整体画面与性能请看 V18 综合场景结果。
