# R7-006 Step 4b scarf streaming panel: performance cost estimate

Role: performance cost estimator. Read first: SNOWFLOW_NOTES.md, PROGRESS.md,
original src/character/cloth.js and character.js panel setup in
~/workspace/snowflow-reference, r5-09-scarf.md, r6-a-09.md scarf slice.
Gate state taken from PROGRESS.md: Step 2b plus Step 3 PASSED in Anthony
Chrome, Step 4a stillsuit palette pushing, gate pending. Zero source edits
in this note. This file is the only write.

## Teach-back of the original code

Pristine Snow Flow ships four cloth panels and zero simulated scarf.
makePanels() in cloth.js returns robe, mantle, sleeve0, sleeve1. The only
scarf in the original build is a static face wrap lofted in build.js on the
head bone, material slot M_TRIM (5). Step 4a already recolours slot 5 to
spice trim [0.420, 0.130, 0.025, 0.72], so a simulated scarf in slot 5
inherits the new colour with zero palette work.

Each ClothPanel is a closed tube of particles, cols around by rows down,
ring wrapping from column cols-1 back to column 0. finalise() measures rest
lengths from the bind pose: restU around the ring, restV down the panel,
restB two rows apart for bending. The authored shape is the rest shape.

Per frame, ClothSolver.update(dt, fig, ch) caps h at 1/30, splits into two
substeps when h exceeds 1/55, and builds apparent wind: field wind
3.2 * S.windStrength with sine gusts, minus character velocity in x and z.
_step then runs four phases per panel. First, kinematic targets: bind
position pushed through the particle bone skinning matrix. Second, Verlet
integrate: implicit velocity pos minus prev, damped by 0.90^(h*60),
acceleration from gravity 9.81 plus quadratic drag 0.085 * |wind| times the
wind vector, plus per-particle turbulence hashed off the index. Third, 6
constraint iterations (ITERATIONS): _anchors pulls each particle toward its
target at pinRate per second with w = (1 - exp(-rate*h)) / ITERATIONS, then
_distance solves ring and down links at stiffness 1, bending links at 0.22
on the last 3 iterations only. Welded particles (pinRate Infinity) take zero
correction in solveLink, so a hem can never drag a collar off the neck.
Fourth, _collide pushes free particles out of masked body capsules, then
clamps ground rows to terrain height plus 0.012. Only the robe sets
groundRows, value 2.

Quadratic drag is the streaming engine. Drag acceleration 0.085 * speed^2:
5 m/s gives 2.1 m/s2, 10 m/s gives 8.5, 19 m/s gives 30.7 (3.13 times
gravity), 25 m/s gives 53.1. A loose tail lays out behind the rider with
zero special case. Pin rate sets the character: Infinity welded, 10 to 60
tight follow, 1 to 5 loose cloth, 0.2 to 0.5 shape memory that stops a free
hem collapsing into a rope.

Rendering stays decoupled from simulation. buildClothMesh in build.js emits
position = (u, v, panelIndex), weave UV, aux = (matId, baked AO) over a
renderCols by renderRows grid per panel, all panels merged into one
charCloth mesh, one draw. The cloth vertex shaders rebuild the surface with
Catmull-Rom over the node grid, 16 textureLoad taps per vertex, u wrapping
around the tube. Consequence: a scarf panel must be a flattened closed tube.
An open ribbon would sew its two long edges together across the u wrap.

character.js owns the budgets. Transform texture is 48 by 64 RGBA32F
(TEX_W, TEX_H), rows 0 to 3 bone matrices, cloth panels stacked from row 4
(CLOTH_ROW0) in makePanels() order, each panel assigned nodeRow plus a
panelParams vec4 slot. panelParams holds 6 slots. Construction throws a
named error when a panel exceeds 48 cols or the stack passes row 64, so
overflow fails loud at boot. Current stack: robe 12 rows, mantle 7, sleeves
8 and 8, total 35 panel rows plus 4 bone rows equals 39 of 64. Headroom:
25 texture rows, 2 panel slots, 12 cols of width. The whole 48 by 64
texture uploads once per frame: 49,152 bytes, fixed size, independent of
panel count.

## Cost estimate, current panels versus proposed scarf

Proposed scarf sizing, trimmed from the r5-09 suggestion (12 by 16 sim,
28 by 56 render) down to 12 by 14 sim, 24 by 42 render. Render density
ratios match the existing panels: renderCols 2x sim cols like the robe
72/36, renderRows 3x sim rows inside the existing 2.5 to 3.14 band.
Sim link spacing along the tail measures 0.081 to 0.088 m from the bind
curve below, close to robe spacing the solver already handles.

| Cost item, per substep unless stated | Current 4 panels | Scarf adds | Delta |
|---|---|---|---|
| Particles | 788 | 168 | +21% |
| solveLink calls (6 iter, bend last 3) | 10,812 | 2,376 | +22% |
| _anchors visits (Math.exp on free rows) | 4,728 | 1,008 | +21% |
| Capsule collision checks | 3,100 | 780 | +25% |
| heightAt ground checks | 72 | 0 | 0 |
| Render vertices, cloth mesh | 5,038 | 1,075 | +21% |
| Render triangles, cloth mesh | 9,504 | 2,016 | +21% |
| Draw calls | unchanged | 0 | same merged mesh |
| Texture upload per frame | 49,152 bytes | 0 | fixed 48 by 64 |
| Texture rows used | 39 of 64 | 14 | 53 of 64 |
| Panel slots used | 4 of 6 | 1 | 5 of 6 |

Collision detail: scarf collide mask C_TORSO | C_LEGS gives 5 capsules
against 156 free particles (row 0 welded), 780 hypot checks. Torso-only
masking would cost 156 checks and save 624 hypot calls per substep. Legs
stay in the mask for the first gate because the tail tip hangs at y 0.545
behind the knees, squarely in leg capsule range during turns. The saving
from dropping legs is noise against 10,812 existing solveLink calls, so
clipping protection wins the trade at this size.

CPU verdict: roughly 5,200 extra simple loop visits plus 936 Math.exp
calls per substep (welded row skips the exp), one substep per frame at 60 fps, two substeps under
55 fps. Estimated added CPU time stays under 0.05 ms per frame on desktop
class hardware. The Math.exp inside _anchors is the single most expensive
line the scarf touches; a per-row rate cache would cut it, and that
optimisation belongs in its own diff after a measured need appears.

GPU verdict: 1,075 extra vertices run through beauty, depth prepass, and
2 shadow cascades, up to 4 vertex executions per frame, 16 textureLoad taps
each, about 68,800 extra taps per frame against a 48 by 64 texture that
lives in cache. Fragment coverage of a 0.21 m scarf at chase distance is a
few thousand pixels. Estimated added GPU time under 0.02 ms at 1080p.
Measure with stats.gpuMs in Anthony Chrome, same spot, before and after.
VM numbers stay estimates until that reading exists.

Memory: 168 particles across bindPos, pos, prev, target (3 floats each),
bone, pinRate, restU, restV, restB. Under 8 KB of typed arrays, allocated
once at construction, zero per-frame allocation preserved.

## Exact proposed diff, one file: src/character/cloth.js

Three hunks. Zero shader change, zero character.js change, zero new
material, zero new uniform, zero texture resize.

Hunk 1, import M_TRIM. B_NECK and B_CHEST already sit in the figure.js
import list.

```diff
-import { M_ROBE, M_MANTLE } from "./build.js";
+import { M_ROBE, M_MANTLE, M_TRIM } from "./build.js";
```

Hunk 2, add makeScarf() after makeSleeve(), before makePanels(). Flattened
tube 0.21 m across, 0.036 m through, tapering to 0.076 m across and
0.018 m through at the tip. Bind curve drapes from the neck back and down,
arc length 1.10 m, tip at y 0.545, z -0.420, behind the knees and clear of
the mantle hem. Front is +z in this codebase, so negative z hangs behind.
Pin table: welded wrap row, 28 and 9 for the neck wrap grip, 3.2 then 1.4
through the loose cloth band, decaying to a 0.30 shape memory floor equal
to the robe hem rate. The floor is the anti-collapse term: it keeps the
tail remembering its drape at rest while drag at speed overpowers it
completely (anchor pull at 0.30/s against 30.7 m/s2 of drag at 19 m/s).

```js
function makeScarf() {
    const p = new ClothPanel({
        name: "scarf", cols: 12, rows: 14, matId: M_TRIM,
        renderCols: 24, renderRows: 42,
        weaveU: 0.44, weaveV: 1.10,
        aoTop: 0.72, aoBottom: 0.55,
        collide: C_TORSO | C_LEGS,
    });

    const RATE = [Infinity, 28, 9, 3.2, 1.4, 0.8, 0.55, 0.45, 0.38, 0.32, 0.30, 0.30, 0.30, 0.30];

    for (let j = 0; j < p.rows; j++) {
        const v = j / (p.rows - 1);
        const cy = 1.545 - 1.000 * Math.pow(v, 1.08);
        const cz = -0.085 - 0.360 * Math.sin(v * Math.PI * 0.62);
        const halfW = 0.105 + (0.038 - 0.105) * v;
        const halfT = 0.018 + (0.009 - 0.018) * v;
        for (let i = 0; i < p.cols; i++) {
            const a = (i / p.cols) * Math.PI * 2;
            const o = (j * p.cols + i) * 3;
            p.bindPos[o] = Math.sin(a) * halfW;
            p.bindPos[o + 1] = cy;
            p.bindPos[o + 2] = cz + Math.cos(a) * halfT;
            p.bone[j * p.cols + i] = j < 2 ? B_NECK : B_CHEST;
            p.pinRate[j * p.cols + i] = RATE[j];
        }
    }
    p.finalise();
    return p;
}
```

groundRows stays at the constructor default 0. A terrain clamp would fight
the drape whenever the rider stands low, and the tip at y 0.545 in bind
space clears flat ground with margin. Rows 0 and 1 ride B_NECK so the wrap
tracks head turns; tail rows ride B_CHEST so head turns leave the stream
alone, matching the r5-09 split.

Hunk 3, append last in makePanels() so panel indices 0 to 3, nodeRow
assignments, and panelParams order for existing panels stay identical.
Scarf lands at nodeRow 39, rows 39 to 52, panelParams slot 4.

```diff
-    return [makeRobe(), makeMantle(), makeSleeve(0), makeSleeve(1)];
+    return [makeRobe(), makeMantle(), makeSleeve(0), makeSleeve(1), makeScarf()];
```

Hunk 4, NaN guard at the top of ClothSolver.update(). One line, negligible
cost, closes a real poisoning path: dt of 0 makes damp equal 1 and the
integrator replays the same velocity step every call, dt NaN makes damp
NaN and pos plus prev stay NaN forever, velocity NaN makes apparent wind
NaN with the same permanent result. SNOWFLOW_NOTES.md records the dt 0
black scene chain and the controller guard commit 4ebf2bc; this line gives
the solver its own belt on top of that brace, inside the same file the
scarf touches.

```diff
     update(dt, fig, ch) {
+        if (!isFinite(dt) || dt <= 0 || !isFinite(ch.velocity.x) || !isFinite(ch.velocity.z)) return;
```

## Risks

Collapse or twist at speed, top risk. The solver carries ring, down, and
bending links, zero diagonal shear links. A flattened tube can twist around
its long axis and present edge-on, reading as a rope or vanishing against
the cloak. Mitigations inside this diff: 0.036 m thickness keeps ring area
real, 12 cols give 6 samples per flat face for the Catmull-Rom surface,
bending links at 0.22 preserve the rest curve, pin floor 0.30 holds shape
memory, taper stops short of a point. Residual risk stays visible only in
motion, which is why the gate below demands a speed run plus a carve turn.
First tuning knobs if twist appears, in order: raise tip pin floor 0.30 to
0.45, widen halfT 0.018 to 0.024, raise RATE rows 2 to 4. Diagonal shear
links and per-panel drag fields stay out of Step 4b; each earns its own
step only after a gate screenshot shows the failure.

NaN paths. Covered: dt guard hunk 4, solveLink already returns under
d 1e-7, _collide already skips d under 1e-6 and guards elen2 with 1e-6.
Remaining exposure: a fully collapsed ring yields a zero-area Catmull-Rom
patch and a NaN normal in the cloth vertex shader, damaging scarf shading
only, panel-local, zero fullscreen path. The thickness and pin floor terms
above are the prevention. A NaN skin matrix from upstream still vanishes
the whole figure including the scarf; that chain belongs to the controller
and camera, already guarded, and the gate checks for a black scene first.

Reserved WGSL words. This diff adds zero WGSL and zero shader identifiers.
New JS names makeScarf, halfW, halfT, cy, cz, RATE collide with zero
entries on the banned list in SNOWFLOW_NOTES.md (patch, filter, pass,
sample, type, match, move, final, common). RATE already exists as a local
const inside makeRobe, makeMantle, and makeSleeve; the scarf copy follows
the same local pattern.

warmUp. Zero new materials. The scarf joins the existing charCloth mesh,
so clothMat, clothDepth cascade materials, and clothPrepass material in
character.js warmUp() already compile behind the loading screen with the
scarf geometry included. panelParams already uploads 6 slots; slot 4
changes from zeros to (39, 12, 14, 0) through the existing loop in the
constructor, zero setter change.

Stock materials. Zero StandardMaterial added. Scene still holds zero stock
lights, and the scarf shades through the existing custom char fragment
path with slot 5 spice trim from Step 4a.

Root clipping. Welded row 0 sits at y 1.545, z -0.085, half width 0.105,
inside hood territory. The wrap may emerge through hood cloth at some head
angles. Gate screenshot at rest from behind and from the side decides;
first fix knob is cz start -0.085 to -0.110, second is cy start 1.545 to
1.500. Both are single literal moves inside makeScarf.

Sequencing. Land Step 4b only after the Step 4a screenshot gate passes, one
system per commit per SNOWFLOW_NOTES.md safe diff rules. The scarf reads
through slot 5 colour, so judging it before the 4a gate mixes two variables
in one frame.

## Screenshot gate criteria, player POV in Anthony Chrome

1. Boot completes, loading screen clears, zero black scene, HUD plus 3D
   both live. Click plus W moves downhill with footprint track, camera
   follows, matching the Step 2b plus Step 3 pass frame.
2. Rest frame, chase view: scarf drapes behind the back, width read clear
   against the mantle, tip near knee height, spice trim colour matching
   the face wrap, zero clipping through hood or mantle.
3. Speed frame, sustained downhill: tail streams back and lifts toward
   horizontal, width stays readable along the full length, tip holds a
   ribbon shape with zero rope twist, zero edge-on vanishing.
4. Carve turn frame: tail swings wide with lag, stays clear of legs and
   ground, settles back behind the rider within about a second of
   straightening.
5. Stop frame: tail falls back to the rest drape, zero stuck horizontal
   pose, zero jitter at standstill beyond gentle gust sway.
6. Shadow check: scarf shadow tracks the tail on the sand in the speed
   frame, proving the depth cascade path picked up the new panel.
7. Perf check: stats.gpuMs read at the same spot before and after the
   diff; pass band is delta under 0.1 ms GPU, frame rate class unchanged.
8. Existing panels unchanged: robe hem, mantle, sleeves read identical to
   the Step 4a gate frame. Any change there means panel order or nodeRow
   shifted, and the diff fails on the spot.

## Revert point

Revert the single cloth.js commit for Step 4b, returning to the Step 4a
head once its gate passes. Fallback green base behind that: Step 2b commit
cbfb94a plus Step 3 commit 86ed9a8, gate PASSED per PROGRESS.md, with
Step 1 exact copy 25e6800 behind everything. The diff touches one file and
four hunks, so revert restores the exact pre-scarf solver, panel stack,
and texture layout with zero residue in shaders, character.js, or settings.

## Verdict

Ship Step 4b as the four-hunk cloth.js diff above, sized 12 by 14 sim and
24 by 42 render. Cost lands near +21% cloth solver and cloth vertex work,
under 0.05 ms CPU and 0.02 ms GPU estimated, zero new draw calls, zero new
materials, 53 of 64 texture rows. Top risk is tail twist or collapse at
speed through the missing shear links; pin floor 0.30 plus 0.036 m tube
thickness carry the first gate, and the speed plus carve screenshots decide
whether shear links earn a Step 4c.
