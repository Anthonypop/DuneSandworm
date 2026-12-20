# R8-006 Step 4b Scarf Gate

Scope: gate review for the prepared scarf panel. Zero source files edited.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-001 to r7-010 scarf
notes, original cloth.js via git diff, current cloth.js, character.js,
build.js, cloth.vertex.wgsl, lib/charSkin.wgsl.
State: Steps 4a, 5, 6 passed the screenshot gate Dec 20 19:19 to 19:22
HKT. Step 4b is pushing now. Speed and carve shots are still owed.

## Teach-back: original mechanism

Each ClothPanel is a closed tube of particles, cols around by rows down.
The ring wraps in finalise() and in _distance(). Rest lengths come from
the bind pose, so the authored shape is the rest shape. pos and prev seed
from bindPos. _settleCloth() in character.js drops every panel onto its
skinned target on the first update, so spawn shows zero flap.

Four original panels: robe 36 by 12 on M_ROBE, mantle 28 by 7 on
M_MANTLE, sleeves 10 by 8 on M_ROBE. The only original scarf is rigid:
build.js lofts three rings on B_HEAD at y 1.560 to 1.638 on M_TRIM,
slot 5. Step 4a set slot 5 to spice 0.420, 0.130, 0.025, so a panel on
M_TRIM inherits the colour with zero palette work.

Pin rate carries garment character, units 1/second. Infinity welds a row:
integrator and collision skip it, _anchors snaps it to target. Rates 10
to 60 follow the body. Rates 1 to 5 read as cloth. Rates 0.2 to 0.5 are
shape memory only.

Solver: h is min(dt, 1/30), split in two when h passes 1/55. Apparent
wind is field wind minus character velocity in x and z. Verlet step uses
gravity 9.81, quadratic drag 0.085 times wind speed, damping 0.90 to the
power 60h, plus per-particle turbulence. Six Gauss-Seidel rounds of
_anchors then _distance. Ring and down links use stiffness 1. Bending
links two rows apart use stiffness 0.22 on the last three rounds.
solveLink gives welded particles infinite mass. Collision runs once
after: capsule push-out by mask, then ground clamp for groundRows only.
Torso capsule is root to neck, radius 0.175.

Render path: buildClothMesh emits position (u, v, panelIndex), weave uv,
aux (matId, ao) for any panel list. sampleCloth in charSkin.wgsl rebuilds
the surface with Catmull-Rom, u wrapping, v clamping, normal from
normalize(cross(pv, pu)). Beauty, shadow and prepass share that surface.
panelParams holds 6 vec4 slots in JS and in all three cloth vertex
shaders. Transform texture is 48 by 64. Rows 0 to 3 hold bones. Cloth
starts at row 4. Original panels use 12 plus 7 plus 8 plus 8 equals 35
rows. Scarf adds 14 rows. Total cloth rows 49, texture rows used 53 of
64, panels 5 of 6, cols 12 of 48. Every budget holds with room.

Drag at surf speed near 19.5 m/s gives about 32 m/s squared, near 3.3
times gravity. Streaming comes free from the existing solver. Walk and
run drag stay small, so the tail drapes at rest and lifts through a run.

## Exact smallest next diff

Ship the prepared diff exactly as it stands. One file:
src/character/cloth.js. Three hunks, matching r7-001 line for line.

1. Import line gains M_TRIM:
   `import { M_ROBE, M_MANTLE, M_TRIM } from "./build.js";`
2. makeScarf() after makeSleeve(), appended last in makePanels() so
   panel indices 0 to 3 keep their meaning:
   - name "scarf", cols 12, rows 14, matId M_TRIM
   - renderCols 24, renderRows 42, weaveU 0.46, weaveV 1.05
   - aoTop 0.70, aoBottom 0.55, collide C_TORSO, groundRows 0
   - RATE [Infinity, 40, 14, 6, 3, 1.8, 1.3, 1.0, 0.85, 0.75, 0.65,
     0.6, 0.55, 0.5]
   - ROWS centreline [cy, cz, hw, ht] from [1.520, -0.100, 0.085,
     0.022] down to [0.580, -0.280, 0.040, 0.010], widest hw 0.102,
     cz reaching -0.300 at y 0.950
   - cx = 0.014 * sin(v * 7.0) breaks twist symmetry
   - bindPos x = cx + sin(a) * hw, y = cy + cos(a) * ht, z = cz
   - bone B_NECK for rows 0 to 1, B_CHEST below
3. First line of ClothSolver.update(): `if (!(dt > 0)) return;`

Zero shader edits. Zero character.js edits. Zero build.js edits. Zero
new materials, uniforms or identifiers in WGSL. Hold every value above
until the gate shots land. Tuning before evidence burns a gate cycle.

One known split in r7: some notes put ht into z, giving a tube cross
section in x and z. The prepared code puts ht into y, so the two ribbon
faces sit offset in y at one shared cz per row. Both shapes give width
near 0.20 m and opposite face normals. The gate shots decide. If the
tail ropes, twists or goes black, the first fallback is a two-line swap
in makeScarf only: y = cy, z = cz + cos(a) * ht, every other value held.
Try that before touching RATE, hw or ht values.

## NaN guards

- dt guard `if (!(dt > 0)) return;` catches dt 0, negative dt and NaN dt
  in one test. main.js feeds dt 0 under S.freezeTime, so this path is
  live code. The guard also freezes _t and wind phase with the solver,
  which keeps resume clean.
- Controller dt guard from commit 4ebf2bc stays in place upstream.
- solveLink returns when link length falls under 1e-7. _collide skips
  distance under 1e-6 and floors capsule length squared at 1e-6.
- Infinity pin rate is handled by isFinite checks in integrator,
  _anchors, _collide and solveLink. Welded row 0 stays finite by snap
  to target.
- Shader risk stays open by design: sampleCloth calls normalize on
  cross(pv, pu) and on pu with zero length guard. A fully collapsed
  ring can yield a NaN normal and a black scarf. Prevention in 4b is
  geometric: ht floor 0.010 at the tip, hw floor 0.040, tip rate 0.5
  holding shape memory. A shader guard touches shared charSkin.wgsl
  and every panel, so it belongs to its own step with its own gate.
- NaN velocity upstream would poison pos and prev forever. The dt guard
  plus the controller guard cover the known entry points. Any rescue
  must write pos and prev together, in a later step.

## Gate screenshots needed

Player POV in Anthony Chrome on the live link, after the 4b push lands:

1. Rest frame: tail visible down the back from the neck wrap, ribbon
   width near shoulder width, tip near hip height at y 0.58, clear of
   the mantle hem, spice colour matching the face wrap.
2. Speed frame: fast downhill surf, chase view. Tail streams behind and
   lifts toward horizontal, width holds to the tip, zero rope twist,
   zero tip whip through the body, shadow tracks the tail on sand.
3. Carve frame: hard carve left and right at speed. Tail swings wide,
   then settles after straightening with zero permanent twist. Hood,
   robe, mantle and sleeves look unchanged from the 4a to 6 gate.
4. Scene check in every frame: dunes, golden ridges, character centre,
   track visible, zero black frame.

Fail signs and first response: rope or twist goes to the two-line ht
swap above. Vanished scarf checks console for the panel budget error
and NaN velocity. Black frame reverts first, investigates second.

## Risks

- Twist and collapse at speed. Bending links run down the panel only.
  Ring cross section has zero stiffening beyond link lengths and anchor
  shape memory. Tip rate 0.5 and the cx wave are the counterweights.
- Mantle and robe clipping. Rest clearance is near 0.08 m behind the
  mantle hem. Cloth on cloth collision exists nowhere in the original.
  Gusts at standstill may brush the mantle. Judge the brush in shots.
- Root gap. Row 0 at z -0.100 tucks under the rigid wrap. A side view
  may show daylight between wrap and tail. Fix is one literal, cz root
  toward -0.085, after shot evidence.
- Colour pop. Slot 5 is the brightest garment value on the figure. The
  tail may read loud against the dark stillsuit. Judge at speed first.
- Cost is small: 168 particles, render grid 24 by 42, shared cloth
  material with warmUp already in place.

## Revert point

Revert point is the last green state: Steps 4a, 5, 6 passed Dec 20
19:19 to 19:22 HKT, Step 6 commit 5040c4a per PROGRESS.md. Reverting 4b
means removing makeScarf, the makePanels append, the M_TRIM import and
the dt guard line, all inside src/character/cloth.js. One file, one
revert, back to a proven frame.

Top recommendation: push the prepared cloth.js diff unchanged, then
shoot rest, speed and carve frames before any value tuning.
