# R2-04 Sky and Atmosphere

Mission: dust haze gradient, sun disc glow, light shafts through dust, warm horizon depth.

## What changed

- `src/shaders/lib/atmosphere.wgsl`
  - Second aerosol layer in the Nishita bake: a low dust sheet (650 m scale height, warm channel falloff, forward phase g 0.86) marched alongside Rayleigh and Mie, with its own optical depth in view and light paths, shadowed-sample fill, and multiple-scattering term. Bake-time only, zero per-frame cost.
  - Dust forward glow gained a tight amber core low near the sun azimuth plus a faint warm floor around the full horizon.
  - Runtime aerial: near-sky lookup sits slightly lower and warmer; inscatter forward lobe is now two lobes (tight g 0.62 plus broad dust g 0.30) so side-on haze warms. Full extinction still converges on the exact sky sample, so far dunes still dissolve into the sky with no seam.
- `src/shaders/skyBake.fragment.wgsl`
  - Layered dust gradient baked into the LUT: thin amber sheet at eye level plus a paler shelf above, strongest toward the sun azimuth. Sky, SH ambient and aerial inscatter share the same horizon. Smooth shelves only, sized to survive the 256-row LUT.
- `src/shaders/sky.fragment.wgsl`
  - Animated dust veils: slow strata drifting with wind across the low sky, one 3-octave fBm gated to dir.y below 0.38. Warm amber toward the sun, pale mauve away from it. Direction-based coords, so no azimuth seam.
  - Sun disc: slightly larger dust-swollen disc, smooth edge rolloff, warm red rim, pale gold centre. The far range now occludes the disc; the aureole stays at 35 percent over a ridge for the dust in front of it.
  - Layered aureole: tight core, inner glow, mid halo, broad halo, plus a horizon-hugging dust halo scaled by dustAmount. Peak total stays near the old two-lobe value, so bloom balance holds.
- `src/shaders/post/shafts.fragment.wgsl`
  - Same 24 depth taps now produce two layers: tight pale-gold beams with fast decay, and a broad deep-amber dust wash with slow decay reaching further across the frame. Uniform interface unchanged, so postChain needs no edit.
- `src/render/sky.js`
  - New `dustAmount` uniform on the sky material, derived from the fog density setting (1 at defaults, clamped 0.25 to 1.6) and exposed as `sky.dustAmount`. Ground haze and sky dust thicken together from one slider.
  - Sun intensity and warmth slider moves now mark the LUT dirty for rebake, with small thresholds. Before this, only sun direction moves rebaked, so intensity drags left the baked sky stale.
  - Public API unchanged: sunDir, sunColor, sunRadiance, sunScale, groundBounce, sh, lut, mesh, material, syncFromSettings, update, solve, bake, projectSH, render, dispose all keep their shapes. Solve iteration untouched.

## Cost estimate

- Bake: roughly one extra exp per march sample in a 32 by 8 integral that runs on sun change only.
- Sky fragment: veils add one 3-octave fBm on low-sky pixels only; aureole adds three pow terms. Skybox pixels are a minority of most frames.
- Shafts: same tap count at quarter resolution, a few extra ALU ops per tap, march gate widened from radius 0.68 to 0.95 for the dust wash.
- Aerial: one extra phaseMie evaluation per applyAerial call, shared by terrain, worm, rider and effects. Small against their existing shading.

## Checks run

- `node --check src/render/sky.js`: pass.
- `npm run build`: exit 0, built in 28.18 s (chunk size warning only, pre-existing). Run twice during the pass, both green.
- Brace and paren balance checked on all four WGSL files; uniform names cross-checked against sky.js and postChain shafts wiring by grep.
- No WGSL compiler available on the VM (no naga or tint), and the VM has no WebGPU adapter, so shader compile and ride POV screenshots still need Anthony desktop Chrome. Visual tuning values are estimates from the existing radiance scale, flagged for the screenshot gate.

## Risks and requests for CEO

- Veil strength and broad shaft wash are the two values most likely to need a visual trim after the first POV screenshot. Both are single constants: veil mix 0.30 in sky.fragment, broad factor 0.26 in shafts.
- If Employee 5 retunes bloom threshold, check sun glow first; aureole peak was held near the old value on purpose.
- No changes requested outside owned files.
