# Round 5, Employee 8: Rider Character Study

Scope: read-only teach-back from the pristine reference in
`~/workspace/snowflow-reference` (`src/character/build.js`,
`src/character/figure.js`, `src/shaders/char.fragment.wgsl`), checked
against prior map `08-rider.md`, `r2-08-rider.md`, `r3-08-character-debug.md`,
and the cloth pair `09-scarf.md` plus `r2-09-scarf.md`. Palette values
themselves live in `src/character/character.js`, so that table was read as
the cross-check. No source files were changed. This note is the only write.

## Teach-back: palette slots

The slot number is the whole contract. `build.js` stamps a slot id into
vertex `aux.x` with baked occlusion in `aux.y`. Cloth panels carry their
slot through `buildClothMesh` the same way. `char.fragment.wgsl` reads
`slot = clamp(i32(vAux.x + 0.5), 0, 7)`, then pulls albedo plus roughness
from uniform `matAlbedo[slot]` and sheen, anisotropy, transmission, weave
depth from `matParams[slot]`. The pristine shader holds zero colour
literals. Every colour decision sits in the `PALETTE` and `PARAMS` tables
in `character.js`, uploaded as two `array<vec4f, 8>` uniforms. That is why
a values-only palette step is possible at all.

Pristine slots, who wears them, and the stillsuit reading:

| Slot | Pristine name and value (linear rgb, rough) | Worn by | Stillsuit reading |
| --- | --- | --- | --- |
| 0 | M_ROBE indigo (0.030, 0.048, 0.125, 0.80) | Hood, upper arms, forearms, thighs, shins. Cloth robe panel and both sleeve panels | Stillsuit body. The big silhouette mass |
| 1 | M_MANTLE blue-grey (0.075, 0.105, 0.185, 0.74) | Cloth mantle panel only. No body geometry | Cloak. Sits over slot 0, needs value separation from it |
| 2 | M_TUNIC pale cream (0.230, 0.225, 0.205, 0.82) | Nothing in pristine `buildBody` or pristine cloth | Sand cloth reserve. Dead until geometry claims it |
| 3 | M_LEATHER (0.048, 0.033, 0.024, 0.60) | Belt, hands, boots | Leather. Already warm and dark, already correct |
| 4 | M_SKIN (0.135, 0.095, 0.072, 0.85) | Neck, head | Skin in hood shade. Already correct |
| 5 | M_TRIM pale blue (0.120, 0.195, 0.310, 0.70) | Torso loft and face scarf ring. Employee 9 scarf panel joins this slot | Spice orange trim. Torso, face wrap, and scarf read as one set |
| 6 | M_FUR (0.700, 0.720, 0.760, 0.85) | Nothing in the fabric shader. Fur shells use their own shader and `_furCol` | Sandy hood trim lives in `_furCol`, never in this row |
| 7 | Spare grey (0.100, 0.100, 0.100, 0.80) | Nothing pristine. Round 1 claimed it for maker hook bone | Leave spare in a palette-only step |

Two traps hide in this table. Slot 6 looks like the fur colour and does
nothing; the live knob is `_furCol = (0.74, 0.755, 0.795)` in
`character.js`, fed to the fur material as `furColor`. Slot 2 looks like a
collar layer and also does nothing until some geometry stamps it. Editing
either row in a values-only step spends diff for zero pixels.

The pristine values carry two deliberate properties, documented in
`character.js` and worth keeping in desert form. Saturation runs high
because a low warm sun eats blue first; the desert version of that rule is
that spice orange needs its red channel pushed hard (0.42 against 0.025
blue) to stay orange through AgX and a warm sun. Albedo runs very dark
because AgX compresses and the figure must hold silhouette against a
bright field; sand is bright like snow, so slot 0 stays near 0.02 to 0.03
linear. Round 1 and round 2 both confirmed this from the other side: suit
near (0.020 to 0.022, 0.016 to 0.018, 0.014 to 0.016) in the shader
override, cloak lifted clear of it, spice pushed to (0.46 to 0.56, 0.135
to 0.145, 0.018 to 0.020).

## Teach-back: skeleton

Eighteen bones, indices fixed in `figure.js` and imported by `build.js`:
0 root, 1 spine, 2 chest, 3 neck, 4 head, 5 hood, 6 to 8 left upper,
fore, hand, 9 to 11 right upper, fore, hand, 12 to 14 left thigh, shin,
foot, 15 to 17 right thigh, shin, foot. `BONE_COUNT` is 18. Bone local +Y
runs from joint toward child, so a hanging arm points +Y at the floor.
Geometry is authored in bind-pose world space and skinned by
`world * inverseBind`, computed per bone each frame into `figure.skin`.
`figure.joint` mirrors world joint positions for cloth collision.

Bind pose is a 1.79 m figure, pelvis at 0.95, long in the leg and narrow
in the shoulder on purpose, since the silhouette reads at about fifteen
metres. Joint heights: root 0.95, spine 1.06, chest 1.26, neck 1.46, head
and hood 1.55. Shoulders at x plus or minus 0.185, y 1.400. Elbows at
plus or minus 0.230, y 1.123. Wrists at plus or minus 0.243, y 0.866,
z 0.016. Hips at plus or minus 0.100, y 0.900. Knees y 0.460, ankles
y 0.090. Segment lengths are stated separately and must agree with those
coordinates: thigh 0.44, shin 0.37, upper arm 0.28, forearm 0.26.
`HIP_HEIGHT` is 0.95.

Posing is fully procedural. Spine offsets along the pelvis up-axis: spine
0.11, chest 0.31, neck a further 0.20, head a further 0.09. Pelvis twist
counter-rotates against chest twist at minus 1.5 times. Head pitch damps
toward minus 0.62 of chest pitch, which keeps the gaze level. The hood
bone is a lagged copy of the head at damp rates 11 yaw and 9 pitch, plus
0.05 pitch, so fabric trails skull. Arms and legs solve by two-bone IK
with a pole direction; reach clamps at 0.995 of full extension so elbows
and knees never lock straight. Feet plant: stance position writes once on
touchdown and holds while the body travels over it, gait phase comes from
distance, duty factor runs 0.66 walking to 0.46 running, half stride is
0.34 plus 0.42 times run factor. Ankle sits 0.09 above the sole. Knee
pole tilts outward 0.22. Foot toe-down in swing is 0.55 times swing
weight.

Pristine surf stance, the base the riding pose grew from: feet lateral
plus or minus 0.17, staggered along travel plus or minus 0.11, blended by
surf factor. Torso pitch gains surf times (0.30 plus 0.16 speed01). Crouch
is 0.035 run plus surf times (0.13 plus 0.05 speed01). Sink damps toward
0.045 plus surf times 0.055. Hands go lateral 0.33, forward 0.24, rise
0.02 plus carve times side times 0.22, so the trailing arm lifts through
a carve. Pitch also reads forward acceleration at 0.012 per unit, clamped
to minus 9 and 22. Roll is lean times (0.16 plus 0.34 surf). Round 1
widened the stance (lateral 0.21, stagger 0.16, toe out 0.38 rad, sink
0.008 on the worm) and round 2 opened it further (0.24, 0.18, hands
0.34). Those are stance values inside `figure.js`, outside a palette step.

Public surface to hold stable: `Figure` class, `update(dt, ch)`,
`handPosition`, `joint`, `skin`, `footPos`, `touchdown`, bone index
exports, `HIP_HEIGHT`. Round 1 added `rootOffsetY` for the worm lift.
Pristine code has no such field; feet and pelvis derive from
`terrain.heightAt` plus sink.

## Load-bearing values

Geometry, `build.js`:

- `SEG` 14 segments around every lofted tube. UVs are metres of surface,
  so weave scale stays physical on every part. `aux` is (slot, baked AO).
  Bone data is two influences per vertex, weights summing to 1, ramped
  across the lower half of each limb segment so joints bend without a
  crease ring. Spine blends switch at heights 0.88 to 1.06, 1.06 to 1.26,
  1.26 to 1.46.
- Torso rings run y 0.88 to 1.44, rx 0.134 to 0.176, AO 0.72. Belt at
  y 0.955 to 1.035, slot 3. Head centre `HEAD_C` (0, 1.655, 0.005),
  skull radii about 0.089 and 0.096, AO 0.22, deliberately featureless in
  hood shade. Face scarf rings y 1.560 to 1.638, slot 5.
- Hood: `HOOD_COLS` 34, `HOOD_ROWS` 9, rim radii 0.152 and 0.163 around
  a centre pushed 0.105 along `FACE_DIR` (0, minus 0.28, 0.96)
  normalised. Base ring rx 0.212, rz 0.182 at y 1.352. Bezier control
  radius 0.205 plus 0.062 cos, widest over the crown. AO 0.34 at the rim
  rising to 0.89 at the base; that gradient is what makes the cowl read
  deep. The fur trim reuses `hoodRimPoint` verbatim, so rim and trim can
  never drift apart.
- Fur shells: hood 22 shells, strand length 0.048 over core radius 0.024;
  cuffs 18 shells, length 0.032 over 0.015. Arc 2.1 rad in 4 steps. Below
  about 18 shells the layering bands. Round 1 cut these to 14 and 10 with
  lengths 0.022 and 0.014 for short sandy edging. Shells stitch only to
  themselves; the gaps are the effect.
- Meshes freeze world matrix, skip bounding sync, always select active.
  The vertex shader places everything from bone matrices, so the CPU
  bounding box is a lie by design. Cloth render mesh stores (u, v, panel)
  as position and rebuilds the surface by Catmull-Rom in the vertex
  shader.

Shader, `char.fragment.wgsl`:

- Slot clamp 0 to 7 and the two 8-entry uniform arrays. Any slot stamped
  above 7 silently lands on slot 7.
- Weave fades by pixel footprint, smoothstep 0.10 to 0.45, cavity mix
  0.8. Slub noise at (9, 26) per metre scales albedo 0.90 to 1.10 and
  roughness 0.94 to 1.06. Baked AO times cavity feeds ambient and spell
  terms only; direct sun ignores it.
- Diffuse wrap 0.18. Transmission back-scatter (0.4, 4.0, 1.0) scaled by
  per-slot transmit and `sssStrength`. Pristine transmit values: slot 0
  0.05, slot 1 0.07, slot 2 0.22, slot 3 0.01, slot 4 0.08, slot 5 0.12.
  The cloth pair asked for slot 5 at 0.30 so the scarf glows backlit.
  That is a `PARAMS` value, still values-only, listed as optional below.
- Sheen is Charlie at roughness 0.42 with a grazing gate 0.16 plus 0.84
  times (1 minus NdotV) squared, lobe clamped at 0.25. The gate and clamp
  are load-bearing: ungated sheen once lifted the robe to snow value and
  erased the silhouette. Ambient rim is (1 minus NdotV) to the fourth,
  times sheen, times 0.55. Ground bounce adds 0.40 of up-facing
  irradiance scaled by downward normal share. On sand that bounce term is
  the one that wants warming later; palette alone leaves it sky coloured.
- `envBRDFApprox` split-sum correction keeps rough cloth from reflecting
  a fifth of the sky at grazing angles. Two-sided normal flip handles
  open garment sheets and the hood shell. Output alpha is a constant 1.0,
  fully opaque.

Figure values that bite if touched: bind coordinates and segment lengths
must move together or IK targets and skinning disagree. Shoulder anchor
in `_poseArms` is chest plus side 0.185 plus up 0.14, matching bind.
Hand targets stay inside the 0.54 m arm reach. `dt` clamps at 1/30 in
`update`. Damp is exponential and passes NaN straight through, which
matters in the next section.

## Black-scene verdict

Verdict stands from `r3-08-character-debug.md`: the rider did not black
out the scene. The cause sits in the controller title gate. Normal load
passes `dt` 0 into `character.update` until the first click, acceleration
divides by `h` 0 at `controller.js:210-211`, `lean` and `carve` go NaN,
damp and clamp helpers pass NaN through, camera roll inherits it, the
view matrix goes NaN, and every system projects to nothing. Shot mode
skips the gate, which is why QA saw a scene and players saw black.

The rider files in this study clear on three counts. Size: a 1.79 m
figure with fur shells shrunk in round 1 cannot cover a camera. Alpha:
`char.fragment.wgsl` writes alpha 1.0 with no blending path, and a NaN
panel or NaN skin matrix vanishes instead of covering the frame. Colour:
slot 0 near 0.02 linear is dark on purpose, a silhouette against bright
sand, with slot 5 spice bright beside it. Figure and cloth going NaN
through `ch.lean` and `ch.acceleration` is a symptom riding the same
poison, and it heals the moment the division guard lands:
`h > 0 ? (...) / h : 0`, matching the existing `velocity.y` guard.
Secondary item from r3-08 also stands: `_groundSmoothY` starting at 0
makes title framing height and `rootOffsetY` wrong until the ride starts.
Neither fix lives in rider files, and neither is a palette value. This
study ran no live browser check; the verdict rests on the r3-08 code
trace and its isolated reproduction.

## Cross-check against the cloth pair

Employee 9 panels share this exact palette through the same fragment
shader, so slot edits land on body and cloth together. Pristine panels:
robe slot 0, mantle slot 1, sleeves slot 0. Round 1 cloth adds the scarf
on slot 5 and lengthens cloak, robe train, and cuffs. Consequences for
the palette step:

- Slot 0 darkens hood, limbs, robe train, and sleeves in one move. Good:
  one stillsuit mass. The robe train hem near the feet and the hood crown
  share the value, so dust and AO carry the separation, same as pristine.
- Slot 1 is cloak only. It must sit clearly above slot 0 in value or the
  cloak vanishes into the suit from the chase camera. Pristine gap is
  about 2.5 times in red; keep a similar ratio in umber.
- Slot 5 spice hits torso, face wrap, and the streaming scarf together.
  Employee 9 asked for exactly this, suggesting albedo near
  (0.42, 0.13, 0.025) and roughness about 0.72, and warned the scarf
  renders pale blue until the slot turns. The torso loft wears slot 5
  across the whole chest in pristine geometry, partly covered by mantle
  and robe cloth. A values-only step accepts a spice chest band read;
  moving the torso to slot 0 is a `build.js` edit for a later step, as
  round 1 did.
- Slot 5 transmission 0.12 to 0.30 is the cloth pair request for backlit
  scarf glow, coordinated with this seat. It also lifts face wrap and
  torso glow slightly. Small, shared, acceptable.
- Fur trim colour is `_furCol` only. The cloth pair round 2 fur grading
  assumes a sandy authored tone underneath, so the sandy value below is
  the base their roots and tips grade around.

One conflict to flag for whoever applies Step 4 on the current Dune tree
rather than a pristine base: the current `char.fragment.wgsl` carries a
`stillsuitAlbedo(slot)` override from round 1, later retuned in round 2,
and it supersedes `PALETTE` rgb while roughness still comes from the
uniform. On that tree, palette rgb edits alone change nothing on screen.
The clean end state is palette values in `character.js` with the override
removed, which round 1 already requested. Removing the override is a code
edit, so it sits outside the values-only diff below and needs its own
step or a CEO call.

## Smallest Step 4 stillsuit palette diff, values only

Four lines in `src/character/character.js`. No shader edit, no geometry
edit, no slot renumbering, no API change. Values match the table the Dune
tree already adopted in `character.js`, which itself follows the cloth
pair slot 5 suggestion, so this step also closes the palette sync request
from round 1.

```diff
 const PALETTE = [
     // rgb, roughness
-    [0.030, 0.048, 0.125, 0.80], // 0 robe, deep indigo
-    [0.075, 0.105, 0.185, 0.74], // 1 mantle, blue-grey
+    [0.028, 0.024, 0.020, 0.82], // 0 stillsuit body, charcoal warm
+    [0.075, 0.052, 0.034, 0.78], // 1 cloak, umber
     [0.230, 0.225, 0.205, 0.82], // 2 collar lining, warm pale
     [0.048, 0.033, 0.024, 0.60], // 3 leather
     [0.135, 0.095, 0.072, 0.85], // 4 skin, deep in shade
-    [0.120, 0.195, 0.310, 0.70], // 5 trim / scarf, pale blue
+    [0.420, 0.130, 0.025, 0.72], // 5 trim / scarf, spice orange
     [0.700, 0.720, 0.760, 0.85], // 6 fur (unused by the fabric shader)
     [0.100, 0.100, 0.100, 0.80], // 7 spare
 ];
-const _furCol = new Color3(0.74, 0.755, 0.795);
+const _furCol = new Color3(0.45, 0.34, 0.20);
```

Why this is the smallest honest version:

- Slot 0 kills the indigo read across hood, limbs, robe, and sleeves.
  Warm charcoal at 0.028 keeps the silhouette dark against sand while
  lifting a touch above the round 2 shader value 0.020, since palette
  albedo also feeds sheen tint and transmission here.
- Slot 1 keeps pristine red 0.075 and only rotates hue to umber, holding
  the cloak-to-suit value ratio near 2.7 times in red. Roughness 0.74 to
  0.78 settles the cloak sheen a little.
- Slot 5 is the spice accent the cloth pair requested, shared by torso,
  face wrap, and scarf. Roughness 0.70 to 0.72 matches their ask.
- `_furCol` turns hood and cuff trim sandy. This is the only fur colour
  edit that reaches a pixel.
- Slots 2, 3, 4, 6, 7 stay untouched. Leather and skin already read
  desert. Slots 2, 6, and 7 stamp no pristine geometry, so editing them
  now is dead diff. Sand cloth slot 2 (0.260, 0.190, 0.110, 0.85) and
  hook bone slot 7 belong with the geometry step that claims them.

Optional fifth line, still values-only, from the cloth pair: `PARAMS`
slot 5 transmission 0.12 to 0.30, row `[0.25, 0.60, 0.12, 1.00]` becoming
`[0.25, 0.60, 0.30, 1.00]`. Take it if the scarf panel is already in the
tree; skip it on a pristine base where slot 5 is torso and face wrap
only, since chest transmission glow buys nothing there.

Expected read after Step 4 alone: dark warm suit mass, umber cloak clear
of it, spice chest and face wrap, sandy hood trim, leather belt hands and
boots, skin in hood shade. Still missing until later steps: torso on suit
slot, maker hooks, goggle strap, nose tubes, tighter hood, shorter fur
shells, riding stance values, sand dusting, warm ground bounce. Palette
first is the right order; every one of those later edits keys off these
slot meanings.

## Checks run

- Read pristine `build.js` (756 lines), `figure.js` (619 lines),
  `char.fragment.wgsl` (328 lines) in full, plus the `PALETTE`, `PARAMS`,
  and `_furCol` definitions in pristine `character.js` for the values
  cross-check.
- Read prior maps `08-rider.md`, `r2-08-rider.md`,
  `r3-08-character-debug.md`, and cloth pair `09-scarf.md`,
  `r2-09-scarf.md`.
- Confirmed slot usage by grep: pristine cloth stamps slots 0 and 1,
  pristine body stamps 0, 3, 4, 5, slot 2 and slot 7 stamp nothing, slot
  6 reaches no fabric fragment.
- Confirmed current Dune `character.js` palette already carries the Step 4
  values and current Dune shader still carries the `stillsuitAlbedo`
  override, per the conflict flag above.
- No source files changed. No live render run in this study.
