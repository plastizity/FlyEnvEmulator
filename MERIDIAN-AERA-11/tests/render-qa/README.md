# Isolated sky-pass comparison (optional, not FPS)

From the project root with Node.js, Python + NumPy, EGL and GLES 3.2/Mesa available:
```bash
P="$PWD"; T=$(mktemp -d); cd "$T"
node "$P/tests/render-qa/fixtures.mjs" && python3 "$P/tests/render-qa/compare.py"
```
The optional argument to fixtures.mjs selects the original V3 checkout. The paired comparison always uses an identical camera, seed, RGBA8/depth24 single-sample buffer at 720×405, same logarithmic depth, scene and shader for the two orders. Stars and clouds are generated using actual game textures. The opaque pass has the actual converged terrain + civilian trainer geometry, using two flat diagnostic colors to identify coverage, not full materials. Transparent cloud, wake and mist passes use actual game shaders; previous layer vs next is checked for changed pixels. Old and new frames must be byte-identical before and after all alpha layers, including horizon and cockpit.

The separately timed pass pre-fills the exact same depth and alternates early/no-depth and late/equal-depth states, using 12 warmed pairs per fixture, each three draws bracketed by glFinish. reference.json is a local Mesa 25 llvmpipe software-renderer sample (no physical GPU), not a browser/whole-frame or 60 FPS result. It includes P50/P95 in ms per draw, opaque area, pose, separately visible effects and maximum channel change. Depending on occlusion, software scheduling and the actual GPU, the numbers will differ.

Production material contract, FX range and upload checks: `node tests/render-cost.mjs`. To compare graphical performance in a browser, lock the drawing-buffer resolution and game/camera/weather route, and compare frame distributions on the same device.
