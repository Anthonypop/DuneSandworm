# r7-004 Step 4b scarf streaming panel, WGSL reserved-word audit

Role: WGSL reserved-word auditor. Scope: review plus exact proposed diff.
Zero source files edited. Sources: SNOWFLOW_NOTES.md, PROGRESS.md,
snowflow-reference src/character/cloth.js, character.js panel setup,
build.js cloth mesh, shaders cloth.vertex.wgsl plus lib/charSkin.wgsl,
r5-09-scarf.md, r6-a-02.md. Gate state per PROGRESS.md: Step 2b plus
Step 3 passed in Anthony Chrome, Step 4a stillsuit palette pushing now.
Step 4b lands after the Step 4a screenshot gate, in its own commit.

## Teach-back of the original code

cloth.js ships four panels from makePanels(): robe 36x12, mantle 28x7,
sleeve0 and sleeve1 at 10x8. Every panel is a closed tube, cols around
by rows down, ring links wrap column cols-1 back to column 0 in both
finalise() rest lengths and _distance(). Each particle carries a bind
position, one bone, and a pinRate in 1/second: Infinity welds, 10 to 60
follows closely, 1 to 5 reads as cloth, 0.2 to 0.5 gives shape memory
only. The anchor pull w = (1 - exp(-rate*h)) / ITERATIONS with
ITERATIONS 6 delivers the table rate once per step.

Solver order in ClothSolver.update(dt, fig, ch): h = min(dt, 1/30),
two substeps once h passes 1/55. Apparent wind equals gusted field wind
(3.2 * S.windStrength) minus character velocity in x and z. Integrate
is Verlet with damp 0.90^(h*60), gravity 9.81, quadratic drag
0.085 * |wind| times the wind vector, plus per-particle turbulence
hashed off the particle index. Six constraint iterations run _anchors
then _distance: ring and down links at stiffness 1, bending links two
rows apart at 0.22 on the last 3 iterations. _collide runs once after:
capsule push-out per collide mask, then ground clamp for groundRows.
At 19 m/s apparent wind the drag term reaches roughly four times
gravity, so streaming at speed comes free from the existing solver.

character.js panel setup already budgets a fifth panel. TEX_W 48,
TEX_H 64, CLOTH_ROW0 4. The constructor stacks each panel at nodeRow,
fills _panelParams as a Float32Array(6 * 4), and throws a named error
past 48 cols or row 64. Current spend: 4 bone rows plus 12+7+8+8 panel
rows equals 39 of 64, 4 of 6 panel slots. buildClothMesh loops
panels.length and emits position (u, v, panelIndex), weave uv, and
aux (matId, ao), so a new panel joins the render mesh with zero mesh
code changes. clothMat is one custom ShaderMaterial shared by all
panels, cloth.vertex.wgsl declares panelParams as array<vec4f, 6> and
indexes it by position.z, and charSkin.wgsl sampleCloth reconstructs
the surface with Catmull-Rom, u wrapping around the tube, v clamping
at the edges. Depth and prepass cloth shaders include the same
library, so shadow and prepass follow automatically. warmUp() gates
body, cloth, and fur materials plus depth materials through whenReady.

The existing scarf is rigid: build.js lofts three rings on B_HEAD with
matId M_TRIM (5), and Step 4a paints slot 5 spice red
[0.420, 0.130, 0.025, 0.72]. A streaming panel on M_TRIM therefore
matches the face wrap colour with zero palette work.

## Reserved-word audit

Banned identifiers per SNOWFLOW_NOTES.md: patch, filter, pass, sample,
type, match, move, final, common, varying outside Babylon dialect.
Grep over cloth.vertex.wgsl, clothDepth.vertex.wgsl,
clothPrepass.vertex.wgsl, lib/charSkin.wgsl, char.fragment.wgsl found
only two hits classes: varying declarations, which are Babylon
dialect keywords in the proven Step 1 build, and the word pass inside
comments. sampleCloth, clothNode, crBasis, crDeriv, skinPoint1 are
compound identifiers, distinct tokens from the reserved word sample,
and they compiled in the gated build. The proposed diff touches zero
WGSL files, adds zero uniforms, and adds zero shader identifiers, so
the reserved-word risk for Step 4b equals zero by construction. New
JS identifiers stay clear of the banned list anyway: makeScarf, RATE,
halfW, halfT, centreY, centreZ.

## Exact proposed diff

One file: src/character/cloth.js. Three hunks.

Hunk 1, import line: add M_TRIM beside M_ROBE and M_MANTLE.

    import { M_ROBE, M_MANTLE, M_TRIM } from "./build.js";

B_NECK and B_CHEST already sit in the figure.js import list.

Hunk 2, add makeScarf() after makeSleeve(), before makePanels().
Flattened closed tube, wide across and thin through, honouring the
tube wrap in the solver and in clothNode. Twelve cols give six
samples per flat face for the Catmull-Rom surface. Sixteen rows over
roughly 1.35 m of drape give link spacing near 0.09 m, inside the
spacing range the robe hem already survives.

    function makeScarf() {
        const p = new ClothPanel({
            name: "scarf", cols: 12, rows: 16, matId: M_TRIM,
            renderCols: 28, renderRows: 56,
            weaveU: 0.48, weaveV: 1.35,
            aoTop: 0.85, aoBottom: 0.55,
            collide: C_TORSO, groundRows: 0,
        });
        const RATE = [Infinity, 40, 14, 6, 3, 1.6, 1.0, 0.7,
                      0.55, 0.45, 0.40, 0.35, 0.32, 0.30, 0.30, 0.30];
        for (let j = 0; j < p.rows; j++) {
            const v = j / (p.rows - 1);
            const centreY = 1.540 - 0.920 * v;
            const centreZ = -0.080 - 0.870 * v * v;
            const halfW = 0.105 * (1 - 0.55 * v * v * v);
            const halfT = 0.016 * (1 - 0.40 * v);
            for (let i = 0; i < p.cols; i++) {
                const a = (i / p.cols) * Math.PI * 2;
                const o = (j * p.cols + i) * 3;
                p.bindPos[o] = halfW * Math.sin(a);
                p.bindPos[o + 1] = centreY;
                p.bindPos[o + 2] = centreZ + halfT * Math.cos(a)
                    + 0.006 * v * Math.sin(a * 3);
                p.bone[j * p.cols + i] = j < 2 ? B_NECK : B_CHEST;
                p.pinRate[j * p.cols + i] = RATE[j];
            }
        }
        p.finalise();
        return p;
    }

Design literals, each with a job. Bind drape runs from the neck
(y 1.540, z -0.080) down and back to y 0.620, z -0.950, a shallow S
with the tip behind the knees; apparent wind lifts and streams it at
speed. Width tapers 0.210 m to 0.095 m at the tip, thickness holds
0.032 m to 0.019 m, so the ring keeps a real cross-section and the
surface normal from normalize(cross(pv, pu)) stays well defined. The
0.006 * v * sin(a*3) ripple breaks ring symmetry in the rest shape,
which resists rope twist the same way robe pleats resist cone
collapse. Pin rates decay from welded wrap through 40, 14, 6 into the
0.30 shape-memory floor at the tip: the floor holds the drape at rest
and still lets quadratic drag lay the tail flat at surf speed. Wrap
rows ride B_NECK, tail rows ride B_CHEST, so head turns leave the
streaming tail alone. collide C_TORSO only keeps the tail off the
back; groundRows 0 keeps the terrain clamp away from a panel that
rides high on the body and later on the worm.

Hunk 3, append last in makePanels() so panel indices 0 to 3 keep
their meaning in the mesh, panelParams, and texture stack:

    return [makeRobe(), makeMantle(), makeSleeve(0), makeSleeve(1), makeScarf()];

Hunk 4, one NaN guard line at the top of ClothSolver.update():

    if (!isFinite(dt) || dt <= 0) return;

Budget after the diff: 5 of 6 panel slots, texture rows 39 + 16 = 55
of 64, widest panel still robe at 36 of 48 cols, 192 new particles
against 788 existing. Construction guards in character.js verify the
fit at boot with named errors.

## Risks

- Collapse or twist at speed, the top risk. A flattened tube under
  quadratic drag can fold along its centreline or wind into a rope.
  Mitigations ride in the literals: real thickness halfT, width taper,
  rest-shape ripple, 0.30 pin floor, bending links at 0.22, torso
  capsule keeping the root off the back. Tuning lever if the gate
  shows twist: raise tip rates 0.30 to 0.45 first, one literal row,
  before touching solver constants.
- NaN. dt NaN or negative dt poisons h, damp, anchor w, and particle
  positions permanently; hunk 4 closes that path at the solver door
  and matches the SNOWFLOW_NOTES.md dt rule. Existing guards stay
  load-bearing: solveLink returns under d 1e-7, capsule push skips
  d under 1e-6, elen2 falls back to 1e-6. A fully collapsed ring
  would still yield a zero cross product and a NaN normal in
  sampleCloth, damaging the scarf panel alone; thickness literals
  prevent the collapse, and a shader normal guard belongs to a later
  shader step with its own reserved-word audit.
- Reserved WGSL words: zero WGSL edits, zero new uniforms, zero new
  shader identifiers. The patch incident from the black scene has no
  path back in through this step.
- warmUp: clothMat, depth, and prepass materials already pass
  whenReady in warmUp(); the scarf reuses all three, so compile
  behaviour stays identical and warmUp needs zero edits.
- Stock materials: zero new materials, zero StandardMaterial. The
  panel renders through the existing custom cloth ShaderMaterial.
- Slot sharing: M_TRIM also paints the face wrap and torso band.
  Step 4a already set that colour, so the tail reads as one garment
  set with the wrap. Any later scarf-only colour needs its own step.
- Mantle overlap: the tail root at z -0.080 sits inside the mantle
  collar radius, and cloth on cloth collision stays out of scope,
  matching every original panel. The gate shot checks the tail
  clearing the mantle visually once wind lifts it.

## Screenshot gate criteria

Precondition: Step 4a gate passed, Step 4b in its own commit and
push. Shots from Anthony Chrome, player view, title click path
included, per the standing gate rule.

1. Standing, sunlit: spice-red tail drapes behind the neck to knee
   height, width readable, face wrap and tail matching in colour.
2. Standing, shade side: tail holds its drape shape, zero rope
   collapse, zero panel vanishing.
3. W downhill at speed: tail streams back flat and wide, clear of
   the mantle, tip tracking behind the body with zero twist into a
   rope and zero whip through the torso.
4. Hard turn at speed: tail swings across with lag, settles behind
   the new heading, zero stretch spikes.
5. Stop after the run: tail falls back to the rest drape within a
   few seconds, footprint track and dunes unchanged from the Step 2b
   plus Step 3 gate shot.
6. Sixty second run: zero black frames, robe, mantle, and sleeves
   behaving as in the Step 1 gate.

Any black frame, NaN freeze, cloth explosion, or rope twist at speed
fails the gate. Revert first, diagnose after.

## Revert point

Last green base: Step 2b commit cbfb94a plus Step 3 commit 86ed9a8,
gate passed, with Step 4a as the immediate predecessor once its gate
passes. Revert Step 4b by reverting its own commit, or by restoring
src/character/cloth.js from the Step 4a commit. One file restore
returns the exact four-panel figure, since character.js, build.js,
and every shader stay untouched by this diff.
