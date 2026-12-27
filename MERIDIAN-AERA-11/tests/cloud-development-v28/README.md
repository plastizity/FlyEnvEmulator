# Local cloud development / V28

Run from the application source root, Node 20+; the numerical GPU pass additionally needs Mesa/EGL ES3, Python and NumPy, the same setup as the existing production tests.

```sh
OUT=$(mktemp -d)
node tests/cloud-development-v28/select-poses.mjs . "$OUT"
node tests/cloud-development-v28/verify-local.mjs . "$OUT"
node tests/cloud-development-v28/density-fixture.mjs . "$OUT/gpu"
python3 tests/cloud-development-v28/density-gpu.py . "$OUT/gpu" "$OUT/density-gl.json"
node tests/cloud-hierarchy-v19a/contract.mjs "$OUT/hierarchy.json"
node tests/cloud-hierarchy-v19a/coverage.mjs "$OUT/coverage.json"
```

* select-poses discovers 12 camera/time cases in the real seeded world; eight stages are from the same existing rain-front column. No browser screenshots are synthesized by this script. Use these poses with the integrated browser QA runner. A bit of the game HUD, chase-position offsets and neighbouring weather remain visible in the live browser.
* verify-local verifies actual optical-density changes vs feature-disabled controls (not labels), terrain + wind dependence of the mid-level lens, 8 successive stages and temporal continuity, and a wet weak regional candidate that stays Cu rather than becoming Cb. Sensitivity uses a diagnostic counterfactual only; the natural game runs with its actual state.
* density-fixture/density-gpu compare the production CPU and actual production GLSL opacity field over 32,768 seeded samples, four templates, eight development phases, accessory cloud forms, lens strengths, shear and erosion. This is an EGL/GLES numeric test, not a browser screenshot or device performance measurement.
* The full-planet sample demonstrates synthetic variation, not climatology. Local optical lifetimes, thresholds, emitted colors and weak/strong probabilities are artistic engineering approximations. No physics, vehicle meshes, flight controls, weather seed or Cb admission is replaced.

Additional reproducible checks:

```sh
node tests/cloud-development-v28/terrain-clearance.mjs . "$OUT/terrain-clearance.json"
node tests/cloud-development-v28/select-ac-clear-sightlines.mjs . . "$OUT"
node tests/cloud-development-v28/select-visible-development.mjs . . "$OUT"
```

The latter two scripts score the *existing*, fully populated weather field with terrain clearance, the low/middle production deck sampler, other local cloud volumes and camera geometry. They do not disable a layer or set cloud state. The default world is 893; weather is 1234. To replay the original-user-picture coastal analogue versus the alternate world, terrain-clearance tests both 893 and 1867981682. Natural retained visibility depends on the actual browser background and perspective; the probe cannot certify that a human can distinguish the forms. The full-world browser photographs and separate acceptance report are authoritative for appearance.

**Visual evidence reference:** [WMO: Cu congestus vs Cb](https://cloudatlas.wmo.int/en/cu-con-compared-with-cb.html), [Cb capillatus](https://cloudatlas.wmo.int/en/species-cumulonimbus-capillatus-cb-cap.html), [incus](https://cloudatlas.wmo.int/en/clouds-supplementary-features-incus.html), [pileus](https://cloudatlas.wmo.int/en/clouds-accessory-pileus.html), [mamma](https://cloudatlas.wmo.int/en/clouds-supplementary-features-mamma.html), [Ac lenticularis](https://cloudatlas.wmo.int/en/altocumulus-lenticularis.html), [leeward effects](https://cloudatlas.wmo.int/en/orographic-influence-on-the-leeward-side.html). These describe recognisable classification and visual relationships, **not** a source of density coefficients. No solved mountain waves, dynamical cloud microphysics, or real climate distribution is claimed.
