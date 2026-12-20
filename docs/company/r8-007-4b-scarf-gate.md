# R8-007 Step 4b Scarf Gate Review

Scope: gate review of the prepared scarf panel. Zero source files edited.
Sources read this round: SNOWFLOW_NOTES.md, PROGRESS.md, r7-001 and r7-005
4b notes, current src/character/cloth.js in full, the git diff of cloth.js
against the original Snow Flow copy, character.js panel texture and palette
code, build.js material slots and buildClothMesh.
Gate state per CEO brief: steps 4a, 5, 6 passed screenshot gate Dec 20
19:19 to 19:22 HKT. Step 4b is pushing now. Gate shots still owed: one at
speed, one mid carve.

## Teach-back of the original mechanism

Original cloth.js ships four panels. Robe 36 by 12 on M_ROBE. Mantle 28 by 7
on M_MANTLE. Two sleeves 10 by 8 on M_ROBE. makePanels returns that order.
Every panel is a closed tube of Verlet particles, cols around, rows down.
The ring wraps in finalise and in _distance through (i + 1) % cols. The
vertex shader wraps u the same way. An open ribbon fights solver and
shader alike. A flattened closed tube fits both with zero solver change.
That is the shape the prepared scarf uses.

Pin rate carries garment character, units 1/second. Infinity welds a row.
The integrator and collision pass skip welded particles. _anchors snaps
them to the skinned target. Rates 10 to 60 follow the body closely. Rates
1 to 5 read as cloth. Rates 0.2 to 0.5 give shape memory only. Robe hem
sits at 0.3. Mantle hem sits at 0.45. Sleeve cuff sits at 1.2.

Solver facts that matter for the gate. ITERATIONS is 6. update clamps h to
1/30 and splits into two substeps when h exceeds 1/55. Apparent wind equals
field wind (3.2 times S.windStrength, gusted) minus character velocity in
x and z. Drag is quadratic: 0.085 times wind speed times the wind vector.
Gravity is 9.81. Damping is pow(0.90, h times 60). Constraints run anchors
then distance links each iteration. Bending links span two rows at
stiffness 0.22 on the last 3 iterations. Collision runs once after the
iterations: capsule push out, then ground clamp for groundRows panels.
The robe alone sets groundRows, value 2.

Capacity facts from character.js. Transform texture is TEX_W 48 by TEX_H
64. Bones take rows 0 to 3. Panels start at CLOTH_ROW0 row 4. Original
panels use 12 + 7 + 8 + 8 = 35 rows, ending at row 39. _panelParams holds
6 vec4 slots. buildClothMesh, _settleCloth, and _uploadTransforms all loop
over panels generically. A fifth panel needs zero edits outside cloth.js.

Colour facts. build.js sets M_TRIM = 5. The rigid face scarf loft in
build.js already uses slot 5. Step 4a set palette slot 5 to spice red
0.420, 0.130, 0.025, roughness 0.72. A cloth panel on M_TRIM matches the
face wrap by construction. Zero palette work remains.

## The prepared diff, verified against the original

One file: src/character/cloth.js. Three changes, confirmed by git diff.

1. Import line gains M_TRIM from build.js. B_NECK already sits in the
   figure.js import. Zero new import lines.
2. New makeScarf after makeSleeve. Grid 12 cols by 14 rows. Render grid
   24 by 42. weaveU 0.46, weaveV 1.05. aoTop 0.70, aoBottom 0.55.
   collide C_TORSO only. groundRows 0.
3. makePanels appends makeScarf() as panel index 4.
4. update gains one guard line at entry: if (!(dt > 0)) return;

Geometry read. Each row is a flattened ellipse in the XY plane at fixed z.
Half width hw tapers 0.085 at the root to 0.040 at the tip. Half thickness
ht tapers 0.022 to 0.010. Row centres run from (y 1.520, z -0.100) behind
the neck down the back to (y 0.580, z -0.280). Negative z is the back in
bind space. A small lateral curve cx = 0.014 sin(v times 7.0) breaks the
straight line. Rows 0 and 1 bind to B_NECK. Rows 2 to 13 bind to B_CHEST.
Rates run Infinity, 40, 14, 6, 3, 1.8, then 1.3 down to 0.5 at the tip.

Clearance check against authored shapes. Mantle back edge reaches rz 0.214
near its hem. Scarf z sits at -0.296 to -0.300 through the mantle band, so
the tail clears the mantle by roughly 8 cm in bind pose. Robe back radius
near y 0.58 works out near 0.21. Scarf tip z -0.280 clears it by roughly
7 cm. Torso capsule radius is 0.175 on the root to neck axis. Row 1 centre
z -0.185 clears the capsule by 1 cm. Row 0 is welded and skips collision.
The tail hangs clear of every authored surface at rest. Motion decides the
rest, which is why the gate needs speed and carve shots.

Texture budget after the diff: 4 + 12 + 7 + 8 + 8 + 14 = 53 rows of 64.
Panel slots used: 5 of 6. Cols 12 fits TEX_W 48. All three capacity checks
pass with room spare. The constructor throws loudly on overflow, so a
capacity break would fail at boot behind the loading screen, visible at
once in the gate shot.

## Exact smallest next diff proposal

Push the prepared cloth.js diff exactly as it stands. Zero value changes
before the gate. The diff is already minimal: one file, one new function,
one array entry, one import name, one guard line. Tuning values before a
single speed shot exists would spend the gate on a guess.

Contingency values, only if a gate shot shows the named defect. Each is a
one line edit in makeScarf, own commit, own re-gate.

- Tail clips the mantle or robe in the speed shot: shift cz in ROWS rows
  6 to 13 from the -0.285 to -0.300 band out to -0.330. Keep rows 0 to 5.
- Tail reads stiff and glued to the back at speed: cut tail rates, RATE
  entries 7 to 13, from 1.0 down to 0.5 over to 0.7 down to 0.35. Robe hem
  0.3 proves the solver stays stable in that band.
- Tail whips through the torso in the carve shot: add C_ARM_L and C_ARM_R
  to the collide mask, giving C_TORSO | C_ARM_L | C_ARM_R, same mask as
  the mantle. Zero new capsules needed.
- Tail reads too thin from the chase camera: raise hw in ROWS rows 2 to 9
  by 0.02, peak 0.122. Keep ht as authored.

## NaN guards

- The new entry guard if (!(dt > 0)) return; catches dt 0, negative dt,
  and NaN dt in one test. This closes the cloth side of the black scene
  root cause class from SNOWFLOW_NOTES. Clamp and damp pass NaN through
  forever, so the guard belongs at entry, exactly where it sits.
- solveLink returns early when link length d falls under 1e-7. Division by
  d stays safe even if two particles land on one point.
- _collide guards capsule length with elen2 || 1e-6 and skips particles
  closer than 1e-6 to the capsule axis. Push-out division stays safe.
- Rest lengths come from bindPos. Scarf ring links stay near 0.01 m or
  longer at the tip ellipse, hw 0.040 and ht 0.010, so restU and restV
  stay clear of zero. Zero rest length would still solve safely through
  the d guard.
- Remaining NaN entry point: bone skin matrices and character velocity.
  A NaN there poisons targets and wind for every panel at once. The
  controller dt guard from commit 4ebf2bc covers the known source. The
  scarf adds zero new divisions and zero new inputs, so it adds zero new
  NaN surface.
- Welded row 0 carries pinRate Infinity by design. isFinite checks in the
  integrator, _anchors, _collide, and solveLink all handle it. RATE holds
  no NaN and no zero entries.

## Gate screenshots needed

Player POV in Anthony Chrome on the live link, after the push lands.

1. Speed shot: hold W downhill until the robe lays back flat, then shoot.
   Pass signs: spice red tail streams behind the neck, clear of mantle
   and robe, tip lifted by apparent wind, no spikes, no stretched
   triangles at the ellipse side folds.
2. Carve shot: hard A or D carve at speed, shoot mid turn. Pass signs:
   tail swings to the outside of the turn, stays clear of the torso and
   arms, root stays welded behind the neck, face wrap and tail read as
   one garment in matching spice red.
3. Standing shot for the record: idle 3 seconds, shoot. Pass signs: tail
   hangs down the back to near y 0.58, gentle gust motion, zero clipping
   into the mantle.

Any black scene, missing character, or frozen tail fails the gate. Build
success alone never passes a gate, per SNOWFLOW_NOTES safe diff rules.

## Risks

- Side fold shading. The ellipse is wide and thin, hw near 0.10 against ht
  near 0.025. Catmull-Rom normals at the two side folds turn fast. Watch
  the speed shot for a hard crease line or pinched highlight. Contingency
  is thicker ht, rows 2 to 9 from 0.025 up to 0.035, one edit.
- Root gap. Row 0 sits at z -0.100, y 1.520, behind the neck. The rigid
  face scarf ends near y 1.638 on B_HEAD. Head turns move B_HEAD while the
  tail root follows B_NECK and B_CHEST. A visible gap or overlap at the
  neck during a hard carve is possible. The carve shot decides.
- Torso capsule graze. Row 1 clears the capsule by 1 cm at rest. Gusts
  plus carve lean could push row 1 into the capsule and pop it out each
  frame. Watch for root jitter in the standing shot.
- Tail length. Tip at y 0.580 reaches mid robe. At full speed drag scales
  with wind speed squared, so the tail should lift and stream. If it
  drags across the robe hem instead, use the cz contingency first.
- Cost. Panel adds 168 particles and 24 by 42 render verts. Solver cost
  grows by roughly a fifth of the robe alone. Frame cost stays small.
  Watch the speed shot frame rate only if the scene stutters.

## Revert point

Last green before 4b: step 6 commit 5040c4a, gate passed Dec 20 19:19 to
19:22 HKT with 4a and 5. Fast revert: drop makeScarf() from the makePanels
array, one line, panel gone, texture rows and slots return to original
counts. Full revert: git revert the 4b commit. Keep the dt guard line
either way. It guards every panel and matches the controller guard from
commit 4ebf2bc.

## Recommendation

Push the prepared cloth.js diff unchanged, then take the speed and carve
gate shots before any value tuning.
