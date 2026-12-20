# R8-010 Step 4b Scarf Gate

Scope: gate review of the prepared scarf panel. Zero source files edited.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-001 to r7-010 scarf notes,
src/character/cloth.js, character.js panel setup, build.js cloth mesh and
material slots. Gate state per CEO brief: Steps 4a, 5, 6 passed screenshot
gate Dec 20 19:19 to 19:22 HKT. Step 4b pushing now. Speed and carve shots
still owed.

## Teach-back: original mechanism

Original Snow Flow cloth is Verlet panels. Each panel is a closed tube,
cols around by rows down. The ring wraps from the last column back to
column 0. finalise() measures rest lengths from the bind pose, so the
authored shape is the rest shape. pos and prev seed from bindPos.

Four panels ship in the original: robe 36 by 12 on M_ROBE, mantle 28 by 7
on M_MANTLE, two sleeves 10 by 8 on M_ROBE. The only original scarf is
rigid geometry in build.js: three rings on B_HEAD, y 1.560 to 1.638, slot
M_TRIM (5). Step 4a recoloured slot 5 to spice 0.420, 0.130, 0.025 in
character.js PALETTE. A cloth panel on M_TRIM inherits that colour with
zero palette work and matches the face wrap.

Pin rate is garment character, units 1/second. Infinity welds a row: the
integrator and collision pass skip it, _anchors snaps it to the skinned
target. Rates 10 to 60 follow the body with slight give. Rates 1 to 5 read
as cloth. Rates 0.2 to 0.5 give shape memory only.

Solver: update(dt, fig, ch) clamps h to min(dt, 1/30), splits into two
substeps above 1/55. Apparent wind is gusted field wind minus character
velocity in x and z. Each _step pushes bindPos through the bone skinning
matrix for targets, integrates Verlet with gravity 9.81 plus quadratic
drag 0.085 times wind speed, then runs 6 Gauss-Seidel iterations of
_anchors plus _distance. Ring and down links use stiffness 1. Bending
links two rows apart use 0.22 on the last 3 iterations. Welded particles
carry infinite mass in solveLink. Collision runs once after the
iterations: capsule push-out by mask bit, then ground clamp for panels
with groundRows above 0.

Panel plumbing needs zero new code. character.js walks makePanels() in
order, assigns nodeRow in the 48 by 64 transform texture from CLOTH_ROW0
4, fills _panelParams with 6 vec4 slots, and throws a named error past
48 cols or row 64. buildClothMesh merges every panel into one mesh,
encoding panel index in position z, weave scale in uv, matId plus ao in
aux. The cloth vertex shader rebuilds a smooth surface with Catmull-Rom,
so render grid size stays free of solver cost. Beauty, shadow depth, and
prepass materials already read panelParams, so a fifth panel casts shadow
and writes prepass depth through existing paths.

Prepared 4b panel, already in cloth.js: makeScarf() adds a fifth panel,
12 cols by 14 rows, M_TRIM, renderCols 24, renderRows 42, weaveU 0.46,
weaveV 1.05, aoTop 0.70, aoBottom 0.55, collide C_TORSO, groundRows 0.
Each row is a flattened ellipse ring: x spans plus or minus hw (0.085 at
the neck, 0.102 mid-tail, 0.040 at the tip), y carries plus or minus ht
(0.022 down to 0.010), z sits behind the back from -0.100 at y 1.520 to
-0.300 near y 0.950, tip at y 0.580, z -0.280. A slight centre sway
0.014 sin(v 7.0) breaks symmetry. Rows 0 to 1 bind B_NECK, rows 2 to 13
bind B_CHEST. Rates run Infinity, 40, 14, 6, 3, then taper 1.8 down to
0.5 at the tip. makePanels() appends makeScarf() last, so existing panel
indices and texture rows stay fixed. Row budget: 4 plus 12 plus 7 plus 8
plus 8 plus 14 equals 53 of 64. Panel slot 4 of 6. Cols 12 of 48. All
inside existing limits.

Clearance check from bind numbers: mantle back radius reaches rz 0.214
near y 0.93 at the back. Scarf z holds -0.283 to -0.300 across y 1.29 to
0.95, clearing the mantle by roughly 0.07 to 0.09 m at rest. Robe back
surface near tip height y 0.58 sits near z -0.21, so the tip at -0.280
clears the robe too. Torso capsule radius is 0.175 root to neck. Row 1
centre distance from the neck end is near 0.187, just clear. Row 0 is
welded and skips collision by design.

Drag check: surf speed near 19.5 m/s gives drag acceleration near
0.085 times 19.5 squared, about 32 m/s squared, roughly 3.3 times
gravity. Streaming comes free from the existing solver. Walk and run
speeds give far less drag, so the tail drapes at rest and lifts through
a run.

## Exact smallest next diff

One line in src/character/cloth.js, ClothSolver.update, first line.
Current prepared line:

    if (!(dt > 0)) return;

Proposed line:

    if (!(dt > 0) || !isFinite(dt) || !isFinite(ch.velocity.x + ch.velocity.z)) return;

Reason: the current guard stops dt 0, negative dt, and NaN dt. Infinite
dt slips through. h clamps safe at 1/30, yet this._t += dt turns _t
infinite, gust sines return NaN, wind goes NaN, and every panel position
goes NaN for good. NaN character velocity poisons the same wind path.
One line closes both holes for all five panels at once. Zero new
identifiers. Zero shader change. Zero uniform change. Land it inside the
4b commit before the gate shots, so the gate tests the exact shipped
code.

Hold every other prepared value for this gate. Judge shape, rates, and
clearance from the screenshots first. Tune after evidence.

## NaN guards

- dt guard: proposed line above. Covers 0, negative, NaN, infinite dt,
  plus NaN or infinite velocity.
- Existing solver guards stay untouched: solveLink returns below
  d 1e-7, capsule pass skips d below 1e-6, elen2 falls back to 1e-6,
  welded rows skip integration and collision.
- Rest lengths stay positive: every scarf ring has hw and ht above 0,
  row spacing stays above 0.06 m, so restU, restV, restB all exceed 0.
- Skin matrices come from the figure solve. A NaN bone would poison
  targets for every panel equally, robe first. That failure mode belongs
  to the controller dt history in SNOWFLOW_NOTES.md, already guarded
  upstream. The scarf adds zero new division: curve() stays unused by
  makeScarf, and makeScarf divides only by p.rows minus 1, a constant 13.
- Texture upload copies pos values verbatim. A NaN particle would draw
  as a vanished or smeared panel while the rest of the scene stays live.
  Gate shots double as the NaN check: full ribbon visible in every frame.

## Gate screenshots needed

Anthony Chrome, player POV, live link, after the guard line lands.
Four frames, same session:

1. Rest, standing, camera behind: tail visible down the back, flat
   ribbon near shoulder width, tip above robe hem, clear of mantle edge,
   colour matching the face wrap.
2. Speed: fast downhill surf, held 3 seconds before the shot. Tail
   streams behind and lifts toward horizontal, width still reads as
   ribbon, tip stays clear of the body, shadow tracks the tail on sand.
3. Carve: hard turn at speed, shot mid-turn. Tail swings wide to the
   outside of the turn, settles without rope twist, zero clip through
   torso, mantle, or arm. Hood and face wrap stay put.
4. Recovery: straight run right after the carve. Tail back behind the
   body within a second, zero stuck fold, robe and mantle unchanged
   from the Step 4a gate frame.

Pass needs all four frames clean plus zero black frame and zero console
error. Fail signs: rope twist at the tip points to tip rates; raise the
last four rates from 0.65, 0.6, 0.55, 0.5 toward 0.9 flat, one change,
reshot speed plus carve only. Clip through the mantle points to rest z;
move rows 4 to 9 z back by 0.02, one change, reshot carve only. Vanished
tail checks console for the panel budget error first, then NaN velocity.

## Risks

- Mantle brush in gusts or carve. Cloth on cloth collision exists
  nowhere in the original. Adding it breaks the smallest-diff rule.
  Judge the brush in frame 3. A brief brush at full carve is acceptable
  for this step; sustained interpenetration fails the gate.
- Arm clip. Collide mask is C_TORSO only, so swinging arms pass through
  the tail freely. Arms stay wide of the back centreline in surf pose,
  so risk stays low. Frame 3 decides.
- Tip rope or whip. Tip ring is small, hw 0.040, ht 0.010, rate 0.5.
  Quadratic drag at surf speed is strong. Frame 2 decides, fix path
  listed above.
- Row 1 capsule graze. Clearance near 0.012 m at bind pose. Head and
  chest motion may push row 1 particles out each frame, reading as a
  small neck jitter. Watch frame 1 and frame 4 at the neck join.
- Shadow and prepass cost. Render grid 24 by 42 adds about 2,000
  triangles per pass. Solver adds 168 particles. Both sit well inside
  the existing budget. Zero new material, zero warmUp risk.

## Revert point

Revert point is the Step 6 commit 5040c4a per PROGRESS.md, the last
green gate covering Steps 4a, 5, 6. Step 4b touches one file,
src/character/cloth.js: the M_TRIM import, makeScarf(), the makePanels()
append, and the update guard line. One revert of the 4b commit returns
to the proven four-panel frame. Black frame at gate: revert first,
investigate second.
