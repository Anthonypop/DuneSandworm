# R8-001 Step 4b scarf gate

Employee 1, round 8, topic 4b-scarf-gate. Note only. Zero source edits.
Sources read this round: SNOWFLOW_NOTES.md, PROGRESS.md, r7-001 and
r7-005 scarf notes, src/character/cloth.js in full, plus panel capacity
lines in character.js and build.js. The cloth.js diff in the tree matches
the r7-001 proposal value for value.

Status from CEO context: Steps 4a, 5 and 6 passed the screenshot gate
Dec 20 19:19 to 19:22 HKT. Step 4b scarf panel is pushing now. Gate
shots still owed: speed run and hard carve.

## Teach-back: original mechanism

Original Snow Flow cloth is Verlet particles on closed tubes. Each panel
is cols around by rows down. The ring wraps: finalise() links column
cols minus 1 back to column 0 for restU, and _distance() solves the same
wrap link each iteration. Rest lengths restU, restV and restB come from
the bind pose, so the authored shape is the rest shape.

Original panels: robe 36 by 12 on M_ROBE, mantle 28 by 7 on M_MANTLE,
two sleeves 10 by 8 on M_ROBE. The original scarf is rigid loft geometry
in build.js on slot M_TRIM (5). Step 4a already set slot 5 to spice
0.420, 0.130, 0.025 in character.js, so a tail panel on M_TRIM matches
the face wrap colour with zero palette work.

pinRate is a pull rate in 1/second toward the skinned bind target.
Infinity welds a row. Rates 10 to 60 track the body with slight give.
Rates 1 to 5 read as cloth. Rates 0.2 to 0.5 give shape memory only.
_anchors() applies w = (1 - exp(-rate * h)) / ITERATIONS, ITERATIONS
is 6, so frame rate changes keep the same pull feel.

Solver step: h = min(dt, 1/30), two substeps when h passes 1/55.
Apparent wind is field wind minus character velocity in x and z, with
gust sines. Drag is quadratic: 0.085 * wind speed * wind vector.
Gravity is 9.81. Damping is pow(0.90, h * 60). Turbulence hashes off
particle index at 0.25 of drag. Constraints run 6 Gauss-Seidel rounds
of anchors then distance links. Ring and down links use stiffness 1.
Bending links span two rows at stiffness 0.22 on the last 3 rounds.
Collision runs once after constraints: capsule push-out for capsules
the panel mask allows, then ground clamp for groundRows panels.

At surf speed near 19.5 m/s, drag accel is near 0.085 * 19.5 * 19.5,
about 32 m/s squared, over 3 times gravity. Streaming comes from the
solver as shipped. Walk and run speeds give far weaker drag, so the
tail drapes at rest and lifts with speed.

Capacity check from character.js: transform texture is 48 by 64, cloth
starts at row 4, _panelParams holds 6 vec4 slots, and all three cloth
vertex shaders declare panelParams as array of vec4f, 6. Original stack
ends at row 39. The scarf panel adds 14 rows at nodeRow 39, ending at
row 53 of 64, panel index 4 of 6. buildClothMesh, _settleCloth and
_uploadTransforms all walk panels generically. The panel rides the
existing clothMat, clothDepth and clothPrepass materials, each already
gated by whenReady in warmUp(). Zero new materials, zero new uniforms,
zero WGSL edits in 4b.

Why a flattened tube: u wraps in solver and shader alike, so an open
ribbon would sew its long edges together. The prepared panel is a wide
thin closed tube, 12 cols by 14 rows, half width 0.102 max, half
thickness 0.025 max, aspect near 4 to 1, centreline from y 1.520,
z -0.100 down to y 0.580, z -0.280 behind the back. Rows 0 to 1 ride
B_NECK, lower rows ride B_CHEST. RATE runs Infinity, 40, 14, 6, 3,
1.8, 1.3, 1.0, 0.85, 0.75, 0.65, 0.6, 0.55, 0.5. Collide mask is
C_TORSO, groundRows 0. Render grid 24 by 42 gives 2,016 triangles.
Solver adds 168 particles.

## Exact smallest next diff

Top recommendation: ship zero further cloth diff until the speed and
carve gate shots land. The panel values in the tree already match the
r7-001 proposal. Tuning before seeing the tail at speed would spend a
gate cycle on a guess.

If the gate passes: next cloth diff is none. Close 4b and move to worm
slice 7a beauty as its own commit with its own gate.

If the gate shows cord collapse or locked twist, apply exactly one
literal family in src/character/cloth.js, makeScarf RATE line only:

```js
const RATE = [Infinity, 40, 14, 6, 3, 1.8, 1.3, 1.0, 0.95, 0.85, 0.8, 0.75, 0.7, 0.65];
```

That lifts the last six rates from 0.85, 0.75, 0.65, 0.6, 0.55, 0.5 to
0.95, 0.85, 0.8, 0.75, 0.7, 0.65. Shape memory rises, drag at surf
speed still wins over a 0.65 per second pull, so streaming survives.
One commit, one fresh speed plus carve gate.

Only if the stronger rates still show a cord, second retry, ROWS half
thickness column only: raise ht values 0.022, 0.024, 0.025, 0.025,
0.024, 0.024, 0.023, 0.022, 0.021, 0.020, 0.018, 0.016, 0.014, 0.010
by 0.005 each, tip stays 0.010. Aspect moves from 4 to 1 toward 3.4
to 1. Separate commit, separate gate. Never stack both retries in one
push, since the gate then cannot name which change worked.

If the gate shows mantle or robe clipping at rest with a healthy
ribbon shape, smallest fix is centreline clearance: move cz values for
rows 6 to 13 from -0.296, -0.298, -0.300, -0.298, -0.295, -0.290,
-0.285, -0.280 to -0.316, -0.318, -0.320, -0.318, -0.315, -0.310,
-0.305, -0.300. That adds 0.02 m clearance behind the mantle hem.
Cloth on cloth collision stays out of scope for 4b.

## NaN guards

In the tree already, verified this round:

- ClothSolver.update() first line: if (!(dt > 0)) return; dt 0,
  negative dt and NaN dt all hold the last finite pose for every panel.
- solveLink returns when link length d is under 1e-7.
- Capsule push skips d under 1e-6, capsule length squared falls back
  to 1e-6 through the || guard.
- Welded rows skip the integrator through isFinite(pinRate) checks.
- h clamps to 1/30, so a long frame cannot inject a huge step.

Open paths, with owners:

- Character velocity NaN would poison apparent wind for all panels.
  The controller dt guard from the earlier NaN fix owns that path.
  Camera and figure would break first, giving a clear signal.
- Skin matrix NaN would poison targets for all panels at once. Same
  owner, same signal.
- A collapsed ring can feed a near-zero cross product into the shader
  normal in sampleCloth, giving a black or missing ribbon with the
  rest of the frame intact. Prevention in 4b is thickness plus pin
  rates. Detection is the gate shots. A shader-side normal guard is a
  later slice with its own gate.

No new guard diff before the gate. Adding one now would mix two
changes into one screenshot verdict.

## Gate screenshots needed

Player view in Anthony Chrome on the live link, title click path
included. Four shots close the gate:

1. Speed: downhill surf at full speed, chase view, tail streaming
   flat behind the rider. Pass signs: ribbon width holds to the tip,
   spice colour reads against sand, robe and mantle stream as in the
   4a gate, track forms, camera follows.
2. Carve left and carve right at speed, one shot each or one shot
   mid-recovery after both. Pass signs: tail swings across, settles
   straight after the carve, zero locked twist, zero whip through
   torso or mantle.
3. Stop after the run, back three-quarter view. Pass signs: tail
   falls back to the authored drape within a few seconds, tip near
   hip height, clear of mantle hem and robe, face wrap and tail read
   as one garment.
4. Standing front view. Pass signs: at most a spice edge at one
   shoulder, zero cloth through chest or arms, zero black ribbon.

Fail signs on any shot: black frame, missing tail, cord narrowing,
corkscrew twist, tail inside the mantle at rest, frozen cloth, robe
or mantle behaviour changed from the 4a gate. Any fail sign triggers
revert first, diagnosis after, per SNOWFLOW_NOTES.md safe diff rules.

## Risks

- Cord collapse and twist at speed stays the top risk. Ring links hold
  distance only, bending links run down the panel only, twist around
  the tail axis relies on shape memory. Turbulence at 0.25 of drag
  works the tip each frame.
- Mantle and robe clipping: collide mask covers the torso capsule
  only. Cloth on cloth collision does not exist in the original
  solver. Rest clearance carries the drape, drag lifts the tail clear
  at speed. The stop shot judges this.
- Capsule fight at the root: row 1 sits at z -0.185 against torso
  capsule radius 0.175, a margin of 0.01 m. Jitter at the neck in the
  standing shots would name this. Fix would be row 1 cz to -0.205,
  one literal, own gate.
- Shared slot 5: tail, face wrap and torso band share one spice
  colour. A tail-only colour needs spare slot 7 and a matId change,
  a separate CEO call after the gate.
- Perf: 168 extra particles, near 500 extra links per iteration,
  2,016 extra triangles across beauty, shadow and prepass. Small
  beside the robe. Frame feel in the speed shot is the check.
- Reserved WGSL words and stock materials: zero exposure in 4b, since
  the diff touches one JS file and adds zero shader identifiers and
  zero StandardMaterial use.

## Revert point

Last green base: Steps 4a, 5 and 6, gate passed Dec 20 19:19 to
19:22 HKT. Revert 4b alone by reverting its commit, or by restoring
src/character/cloth.js to the pre-4b four-panel version. One file
restore returns the exact gated figure, since 4b touches cloth.js
only. Keep 4a, 5 and 6 in place during any 4b revert.
