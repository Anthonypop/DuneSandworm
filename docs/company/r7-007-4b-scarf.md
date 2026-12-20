# R7-007 Step 4b Scarf Streaming Panel: Screenshot Gate Design

Role: screenshot gate designer. Scope: design note only. Zero source files edited.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, original cloth.js and character.js in
snowflow-reference, r5-09-scarf.md, r6-a-02.md, r6-orig-02.md.
Gate state entering this slice: Step 2b plus Step 3 PASSED in Anthony Chrome
(sand dunes, golden ridges, hooded character, footprint track, clear scene).
Step 4a stillsuit palette pushing now. Step 4b waits for the 4a gate shot,
then lands as its own commit with its own gate, per safe diff rules.

## Teach-back: original cloth code

Four panels ship today. makePanels() returns robe 36x12, mantle 28x7,
sleeve0 10x8, sleeve1 10x8. The visible scarf today is rigid geometry:
build.js lofts three rings on B_HEAD at y 1.560 to 1.638, material slot
M_TRIM 5. A streaming tail is new simulated work.

Each ClothPanel is a closed tube of particles, cols around by rows down.
Column cols-1 links back to column 0, and the cloth vertex shader wraps u
the same way. An open ribbon would sew its long edges together across the
wrap, so a scarf tail must be authored as a flattened closed tube: wide
across, thin through. Rest lengths restU, restV, restB are measured from
the bind pose in finalise(), so the authored shape is the rest shape and
pleats baked into bind pose survive the solve.

Pin rate carries garment character, in units of 1/second. Infinity welds.
10 to 60 follows the body with slight give. 1 to 5 reads as loose cloth.
0.2 to 0.5 gives shape memory that stops a free hem collapsing into a rope.
The anchor pull w = (1 - exp(-rate * h)) / ITERATIONS delivers the table
rate once across six constraint passes. Rate form keeps meaning stable
across frame rates.

Solver step order in ClothSolver.update: h = min(dt, 1/30), two substeps
when h exceeds 1/55. Apparent wind equals field wind (3.2 * windStrength,
gusts included) minus character velocity, so speed alone streams cloth
behind the runner with zero special casing. Quadratic drag coefficient
0.085 against wind magnitude, damping pow(0.90, h * 60), gravity 9.81,
per-particle turbulence hashed off particle index. Then six iterations of
anchors plus distance links, bending stiffness 0.22 on the last three
iterations, then capsule collision against the panel mask, then ground
clamp for panels with groundRows above zero. Allocation per frame: zero.

character.js panel setup: one transform texture TEX_W 48 by TEX_H 64.
Rows 0 to 3 hold bone matrices. Panels stack from CLOTH_ROW0 4 in
makePanels() order, each panel nodeRow assigned at construction, with loud
throws when a panel exceeds 48 cols or the stack exceeds row 64.
panelParams holds 6 vec4 slots of (nodeRow, cols, rows, 0), indexed in the
shader by position.z from buildClothMesh. Current usage: 35 panel rows
plus 4 bone rows equals 39 of 64, 4 of 6 panel slots, widest panel 36 of
48 cols. Headroom: 25 texture rows, 2 panel slots. Appending a fifth
panel last keeps indices 0 to 3 stable across mesh, panelParams, texture.
_settleCloth() drops every panel onto its skinned target on first update,
so a new panel spawns draped on the body with prev equal to pos.
warmUp() already gates clothMat, cloth depth materials, and cloth prepass
material behind whenReady. A fifth panel rides those same three pipelines,
so warmUp needs zero new lines.

## Exact proposed diff: one file, src/character/cloth.js

Three edits. Edit 1, import line: add M_TRIM beside M_ROBE and M_MANTLE.
B_NECK and B_CHEST are already imported from figure.js.

Edit 2, add makeScarf() after makeSleeve():

```js
function makeScarf() {
    const p = new ClothPanel({
        name: "scarf", cols: 12, rows: 16, matId: M_TRIM,
        renderCols: 28, renderRows: 48,
        weaveU: 0.48, weaveV: 1.05,
        aoTop: 0.75, aoBottom: 0.55,
        collide: C_TORSO, groundRows: 0,
    });

    const RATE = [
        Infinity, 40, 18, 8, 4, 2.2, 1.4, 1.0,
        0.8, 0.65, 0.55, 0.5, 0.45, 0.4, 0.35, 0.3,
    ];

    for (let j = 0; j < p.rows; j++) {
        const t = j / (p.rows - 1);
        const cx = 0.030 * Math.sin(t * 2.2);
        const cy = 1.500 - 0.920 * t;
        const cz = -0.140 - 0.380 * t * t;
        const rx = 0.105 + (0.035 - 0.105) * t;
        const rz = 0.016 + (0.008 - 0.016) * t;
        for (let i = 0; i < p.cols; i++) {
            const a = (i / p.cols) * Math.PI * 2;
            const o = (j * p.cols + i) * 3;
            p.bindPos[o] = cx + Math.sin(a) * rx;
            p.bindPos[o + 1] = cy + 0.006 * Math.sin(a * 3 + t * 4.0);
            p.bindPos[o + 2] = cz + Math.cos(a) * rz;
            p.bone[j * p.cols + i] = j < 2 ? B_NECK : B_CHEST;
            p.pinRate[j * p.cols + i] = RATE[j];
        }
    }
    p.finalise();
    return p;
}
```

Edit 3, makePanels() returns robe, mantle, sleeve0, sleeve1, scarf last.

Design reading of the literals. Twelve cols give six samples per flat
face, enough for Catmull-Rom reconstruction to hold a ribbon read. Width
0.210 m at the root tapering to 0.070 m at the tip, thickness 0.032 m
tapering to 0.016 m, so every restU link stays well clear of the 1e-7
solveLink floor and the ring keeps a real cross-section under load.
Centreline drapes from y 1.500, z -0.140 behind the neck down to y 0.580,
z -0.520, arc length near 1.05 m, row spacing 0.065 to 0.080 m, inside
the spacing band the robe hem already survives. The 0.030 m lateral sway
plus the 0.006 m ring ripple break left-right symmetry in the rest shape,
giving turbulence a preferred flutter direction and resisting a clean
axial twist. Pin table decays Infinity to 0.3: wrap welded to B_NECK,
rows 2 onward on B_CHEST so head turns leave the tail alone, tip held in
the 0.2 to 0.5 shape memory band that the header comment credits with
stopping rope collapse. collide C_TORSO only: the torso capsule radius
0.175 pushes early rows clear of the chest, arms stay out of the mask so
sleeve swings pass through the tail zone without snagging it, groundRows
0 keeps the terrain clamp away from a tail that will later ride a worm
back. matId M_TRIM reuses slot 5, so tail, face wrap, and torso band read
as one garment set with the Step 4a spice trim colour. Budget after diff:
5 of 6 panel slots, 51 panel rows plus 4 bone rows equals 55 of 64,
widest panel still robe 36 of 48. Solver adds 192 particles and roughly
540 links, near a quarter more cloth work, still trivial beside terrain.

Edit 4, NaN guard, one line at the top of ClothSolver.update:

```js
if (!(dt > 0) || !Number.isFinite(dt)) return;
```

This catches dt 0, negative dt, and NaN dt before h, damping, and anchor
maths see them, matching the SNOWFLOW_NOTES dt rule and the controller
guard from commit 4ebf2bc. Existing guards stay untouched: solveLink
returns under d 1e-7, capsule collision skips d under 1e-6, capsule length
falls back to 1e-6. Velocity NaN would still poison apparent wind through
ch.velocity; that path belongs to the controller guard already landed,
and the gate sequence below exercises it through the title click path.

Deliberately excluded from 4b, each a later step with its own shot:
per-panel drag or flutter fields, diagonal shear links, extra substep
tiers, shader tip gradient or backlit lift, any palette literal change,
any character.js or build.js edit.

## Risks

- Collapse or twist at speed, top risk. Quadratic drag at surf speed is
  several times gravity, applied per particle with hashed turbulence.
  A flattened tube under that load can roll around its long axis or
  pinch into a rope, and a pinched ring also degrades the shader normal:
  charSkin.wgsl sampleCloth ends in normalize(cross(pv, pu)) with zero
  fallback, so a fully collapsed ring yields a NaN normal and a black or
  vanished panel. Mitigations already in the literals: shape memory pin
  band to the tip, rest-shape asymmetry, thickness floor 0.016 m, taper
  keeping tip mass low. If the gate shows twist, first tuning move is
  raising tip rates 0.3 to 0.5, second move is widening rz tip to 0.012.
  Shader normal guard stays a separate step, only if a shot demands it.
- NaN entry points. dt guard above covers the solver door. Skin matrix
  NaN would vanish the panel with the rest of the figure, same failure
  family as the title gate incident, cleared by the controller guard.
  Bind literals are all finite constants; finalise() rest lengths are
  positive by construction.
- Reserved WGSL words. Zero shader edits in this diff, zero new WGSL
  identifiers, so patch, filter, sample and friends stay out entirely.
  JS names makeScarf, RATE, cx, cy, cz, rx, rz follow existing panel
  maker conventions.
- warmUp. Zero new materials, zero new uniforms, zero new samplers.
  clothMat, clothDepth, clothPrepass already compile behind whenReady
  with the cloth mesh, and the fifth panel only adds vertices to that
  mesh. Boot failure mode for budget overflow is a named throw at
  construction, loud and early.
- Stock materials. None introduced. Panel renders through the existing
  custom WGSL cloth pipeline in beauty, shadow, and prepass passes, so
  shadow and depth stay in agreement with the beauty surface.
- Visual clipping. Tail against mantle and robe has zero cloth-on-cloth
  collision, matching every original panel. Expect occasional mantle
  intersection at rest and during hard carves; gate criteria below set
  the tolerance.
- Frame cost. 192 extra particles, render grid 28x48 adds about 1,300
  verts across three passes. Watch frame time in the speed shot only.

## Screenshot gate criteria

All shots player POV in Anthony Chrome, title click path included, same
session, in order. Capture a short burst at speed rather than one frame,
since twist and whip are time-domain failures.

1. Rest, standing, camera behind at chase distance. PASS: tail drapes
   behind the back in a shallow curve, tip near knee height, ribbon width
   clearly wider than its thickness, spice trim colour matching face
   wrap, mantle and robe unchanged from the 4a gate shot, dunes and
   golden ridges unchanged, zero black frames.
2. Walk forward 5 seconds, gentle turn left then right. PASS: tail lags
   the turn, swings wide, settles back behind the spine within about a
   second of straightening, zero full twists along its length, zero
   clipping through the torso, brief mantle touch acceptable.
3. Downhill W run to full surf speed, burst of frames across 3 seconds.
   PASS: tail streams behind and rises toward horizontal, width stays
   readable as a ribbon in every frame (tip width at least half its rest
   width on screen), edges stay separated with zero rope pinch, zero
   corkscrew twist, tip flutter present with zero violent whip snapping
   across the body, footprint track and camera follow unchanged.
4. Hard carve at speed, then stop. PASS: tail sweeps outside the carve,
   drapes down over 1 to 2 seconds after stopping, returns to the rest
   drape from shot 1 with zero stuck fold, zero particle stuck inside
   the torso capsule, zero stretched links visible as spikes.
5. Backlit frame, sun behind the character. PASS: tail silhouette reads
   against sky and sand, trim colour holds detail with zero white
   blowout, shadow of the tail visible on sand beside the character
   shadow, confirming the depth pipeline carries the panel.
6. Sixty second mixed run, title click to finish. PASS: zero black
   frames, zero vanished panel frames, zero boot errors, frame rate
   visually matching the 4a session.

FAIL handling: any rope pinch, corkscrew, vanished panel, or black frame
fails the gate. First response is the pin rate tuning move named in
Risks, reshoot shots 3 and 4 only. Second failure reverts the step.

## Revert point

Revert target is the Step 4a commit once its gate passes, the last green
before 4b. The diff lives in one file, so revert is one commit revert of
cloth.js, restoring four panels, original import line, original
makePanels() return. Texture layout, panelParams, materials, and palette
return to 4a state with zero residue, since 4b touched none of them.

## Verdict

Ship 4b as the one-file diff above after the 4a gate shot passes. The
panel system has proven headroom for exactly this addition, and the
screenshot sequence targets the one real unknown, ribbon behaviour under
quadratic drag at speed.
