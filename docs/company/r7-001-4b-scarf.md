# R7-001 Step 4b Scarf Streaming Panel, Line-by-Line Reader

Scope: review plus exact proposed diff. Zero source files edited.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, original cloth.js, character.js,
build.js, figure.js, controller.js in snowflow-reference, r4-18-cloth.md,
r5-09-scarf.md, r6-a-02.md. Gate state: Step 2b plus Step 3 passed in
Anthony Chrome, Step 4a stillsuit palette pushing now. Step 4b waits for
the 4a gate, then lands as its own commit with its own screenshot gate.
Clean tree cloth.js and build.js still match the reference byte for byte,
verified by diff this round.

## Teach-back: original cloth solver

### Panel shape, cloth.js lines 47 to 325

Each ClothPanel is a closed tube of particles, cols around by rows down.
The ring wraps: column cols minus 1 links back to column 0 in finalise()
and in _distance(). The constructor allocates typed arrays only: bindPos,
pos, prev, target, bone, pinRate, plus restU, restV, restB. finalise()
measures rest lengths from the bind pose, so the authored shape is the
rest shape and pleats baked into bindPos survive the solve. pos and prev
seed from bindPos.

Four panels ship: robe 36 by 12 slot M_ROBE, mantle 28 by 7 slot M_MANTLE,
sleeve0 and sleeve1 at 10 by 8 slot M_ROBE. makePanels() returns them in
that order. The only scarf in the build is rigid: build.js lines 308 to
313 loft three rings on B_HEAD, y 1.560 to 1.638, radii near 0.09, slot
M_TRIM (5). Slot 5 also paints the torso band at build.js line 271. Step
4a already recoloured slot 5 to spice, 0.420, 0.130, 0.025, so a panel on
M_TRIM inherits the 4a colour with zero palette work.

Pin rate carries garment character, units 1/second. Infinity welds a row:
the integrator and collision pass skip it, _anchors snaps it to target.
10 to 60 follows the body with a frame or two of give. 1 to 5 reads as
cloth. 0.2 to 0.5 is shape memory only, stopping a free hem collapsing
into a rope. Robe rates run Infinity down to 0.3 at the hem. Mantle runs
Infinity down to 0.45. Sleeves stay tight along the arm and loosen past
the wrist, 5 then 1.2 at the cuff.

### Solver step, cloth.js lines 332 to 575

ITERATIONS is 6. Nine capsules carry mask bits: torso root to neck radius
0.175, thigh 0.125, shin 0.098, upper arm 0.078, forearm 0.068. A panel
tests only capsules its collide mask allows.

update(dt, fig, ch): h equals min(dt, 1/30), split into two substeps when
h exceeds 1/55. Apparent wind equals field wind (3.2 times
S.windStrength, gusted by two sines) minus character velocity in x and z.
Vertical velocity stays out of the wind. _step() then runs three phases
per panel. Kinematic targets push each bindPos through its bone skinning
matrix. Integration is Verlet: implicit velocity pos minus prev, damped
by 0.90 to the power 60h, acceleration from gravity 9.81 plus quadratic
drag 0.085 times wind speed times the wind vector, plus per-particle
turbulence hashed off the particle index. Constraints run 6 Gauss-Seidel
iterations of _anchors then _distance: ring and down links at stiffness
1, bending links two rows apart at stiffness 0.22 on the last 3
iterations only. solveLink gives welded particles infinite mass, so a hem
can never drag a waistband. Collision runs once after the iterations:
capsule push-out, then ground clamp for groundRows panels (robe only,
terrain height plus 0.012).

Drag numbers for the scarf case: SURF_MAX is 19.5 m/s in controller.js.
At full surf apparent wind near 19.5, drag acceleration equals 0.085
times 19.5 squared, about 32 m/s squared, roughly 3.3 times gravity.
Streaming comes free from the existing solver. Walk speed 2.5 and run
speed 5.4 give drag near 0.5 and 2.5 m/s squared, so the tail drapes at
rest and lifts through a run.

### Panel setup, character.js lines 31 to 128 and 493 to 511

Transform texture is 48 by 64, TEX_W by TEX_H. Rows 0 to 3 hold bone
matrices. CLOTH_ROW0 is 4. The constructor walks makePanels() order,
assigns each panel nodeRow, fills _panelParams (6 vec4 slots, rowBase,
cols, rows, 0), and throws a named error if a panel exceeds 48 cols or
the stack passes row 64. Current stack: robe rows 4 to 15, mantle 16 to
22, sleeve0 23 to 30, sleeve1 31 to 38. Total 39 of 64 rows, 4 of 6 panel
slots. Headroom: 25 texture rows, 2 panel slots.

buildClothMesh in build.js lines 706 to 756 emits position as (u, v,
panelIndex), weave UV scaled by weaveU and weaveV, aux as (matId, AO
lerped aoTop to aoBottom). Render grid size comes from renderCols and
renderRows per panel. The three cloth vertex shaders (cloth, clothDepth,
clothPrepass) declare panelParams as array of 6 vec4 and call the shared
sampleCloth in lib/charSkin.wgsl: bicubic Catmull-Rom over the node grid,
16 textureLoad taps, u wrapping around the tube, v clamping at the edges,
normal from normalize(cross(pv, pu)). Beauty, shadow and prepass place
the identical surface by construction. clothMat already exists, already
warms up through whenReady in warmUp(), and backFaceCulling is false with
the fragment stage flipping normals toward the viewer. A fifth panel
rides all of that unchanged.

Two structural facts shape the scarf design. First, u wraps in the shader
and in the solver, so an open ribbon would sew its long edges together.
The scarf must be a flattened closed tube, wide across and thin through,
rows running along the tail. Second, bending links run down the panel
only. Nothing stiffens the ring cross-section, and nothing resists twist
around the tail axis except anchor shape memory and ring link lengths.
That is the collapse and twist risk at speed, addressed in the literals
below.

## Exact proposed diff

One file: src/character/cloth.js. Three hunks. Zero shader edits, zero
character.js edits, zero build.js edits, zero new materials, zero new
uniforms.

Hunk 1, import M_TRIM at line 37:

```js
import { M_ROBE, M_MANTLE, M_TRIM } from "./build.js";
```

Hunk 2, NaN guard as the first line of ClothSolver.update(), before the
h clamp:

```js
        if (!(dt > 0)) return;
```

Hunk 3, add makeScarf() after makeSleeve() and append it last in
makePanels() so panel indices 0 to 3 keep their meaning in the mesh,
panelParams and texture stack:

```js
function makeScarf() {
    const p = new ClothPanel({
        name: "scarf", cols: 12, rows: 14, matId: M_TRIM,
        renderCols: 24, renderRows: 42,
        weaveU: 0.46, weaveV: 1.05,
        aoTop: 0.70, aoBottom: 0.55,
        collide: C_TORSO, groundRows: 0,
    });

    const RATE = [Infinity, 40, 14, 6, 3, 1.8, 1.3, 1.0, 0.85, 0.75, 0.65, 0.6, 0.55, 0.5];
    // Centreline per row: y, z, half width, half thickness. Front is +z,
    // so the tail drapes toward -z, clear of the mantle hem (z -0.214 at
    // y 0.93) and the robe back. Thickness 0.05 at the top rows keeps the
    // flattened tube from collapsing into a rope: aspect near 4 to 1.
    const ROWS = [
        [1.520, -0.100, 0.085, 0.022],
        [1.495, -0.185, 0.098, 0.024],
        [1.440, -0.235, 0.102, 0.025],
        [1.370, -0.265, 0.102, 0.025],
        [1.290, -0.283, 0.100, 0.024],
        [1.205, -0.292, 0.098, 0.024],
        [1.120, -0.296, 0.095, 0.023],
        [1.035, -0.298, 0.092, 0.022],
        [0.950, -0.300, 0.088, 0.021],
        [0.870, -0.298, 0.083, 0.020],
        [0.790, -0.295, 0.077, 0.018],
        [0.715, -0.290, 0.069, 0.016],
        [0.645, -0.285, 0.058, 0.014],
        [0.580, -0.280, 0.040, 0.010],
    ];

    for (let j = 0; j < p.rows; j++) {
        const v = j / (p.rows - 1);
        const [cy, cz, hw, ht] = ROWS[j];
        // Slight lateral wave in the rest shape breaks twist symmetry, the
        // same trick the robe pleats use around the ring.
        const cx = 0.014 * Math.sin(v * 7.0);
        for (let i = 0; i < p.cols; i++) {
            const a = (i / p.cols) * Math.PI * 2;
            const o = (j * p.cols + i) * 3;
            p.bindPos[o] = cx + Math.sin(a) * hw;
            p.bindPos[o + 1] = cy + Math.cos(a) * ht;
            p.bindPos[o + 2] = cz;
            p.bone[j * p.cols + i] = j < 2 ? B_NECK : B_CHEST;
            p.pinRate[j * p.cols + i] = RATE[j];
        }
    }
    p.finalise();
    return p;
}

export function makePanels() {
    return [makeRobe(), makeMantle(), makeSleeve(0), makeSleeve(1), makeScarf()];
}
```

Literal rationale, each tied to a read line:

- Grid 12 by 14: 168 particles, link spacing near 0.077 m along the tail,
  tail length near 1.0 m from neck to hip height. Shorter and denser
  than the r5-09 sketch (12 by 16, 1.8 m) because twist and collapse
  grow with free length, and 1.0 m already streams past the mantle hem
  at surf speed. Twelve cols give six samples per flat face for the
  Catmull-Rom surface.
- Half thickness 0.025 tapering to 0.010: full thickness 0.05, width
  0.204 max. The r5-09 tube at 0.03 through had aspect near 7 to 1,
  closer to a rope waiting to happen. Aspect 4 to 1 plus taper keeps a
  ribbon read with a soft tip.
- Centreline z from -0.100 to -0.300: row 0 tucks under the rigid face
  scarf (radius 0.09 at y 1.56) so wrap and tail read as one garment.
  Row 1 at z -0.185 clears the torso capsule radius 0.175 around the
  root-to-neck axis, so capsule push-out and the rate-40 anchor stop
  fighting each frame. Lower rows sit behind the mantle hem and robe
  back with margin near 0.05 m.
- Bones B_NECK for rows 0 to 1, B_CHEST below: both already imported in
  cloth.js. Head turns move the wrap, the streaming tail follows the
  chest, matching how the mantle rides B_CHEST.
- RATE table: tip rate 0.5 sits at the top of the shape memory band,
  above robe hem 0.3 and mantle hem 0.45, because the thin cross-section
  needs the extra hold. Drag at surf speed (32 m/s squared) overwhelms a
  0.5 per second anchor pull, so streaming survives the stronger hold.
- collide C_TORSO only, groundRows 0: the tail hangs behind the torso,
  arms and legs stay out of its path, and a terrain clamp would fight
  the drape whenever the ground rises behind the rider. Cloth on cloth
  collision stays out, matching every existing panel. Mantle and robe
  clipping is handled by centreline clearance at rest and by drag
  lifting the tail clear at speed.
- weaveU 0.46 (ring perimeter in metres), weaveV 1.05 (tail length),
  AO 0.70 to 0.55: physical weave scale matching the robe convention,
  slot 5 weave depth 1.0 in PARAMS applies unchanged.
- Budget after the diff: 5 of 6 panel slots, scarf nodeRow 39, stack
  ends at row 53 of 64, widest panel still the robe at 36 of 48 cols.
  Render cost adds 24 by 42 grid, 2,016 triangles, 16 taps per vertex in
  each of three passes. Solver cost adds 168 particles and near 500
  links per iteration, roughly a quarter more cloth work, still tiny.

Deliberately left out of 4b, each a later step with its own gate:
per-panel drag or damping fields, diagonal shear links, ring bending
links, shader tip gradient or backlit lift, vertical apparent wind,
removing the rigid face scarf loft. The rigid loft stays: it sells the
face wrap, the panel sells the tail.

## Risks

- Collapse and twist at speed, top risk. Ring cross-section has distance
  links only, twist around the tail axis has shape memory only. At surf
  speed drag presses the tail flat and turbulence (0.25 of drag, hashed
  per particle) works the tip. Failure read: tail narrows into a cord,
  corkscrews, or whips through the mantle. Mitigations baked into the
  literals: aspect 4 to 1, tip rate 0.5, lateral rest wave, 1.0 m length.
  Tuning order if the gate shows it: raise tip rates first (0.5 toward
  0.8), then half thickness (0.025 toward 0.030), then shorten rows.
  One literal family per retry, screenshot each time.
- NaN. dt NaN makes h NaN, damping NaN, anchor w NaN, positions NaN
  forever, since Verlet carries pos minus prev. Hunk 2 closes that path
  for every panel at once: dt 0, negative dt and NaN dt all return early,
  cloth holds its last finite pose. Freeze-time dt 0 in main.js already
  held safely (h 0, damping 1, w 0); the guard makes freeze hold the
  collision pose too. Existing guards stay load-bearing: solveLink
  returns under d 1e-7, capsule push skips d under 1e-6, capsule length
  falls back to 1e-6. Velocity NaN from the controller would still poison
  apparent wind for all panels; that failure breaks camera and figure
  first and belongs to the controller guard from the 4ebf2bc commit, so
  4b adds no second guard. A collapsed ring gives normalize(cross(pv,
  pu)) a near-zero input in sampleCloth and a NaN normal on that panel
  alone: black or invisible ribbon, rest of frame intact. Shader guard
  for that case is a later step; 4b prevention is thickness plus pin
  rates, detection is the gate shots below.
- Reserved WGSL words: zero WGSL edits, zero new shader identifiers. The
  banned list (patch, filter, pass, sample, type, match, move, final,
  common) stays untouched. New JS identifiers are makeScarf, ROWS, RATE,
  cx, cy, cz, hw, ht, all inside cloth.js scope.
- warmUp: zero new materials. The panel joins clothMesh, clothMat,
  clothDepth and clothPrepass through buildClothMesh and panelParams,
  every one already gated by whenReady in character.js warmUp(). Panel
  count 5 stays inside the declared array of 6 in all three shaders, so
  compile behaviour is unchanged.
- Stock materials: zero. No StandardMaterial, no new lights, custom
  ShaderMaterial path only, per SNOWFLOW_NOTES.md safe diff rules.
- Texture overflow: construction throws a named error past row 64 or
  past 48 cols, loud at boot behind the loading screen. 4b lands at row
  53, verified by arithmetic above, guard remains as backstop.
- Settle on first frame: _settleCloth drops every panel onto its skinned
  target once, scarf included, so spawn shows the authored drape with
  zero flapping from bind space.
- Slot 5 sharing: tail, face wrap and torso band share the 4a spice
  colour. Gate judges the set together; a tail-only colour needs spare
  slot 7 and a matId change, a separate CEO call.

## Screenshot gate criteria

Precondition: Step 4a gate passed, 4b in its own commit and push. Shots
from Anthony Chrome, player view, title click path included.

1. Standing close view, back three-quarter: spice tail drapes from the
   neck wrap down the back, width reads as ribbon, tip near hip height,
   clear of the mantle hem, face wrap and tail read as one garment.
2. Standing front view: tail hidden behind the body with at most a spice
   edge at one shoulder, zero cloth poking through chest or arms.
3. Walk and run with W, side view if reachable: tail lifts and swings
   with turns, zero clip through mantle or robe, zero cord narrowing.
4. Downhill surf at speed, chase view, 60 second run: tail streams flat
   behind the rider, holds ribbon width to the tip, zero corkscrew
   twist, zero whip through the body, robe and mantle stream as in the
   Step 2b plus 3 gate shot, footprint track forms, camera follows.
5. Hard carve left and right at speed: tail swings across and settles,
   zero permanent twist after straightening, zero NaN freeze.
6. Stop after a surf run: tail falls back to the authored drape within
   a few seconds, shape recovered, tip clear of the robe.
7. Backlit view: slot 5 transmission 0.12 gives a mild warm glow on the
   tail edge, red channel holds detail, zero white blowout, zero black
   ribbon from a NaN normal.
8. Distance view near 15 m: figure silhouettes against sand, spice tail
   reads as one accent line behind the shoulders.

Any black frame, vanished panel, cord collapse, locked twist or cloth
explosion fails the gate. Revert first, diagnose after.

## Revert point

Last green base: Step 2b commit cbfb94a plus Step 3 commit 86ed9a8, gate
passed Dec 20 2026, with Step 4a pushing on top. Revert 4b by reverting
its own commit, or by restoring src/character/cloth.js from the Step 4a
commit. One file restore returns the exact four-panel figure, since 4b
touches cloth.js only.
