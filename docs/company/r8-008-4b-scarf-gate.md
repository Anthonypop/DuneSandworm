# R8-008 Step 4b Scarf Gate

Employee 8, topic 4b-scarf-gate. Note only. Zero source edits.
State at write time: Steps 4a, 5, 6 passed the screenshot gate Dec 20
19:19 to 19:22 HKT. Step 4b sits in src/character/cloth.js and is
pushing now. Gate shots still owed: speed plus carve.
Sources reread this round: SNOWFLOW_NOTES.md, PROGRESS.md,
docs/company/r7-001-4b-scarf.md, r7-008-4b-scarf.md, r5-09-scarf.md,
original cloth.js at git HEAD line by line, current cloth.js,
character.js panel setup, build.js cloth mesh and face scarf loft,
controller.js speed and carve lines.

## Teach-back: original mechanism

Original Snow Flow ships four cloth panels. Robe 36 by 12 on M_ROBE,
mantle 28 by 7 on M_MANTLE, sleeve0 and sleeve1 at 10 by 8 on M_ROBE.
makePanels() returns those four in that order. The only scarf in the
original build is rigid: build.js lofts three rings on B_HEAD at y
1.560 to 1.638, radii near 0.09, slot M_TRIM (5). Step 4a already set
slot 5 to spice 0.420, 0.130, 0.025 in character.js, with params
sheen 0.25, anisotropy 0.60, transmission 0.12, weave depth 1.00.

Each ClothPanel is a closed tube, cols around by rows down. The ring
wraps: last column links back to column 0 in finalise() and in
_distance(). finalise() measures rest lengths restU, restV, restB from
the bind pose, so the authored shape is the rest shape. pos and prev
seed from bindPos. Pin rate units are 1/second. Infinity welds a row:
integrator and collision skip it, _anchors snaps it to target. Rates
10 to 60 track the body tight. Rates 1 to 5 read as cloth. Rates 0.2
to 0.5 give shape memory only.

Solver: ITERATIONS 6. update(dt, fig, ch) clamps h to min(dt, 1/30)
and splits into two substeps once h passes 1/55. Apparent wind equals
field wind (3.2 times S.windStrength, gusted by two sines) minus
character velocity in x and z. Vertical velocity stays out of wind.
_step() pushes each bindPos through its bone skinning matrix for the
kinematic target, then Verlet integrates: implicit velocity pos minus
prev, damped by 0.90 to the power 60h, gravity 9.81, quadratic drag
0.085 times wind speed times wind vector, turbulence hashed per
particle. Six Gauss-Seidel rounds of _anchors then _distance follow.
Ring and down links run at stiffness 1. Bending links two rows apart
run at stiffness 0.22 on the last 3 rounds. solveLink gives welded
particles infinite mass. Collision runs once after: capsule push-out
per collide mask, then ground clamp for groundRows panels. Robe alone
uses groundRows, value 2.

Drag maths for the gate: SURF_MAX is 19.5 m/s in controller.js. Full
surf apparent wind near 19.5 gives drag accel 0.085 times 19.5
squared, near 32 m/s squared, near 3.3 times gravity. Streaming comes
free from the stock solver. Walk 2.5 and run 5.4 give drag near 0.5
and 2.5 m/s squared, so the tail drapes at rest and lifts on a run.

Panel plumbing in character.js: transform texture 48 by 64, rows 0 to
3 hold bone matrices, CLOTH_ROW0 is 4, _panelParams holds 6 vec4
slots. Constructor assigns nodeRow in makePanels() order and throws a
named error past 48 cols or past row 64. Original stack ends at row
39 with 4 of 6 slots used. buildClothMesh in build.js emits position
as (u, v, panelIndex), weave UV, aux as (matId, AO). The cloth,
clothDepth and clothPrepass vertex shaders share sampleCloth in
lib/charSkin.wgsl: Catmull-Rom over the node grid, u wraps, v clamps,
normal from normalize(cross(pv, pu)). Beauty, shadow and prepass place
the same surface by construction. clothMat already warms up through
whenReady. A fifth panel rides all of that unchanged.

Two structural facts shape the tail. U wraps in solver and shader, so
an open ribbon would sew its long edges together. The tail must be a
flattened closed tube, wide across, thin through, rows along the
tail. Bending links run down the panel only. Ring cross-section and
twist around the tail axis rely on ring link lengths plus anchor
shape memory. Collapse and twist at speed is the core gate risk.

## What 4b already changed, verified against r7 proposal

One file: src/character/cloth.js. Three hunks, matching r7-001 values
exactly, checked by git diff this round.

1. Import line gains M_TRIM from build.js.
2. makeScarf() added after makeSleeve(), appended last in
   makePanels(), so panel indices 0 to 3 keep their meaning.
   Spec: name scarf, cols 12, rows 14, matId M_TRIM, renderCols 24,
   renderRows 42, weaveU 0.46, weaveV 1.05, aoTop 0.70, aoBottom
   0.55, collide C_TORSO, groundRows 0.
   RATE: Infinity, 40, 14, 6, 3, 1.8, 1.3, 1.0, 0.85, 0.75, 0.65,
   0.6, 0.55, 0.5.
   Centreline rows run y 1.520 down to 0.580, z -0.100 back to
   -0.300, half width 0.085 up to 0.102 then tapering to 0.040, half
   thickness 0.022 to 0.025 then tapering to 0.010. Lateral rest wave
   cx equals 0.014 sin(v times 7.0). Bones B_NECK rows 0 to 1,
   B_CHEST below.
3. NaN guard first line of ClothSolver.update(): if (!(dt > 0))
   return;

Budget after 4b: 5 of 6 panel slots, scarf nodeRow 39, stack ends at
row 53 of 64, widest panel stays robe at 36 of 48 cols. Render adds
24 by 42 grid, 2,016 triangles. Solver adds 168 particles. Zero new
materials, zero new uniforms, zero WGSL edits.

## Exact smallest next diff

Next diff is zero lines. Gate first, tune second. The values above
are unproven at speed, and any pre-gate tweak would burn the one
clean read the speed and carve shots give us.

Conditional retry, only on a named gate failure, one literal family
per retry, same file src/character/cloth.js, own commit, own shots:

- Failure A, cord narrowing or locked twist at speed: raise the tail
  half of RATE only. Change 0.85, 0.75, 0.65, 0.6, 0.55, 0.5 to 1.10,
  1.00, 0.90, 0.85, 0.80, 0.75. Tip rate 0.75 still loses to surf
  drag near 32 m/s squared, so streaming survives the stronger hold.
- Failure B, twist persists after Failure A retry: raise half
  thickness in ROWS. Change ht values 0.022, 0.024, 0.025, 0.025,
  0.024, 0.024, 0.023, 0.022, 0.021, 0.020, 0.018, 0.016, 0.014,
  0.010 to 0.028, 0.030, 0.031, 0.031, 0.030, 0.030, 0.029, 0.028,
  0.027, 0.026, 0.024, 0.022, 0.019, 0.014. Aspect moves from near
  4 to 1 toward near 3.3 to 1.
- Failure C, tail clips mantle or robe at rest: shift centreline z
  back by 0.02 on rows 2 to 13 only, z -0.235 to -0.255 at row 2
  through z -0.280 to -0.300 at row 13. Row 0 and row 1 stay put so
  the neck wrap joint holds.
- Failure D, tail reads stiff and glued at speed: lower tail RATE
  half to 0.65, 0.58, 0.50, 0.46, 0.42, 0.38. Floor stays above robe
  hem 0.3, guarding the cross-section.

Held out of 4b, each a later step with its own gate: per-panel drag
or damping fields, diagonal shear links, ring bending links, shader
tip gradient, vertical apparent wind, removing the rigid face scarf
loft, tail-only colour on spare slot 7.

## NaN guards

In place and verified in current cloth.js:

- if (!(dt > 0)) return; opens ClothSolver.update(). dt 0, negative
  dt and NaN dt all return early. Cloth holds its last finite pose.
  This closes the poison path where NaN h makes damping NaN, anchor
  weight w NaN, positions NaN forever through Verlet pos minus prev.
- solveLink returns early under d 1e-7. Capsule push skips d under
  1e-6. Capsule length squared falls back to 1e-6.
- Controller guard at controller.js line 115 already stops dt 0
  poisoning lean, carve and camera roll. 4b adds zero second guard
  there.

Residual paths, named plainly:

- Velocity NaN from the controller would poison apparent wind for
  every panel. That failure breaks camera and figure first, and the
  controller guard owns it.
- A collapsed ring feeds normalize(cross(pv, pu)) a near-zero input
  in sampleCloth. Result: black or invisible ribbon, rest of frame
  intact. Prevention in 4b is thickness plus pin rates. Detection is
  the gate shots. A shader-side guard is a later step, CEO call.

## Gate screenshots needed

Player POV in Anthony Chrome on the live link, title click path
included, one session, this order:

1. Standing, back three-quarter, close: spice tail drapes from the
   neck wrap down the back, ribbon width reads, tip near hip height
   (y 0.58), clear of mantle hem, wrap and tail read as one garment.
   This shot is the baseline every speed shot compares against.
2. Downhill surf at speed, chase view, W held to near SURF_MAX 19.5:
   tail streams flat behind the rider, holds ribbon width to the
   tip, zero corkscrew, zero whip through body, robe and mantle
   stream as in the passed 4a/5/6 shots, wake track forms, camera
   follows. This is the headline 4b shot.
3. Hard carve left at speed, then hard carve right: tail swings
   across with the lean, settles after straightening, zero locked
   twist, zero clip through mantle or robe.
4. Stop after the surf run, standing back view: tail falls back to
   the shot 1 drape within a few seconds, shape recovered, tip clear
   of the robe. Shape recovery here proves the solve stayed finite
   and elastic through the carve.
5. Front view standing: at most a spice edge at one shoulder, zero
   cloth poking through chest or arms.

Pass bar: shots 2 and 3 show a wide flat ribbon at speed with clean
settle in shot 4. Any black frame, vanished panel, cord collapse,
locked twist, black ribbon or cloth through body fails the gate and
triggers exactly one conditional retry above, matched to the failure
letter. Build success alone proves nothing. Screenshot decides.

## Risks

- Collapse and twist at speed, top risk, mechanism above. Mitigations
  already in the literals: aspect near 4 to 1, tip rate 0.5, lateral
  rest wave, tail length near 1.0 m. Tuning order is Failure A then
  Failure B.
- Cloth on cloth clipping: zero panel-to-panel collision exists in
  the original solver. Clearance rests on centreline z -0.28 to
  -0.30 behind mantle hem z -0.214 and robe back, plus drag lifting
  the tail clear at speed. Shot 1 and shot 3 judge this.
- Slot 5 sharing: tail, face wrap and torso band share the 4a spice
  colour and transmission 0.12. Backlit tail may glow warm. Shot 2
  with sun ahead covers the blowout check; red channel detail must
  survive.
- Texture and slot headroom is proven by arithmetic: row 53 of 64,
  5 of 6 slots. Constructor throws loud at boot past either limit,
  behind the loading screen.
- warmUp: zero new materials. Panel joins clothMesh, clothMat,
  clothDepth and clothPrepass through existing whenReady gates.
  Panel count 5 stays inside the declared array of 6 in all three
  cloth shaders, compile behaviour unchanged.
- Reserved WGSL words: zero WGSL edits, zero new shader identifiers.
  New JS identifiers stay inside cloth.js scope: makeScarf, ROWS,
  RATE, cx, cy, cz, hw, ht.
- Settle on spawn: _settleCloth drops every panel onto its skinned
  target once, scarf included, so spawn shows the authored drape.
- Perf: 168 particles, near 500 links per iteration, 2,016 extra
  triangles across three passes. Small against the robe at 36 by 12.

## Revert point

Last green tree: Step 6 commit 5040c4a, gate passed Dec 20 19:19 to
19:22 HKT with 4a and 5. On any gate failure beyond one conditional
retry, revert src/character/cloth.js alone to that tree state. One
file, three hunks undone: M_TRIM import, makeScarf plus makePanels
append, dt guard line. Character, build, shaders and palette stay
untouched either way, so the revert cannot disturb the passed 4a
stillsuit, Step 5 wake or Step 6 abilities. Worm slices 7a, 7b, 7c
start only after the 4b gate verdict lands.

## Top recommendation

Take shots 1 to 5 in one session now, judge shot 2 ribbon width and
shot 4 shape recovery first, and change zero literals before that
verdict exists.
