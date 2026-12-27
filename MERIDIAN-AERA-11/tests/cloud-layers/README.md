Five fixed camera altitudes, sea-level datum; photos of the real running shader on an offscreen GLES3 context (no gameplay/vehicle or WebGL timing claim). Compare the same scene without individual decks and with the weather switch OFF.
From an empty temporary folder, with ROOT pointing to MERIDIAN:
```sh
node "$ROOT/tests/cloud-layers/fixtures.mjs" "$ROOT"
python3 "$ROOT/tests/environment-review/render.py" $(for h in 500 4000 10000 20000 400000; do for s in '' -no-low -no-mid -no-high -clear -wxoff; do echo alt-$h$s; done; done)
python3 "$ROOT/tests/cloud-layers/compare.py"
```

- Cloud markers are above mean sea level: 1.55 km lower deck, 4.90 km frontal middle deck. Upper deck varies smoothly from 11.60 km near the equator to 6.95 km near the poles. The latitude-dependent tropopause and altitude labels are illustrative. This is a real-time 2.5D visual approximation, not volumetric microphysics.
- Nearby low/high decks share a single position-only camera-oriented spherical cap, a procedural RGBA tile (packed fibre mask in A), sun and clock; moisture uses the existing regional fronts. Between 70 and 160 km their opacity fades smoothly, then their draw calls stop and the broad synoptic shell represents clouds from orbit.
- Weather off removes all three cloud draw calls and regional rain/haze. Underwater hides the entire cloud group; the clear-sky atmosphere is separate. No per-aircraft or flight solver change.
- Sources for physical context: [WMO International Cloud Atlas — Levels](https://cloudatlas.wmo.int/en/some-useful-concepts-levels.html), [NASA — Earth’s Atmosphere: A Multi-layered Cake](https://science.nasa.gov/earth/earth-atmosphere/earths-atmosphere-a-multi-layered-cake/). The program’s exact cloud heights are design choices, not guaranteed meteorological boundaries.
