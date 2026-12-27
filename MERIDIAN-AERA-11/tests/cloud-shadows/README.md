# Projected lower-deck cloud shadows (V18)

The visible low deck and the terrestrial direct-light shader literally share the same triplanar density, coverage, time, seed/region uniforms, and humidity-dependent optical opacity. The coarse global front is interpolated on geometry; compact local humidity cells are evaluated on the low shell itself rather than smeared between remote cap vertices. For the receiver the shader intersects the parallel sun ray with the 1,550 m spherical shell. It treats a mountain above that shell as unoccluded. Actual terrain and water direct light (including sunglint) attenuate; ambient skylight is not a shadow decal.

**LOD/budget:** Low, H off, underwater and upper orbit skip the texture sample. Standard samples the same density at terrain vertices; High retains per-fragment triplanar evaluation (three texture reads). Both reuse the preexisting 256×256 packed cloud texture. No geometry pass, shadow map, GPU-side texture allocation or network dependency is added. High cloud streaks and local volume ornament do not cast a separate shadow; the result is an optical approximation rather than radiative transport. Night, dusk, heavy weather, observer altitude and distance limit contrast.

Offline checks (require existing Node, Mesa GLES3, Python/NumPy/Pillow; the game requires no test dependencies). The commands write only scratch fixtures and review images:
```sh
ROOT=/absolute/path/to/MERIDIAN-V18
WORK=$(mktemp -d) && cd "$WORK"
python "$ROOT/tests/cloud-shadows/fixtures.py"
python "$ROOT/tests/cloud-shadows/measure.py" "$ROOT/review-v18/cloud-shadows"
python "$ROOT/tests/cloud-shadows/alignment.py" "$ROOT/review-v18/cloud-shadows"
python "$ROOT/tests/cloud-shadows/profile.py" "$ROOT/review-v18/cloud-shadows/isolated-cost.json"
```

- `measure.py`: fixed camera/sun/fog/wave open coast, two actual surface classes, moving versus paused weather; disabled, low, and night controls must be bit identical. A diagnostic output shader reads the actual coastline classifier; no production mesh or program is replaced by that diagnostic.
- `alignment.py`: a deliberately orthographic camera looks parallel to the sunlight. For each valid pixel below the deck, it separately renders the true visible low-cloud opacity and the opaque terrain receiver's direct attenuation. The output measures spatial correlation and mismatch. No screenshot is labelled an external real-world reference.
- `profile.py`: alternating, order-randomized, warmed, synchronized frames using the same GLES3 terrain program over the same coast. Only the merged terrain draw is timed. It is not browser/vehicle FPS, not a real discrete GPU result and not a 60 FPS certificate.
