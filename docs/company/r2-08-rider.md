# Round 2, Employee 8: Rider Character

Mission: stillsuit weave detail, panel contrast, spice accent trim,
readable silhouette against sand. Files owned and touched:
src/shaders/char.fragment.wgsl, src/character/figure.js, this report.
Palette slots 0 to 7 and all public APIs stay stable. Uniform interface
unchanged. Zero new texture fetches, zero new passes.

## What changed

### src/shaders/char.fragment.wgsl

- Quilted panel layer at roughly 5 cm cells (UVs arrive in metres, so
  cell size is physical on every part). Alternating panel tone (0.87 /
  1.15), dark seam line, lighter crown where each panel bulges, seam
  cavity folded into AO, small roughness lift on seams. One fwidth call
  drives an antialiased fade as panels shrink toward a pixel.
- Stitch dashes just inside each seam. Spice thread on dark cloth, dark
  thread on the spice trim. Applied after dust so the line stays visible.
- Coarse twill ribs on the diagonal, four threads per period, plus or
  minus 5 percent albedo. The fine 210 thread weave fades out well
  before gameplay distance, so this layer and the panels carry the
  textile read at range. Same footprint fade logic as the fine weave.
- Panel strength per slot via panelAmt: suit 1.0, cloak 0.85, sand cloth
  0.9, leather 0.45, trim 0.7, hood trim 0.35, skin and hook bone 0.
- Palette separation pass, slots unchanged: suit deepened to
  (0.020, 0.016, 0.014), cloak lifted to (0.052, 0.037, 0.025), sand
  cloth darkened to (0.130, 0.092, 0.055), leather lifted to
  (0.048, 0.031, 0.020), spice trim saturated to (0.560, 0.145, 0.018),
  hood trim darkened to (0.220, 0.155, 0.092), hook bone brightened to
  (0.380, 0.315, 0.225). Adjacent parts now differ in value, and the
  whole figure sits darker against bright sand.
- Dust per slot: suit 0.20, cloak 0.38, trim 0.10, hook bone 0.05,
  others 0.30. Shoulders and hood crown still read dusty, the suit body
  and trim keep their dark and saturated reads.
- Warm silhouette rim: spice tinted, cubic fresnel falloff, strongest
  when the sun sits behind the figure, per slot strength via rimAmt
  (suit 1.0, trim 1.2, skin 0.35). Edge pixels only, garment value
  untouched.
- Spice trim glow: small emissive floor on slot 5 keeps face wrap,
  bands, and cuffs saturated in shade. Rim term pushes trim edge pixels
  toward the bloom threshold so the trim traces the outline.

### src/character/figure.js

- Riding stance opens up: feet lateral 0.21 to 0.24, stagger 0.16 to
  0.18, hands lateral 0.30 to 0.34, carve arm asymmetry 0.18 to 0.24.
- Torso prouder: surf pitch term 0.20 + 0.10 speed01 becomes
  0.17 + 0.08 speed01, crouch 0.16 + 0.06 speed01 becomes
  0.14 + 0.05 speed01. Taller figure, clearer leg and arm gaps against
  the sand.
- Figure API unchanged: class, update(dt, ch), handPosition, joint,
  skin, footPos, touchdown, rootOffsetY, bone index exports.

## Checks run

- node --check src/character/figure.js: pass.
- npm run build: pass, built in 32.16 s, only the standing chunk size
  warning. Note the build bundles WGSL as text, so shader compile still
  happens at runtime in Babylon. No WGSL validator (tint, naga) exists
  on this VM, and the VM has no WebGPU adapter, so runtime compile and
  ride POV screenshots still need Anthony desktop Chrome.
- Figure smoke test in node, 240 frames at full surf, rootOffsetY 2.5
  over terrain height 10, carve 0.5: skin matrices all finite, both
  feet settle at y 12.492 (terrain 10 + lift 2.5 - sink 0.008), foot
  spread 0.600 m, up from 0.528 m in round 1.
- Added lines checked by eye for em dashes and banned phrasing. Older
  comments in both files still carry em dashes from the original engine.

## Cost estimate

Panel, twill, stitch, rim, and glow terms are plain arithmetic on
values already computed: roughly 40 extra ALU ops per character pixel,
one fwidth pair, zero texture fetches. The character covers a small
screen area, so Medium preset cost stays negligible. Honest estimate
only, frame timing needs a real GPU.

## Risks and requests for CEO

1. Panel grid follows each part UV layout. Seams may land at odd angles
   on lofted limbs and the hood. First POV screenshot decides whether
   cell size or tone spread wants a tweak. Knobs: cell scale
   vec2f(16, 20), tone mix 0.87 / 1.15, seam darkening 0.45.
2. Trim glow strength (0.10 floor, 0.55 rim) is a first guess against
   the round 2 bloom threshold from Employee 5. If trim blooms as a
   solid bar, halve the rim term first.
3. Rim term adds up to 0.09 of sun radiance on backlit edge pixels. If
   the outline reads as a halo in screenshots, cut the backlit term
   from 0.075 to 0.04.
4. character.js PALETTE table still differs from the shader palette.
   The shader override wins at runtime. Syncing the table stays a CEO
   call since that file sits outside my ownership this round.
