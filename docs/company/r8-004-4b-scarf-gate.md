# r8-004 Step 4b scarf gate

Scope: review plus exact smallest next diff. Zero source files edited.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-001 and r7-004 scarf notes,
current src/character/cloth.js in full, character.js panel setup and
warmUp, build.js trim slot and rigid face scarf, lib/charSkin.wgsl
sampleCloth, controller.js speed constants.
State: Steps 4a, 5, 6 passed the screenshot gate Dec 20 19:19 to
19:22 HKT. Step 4b panel sits in cloth.js, pushing now, gate pending
speed plus carve shots.

## Teach-back: original mechanism

Each ClothPanel is a closed tube, cols around by rows down. The ring
wraps: last column links back to column 0 in finalise() rest lengths
and in _distance(). Every original panel puts its ring in the XZ
plane and steps rows down Y. Robe: x from rx sin a, z from rz cos a,
y per row. Mantle and sleeves follow the same shape. The vertex
shader sampleCloth rebuilds the surface with Catmull-Rom over the
node grid, u wrapping around the tube, v clamping at the edges, and
normal from normalize(cross(pv, pu)). Beauty, shadow depth, and
prepass share that one reconstruction, so all three place the same
surface.

Each particle carries a bind position, one bone, and a pinRate in
1/second. Infinity welds a row. Rates 10 to 60 follow the body with
small give. Rates 1 to 5 read as cloth. Rates 0.2 to 0.5 give shape
memory only. The anchor pull w = (1 - exp(-rate h)) / 6 delivers
the table rate once per step across 6 constraint iterations.

Solver order in ClothSolver.update: h = min(dt, 1/30), two substeps
once h passes 1/55. Apparent wind equals gusted field wind minus
character velocity in x and z. Integration is Verlet, damp
0.90^(60h), gravity 9.81, quadratic drag 0.085 times wind speed
times the wind vector, plus per-particle turbulence hashed off the
particle index. Constraints run _anchors then _distance: ring and
down links at stiffness 1, bending links two rows apart at 0.22 on
the last 3 iterations. Collision runs once after: capsule push-out
per collide mask, then ground clamp for groundRows panels.

Speeds from controller.js: walk 2.5, run 5.4, SURF_MAX 19.5 m/s.
Drag acceleration at full surf: 0.085 x 19.5 x 19.5 = 32.3 m/s
squared, about 3.3 times gravity. Streaming at speed comes free
from the existing solver. Walk drag stays near 0.5, run near 2.5,
so the tail drapes at rest and lifts through a run.

Panel budget in character.js: transform texture 48 by 64, cloth
rows start at row 4, panelParams holds 6 vec4 slots, construction
throws a named error past 48 cols or row 64. Robe, mantle, and two
sleeves spend rows 4 to 38. The scarf at 14 rows lands at nodeRow
39 and ends at row 53 of 64, panel slot 5 of 6. buildClothMesh
loops panels.length, so the fifth panel joins the render mesh with
zero mesh code change. clothMat, cloth depth, and cloth prepass
already pass whenReady in warmUp. Zero new materials, zero new
uniforms, zero WGSL edits in Step 4b as prepared.

Material: scarf uses M_TRIM, slot 5. Step 4a set slot 5 to spice
0.420, 0.130, 0.025. The rigid face scarf in build.js lofts three
rings on B_HEAD at y 1.560 to 1.638 on the same slot, so wrap and
tail read as one garment with zero palette work. The rigid loft
stays. It sells the face wrap, the panel sells the tail.

Prepared panel values in current cloth.js: 12 cols, 14 rows, render
24 by 42, weaveU 0.46, weaveV 1.05, aoTop 0.70, aoBottom 0.55,
collide C_TORSO, groundRows 0. RATE runs Infinity, 40, 14, 6, 3,
1.8, 1.3, 1.0, 0.85, 0.75, 0.65, 0.6, 0.55, 0.5. Centreline rows
run y 1.520 down to 0.580, z -0.100 back to -0.280, half width
0.085 up to 0.102 then tapering to 0.040, half thickness 0.022 up
to 0.025 then tapering to 0.010. Rows 0 to 1 ride B_NECK, rows
below ride B_CHEST. A lateral rest wave cx = 0.014 sin(7v) breaks
twist symmetry. Tail length near 1.0 m, tip near hip height.

## Defect found by reread: thickness axis

Current makeScarf bind loop, cloth.js:

```js
p.bindPos[o] = cx + Math.sin(a) * hw;
p.bindPos[o + 1] = cy + Math.cos(a) * ht;
p.bindPos[o + 2] = cz;
```

Half thickness ht lands on Y. Every original panel puts ring depth
on Z. Consequences, each from the geometry alone:

1. Every particle in a row shares one z value, cz. The panel is a
   near-planar sheet in XY with zero true thickness. Side view at
   speed shows a line, and the 4-to-1 ribbon cross-section the r7
   notes designed never exists.
2. Top and bottom halves of each ring trace the same sheet offset
   in Y by 2ht, near 0.05 m, against row spacing near 0.08 m. The
   two sheets interleave. Double-sided cloth material draws both.
   Z-fighting and doubled shading are live risks on the tail face.
3. At the side edges, a near pi/2 and 3pi/2, pu points along Y and
   pv also points along Y. cross(pv, pu) shrinks toward zero there,
   so normalize in sampleCloth can return a NaN normal at the tail
   edges. Failure read: black or vanished edge strips, rest of
   frame intact.

r7-004 had the ring in XZ with thickness on Z. The prepared code
followed r7-001 values and kept the Y placement from that note.
Gate shots taken before this fix would judge the wrong geometry
and could mislabel the edge failure as twist.

## Exact smallest next diff

One file: src/character/cloth.js. Two lines inside makeScarf.
Every literal stays. Apply before the speed and carve gate shots,
as part of the 4b commit or as one follow-up commit with its own
gate, CEO call.

```js
p.bindPos[o] = cx + Math.sin(a) * hw;
p.bindPos[o + 1] = cy;
p.bindPos[o + 2] = cz + Math.cos(a) * ht;
```

Check after the swap: a = 0 gives front centre, z = cz + ht, pu
along +x, pv down Y, cross(pv, pu) along +z, outward. a = pi
gives back centre, normal along -z, outward. Side edge a = pi/2
gives x = cx + hw, pu along -z scaled by ht, cross gives +x,
outward. Normals stay well defined around the whole ring while
the ring holds its shape. Front face sits at z -0.078 on row 0,
tucked under the rigid wrap. Row 1 back face sits at z -0.209,
clear of the torso capsule radius 0.175. Width, taper, rates,
bones, weave, AO, and budget all hold their prepared values.

Held for later steps, each with its own gate: shader normal guard,
per-panel drag fields, diagonal shear links, ring bending links,
tip colour gradient, rigid wrap removal, tail-only colour slot.

## NaN guards

Present in current cloth.js and load-bearing:

- ClothSolver.update opens with `if (!(dt > 0)) return;`. dt 0,
  negative dt, and NaN dt all return early. Cloth holds its last
  finite pose. This closes the dt path for every panel at once
  and matches the SNOWFLOW_NOTES dt rule.
- solveLink returns when link length d falls under 1e-7.
- Capsule push-out skips particles with d under 1e-6, and capsule
  length squared falls back to 1e-6.
- Welded rows skip the integrator and the collision pass, and
  _anchors snaps them to target, so the scarf root can never
  drift or blow up.
- _settleCloth in character.js drops every panel onto its skinned
  target once, scarf included, with prev set equal to pos. Spawn
  shows the authored drape with zero flapping from bind space.
- Construction guards throw named errors past 48 cols or row 64.
  Scarf lands at row 53, verified by arithmetic above.

Remaining exposure, owned elsewhere or later:

- Character velocity NaN would poison apparent wind for all five
  panels. Camera and figure break first from the same cause. The
  controller dt guard from commit 4ebf2bc owns that path. Step 4b
  adds no second guard.
- Skin matrix NaN would poison kinematic targets. Same upstream
  owner.
- A fully collapsed ring still gives normalize a near-zero input
  in sampleCloth, in charSkin.wgsl, for nrm and tanU. Damage
  stays on the scarf panel alone. Prevention in 4b: true Z
  thickness after the axis fix, aspect near 4 to 1, tip rate 0.5.
  A shader-side length guard belongs to a later shader step with
  its own reserved-word audit. Zero WGSL edits in 4b keeps the
  reserved-word risk at zero by construction.

## Gate screenshots needed

Player view in Anthony Chrome, title click path included, live
link, after the axis fix lands. Speed plus carve shots are the
deciding pair. Standing shots guard the drape.

1. Standing, back three-quarter, close: spice tail drapes from
   the neck wrap down the back, width reads as ribbon, tip near
   hip height, clear of the mantle hem, wrap and tail read as one
   garment.
2. Standing, side view, close: tail shows real thickness front to
   back, edge strips shaded clean, zero black edge, zero doubled
   sheet lines on the tail face. This shot proves the axis fix.
3. Standing, front view: tail hidden behind the body with at most
   a spice edge at one shoulder, zero cloth through chest or arms.
4. Downhill surf at speed, chase view, 60 second run: tail
   streams flat behind the rider, holds ribbon width to the tip,
   zero corkscrew twist, zero cord narrowing, zero whip through
   the body, robe and mantle stream as in the passed 4a/5/6 gate,
   track forms, camera follows.
5. Hard carve left, then hard carve right, at speed: tail swings
   across with lag, settles behind the new heading, zero locked
   twist after straightening, zero stretch spikes, zero freeze.
6. Stop after the surf run: tail falls back to the authored drape
   within a few seconds, shape recovered, tip clear of the robe.
7. Backlit view: warm edge glow on the tail, red channel holds
   detail, zero white blowout, zero black ribbon.

Any black frame, vanished panel, black edge strips, cord
collapse, locked twist, or cloth explosion fails the gate. Revert
first, diagnose after.

## Risks

- Twist and collapse at speed, top risk after the axis fix. Ring
  cross-section has distance links only. Twist around the tail
  axis has anchor shape memory only. Turbulence at 0.25 of drag,
  hashed per particle, works the tip at surf speed. Mitigations
  in the literals: aspect near 4 to 1, tip rate 0.5 at the top of
  the shape memory band, lateral rest wave, 1.0 m free length.
  Tuning order on a failed gate: raise tip rates first, 0.5
  toward 0.8, then half thickness 0.025 toward 0.030, then
  shorten rows. One literal family per retry, screenshot each
  time.
- Mantle and robe clipping. Cloth on cloth collision stays out of
  scope, matching every original panel. Centreline z -0.28 to
  -0.30 sits behind the mantle hem with margin near 0.05 m at
  rest, and drag lifts the tail clear at speed. Carve shot 5 is
  the check.
- Capsule fight at row 1. Rate 40 anchor pulls toward z -0.185
  centreline while the torso capsule radius 0.175 pushes out.
  Margin is thin. Watch for jitter at the tail root in shot 1.
  First lever on jitter: move row 1 centreline z from -0.185 to
  -0.200, one literal.
- Slot 5 sharing. Tail, face wrap, and torso band share the 4a
  spice colour. Gate judges the set together. A tail-only colour
  needs a spare slot and its own step.
- Cost. Solver adds 168 particles and near 500 links per
  iteration. Render adds a 24 by 42 grid, near 2,000 triangles,
  16 texture taps per vertex in each of three passes. Small
  against the robe. Sixty second run in shot 4 covers frame feel.

## Revert point

Last green base: Step 6 commit 5040c4a with Steps 4a, 5, 6 gate
passed Dec 20 19:19 to 19:22 HKT. Revert 4b by reverting its own
commit, or by restoring src/character/cloth.js from the Step 6
commit. One file restore returns the exact four-panel figure,
since character.js, build.js, and every shader stay untouched by
Step 4b. The axis fix lives in the same file and reverts with it.
