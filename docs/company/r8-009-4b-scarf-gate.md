# R8 009 Step 4b Scarf Gate

Employee 9, topic 4b-scarf-gate. Sources read this round:
SNOWFLOW_NOTES.md, PROGRESS.md, docs/company/r7-009-4b-scarf.md, and the
live src/character/cloth.js, character.js, build.js line by line. The
prepared 4b diff in cloth.js is the subject. Steps 4a, 5, 6 passed the
screenshot gate Dec 20 19:19 to 19:22 HKT, so 4b gate shots come next.

## Teach-back: original cloth mechanism

Each panel is a closed tube of Verlet particles, cols around by rows
down. Column cols minus 1 links back to column 0 in _distance, and
sampleCloth in lib/charSkin.wgsl wraps u the same way. A scarf panel
therefore needs a flattened closed tube shape, wide across and thin
through. An open ribbon would sew its long edges together.

finalise() measures restU around the ring, restV down the panel, and
restB two rows apart for bending, all from the bind pose. The authored
shape is the rest shape, so pleats and drape survive the solve.

Each particle carries one bone and a pinRate in units of 1 per second.
Its target each frame is the bind position pushed through that bone
skinning matrix. Infinity welds the particle: integrator and collision
skip it, _anchors snaps it to target, solveLink gives it infinite
mass. Rates 10 to 60 follow the body closely, 1 to 5 read as cloth,
0.2 to 0.5 give shape memory only. Anchor weight w equals
(1 minus exp(-rate h)) divided by ITERATIONS 6, so the table rate
lands once per frame at any frame rate.

ClothSolver.update caps h at 1/30 and splits into two substeps past
1/55. Apparent wind equals gusted field wind, 3.2 times S.windStrength,
minus character velocity in x and z. Integration is Verlet with
damping 0.90 to the power h times 60, gravity 9.81, and quadratic
drag 0.085 times wind speed times wind vector, plus per-particle
turbulence hashed off particle index. At 20 m/s apparent wind, drag
acceleration sits near 34 m/s squared, roughly 3.5 times gravity.
That term streams the robe flat at surf speed and streams the scarf
with zero special case.

Constraints run 6 Gauss-Seidel iterations: _anchors, then _distance.
Ring and down links solve at stiffness 1. Bending links solve at 0.22
on the last 3 iterations. Collision runs once after: capsule push out
per collide mask, then ground clamp for groundRows panels. Capsules:
torso radius 0.175 from B_ROOT to B_NECK, thigh 0.125, shin 0.098,
upper arm 0.078, forearm 0.068. Zero head capsule exists, so wrap
rows rely on weld plus anchor rates.

Rendering stays decoupled. buildClothMesh emits position as
(u, v, panelIndex), weave UV scaled by weaveU and weaveV in metres,
aux as (matId, baked AO). sampleCloth rebuilds the surface with
bicubic Catmull-Rom and takes the normal from normalize(cross(pv, pu))
with zero fallback guard. A collapsed ring yields a zero or NaN
normal on that panel. character.js packs panels into one transform
texture, TEX_W 48, TEX_H 64, cloth rows starting at CLOTH_ROW0 4, and
panelParams holds 6 vec4 slots in JS and in all three cloth vertex
shaders. Width and row overflow throw named errors at boot.

## Audit of the prepared 4b panel

The prepared diff touches one file, src/character/cloth.js: M_TRIM
import, makeScarf(), makePanels() appends it last, one dt guard line.
Values: cols 12, rows 14, renderCols 24, renderRows 42, matId M_TRIM
slot 5, weaveU 0.46, weaveV 1.05, aoTop 0.70, aoBottom 0.55, collide
C_TORSO, groundRows 0. Pin rates decay Infinity, 40, 14, 6, 3, 1.8,
1.3, 1.0, 0.85, 0.75, 0.65, 0.6, 0.55, 0.5. Rows 0 and 1 ride
B_NECK, tail rows ride B_CHEST. Centreline runs from y 1.520, z minus
0.100 at the wrap to y 0.580, z minus 0.280 at the tip. Half width
tapers 0.102 to 0.040. Half thickness tapers 0.025 to 0.010, applied
on y, so every ring particle shares one z per row. The tube cross
section is a flat diamond with zero z thickness. backFaceCulling is
false on cloth, depth, and prepass materials in character.js, so the
flat sheet renders from both sides.

Budget check passes. Panel rows total 12 plus 7 plus 8 plus 8 plus 14
equals 49. Texture rows used: 4 plus 49 equals 53 of 64. Panel index
4 sits inside the 6 panelParams slots. character.js, build.js, and
every shader stay untouched. Slot 5 palette already holds spice
0.420, 0.130, 0.025, 0.72 from Step 4a, and slot 5 transmission is
0.12, so the panel inherits colour with zero palette work.

Clearance check passes with thin margins. Row 0 welds inside the
torso capsule and collision skips welded particles. Row 1 centre
particles sit at z minus 0.185, distance 0.185 from the torso axis,
clearing radius 0.175 by 0.010. Row 2 at z minus 0.235 clears by
0.060, and every later row sits further back. Tip at z minus 0.280,
y 0.580 clears the robe back surface near z minus 0.224 at that
height by roughly 0.056, and clears the mantle hem near z minus
0.226 by roughly 0.074 at mantle height. The tail should read clear
of the robe silhouette at rest. Gate shots confirm or refute this.

Deviations from the r7-009 proposal, all acceptable for a first gate:
14 rows instead of 16, shorter tail ending at calf height y 0.580
instead of y 0.310, tip rate 0.5 instead of 0.35, thickness on y
instead of z. Shorter tail plus stronger tip rate lowers twist and
sag risk. The cost is a smaller streaming read at speed. Judge that
trade in the speed shot before any length change.

## Exact smallest next diff

Ship the prepared panel as is, with one guard line hardened first.
File: src/character/cloth.js, first line of ClothSolver.update.

Current prepared line:

```js
        if (!(dt > 0)) return;
```

Proposed line:

```js
        if (!Number.isFinite(dt) || dt <= 0) return;
```

Reason: the current line catches dt 0 and dt NaN, since NaN > 0 is
false. dt Infinity passes it. h then caps at 1/30 and stays safe,
while this._t += dt turns _t into Infinity, gust sin terms turn NaN,
wind turns NaN, and pos plus prev stay poisoned for the session.
The proposed line freezes cloth for that frame instead. Behaviour at
every healthy dt stays identical. Zero other code change before the
gate. Tuning levers wait for gate evidence: tip rate 0.5 to 0.65 if
twist shows, centreline z push of 0.03 on rows 8 to 13 if the tip
hides in the robe, tail length rows added only after a clean gate.

## NaN guards

- dt guard above covers dt 0, negative, NaN, and Infinity at the one
  entry point. Cloth freezes one frame and recovers next frame.
- Existing inner guards stay: solveLink returns under d 1e-7, capsule
  push skips d under 1e-6, capsule length falls back to 1e-6.
- makeScarf maths divides only by rows minus 1 with rows fixed at 14,
  and by cols fixed at 12. Bind pose holds zero NaN path. Rest
  lengths come from finite bind positions, smallest ring link near
  0.02 at the tip, well above the 1e-7 solveLink floor.
- NaN character velocity would still poison apparent wind through
  ch.velocity. That input belongs to the controller dt guard, already
  landed. Judge 4b only in a run with finite lean and roll, per
  SNOWFLOW_NOTES.md root cause 1.
- Collapsed ring risk stays open in sampleCloth, zero normal fallback.
  The flat diamond ring plus tip rate 0.5 shape memory defend it.
  A black or vanished panel in gate shots points here first.

## Gate screenshots needed

Player POV in Anthony Chrome on the live link, title click path
included. Build success alone proves zero. HUD alone proves zero.

1. Speed shot, downhill run at full pace with track visible: tail
   streams behind the rider, width held across the full length, zero
   rope twist, zero tip whip past the knees, robe and mantle
   streaming as in the Step 4a gate shot.
2. Carve shot, sharp turn at speed: tail swings wide, clip through
   mantle stays brief and shallow, panel stays present through the
   turn, zero jitter at the wrap.
3. Rest shot, chase POV, sun side on: spice tail drapes behind the
   mantle, tip visible clear of the robe silhouette, flat ribbon read.
4. Rest three-quarter turn, 5 second idle hold: wrap rows sit under
   the face scarf, zero gap flashing, zero jitter.
5. Backlit frame toward the sun: slot 5 spice glows mildly through
   transmission 0.12, edges hold detail, zero white blowout, zero
   black panel.
6. Side by side against the Step 4a gate shot: terrain, sky, suit
   colours unchanged, change confined to the added tail.
7. Sixty second mixed run: zero black frames, zero panel vanishing,
   zero cloth explosion, frame rate feel matches Step 4a.

Any black frame, NaN freeze, vanished panel, or rope twist at speed
fails the gate. Revert first, diagnose after.

## Risks

- Twist at speed: ring, down, and bending links exist, diagonal shear
  links stay absent, and the ring has zero z thickness. Quadratic
  drag plus turbulence can rotate ring against ring into rope twist.
  Defences in the diff: tip rate 0.5, bending 0.22, short tail.
  First lever on failure: distal rates one step up. Second lever:
  half thickness 0.025 to 0.030 on mid rows.
- Wrap jitter: row 1 clears the torso capsule by 0.010 only. Anchor
  rate 40 plus collision push could fight during hard carve poses
  when the chest bone swings. Carve shot decides. Lever: row 1 z
  minus 0.185 to minus 0.205, one table value.
- Rest sag into robe: distal rates 0.5 to 0.85 give shape memory
  only, gravity pulls the tip toward the robe. Authored clearance is
  roughly 0.056. Rest shot decides. Lever: centreline z push above.
- Cloth on cloth clip: zero panel collides with another panel,
  matching every original garment. Sharp turns can swing the tail
  through the mantle. Arm capsules stay out of the mask on purpose,
  since adding them trades mantle clip for carve shove.
- Small read: a 0.94 m tail at y 0.580 tip may read as a back flap
  rather than a streaming scarf. Speed shot decides. Length grows in
  a later numeric diff only after this gate passes.
- Reserved WGSL words: this diff edits zero WGSL files and adds zero
  shader identifiers. New JS names: makeScarf, RATE, ROWS, hw, ht, cx.
- warmUp: existing cloth material and pipelines already sit behind
  whenReady gates. The scarf rides clothMesh and clothMat, so
  coverage stays complete with zero new entries and zero stock
  materials.
- Cost: 168 extra particles, render grid 25 by 43 equals 1,075 verts
  and 2,016 triangles across beauty, shadow, and prepass passes.
  Solver load grows from a tiny base. Frame rate feel in the gate
  run covers this.

## Revert point

Revert the Step 4b commit alone. cloth.js returns to the four panel
original, makePanels returns robe, mantle, sleeve 0, sleeve 1, and
the figure returns to the exact Step 4a gate state with rigid face
scarf and slot 5 spice. One file restore covers the whole step since
character.js, build.js, and every shader stay untouched.
