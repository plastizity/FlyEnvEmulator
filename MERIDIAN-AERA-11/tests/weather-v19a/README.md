# V19a weather verification

Offline game meteorology, not a weather forecast. This module changes the environment only. A seed fixes the global circulation, elongated rain cells, and the optional coastal encounter. Column moisture, the local storm band, height, and storm age jointly control cloud cover, rain, haze, horizontal gusts, and vertical air motion. The steering wind advects the three principal cloud decks over the spherical world; gusts change local wind/rain, not the entire globe texture.

**Units:** wind and gust increment in m/s, rain rate in simulated mm/h, range and altitude in metres. The gust is a horizontal increment relative to the mean wind, not the total wind speed or a meteorological ten-minute peak statistic. The generated rain bands use smoothly varied lattice scales (9–27 km cross and 35–105 km along); these are generator scales, not guaranteed observed diameter. Clear columns have exactly zero deck presence when humidity is ≤0.32. Remote cloud banks can still be seen across the horizon. The localized cloud illumination is a mild, infrequent 3.7-second bloom, not physical lightning.

Run from the project root:

```sh
node tests/weather-v19a/contract.mjs review-v19a/weather/weather-contract.json
node tests/weather.mjs
node tests/optical-weather/verify.mjs
# Optional JS CPU microbenchmark (baseline checkout may be any absolute path):
node tests/weather-v19a/perf.mjs /path/to/MERIDIAN-V19 review-v19a/weather/weather-js-cost.json
# Fixed two-location GLES3 A/B diagnostics (Linux Mesa, Python, NumPy, Pillow):
ROOT="$PWD"; OUT="$(mktemp -d)"
node tests/weather-v19a/efx-fixtures.mjs "$OUT"
(cd "$OUT" && python "$ROOT/tests/environment-experience/render.py" wx-core wx-core-rain-off wx-bloom-off wx-bloom-on)
python tests/weather-v19a/verify-efx.py "$OUT" review-v19a/weather
```

The clear-sector matrix uses row-area weighting and longitude wrap on 216×108 cells, plus 48 great circles at 0.25° sampling. The stress matrix samples 96 seeded coast storms through 80 times and multiple altitudes; these are a deliberately biased extreme envelope, not weather frequencies. Signed vertical wind and gradual altitude attenuation are tested; frozen world-time takes precedence over a vehicle clock reset. The same seeded sample is independent of unrelated preceding probes.

The GPU comparisons use real deck, precipitation and terrain shaders on llvmpipe at 720×405. Rain is isolated in a full storm scene; localized cloud bloom is isolated on the middle stratum for a causal A/B, with the sun, heading and all unrelated uniforms unchanged. Neither this evidence nor the JS microbenchmark measures real-device FPS. The bounded coastal cell regenerates in a corridor rather than migrating across the planet; physics and visuals are intentionally gameplay approximations.
