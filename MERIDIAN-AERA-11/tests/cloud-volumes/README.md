# Local convective volumes – environmental acceptance probe

`cloud-volumes.js` adds regional fair-weather cumulus and cumulonimbus bodies. The existing three broad cloud sheets remain the low-cost planetary background. No vehicle asset, aircraft controls, flight equations or mesh budgets are part of this module.

## Construction

- A seeded, world-anchored population is generated on demand in a seam-free 3-D lattice around the player. The three guaranteed coastal cells use the *same* synthetic weather coordinates and drift as the rain/front system. Their shape is not a prediction of real-world thunderstorms. A column is suppressed when its seed’s local humidity does not support it.
- One generated 384 × 288 RGBA8 atlas stores two 48 × 36 × 32 3-D fields. Overlapping asymmetric ellipsoidal lobes, a flattened base, and three spatial noise scales make distinct cauliflower banks and deep feeder/turret/anvil shapes. Each voxel stores extinction, lateral light accessibility in two directions, and attenuation toward its crown. Texture memory is 442,368 bytes without mipmaps; no external imagery, framebuffer, texture readback, or shadow render pass.
- Each active box submits 12 triangles (single-sided back exits via reversed winding). The fragment shader computes entry/exit, integrates bounded density samples with the *game’s current sun*, and tests opaque log depth at the first substantial density sample, rather than at the box. Foreground objects can occlude clouds, including while inside. This is not full volumetric order-independent compositing: terrain embedded inside one cloud cannot clip its complete ray integral at exact terrain depth, and overlapping thin layers use ordinary alpha compositing. Low-deck shadows are handled separately, not cast by each local 3-D anvil.
- Near cells fade with observer distance; between 17.5 and 43 km MSL local volume contributions fade to zero (the global decks remain). Weather-off, underwater and orbit submit no local cloud draws. Fixed caps: Low 2 populated cells and 4 ray samples; Medium 5 and 8 (up to 14 for long Cb chords); High 8 and 12 (up to 20 for long Cb chords). Camera/frustum/depth rejection reduce the actual draw/pixel cost. No unconditional screen pass; looking out from inside a cloud can cover the full viewport. `stats.visibleCells` is populated renderable boxes **before Three’s frustum cull**, not guaranteed submitted draws. In-cloud density is sampled continuously from the same 3-D atlas, not inferred merely from aircraft altitude.

## Reproduce

```sh
node tests/cloud-volumes/fixtures.mjs /tmp/mer-v18-cloud-qa
python3 tests/cloud-volumes/render.py /tmp/mer-v18-cloud-qa
```

The renderer uses the project’s GLES3 fixture under Mesa EGL software via `libEGL.so.1`, `libGLESv2.so.2`, NumPy, Pillow and DejaVu Sans. Probe views isolate the volume over a plain diagnostic background: same Cu above and below, same Cb side, quarter, sunset and inside, and two alternative quality tiers. A foreground 75 m depth patch and adjacent clear pixels verify occlusion; the Node contract tests orbital/weather/water shutoff, fixed caps, dense-core penetration and the maximum change over 25 m on a 12.5 km vertical transect. This is not a frame-rate certification. The full environment integration suite has separate terrain, fog, sky, weather and 400-km orbital frames.
