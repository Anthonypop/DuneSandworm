# R6 orig-13: Step 5 trench wake recolour

Scope: wake tint, spray tint, deformation tint check. Colour literals only.
Mechanics stay frozen. Sources read: SNOWFLOW_NOTES.md, PROGRESS.md,
r5-13-wake.md, r5-03-deformation.md, r5x-c08-trench.md, original wake,
spray, snow and shading shaders in snowflow-reference, plus the current
clean tree copies of the same files.

## Teach-back: relevant original code

Wake wall: `src/vfx/surfWake.js` builds a CPU spine behind the rider when
surf and speed pass their gates. It resolves left and right amplitude and
curl per sample, uploads a 96 by 3 float texture, and a fixed lattice mesh
(128 columns, 18 rows, 2 sides) sweeps that spine in the vertex shader.
Colour lives in one place: `src/shaders/wake.fragment.wgsl`. Line 139 sets
a near white blue albedo, vec3f(0.895, 0.920, 0.965), roughness 0.80.
Direct sun, subsurface, ambient, sky reflection, spell light and glints
all sum into one colour. Occlusion applies last: barrel factor from the
curl drives occ down to 0.30 inside the curl, then line 262 multiplies by
caveTint toward vec3f(0.55, 0.72, 1.0). That blue shift sells a snow cave.
Depth and prepass shaders carry geometry only, zero colour.

Spray plume: `src/vfx/particles.js` emits grains from the same spine
amplitudes, so plume and wall stay in register. Colour lives in
`src/shaders/spray.fragment.wgsl` line 111: albedo vec3f(0.92, 0.94, 0.98).
Wall recolour alone leaves a white plume shedding off a sand wall, so the
pair ships in one step.

Deformation tint: `src/shaders/snow.fragment.wgsl` reads the deform buffer
channels (depression, displaced mass, compression, ice) and tints by state.
Compression darkens albedo, ice darkens and smooths, loose berm mass
brightens and roughens, trench depth drives ao down, and caveTint shifts
hue as ao falls. Step 2 already landed warm values here. Current clean
tree values: base sand vec3f(0.62, 0.42, 0.24) line 320, compression
vec3f(0.46, 0.30, 0.165) line 326, ice vec3f(0.34, 0.22, 0.13) line 331,
loose berm vec3f(0.70, 0.49, 0.29) line 371, caveTint end
vec3f(0.98, 0.66, 0.42) line 511. Shared subsurface tints in
`src/shaders/lib/shading.wgsl` lines 87 to 88 already read warm:
shallow vec3f(1.0, 0.90, 0.76), deep vec3f(1.0, 0.62, 0.36).
Verdict on deformation: done. Step 5 touches zero lines there. Reuse of
the berm and cave values below keeps wake, trench and berm in one palette.

## Exact proposed diff

Three lines across two files. Numeric literals only. Zero new identifiers,
zero uniform changes, zero logic changes.

| File | Line area | Old value | New value |
|---|---|---|---|
| src/shaders/wake.fragment.wgsl | 139, albedo | vec3f(0.895, 0.920, 0.965) | vec3f(0.70, 0.49, 0.29) |
| src/shaders/wake.fragment.wgsl | 140, roughness | 0.80 | 0.94 |
| src/shaders/wake.fragment.wgsl | 262, caveTint end | vec3f(0.55, 0.72, 1.0) | vec3f(0.98, 0.66, 0.42) |
| src/shaders/spray.fragment.wgsl | 111, albedo | vec3f(0.92, 0.94, 0.98) | vec3f(0.70, 0.49, 0.29) |

Why these values: wake and spray albedo copy the loose berm value from
snow.fragment.wgsl line 371, since the wall and plume are the same loose
mass the berm shows. Cave end copies snow.fragment.wgsl line 511 exactly,
so trench hollow and wake barrel share one warm shadow hue. Roughness
0.94 cuts the snow sheen in the GGX lobe and sky reflection term.

Held frozen in Step 5, each a later own diff if the gate demands it:
thickness mix at wake line 152, wrapDiffuse 0.66 line 192, occ floor 0.30
line 190, subsurface factor 0.45 lines 205 and 237, glint factor 0.5
line 270, spray wrap 0.75. Spine gates, amplitude, curl, life, erosion,
brush sizes and deform channels also stay frozen.

Sequencing: PROGRESS.md records Step 2 pushed as commit
538e17a703ab8973c19e855560089c2146c9404b with its screenshot gate still
pending. Land Step 5 after that gate passes, as its own commit and push.

## Risks

- NaN dt: this diff reads zero dt values and adds zero division. Wake
  update still consumes dt from the frame loop, and the known dt 0 title
  gate fault from SNOWFLOW_NOTES.md stays a main loop concern. A black
  frame at the gate points at that fault first, ahead of this palette diff.
- Reserved WGSL words: zero new identifiers enter either shader. The words
  patch, filter, pass and sample appear nowhere in the diff. Existing
  names albedo, roughness and caveTint stay as they are.
- Stock materials: zero new materials. Wake and spray keep their custom
  WGSL materials. No Babylon StandardMaterial enters the scene.
- warmUp: wake warmUp in surfWake.js line 660 and spray warmUp in
  particles.js line 295 already gate material, depth and prepass pipelines
  behind whenReady, called from main.js lines 179 to 180. Literal swaps
  keep every pipeline shape, so warmUp coverage holds as is.
- Glow risk, top risk: subsurface tuning still carries snow values
  (thickness floor 0.32, factor 0.45, wrap 0.66) and shading.wgsl deepTint
  already reads warm. Warm albedo plus warm transmission may read amber
  and translucent on the backlit crest. The gate judges this. Fix, if
  needed, lands as a separate small diff on thickness or factor.
- Tone risk: AgX desaturates near its shoulder. A wall half a stop under
  the berm may read tan against brighter sand. Matching berm albedo is
  the guard. Judge wall against berm in the same frame.
- Comment drift: shader comments still describe blue snow caves. Colour
  behaviour stays correct. Comment cleanup belongs to a later tidy diff,
  kept apart from this palette gate.

## Screenshot gate criteria

Player POV in Anthony Chrome, after click, riding:

1. Straight run at cruise: both walls read sand from base to crest, plume
   matches wall hue, zero blue or white patches on wall or plume.
2. Hard carve with sun behind the outside wall: crest rim warm and thin,
   barrel face dark warm brown, hue family matching the trench hollow
   beside it.
3. Trench check in the same frame: groove floor darker warm, berm walls
   lighter warm, wake wall sitting in the same palette as the berm.
4. Stop from speed: wall erodes away inside about a second, zero solid
   stripe left behind, shadow and prepass tracking the crest.
5. Spawn frame before input: terrain, sky and character visible, zero
   wall, zero black canvas. This re-tests the black scene causes.
6. Fail signs: amber translucent crest, blue barrel, white plume, wall
   reading as a flat painted ribbon, or any compile error at boot.

## Revert point

Revert the single Step 5 commit. That restores wake and spray literals and
leaves Step 2 terrain palette untouched. Last fully green base stays
Step 1 commit 25e6800. Step 2 commit 538e17a703ab8973c19e855560089c2146c9404b
becomes the revert floor once its gate passes.
