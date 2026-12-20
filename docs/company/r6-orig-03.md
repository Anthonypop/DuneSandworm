# R6 orig-03: Step 5 trench wake recolour

Scope: wake and deformation tint diffs, cave tint warm, zero mechanics change.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r5-13-wake.md, r5-03-deformation.md,
r5x-c08-trench.md, pristine code in ~/workspace/snowflow-reference, and the current
clean tree diff against pristine.

## Teach-back: relevant original code

Wake system, one spine with three consumers. `src/vfx/surfWake.js` lays spine
samples while surf and speed pass their gates, resolves left and right amplitude
and curl on CPU, and uploads a 96 by 3 float texture. A static lattice mesh
(128 columns, 18 rows, 2 sides) sweeps along that spine in
`wake.vertex.wgsl` plus `lib/wake.wgsl`. Spray in `src/vfx/particles.js` reads
the same resolved amplitudes, so plume and wall stay in register in a carve.

Wake colour lives in `src/shaders/wake.fragment.wgsl`. One albedo constant feeds
direct sun, subsurface, ambient, and spell light terms. Barrel occlusion scales
finished colour last, with a cave tint tied to the darkening amount. Inside the
curl reads dark. Open faces stay at full field brightness.

Deformation colour lives in `src/shaders/snow.fragment.wgsl`. The deform buffer
channels drive albedo mixes: compression darkens the trench floor, ice amount
darkens crust, displaced berm mass brightens loose spoil. Cavity occlusion
scales finished colour last, with its own cave tint tied to ao.

Step 2 already landed the terrain half in the clean tree, verified by diff
against pristine: base albedo (0.62, 0.42, 0.24) line 320, compression
(0.46, 0.30, 0.165) line 326, ice (0.34, 0.22, 0.13) line 331, berm loose
(0.70, 0.49, 0.29) line 371, terrain cave tint (0.98, 0.66, 0.42) line 511.
`lib/shading.wgsl` deepTint also went warm in Step 2. Step 5 leaves all of
those values alone. Reapplying them would create a fake diff and muddy the gate.

Remaining snow values sit in the wake pair. Wake albedo and wake cave tint
still carry blue-white snow. Spray albedo still carries blue-white snow. Those
three literals are the whole Step 5 diff.

## Exact proposed diff: three numeric literals, two files

| File | Line area | Old value | New value | Reason |
|---|---|---|---|---|
| `src/shaders/wake.fragment.wgsl` | 139, material block | `let albedo = vec3f(0.895, 0.920, 0.965);` | `let albedo = vec3f(0.70, 0.49, 0.29);` | Matches Step 2 berm loose sand. Fresh thrown sand and fresh berm spoil share one colour, so wall and trench read as one material. |
| `src/shaders/wake.fragment.wgsl` | 262, occlusion block | `let caveTint = mix(vec3f(1.0), vec3f(0.55, 0.72, 1.0), (1.0 - occ) * 0.95);` | `let caveTint = mix(vec3f(1.0), vec3f(0.98, 0.66, 0.42), (1.0 - occ) * 0.95);` | Matches Step 2 terrain cave tint exactly. Curl interior goes warm brown in shade, same hue family as trench shade. |
| `src/shaders/spray.fragment.wgsl` | 111, material line | `let albedo = vec3f(0.92, 0.94, 0.98);` | `let albedo = vec3f(0.72, 0.52, 0.32);` | Airborne sand a touch brighter than wake wall, same warm ratio. Plume stays paired with crest colour. |

Frozen in this step: roughness 0.80, f0 0.026, thickness gradient, SSS factor
0.45, wrap 0.66, barrel floor occ 0.30, spine constants, brush writes, deform
channel meanings, sun azimuth 118, elevation 13.0, intensity 4.2, exposure
0.105. R5-13 floated SSS and thickness changes for sand. Those change light
behaviour, so they wait for their own step with their own gate.

Comments above lines 139 and 262 still say snow and blue. Leave comment text
for a later tidy step, or update words in the same commit with zero code change.
Either path keeps the numeric diff reviewable. My pick: update the two short
comment phrases in the same commit, since stale blue comments will mislead the
next reader. Identifier names stay identical either way.

## Risks

- NaN dt: zero contact. This diff touches no JS, no dt path, no damp or
  division. The title gate dt 0 bug from SNOWFLOW_NOTES stays a main.js concern
  for its own step. A black frame after this diff points elsewhere first.
- Reserved WGSL words patch, filter, pass, sample: zero new identifiers.
  Existing names albedo and caveTint stay. Compile risk stays near zero since
  only float literals change inside existing vec3f calls.
- Stock materials: zero new materials. Wake and spray keep their custom WGSL
  ShaderMaterials. No StandardMaterial enters the scene.
- warmUp: unchanged and already correct. `surfWake.js` warmUp gates wake,
  depth, and prepass materials with whenReady. `particles.js` warmUp gates
  spray. `main.js` awaits both behind the loading screen. Edited shaders
  compile inside those same gates, so a compile break fails at boot with a
  named material, ahead of any gameplay frame.
- Visual risk, main one: wake wall at berm colour may blend into berm spoil and
  lose edge read at distance, since both now share (0.70, 0.49, 0.29). Barrel
  occlusion and shadow still separate the curl. The screenshot gate judges this.
  Fix path if it blends: lift wake albedo one small step, own follow-up diff.
- Visual risk two: warm cave tint plus warm SSS deepTint may stack orange
  inside the curl. Values match terrain shade, so trench and curl should agree.
  Gate shot inside a hard carve decides.
- Uniform risk: zero. No uniform added, renamed, or reordered. JS uniform lists
  and onApply setters stay untouched.

## Screenshot gate criteria

Player POV in Anthony Chrome, after Step 2 gate passes, same build flow as
Step 2. Three shots minimum:

1. Downhill carve at speed, wake wall and spray visible beside rider. Pass:
   wall reads warm sand, spray reads warm sand, zero blue-white anywhere in
   wall or plume, wall edge still separates from berm spoil.
2. Hard carve looking into the curl. Pass: curl interior reads dark warm brown,
   shade hue matches trench shade in the same frame, lip still catches sun.
3. Look back along fresh trench. Pass: compression floor darker warm, berm
   lines pale warm, feathered edges, mark fades with distance, terrain values
   unchanged from Step 2 shot.

Fail signs: blue tint in curl or plume, white wall against sand field, wall
invisible against berm, black canvas, boot stuck at loading. HUD alone never
passes a gate. Build success alone never passes a gate.

## Revert point

Last green base: Step 1 commit 25e6800, gate passed. Step 2 commit
538e17a703ab8973c19e855560089c2146c9404b per PROGRESS.md, gate pending parent
screenshot. Step 5 lands as its own commit on top of the Step 2 gate result.
Revert path: revert the single Step 5 commit, which touches only
`wake.fragment.wgsl` and `spray.fragment.wgsl` literals. Terrain, sky, and
post stay at Step 2 values through that revert.

Verdict: approve three-literal diff, land after Step 2 gate passes.
