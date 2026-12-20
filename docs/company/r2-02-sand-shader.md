# R2-02 Sand Shader Artist

Files touched: `src/shaders/snow.fragment.wgsl` (only shader file owned),
this report. Uniforms, textures, varyings and include list unchanged.
Every addition is analytic or hash based. Zero new texture fetches.

## What changed

### Richer ripple normals
- New local `sandRipples()` helper: two asymmetric ripple trains (0.36 m
  and 0.135 m wavelength, secondary veered 0.38 rad off the primary).
  A second harmonic skews each profile, giving a gentle stoss face, a
  sharp crest and a steep lee face. Plain sine corduroy is gone.
- One low-frequency `noise2` call warps phase so crest lines wander and
  break up, and the same value modulates amplitude in patches.
- Sheltered sand (low exposure) holds crisp ripples. Scoured crests run
  weaker. Each octave fades by pixel footprint before aliasing starts.
- Ripple gradient joins the existing slope sum after deformation, damped
  by compression, fused sand and rock mask, so the worm trail stays
  ironed smooth while open dune ripples.
- Crest and trough factors come out of the same phase and drive albedo:
  pale polished crest grains, deep amber trough grains, slightly lower
  crest roughness. The train reads even under a high sun.

### Grain glints at grazing angles
- Shared `snowGlints` field earns a cubic grazing boost: factor runs
  0.8 looking down to about 1.95 looking across the sand into the sun.
- New local `sandGrainGlint()` adds finer tinted facets (0.022 m and
  0.06 m cells) with per-grain warm tints: cream quartz, amber
  iron-stained grains, rare deep amber grains. Blue stays the weakest
  channel in every tint.
- The fine layer is gated three ways: cubic grazing factor above 0.015,
  footprint under 0.09 m, shadow above 0.01. Top-down and distant views
  skip the hash work entirely. Ripple crests sparkle hardest.

### Spice fleck sparkle in the trench
- New local `spiceFleck()` helper: roughly one cell in five holds a
  fleck, two octaves (0.05 m near, 0.14 m mid), each footprint faded.
- Fleck body carries faint orange emission, visible in shadowed trench
  walls. Fleck sparkle is sun driven and shadow gated, so the trench
  floor glitters as the rider moves.
- Gated by compression above 0.18 and footprint under 0.30 m. Open dune
  pixels skip the block, which covers most pixels on most frames.

### Warm sand depth
- Albedo keys off fine-relief height: raised sand lightens, hollows
  shift deep amber. Colour and shape agree at every scale.
- Grain speckle at arm's length: one hash per pixel inside a tight
  footprint gate, pale and dark grains plus amber-stained grains.
- Trench floor deepens toward dark amber with depth times compression.
- Trench walls bounce deep orange irradiance onto the floor, lifting it
  out of flat shadow with the warm cast intact.
- Crest translucency: looking toward the sun across a ripple field,
  thin crest lines glow warm. Gated hard by view direction, scaled by
  existing `sssStrength`, partly shadowed like the main SSS term.

## Checks run
- `npm run build`: exit 0, built in 32 s (chunk size warning only,
  pre-existing). Build bundles WGSL as strings, so this proves the
  bundle path, and WGSL itself compiles at runtime in Babylon.
- Brace and paren balance on the edited file: both zero.
- Em dash scan: zero. Banned phrasing scan: zero hits.
- Blue tint scan: every material colour has red ahead of green ahead of
  blue. One blue value remains in the pre-existing debug view
  (debugMode 8.5 to 9.5, outside-cascade marker). It never renders in
  normal play. Left in place since it is a diagnostic, flagged here.
- Interface check: no uniform, texture, varying or include lines added,
  removed or renamed. New code reads only existing uniforms
  (`windAngle`, `sastrugiAmp`, `glintIntensity`, `sssStrength`,
  `ambientIntensity`).
- No JS files touched, so no `node --check` applies.

## Cost estimate (honest, VM has no WebGPU adapter)
- Always-on additions: ripple phase warp (one `noise2`, itself four
  hashes) inside a footprint gate under 0.22 m, a handful of trig calls
  in the same gate, plus small multiply chains in material and lighting.
- Gated additions: grain glint hashes only at grazing views near the
  camera; spice fleck hashes only inside the packed trench near the
  camera; speckle hash only at arm's-length footprints.
- Zero new texture fetches, zero new passes. Medium preset should hold.
  Frame cost stays an estimate until measured on a real GPU.

## Risks
- Visual tuning is unverified. Ripple gradient amplitude (peak slope
  about 0.11 primary, 0.08 secondary, before damping) and glint boost
  could read strong or weak under the real sun and tonemap. First ride
  POV screenshot on Anthony desktop Chrome settles it.
- Ripple gradient feeds `geoN`, same as the existing fine layer, so
  shadow bias sees it too. Amplitude is small, risk looks low.
- Spice fleck emission (0.07) plus sparkle (0.9) may or may not cross
  the bloom threshold Employee 5 sets. Coordinate at integration.
- Crest translucency adds to Employee 3 subsurface work in
  `lib/shading.wgsl`. If crests blow out, trim my 0.09 factor first.

## Requests for CEO
- Ride POV screenshot gate on desktop Chrome: grazing view across a
  dune face, trench floor close-up, ripple field at noon and at raking
  sun. Tune factors from those shots.
- Decide on the debug-view blue marker: keep as diagnostic or recolour.
- No registry or wiring changes needed from this file.
