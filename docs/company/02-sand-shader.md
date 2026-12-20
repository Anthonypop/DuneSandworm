# 02 Sand Shader Artist

Files touched: `src/shaders/snow.fragment.wgsl`, `src/shaders/lib/shading.wgsl`, this report.
Interfaces held stable: varyings, uniforms, texture bindings, include names and every
function name and signature (`snowSubsurface`, `snowGlints`, `wrapDiffuse`, `pcssShadow`,
`shIrradiance`, helpers) are byte-identical to before. Verified by diffing those lines
against git HEAD. Only colour behaviour and comments changed.

## What changed

Terrain material (`snow.fragment.wgsl`):
- Base albedo is warm gold sand with two scales of tonal patchiness, so dune fields
  never read as one flat colour.
- Compressed trench sand darkens, reddens and takes a spice-orange tint, plus a faint
  orange emission in the hardest packed, deepest trench areas.
- The old ice channel now shades as fused glassy amber sand.
- Rock is warm sandstone and dark basalt.
- Loose berm sand thrown up by the worm is pale gold and very rough, so the trail
  reads against the orange trench floor.
- Ripple detail kept: all three detail-normal scales and the analytic fine layer are
  untouched, with the mid ripple scale lifted slightly (0.6 to 0.75 weight).
- Diffuse wrap reduced (0.62 to 0.28) so slip faces keep a clear shaded side.
- Sky irradiance warmed on entry, ground bounce roughly doubled (0.28 to 0.55) and
  tinted by the sand albedo, sky specular warmed.
- Grain glints tinted warm gold, damped on packed and fused sand.
- Hollow occlusion tint flipped from blue to amber: trench floors and grain crevices
  warm as they darken.

Shared shading library (`lib/shading.wgsl`):
- `snowSubsurface` tints flipped from blue to amber and spice orange, amplitude
  scaled by 0.7 for sand bounce. This also warms the sky distant terrain, wake,
  crystal, water and spell-light callers, which all want the desert palette.
- `snowGlints` retuned as grain sparkle: smaller cells, more candidate grains per
  cell, wider facet tilts, broader lobes, softer grazing gate, gentler high-sun
  rolloff. Desert noon still sparkles.
- Shadow filter, SH ambient and normal helpers unchanged in behaviour.

## Colour values chosen (linear reflectance unless noted)

- Base sand albedo: (0.62, 0.44, 0.24), patch drift toward (0.56, 0.36, 0.18)
- Spice trench tint: (0.66, 0.32, 0.10), mixed by compression x 0.8
- Spice glow emission: (0.66, 0.32, 0.10) x compression squared x depth factor x 0.045
- Loose berm sand: (0.72, 0.54, 0.32)
- Fused amber sand: (0.45, 0.26, 0.10), f0 (0.05, 0.035, 0.02)
- Rock: (0.10, 0.07, 0.05) to (0.22, 0.15, 0.10)
- Base f0: (0.032, 0.028, 0.022); roughness: base 0.86, packed 0.68, loose 0.95,
  fused 0.18, rock 0.92
- Bounce tints in `snowSubsurface`: shallow (1.0, 0.74, 0.44), deep (0.88, 0.44, 0.16)
- Sky irradiance warm filter: (1.06, 0.94, 0.80); sky specular filter: (1.0, 0.88, 0.70)
- Glint tint: (1.0, 0.82, 0.55); hollow tint target: (1.0, 0.72, 0.48)

## Checks run

- Blue scan: every `vec3f` literal in both files checked for blue exceeding red. Only
  hits are tangent-space identity normals (0, 0, 1) and the debug cascade view colour
  (0, 0.15, 0.6), which sits behind `debugMode` and never reaches normal play.
- Grep for em dashes and the banned phrasing pattern in both files: clean.
- Interface diff against git HEAD (includes, varyings, uniforms, bindings, function
  signatures): identical.
- Brace and parenthesis balance in both files: balanced.
- Build: `npm run build` fails with `vite: not found` because `node_modules/.bin` is
  missing in the tree. Running vite directly,
  `node node_modules/vite/bin/vite.js build`, succeeds in 17.78s with only the usual
  chunk-size warning. WGSL compiles at runtime in the browser, so a live run is still
  the real shader compile test.

## Risks

- Sand albedo (0.62 red) sits well under snow albedo (0.9), so the scene will read
  darker until exposure and sun settings land in their desert values. Coordinate with
  Post-Processing and Performance presets before judging brightness.
- `snowSubsurface` and `snowGlints` are shared. Wake, crystal, water, sky and spell
  lights all inherit the warm tints and new glint tuning. That fits the theme, and
  those owners may still want their own strength tweaks.
- Spice glow is a small constant emission. If bloom picks it up too strongly, lower
  the 0.045 factor in `snow.fragment.wgsl`.
- Glint density rose (more grains per cell, softer gates). If sparkle reads as
  glitter at Medium quality, the `glintIntensity` and `glintGrazing` settings are
  the first knobs to turn.

## Requests for CEO

- Fix `node_modules/.bin` (fresh `npm install`) so `npm run build` works for everyone.
- Confirm exposure and sun defaults with Post-Processing and Performance once their
  presets land, then judge sand brightness on a live frame.
- Optional later rename pass for `iceAmount` and the `snow*` function names once all
  callers can change in one commit. Interfaces were kept stable for this wave.
