# R7 009 Step 4b Scarf Streaming Panel, Cross-Check Against R6 Notes

Role: cross-checker. Scope: review plus exact proposed diff. Zero source
files edited. Sources: SNOWFLOW_NOTES.md, PROGRESS.md, original
snowflow-reference/src/character/cloth.js, character.js panel setup,
build.js cloth mesh and scarf rings, r5-09-scarf.md, and r6 notes
r6-a-02, r6-b-02, r6-c-02, r6-d-02, r6-g-02, r6-orig-02.
Gate state per PROGRESS.md: Step 2b plus Step 3 passed in Anthony Chrome.
Step 4a stillsuit palette is pushing now. Step 4b waits for the 4a gate,
then lands as its own commit with its own screenshot gate. Every r6
Step 4 note agrees on that sequencing, and this cross-check confirms it.

## Cross-check verdict

R6 consensus holds up against the original code:

- The face scarf today is rigid geometry: build.js lines 308 to 313 loft
  three rings at y 1.560, 1.600, 1.638 on B_HEAD, slot M_TRIM 5. Slot 5
  also paints the torso band at build.js line 271. Step 4a already set
  slot 5 to 0.420, 0.130, 0.025, 0.72 in the clean tree, so a simulated
  panel on M_TRIM inherits the spice colour with zero palette work.
- makePanels() in cloth.js returns robe, mantle, sleeve 0, sleeve 1.
  Clean tree cloth.js still matches the reference byte for byte, verified
  by diff this round. The 4b diff starts from pristine solver code.
- Budget maths from r5-09 and r6-orig-02 re-verified against
  character.js: TEX_W 48, TEX_H 64, CLOTH_ROW0 4. Current panels use
  12 plus 7 plus 8 plus 8 equals 35 rows. A 16 row scarf lands at
  4 plus 35 plus 16 equals 55 of 64 texture rows, 5 panels of 6
  panelParams slots. panelParams is declared array of 6 vec4 in all
  three cloth vertex shaders (cloth, clothDepth, clothPrepass), and
  character.js preallocates Float32Array(6 * 4), so slot index 4 needs
  zero shader edit and zero uniform edit. Width and row overflow throw
  named errors at character.js lines 121 and 128, so a budget mistake
  fails loud at boot.
- buildClothMesh loops over panels generically and bakes panelIndex
  into position.z. Appending the scarf last keeps indices 0 to 3 stable
  across mesh, panelParams, and texture stack. _settleCloth and
  _uploadTransforms also loop generically. character.js needs zero edits.

One r6 gap found. r5-09 and r6-orig-02 specify collide C_TORSO only with
a bind drape starting at the neck. The torso capsule in cloth.js runs
B_ROOT to B_NECK with radius 0.175. A neck-hugging centreline near
z minus 0.10 sits deep inside that capsule, so the collision pass would
shove every free row out to radius 0.175 each frame while the anchor
pull drags it back. That fight reads as jitter at the wrap. The diff
below resolves it in the bind pose: row 0 welded inside the capsule
(collision skips welded particles), row 1 centreline at z minus 0.200,
front ring particles near z minus 0.185, outside the 0.175 capsule.
Every later row sits further back. Zero solver change needed.

## Teach-back: original cloth solver

Each ClothPanel is a closed tube, cols around by rows down. Column
cols minus 1 links back to column 0 in _distance, and sampleCloth in
lib/charSkin.wgsl wraps u the same way. An open ribbon would sew its
long edges together across the wrap, so the scarf must be authored as a
flattened closed tube: wide across, thin through.

finalise() measures restU around the ring, restV down the panel, and
restB two rows apart for bending, all from the bind pose. The authored
shape is the rest shape. Pleats in the robe and mantle bind poses
survive the solve for exactly this reason.

Each particle carries one bone and a pinRate in units of 1 per second.
The kinematic target is the bind position pushed through that bone
skinning matrix. Infinity welds the particle: integrator and collision
skip it, _anchors snaps it onto target every iteration, and solveLink
gives it infinite mass. Rates 10 to 60 follow the body closely, 1 to 5
read as cloth, 0.2 to 0.5 give shape memory only. Anchor weight
w equals (1 minus exp(-rate h)) divided by ITERATIONS 6, so the table
rate lands once per frame at any frame rate.

ClothSolver.update caps h at 1/30 and splits into two substeps past
1/55. Apparent wind equals gusted field wind (3.2 times
S.windStrength) minus character velocity in x and z. Vertical velocity
feeds zero wind, so breach arcs give cloth zero extra lift or press in
this step. Integration is Verlet: implicit velocity pos minus prev,
damped by 0.90 to the power h times 60, acceleration gravity 9.81 plus
quadratic drag 0.085 times wind speed times wind vector, plus small
per-particle turbulence hashed off particle index. At 20 m/s apparent
wind, drag acceleration sits near 34 m/s squared, roughly 3.5 times
gravity. That term alone streams the robe flat at surf speed, and it
will stream the scarf with zero special case.

Constraints run 6 Gauss-Seidel iterations: _anchors then _distance.
Ring and down links solve at stiffness 1. Bending links solve at 0.22
on the last 3 iterations only. Collision runs once after: capsule push
out per collide mask, then ground clamp for groundRows panels. The
robe sets groundRows 2, every other panel sets 0. Capsules: torso
radius 0.175, thigh 0.125, shin 0.098, upper arm 0.078, forearm 0.068.
Zero head capsule exists, so the wrap rows rely on weld plus anchor
rates for placement. Allocation per frame is zero; all state is typed
arrays sized in the panel constructor. The scarf keeps that property.

Rendering stays decoupled. buildClothMesh emits position as
(u, v, panelIndex), weave UV scaled by weaveU and weaveV in metres,
aux as (matId, baked AO from aoTop to aoBottom). sampleCloth rebuilds
the surface with bicubic Catmull-Rom, 16 textureLoad taps per vertex,
normal from normalize(cross(pv, pu)) with zero fallback guard. A
collapsed ring yields a zero or NaN normal on that panel. That fact
drives the top risk below.

## Exact proposed diff

One file: src/character/cloth.js. Three edits. Solver constants frozen:
ITERATIONS 6, bending 0.22, drag 0.085, damping base 0.90, gravity
9.81, h cap 1/30, substep split past 1/55.

Edit 1, import line. Old:

```js
import { M_ROBE, M_MANTLE } from "./build.js";
```

New:

```js
import { M_ROBE, M_MANTLE, M_TRIM } from "./build.js";
```

B_NECK and B_CHEST are already imported from figure.js. C_TORSO is
already defined in cloth.js.

Edit 2, add makeScarf() after makeSleeve(), before makePanels().
Grid 12 cols by 16 rows, render grid 28 by 56, flattened tube
0.21 m across and 0.03 m through at the wrap, tapering to a soft point.
Centreline table holds [y, z] per row, draping back and down in a
shallow S, tip at y 0.310 and z minus 0.600 behind the calves. Row
spacing sits near 0.095 m, close to robe link spacing. Pin rates decay
from Infinity at the wrap into the 0.35 shape memory band at the tip,
mirroring the robe hem rate 0.3 and mantle hem rate 0.45. Rows 0 and 1
ride B_NECK, tail rows ride B_CHEST, so head turns leave the streaming
tail alone. collide C_TORSO only: arm capsules would shove the tail
during carve poses. groundRows 0: rider height over terrain varies and
a terrain clamp would fight the drape.

```js
function makeScarf() {
    const p = new ClothPanel({
        name: "scarf", cols: 12, rows: 16, matId: M_TRIM,
        renderCols: 28, renderRows: 56,
        weaveU: 0.42, weaveV: 1.45,
        aoTop: 0.80, aoBottom: 0.55,
        collide: C_TORSO, groundRows: 0,
    });

    const RATE = [Infinity, 40, 16, 7, 3.5, 2.0, 1.2, 0.85,
        0.65, 0.55, 0.48, 0.44, 0.40, 0.38, 0.36, 0.35];
    // Centreline [y, z] per row. Row 0 welds inside the face wrap.
    // Row 1 already clears the 0.175 torso capsule, so the collision
    // pass and the anchor pull never fight over the wrap rows.
    const LINE = [
        [1.545, -0.105], [1.495, -0.200], [1.430, -0.245],
        [1.355, -0.275], [1.270, -0.295], [1.180, -0.310],
        [1.085, -0.325], [0.990, -0.340], [0.895, -0.355],
        [0.800, -0.375], [0.705, -0.400], [0.615, -0.430],
        [0.530, -0.465], [0.450, -0.505], [0.375, -0.550],
        [0.310, -0.600],
    ];

    for (let j = 0; j < p.rows; j++) {
        const v = j / (p.rows - 1);
        const hw = 0.105 * (1 - 0.8 * v * v * v);
        const ht = 0.015 * (1 - 0.4 * v);
        for (let i = 0; i < p.cols; i++) {
            const a = (i / p.cols) * Math.PI * 2;
            const o = (j * p.cols + i) * 3;
            p.bindPos[o] = hw * Math.sin(a);
            p.bindPos[o + 1] = LINE[j][0];
            p.bindPos[o + 2] = LINE[j][1] + ht * Math.cos(a);
            p.bone[j * p.cols + i] = j < 2 ? B_NECK : B_CHEST;
            p.pinRate[j * p.cols + i] = RATE[j];
        }
    }
    p.finalise();
    return p;
}
```

Edit 3, makePanels() appends last. Old:

```js
    return [makeRobe(), makeMantle(), makeSleeve(0), makeSleeve(1)];
```

New:

```js
    return [makeRobe(), makeMantle(), makeSleeve(0), makeSleeve(1), makeScarf()];
```

Edit 4, one NaN guard line at the top of ClothSolver.update, before
the h computation. This is the only solver line in the diff:

```js
        if (!Number.isFinite(dt) || dt <= 0) return;
```

Reason: dt 0 currently gives h 0, damping 1, anchor weight 0, and the
integrator still advances pos by the full implicit velocity pos minus
prev, so cloth creeps during any dt 0 frame. dt NaN gives h NaN,
damping NaN, anchor weight NaN, and pos plus prev stay poisoned for
the session with zero recovery path inside the solver. The guard
freezes cloth for that frame instead. It touches zero behaviour at
any healthy dt. Existing inner guards stay as they are: solveLink
returns under d 1e-7, capsule push skips d under 1e-6, capsule length
falls back to 1e-6. The scarf maker adds zero division beyond
j divided by (rows minus 1) with rows fixed at 16, so bind pose maths
holds zero NaN path. NaN character velocity would still poison
apparent wind through ch.velocity; that input belongs to the
controller dt guard commit 4ebf2bc, already landed. Judge 4b only in
a run with finite lean and roll, per SNOWFLOW_NOTES.md root cause 1.

## Risks

- Top risk, collapse or twist at speed. The panel has ring, down, and
  bending links, with zero diagonal shear links. A flattened tube can
  rotate ring against ring under quadratic drag plus per-particle
  turbulence, reading as rope twist, and a fully collapsed ring gives
  a zero or NaN normal in sampleCloth, which has zero fallback guard.
  Defences already in the diff: tip rate 0.35 shape memory toward the
  flat bind pose, bending links at 0.22, thickness 0.03 m giving ring
  links a real rest perimeter near 0.42 m, taper keeping tip mass
  visual only. r5-09 reports the round 1 harness held this shape
  stable to 45 m/s apparent wind with arc length 1.71 to 1.79 m.
  Gate shots at full speed decide. First tuning lever if twist shows:
  raise distal rates one step (tip 0.35 to 0.50) as its own numeric
  diff. Second lever: ht 0.015 to 0.020. Solver constants stay frozen
  until both levers fail.
- Rest drape sag. Distal rates 0.35 to 0.48 give shape memory only, so
  gravity pulls the tip below the authored S toward the robe. The
  authored tip at z minus 0.600 keeps the sagging tail clear of the
  robe hem back edge near z minus 0.32 and the mantle hem near
  z minus 0.23. A tip hiding inside the robe silhouette at rest fails
  the gate read and gets a centreline z push, one table edit.
- Cloth on cloth clip. Zero panel collides with another panel, matching
  every pristine garment. Sharp turns can swing the tail through the
  mantle. Gate includes a turn frame. Arm capsules stay out of the
  mask on purpose; adding them trades mantle clip for carve shove.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common. This diff edits zero WGSL files and adds zero shader
  identifiers. New JS names: makeScarf, RATE, LINE, hw, ht. RATE
  already exists as a local name in makeRobe, makeMantle, makeSleeve.
  Later scarf shader work from r5x-b05 must scan identifiers against
  the ban list before build.
- warmUp: character.js warmUp lines 493 to 510 already gate body,
  cloth, fur, depth, and prepass materials through whenReady behind
  the loading screen. The scarf rides the existing clothMesh and
  clothMat, so pipeline coverage stays complete with zero new entries.
  A boot hang at the loading screen after 4b points elsewhere first,
  since pipeline shape stays identical.
- Stock materials: zero new materials. Body, cloth, and fur keep
  custom ShaderMaterial instances. Babylon StandardMaterial stays out
  of the character path, per black scene root cause 3.
- Cost: 192 extra particles, roughly 540 extra links per iteration,
  render grid 29 by 57 equals 1,653 verts and 3,136 triangles across
  beauty, shadow, and prepass passes. Solver load grows near a quarter
  from a tiny base. Frame rate feel in the gate run covers this.

## Screenshot gate criteria

Precondition: Step 4a gate passed, 4b in its own commit and push.
Shots from Anthony Chrome, player POV, title click path included.
Build success alone proves zero. HUD alone proves zero.

1. Rest, chase POV, sun side on: spice tail drapes behind the mantle,
   clear of the robe silhouette, tip visible behind the calves, flat
   ribbon read with width held across the full length.
2. Rest, three-quarter turn: wrap rows sit under the face scarf with
   zero gap flashing, zero jitter across a 5 second idle hold.
3. Downhill run at full speed with track visible: tail streams flat
   behind the rider, width held, zero rope twist, zero tip whip past
   the knees, robe and mantle streaming as in the Step 2b gate shot.
4. Sharp carve turn at speed: tail swings wide, clip through mantle
   stays brief and shallow, panel stays present through the turn.
5. Backlit frame looking toward the sun: slot 5 spice glows mildly
   through transmission 0.12, tail edges hold detail, zero white
   blowout, zero black panel.
6. Side by side against the Step 4a gate shot: terrain, sky, suit
   colours unchanged, change confined to the added tail.
7. Sixty second mixed run: zero black frames, zero panel vanishing,
   zero cloth explosion, frame rate feel matches Step 4a.

Any black frame, NaN freeze, vanished panel, or rope twist at speed
fails the gate. Revert first, diagnose after.

## Revert point

Revert the Step 4b commit alone. cloth.js returns to the pristine
reference copy, which the clean tree still matches today, and the
figure returns to the exact Step 4a state: four panels, rigid face
scarf, slot 5 spice. One file restore covers the whole step since
character.js, build.js, and every shader stay untouched.
