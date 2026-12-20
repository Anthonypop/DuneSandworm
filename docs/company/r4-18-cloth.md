# Employee 18, Cloth and Fur, Round 4

Scope per COMPANY.md row 18: inspect `src/character/cloth.js` plus the cloth and fur shaders line by line, then propose the step 3b scarf colour and length constants. Gate is the step 3b screenshot. Revert point is the last green commit. This report carries the map and the exact diff as text. No code was edited.

Files read line by line:

- `src/character/cloth.js` (575 lines)
- `src/shaders/cloth.vertex.wgsl` (43 lines)
- `src/shaders/clothDepth.vertex.wgsl` (25 lines)
- `src/shaders/clothPrepass.vertex.wgsl` (28 lines)
- `src/shaders/fur.vertex.wgsl` (47 lines)
- `src/shaders/fur.fragment.wgsl` (132 lines)

Adjacent files read to locate the scarf, since the scarf lives outside cloth.js: `src/character/build.js` (material slots, scarf loft, fur bands, cloth render mesh), `src/character/character.js` (palette, fur uniforms), `src/shaders/lib/charSkin.wgsl` (the shared include every cloth and fur vertex shader pulls in), and the material slot lookup in `src/shaders/char.fragment.wgsl`, which is the fragment shader the cloth mesh shares with the body.

## Headline finding

There is no scarf panel in cloth.js. The simulated garments are robe, mantle, and two sleeves. The scarf is a static three ring loft on the body mesh at `src/character/build.js:306-313`, skinned rigidly to `B_HEAD`, wearing material slot `M_TRIM` (slot 5, declared at `build.js:40`). Its colour comes from `PALETTE[5]` at `src/character/character.js:65`. Its length is the vertical span of its three rings, y 1.560 to 1.638, a height of 0.078 m.

Consequences for step 3b:

1. The scarf diff touches two constant sites in `build.js` and `character.js`. Both files sit in employee 17 territory (stillsuit palette), so the 3b commit needs one coordinated edit across employees 17 and 18, with each line edited once.
2. Slot 5 is shared. The torso loft at `build.js:271` also wears `M_TRIM`. Recolouring slot 5 recolours the scarf and the torso trim together. The torso is mostly covered by robe and mantle, so visible torso slivers turning the same ochre reads as matching stillsuit trim. A scarf-only colour would need the spare slot 7 plus a matId change on the scarf loft. That is a bigger diff and needs a CEO call, so it stays out of the proposal below.
3. Adding a simulated scarf tail would mean a fifth panel in cloth.js, a new row block in the transform texture, and collision work against the head and mantle. That is structural, so it belongs to a later step after a green playable game, per the COMPANY.md step order.

## Cloth map: src/character/cloth.js

### Header and imports, lines 1-45

- Lines 1-29: design contract. Each garment is a closed tube of verlet particles, `cols` around by `rows` down. Grids stay coarse because the vertex shader rebuilds a smooth surface with Catmull-Rom, so sim cost and tessellation stay decoupled. Every particle carries a bind pose position and one bone. Its kinematic target is the bind position pushed through that bone skinning matrix. A per particle `pinRate` in units of 1/second sets pull strength: Infinity welds, 10-60 follows closely, 1-5 reads as cloth, 0.2-0.5 is shape memory. Rates replace per frame blends so behaviour survives frame rate changes. Wind is apparent wind (field wind minus character velocity) with quadratic drag, so surf speed lays the robe back with no special case. Zero allocation per frame, typed arrays sized at construction.
- Lines 31-37: imports settings `S`, bone ids from `figure.js`, and material ids `M_ROBE` and `M_MANTLE` from `build.js`.
- Lines 41-45: collision masks `C_TORSO = 1`, `C_LEGS = 2`, `C_ARM_L = 4`, `C_ARM_R = 8`.

### ClothPanel, lines 47-107

- Constructor, lines 48-80: copies the spec fields (`name`, `cols`, `rows`, `matId`, `renderCols`, `renderRows`, `weaveU`, `weaveV`, `aoTop`, `aoBottom`, `collide`, `groundRows`), sets `nodeRow` to 0 for later assignment by character.js, and allocates `bindPos`, `pos`, `prev`, `target` as Float32Array, `bone` as Int32Array, `pinRate` as Float32Array, plus rest length arrays `restU`, `restV`, `restB`.
- `finalise()`, lines 83-103: measures rest lengths from the bind pose. `restU` wraps around the ring, `restV` runs one row down, `restB` runs two rows down for bending. The authored shape is the rest shape. Seeds `pos` and `prev` from `bindPos`.
- `dist3`, lines 105-107: plain 3D distance between two array offsets.

### Garment shapes, lines 109-325

- `curve`, lines 114-121: piecewise linear lookup over `[t, a, b]` control point tables, clamped.
- `makeRobe`, lines 128-194: 36 cols by 12 rows, render 72 by 32, weave 1.75 by 1.05 m, AO 0.55 top to 0.42 bottom, collides with torso and legs, bottom 2 rows check the ground. Material `M_ROBE`. Pin rates by row: Infinity, 30, 10, 4, 1.6, 0.9, 0.55, 0.4, 0.35, 0.3, 0.3, 0.3. Flare factor `f = v^1.25`. Pleats live in the rest shape as three incommensurate sine frequencies (0.118 at 7, 0.055 at 12, 0.026 at 19), deepening toward the hem. Hem height `hemY = 0.300 + 0.200 * ca - 0.048 * sin(a*7 + 0.6)`, cut high at the front (ca = +1) so boots read, long at the back as a train. Radii grow from rx 0.158, rz 0.128 at the waist (y 0.990) to rx 0.345, rz 0.318 at the hem, with the back flaring furthest. Every particle rides `B_ROOT`.
- `makeMantle`, lines 200-252: the over-mantle cape. 28 cols by 7 rows, render 64 by 22, weave 1.35 by 0.72 m, AO 0.85 to 0.6, collides with torso and both arms, material `M_MANTLE`, every particle on `B_CHEST`. Pin rates: Infinity, 40, 12, 4, 1.5, 0.8, 0.45. Radius table `RAD` runs rx 0.176 to 0.246, rz 0.148 to 0.214, starting clear of the 0.176 shoulder width. Height table `YT` runs y 1.442 at the collar to a per column hem at `1.045 + 0.115 * ca + 0.035 * sin(a*7 + 1.4)`, shorter at the front, scalloped with the folds. Pleats at frequencies 7 and 11, amplitudes 0.062 and 0.026, scaled by v.
- `makeSleeve(side)`, lines 258-321: 10 cols by 8 rows, render 26 by 20, weave 0.46 by 0.66 m, AO 0.6 to 0.5, material `M_ROBE`, collides with its own arm only. Bind pose joints: shoulder (plus or minus 0.185, 1.400, 0), elbow (plus or minus 0.230, 1.123, 0), wrist (plus or minus 0.243, 0.866, 0.016). Row table `ROWS` walks upper arm, forearm, then past the wrist along the forearm direction, radii 0.084 down to 0.061 at the wrist, then flaring to 0.072 and 0.098 for the draped cuff. Bone per row steps upper arm to forearm to hand. Pin rates: Infinity, 50, 26, 40, 18, 9, 5, 1.2, tight along the arm and loose only past the wrist. Rings lie in the XZ plane since the bind arm is near vertical.
- `makePanels`, lines 323-325: returns robe, mantle, sleeve 0, sleeve 1. Four panels total. No scarf panel exists.

### Solver, lines 327-575

- `ITERATIONS = 6`, line 332: constraint relaxation passes per step.
- `CAPSULES`, lines 335-345: nine body capsules as `[boneA, boneB, radius, mask]`. Torso root to neck radius 0.175. Thigh to shin 0.125 and shin to foot 0.098 per leg. Upper arm to forearm 0.078 and forearm to hand 0.068 per arm.
- Constructor, lines 352-358: stores panels and terrain, allocates wind and accumulator scratch, zeroes the clock.
- `update(dt, fig, ch)`, lines 365-388: clamps the step to 1/30 s, splits into two substeps at 30 Hz and below. Builds apparent wind from `S.windDirection` and `S.windStrength` (base speed 3.2 times strength), gust factor `1 + 0.35*sin(0.7t) + 0.18*sin(2.3t + 1.1)`, vertical component `0.35*sin(1.9t)`, minus character velocity on x and z. Steps every panel per substep.
- `_step(p, h, fig)`, lines 390-449: three phases. Kinematic targets, lines 396-405, push each bind position through its bone matrix from `fig.skin`. Integration, lines 407-443, skips welded particles, applies quadratic drag `0.085 * |wind|`, damping `0.90^(60h)`, gravity 9.81, and per particle turbulence hashed off the index so the garment never pulses in unison. Constraints, lines 445-448, run `_anchors` then `_distance` six times, then `_collide` once.
- `_anchors(p, h)`, lines 451-469: welded particles snap to target. Others move by `(1 - exp(-rate * h)) / ITERATIONS` of the gap, so the table rate is the per frame rate after all six passes.
- `_distance(p, iteration)`, lines 480-503: Gauss-Seidel links around the ring and down the panel at stiffness 1. Bending links two rows apart run at stiffness 0.22 on the last three iterations only.
- `_collide(p, fig)`, lines 505-547: pushes free particles out of every capsule whose mask the panel allows, using live joint positions from `fig.joint`. Then the bottom `groundRows` rows clamp to `terrain.heightAt(x, z) + 0.012`, so the robe hem rides on the surface. In the desert build this same clamp keeps the hem on sand, with zero cloth.js change.
- `solveLink`, lines 555-575: one distance constraint with binary mass weighting. Welded particles take none of the correction, so a hem can never drag a waistband off the hips.

## Shader map

### Shared include: src/shaders/lib/charSkin.wgsl

Every cloth and fur vertex shader includes `snowCharSkin`. One RGBA32F texture carries bone matrices in rows 0-3 and cloth node positions from row 4 up, one rectangle per panel. `skinPoint1` and `skinDir1` skin by a single bone. `clothNode` wraps u around the closed tube and clamps v at the real top and bottom edges. `sampleCloth` rebuilds position, normal, and tangent from sixteen node taps with Catmull-Rom basis and derivative weights, C1 smooth, normal from `cross(pv, pu)`. Beauty, shadow, and prepass all sample the same function, so every pass places the same surface.

### cloth.vertex.wgsl, 43 lines

`position` carries `(u, v, panelIndex)`, `uv` carries weave coordinates in metres, `aux` carries `(material id, baked occlusion)`. Uniforms: `viewProjection`, `cameraPos`, and `panelParams`, an array of 6 vec4 holding `(first texture row, cols, rows, unused)` per panel. Main looks up the panel row, calls `sampleCloth`, and emits `vWorld`, `vNormal`, `vUV`, `vAux`, `vViewDist`, plus clip position. The varyings match char.vertex.wgsl, so cloth and body share `char.fragment.wgsl`. There, line 169 clamps `vAux.x` to a palette slot and lines 170-171 read `matAlbedo[slot]` and `matParams[slot]`. Colour therefore lives in the palette table in character.js. Zero shader lines change for a scarf recolour.

### clothDepth.vertex.wgsl, 25 lines

Shadow pass twin of the cloth vertex shader. Same include, same `sampleCloth` call, outputs clip position under `lightViewProjection` only. The robe shadow follows the simulation.

### clothPrepass.vertex.wgsl, 28 lines

Depth prepass twin. Same reconstruction, emits `vViewZ` from clip w and `vMask = 0.0`.

### fur.vertex.wgsl, 47 lines

Shell fur geometry arrives with the shell offset baked into `position` at build time (hood band length 0.048 m, cuff band 0.032 m, at `build.js:539` and `build.js:561`). Attributes: bind position, shell direction as `normal`, strand field `uv` in metres, `aux` as `(shell parameter 0..1, baked occlusion)`, plus bone index and weight, of which only the first bone is used. Main skins point and direction by that one bone, then adds `furDroop * t * t` in world space. The square curves each strand, tip moving four times the midpoint. `furDroop` is set per frame at `character.js:487` from wind, character velocity, acceleration, and a fixed -0.018 y gravity term. Fur rides bones, so it never reads the cloth solve.

### fur.fragment.wgsl, 132 lines

Strand field first, lines 64-83: cell hash from `vUV * furDensity` (`furDensity` set to 250 at `character.js:488`, a 4 mm pitch). Strand length `0.30 + 0.70 * hash`, discard past it. Strand radius tapers with `sqrt(1 - t / strandLen)` around a jittered cell centre, discard outside it. Shading, lines 85-132: sun shadow lookup, depth self occlusion `0.16 + 0.84 * depth^2`, wrapped diffuse with wrap 0.65, a transmission lobe via `backScatter` scaled 0.85, a dim GGX specular (roughness 0.75, scale 0.05), SH ambient scaled 1.4, then aerial fog. Colour enters only through the `furColor` uniform, set from `_furCol = (0.74, 0.755, 0.795)` at `character.js:93` and pushed at `character.js:489`. Palette slot 6 exists for fur and the fabric shader ignores it, per the comment at `character.js:66`.

Fur stays frozen in step 3b. Hood and cuff fur is a snow identity element, and changing or removing it is a silhouette decision beyond scarf constants. Keeping fur untouched also keeps the step 3b screenshot comparable against the last green shot, with the scarf as the single visible change from this employee.

## Exact step 3b diff, as text

Two files, two hunks, constants and one comment word each. No solver, shader, panel, or geometry structure change. The same three scarf rings, the same loft call, the same material slot.

Colour reasoning: the palette notes at `character.js:40-57` say values run very saturated and very dark, measured against a warm low sun and AgX compression, so the figure keeps reading as a silhouette. The proposal keeps the peak channel at 0.310 and moves it from blue to red, giving a dusty ochre wrap at near identical luminance to the pale blue. The face band keeps its brightness step against the dark hood, and the hue moves to desert cloth. Roughness rises 0.70 to 0.78 for a matte, dust worn read.

Length reasoning: the bottom ring drops from y 1.560 to y 1.520 and widens slightly (rx 0.086 to 0.090, rz 0.092 to 0.096) so the wrap flares as it lengthens. The middle ring eases from 1.600 to 1.590 to keep ring spacing even. The top ring stays at 1.638, clear of the eyes, with head centre at y 1.655 (`build.js:400`). Total wrap height goes 0.078 m to 0.118 m, about 51 percent longer, covering the jaw and upper neck. Clearance checks from the bind pose tables: neck rings run rx 0.058 at y 1.50 to 0.062 at y 1.56 (`build.js:282-286`), so the lowered bottom ring at rx 0.090 hangs clear of the neck by roughly 0.03 m. The mantle collar top sits at y 1.442, leaving a 0.078 m gap under the scarf hem, so the two garments stay separate.

```diff
--- a/src/character/character.js
+++ b/src/character/character.js
@@ -62,7 +62,7 @@ const PALETTE = [
     [0.230, 0.225, 0.205, 0.82], // 2 collar lining, warm pale
     [0.048, 0.033, 0.024, 0.60], // 3 leather
     [0.135, 0.095, 0.072, 0.85], // 4 skin, deep in shade
-    [0.120, 0.195, 0.310, 0.70], // 5 trim / scarf, pale blue
+    [0.310, 0.195, 0.085, 0.78], // 5 trim / scarf, dusty ochre
     [0.700, 0.720, 0.760, 0.85], // 6 fur (unused by the fabric shader)
     [0.100, 0.100, 0.100, 0.80], // 7 spare
 ];
```

```diff
--- a/src/character/build.js
+++ b/src/character/build.js
@@ -306,9 +306,9 @@ export function buildBody(scene) {
     // A scarf across the lower face, as in the reference. It is what stops the
     // shadowed skull reading as an empty hood.
     const scarf = [
-        ring(0, 1.560, 0.010, 0.086, 0.092, 0.30, [B_HEAD, 1, 0, 0]),
-        ring(0, 1.600, 0.012, 0.094, 0.100, 0.34, [B_HEAD, 1, 0, 0]),
+        ring(0, 1.520, 0.010, 0.090, 0.096, 0.30, [B_HEAD, 1, 0, 0]),
+        ring(0, 1.590, 0.012, 0.094, 0.100, 0.34, [B_HEAD, 1, 0, 0]),
         ring(0, 1.638, 0.008, 0.092, 0.098, 0.30, [B_HEAD, 1, 0, 0]),
     ];
     loft(B, scarf, M_TRIM, [0, 0, 1], false, false);
```

Known side effect, accepted in this proposal: torso trim slivers under the robe and mantle take the same ochre, since the torso loft shares slot 5. If the screenshot shows that reading wrong, the follow up is the spare slot 7 route, raised as its own small diff with employee 17.

## Gate and revert

- Land inside the single step 3b commit alongside employee 17 palette constants, one edit per line, then push.
- Gate: parent screenshot in Anthony Chrome. Check the face band reads ochre against the hood, the wrap reaches the upper neck with a visible gap above the mantle collar, eyes stay clear, torso slivers match the scarf, and fur, robe, mantle, and sleeves match the last green shot.
- Any render break reverts the whole 3b commit to the last green commit and the step gets redone smaller, per COMPANY.md.
