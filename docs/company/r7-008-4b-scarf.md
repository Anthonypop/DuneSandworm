# r7-008 Step 4b scarf streaming panel, revert planner

Role: revert planner. Scope: plan only, zero source edits in this note.
Gate state entering Step 4b: Step 2b plus Step 3 passed in Anthony Chrome
(sand dunes, golden ridges, hooded character, footprint track, clear scene).
Step 4a stillsuit palette is pushing now and needs its own gate first.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, original
snowflow-reference/src/character/cloth.js in full, character.js panel setup,
build.js buildClothMesh and material slots, r4-18-cloth.md, r5-09-scarf.md,
r6 scarf mentions.

## Verdict

GO after the Step 4a screenshot gate passes. One file, three hunks, one
commit: src/character/cloth.js gains a fifth panel appended last, plus a
one-line finite guard in ClothSolver.update. Solver maths, shaders,
character.js, texture size, palette, and materials stay untouched. Revert is
a single git revert with zero state migration.

## Teach-back of the original code

Original cloth.js ships four panels from makePanels(): robe 36x12, mantle
28x7, sleeve0 10x8, sleeve1 10x8. Total 788 particles, 35 texture rows.
The visible scarf in the original build is a static face wrap lofted in
build.js on B_HEAD with material slot M_TRIM (5). A streaming tail is new
work, and the panel system already has budget for it.

Each ClothPanel is a closed tube, cols around by rows down, with column
cols-1 linking back to column 0. finalise() measures restU around the ring,
restV one row down, and restB two rows down from the bind pose, then seeds
pos and prev from bindPos. Authored shape equals rest shape, so pleats and
drape baked into bindPos survive the solve.

Every particle carries one bone and one pinRate in units of 1/second. Each
step, _step pushes bindPos through the bone skinning matrix to build the
kinematic target. Infinity welds a particle to its target and skips the
integrator and collision. Rates 10 to 60 follow the body closely, 1 to 5
read as loose cloth, 0.2 to 0.5 give shape memory that stops a free hem
collapsing into a rope. _anchors applies w = (1 - exp(-rate * h)) /
ITERATIONS, so the table rate is delivered once per frame across all six
constraint passes.

Solver order per update(dt, fig, ch): h = min(dt, 1/30), split into two
substeps when h exceeds 1/55. Apparent wind equals gusted field wind
(3.2 * S.windStrength) minus character velocity in x and z. Integration is
Verlet with damping 0.90^(60h), gravity 9.81, quadratic drag
0.085 * |wind| times the wind vector, and per-particle turbulence hashed
off particle index. At 19 m/s apparent wind, drag acceleration reaches
about 30.7 m/s squared, roughly 3.1 times gravity, so cloth streams behind
a surf run with zero special casing. Constraints run 6 Gauss-Seidel
iterations of _anchors then _distance: ring and down links at stiffness 1,
bending links at 0.22 on the last 3 iterations only. Welded particles take
zero correction in solveLink, so a hem can never drag a collar off the
neck. Collision runs once after the iterations: capsule push-out gated by
the panel collide mask, then a ground clamp for groundRows only.

Rendering is decoupled. buildClothMesh emits position = (u, v, panelIndex),
weave UV in metres, and aux = (matId, baked AO) for any panel list it
receives, fully generic over panel count. character.js stacks panels into
one 48x64 RGBA32F transform texture: rows 0 to 3 hold bone matrices, cloth
starts at row 4, each panel takes cols by rows texels in makePanels()
order, and panelParams holds (nodeRow, cols, rows, 0) in 6 vec4 slots.
Construction throws a named error when a panel exceeds 48 cols or the
stack exceeds 64 rows, so budget overflow fails loud at boot. The three
cloth vertex shaders (beauty, depth, prepass) share sampleCloth with
Catmull-Rom reconstruction, u wrapping around the tube and v clamping at
the edges, and the fragment stage reads the palette slot from aux.x.

Budget after adding the scarf below: 5 of 6 panel slots, texture rows
4 + 35 + 16 = 55 of 64, widest panel still the robe at 36 of 48 cols.
Headroom stays at 1 slot and 9 rows. Appending last keeps panel indices
0 to 3 stable in the mesh, panelParams, and texture stack.

One structural consequence drives the geometry: the shader wraps u modulo
cols, so an open ribbon would sew its two long edges together. The scarf
must be a flattened closed tube, wide across x and thin through z, exactly
like the robe and mantle authoring pattern. Front is +z in bind space
(robe hem comment: ca = +1 at the front), so the tail drapes toward -z.

## Exact proposed diff

One file: src/character/cloth.js. Hunk 1 extends the existing build.js
import. B_NECK and B_CHEST are already imported from figure.js. Hunk 2 adds
makeScarf() after makeSleeve and appends it in makePanels(). Hunk 3 adds
the finite guard as the first line of ClothSolver.update.

Geometry literals, with reasons. Grid 12x16 gives six samples per flat
face for the Catmull-Rom surface and 192 particles, about 24 percent more
solver particles, still tiny. Render grid 28x56 adds 1,653 verts and 3,136
triangles to the cloth mesh. Half-width rx starts at 0.105 m (0.21 m
across) and tapers by (1 - 0.45 * v * v) to 0.058 m at the tip.
Half-thickness rz starts at 0.018 m (0.036 m through) and tapers by
(1 - 0.25 * v) to 0.0135 m. That thickness is the anti-collapse literal:
it keeps every ring link rest length well above the solveLink 1e-7 guard
and gives the bending links a lever against flattening. Centerline CY runs
1.545 down to 0.604 and CZ runs -0.120 back to -0.340, an arc near 1.05 m
with row spacing 0.060 to 0.075 m, tighter than the robe hem spacing the
solver already handles. The top row sits under the static face wrap back
edge near z -0.10, and the drape clears the mantle back surface (rz up to
0.214) from row 3 down. Pin rates weld row 0, hold rows 1 to 3 close
(40, 14, 6), loosen through the cloth band (3, 1.6, 1.0, 0.7), and floor
at 0.30 shape memory for the last five rows, matching the robe hem floor.
Rows 0 and 1 ride B_NECK so the wrap follows head turns; tail rows ride
B_CHEST so head turns leave the stream alone. collide is C_TORSO only,
keeping the tail off the torso capsule (radius 0.175) with zero arm and
leg capsule cost. groundRows is 0, since a terrain clamp would fight the
drape whenever the character runs low or rides high later. matId is
M_TRIM, so tail, face wrap, and trim share palette slot 5 and the Step 4a
spice trim colour [0.420, 0.130, 0.025, 0.72] already in character.js
applies with zero palette edit.

```diff
--- a/src/character/cloth.js
+++ b/src/character/cloth.js
@@
-import { M_ROBE, M_MANTLE } from "./build.js";
+import { M_ROBE, M_MANTLE, M_TRIM } from "./build.js";
@@
+/**
+ * The scarf tail: a flattened closed tube draped back from the neck wrap.
+ * Wide across, thin through, so the u wrap in the shader reads as a ribbon.
+ * Shape memory holds the drape at rest; apparent wind streams it at speed.
+ */
+function makeScarf() {
+    const p = new ClothPanel({
+        name: "scarf", cols: 12, rows: 16, matId: M_TRIM,
+        renderCols: 28, renderRows: 56,
+        weaveU: 0.42, weaveV: 1.05,
+        aoTop: 0.75, aoBottom: 0.55,
+        collide: C_TORSO, groundRows: 0,
+    });
+
+    const RATE = [Infinity, 40, 14, 6, 3, 1.6, 1.0, 0.7,
+                  0.55, 0.45, 0.40, 0.35, 0.32, 0.30, 0.30, 0.30];
+    const CY = [1.545, 1.500, 1.445, 1.385, 1.320, 1.250, 1.178, 1.105,
+                1.032, 0.960, 0.890, 0.822, 0.758, 0.700, 0.648, 0.604];
+    const CZ = [-0.120, -0.155, -0.195, -0.228, -0.252, -0.270, -0.284, -0.295,
+                -0.304, -0.312, -0.319, -0.325, -0.330, -0.334, -0.337, -0.340];
+
+    for (let j = 0; j < p.rows; j++) {
+        const v = j / (p.rows - 1);
+        const rx = 0.105 * (1 - 0.45 * v * v);
+        const rz = 0.018 * (1 - 0.25 * v);
+        for (let i = 0; i < p.cols; i++) {
+            const a = (i / p.cols) * Math.PI * 2;
+            const o = (j * p.cols + i) * 3;
+            p.bindPos[o] = rx * Math.sin(a);
+            p.bindPos[o + 1] = CY[j];
+            p.bindPos[o + 2] = CZ[j] + rz * Math.cos(a);
+            p.bone[j * p.cols + i] = j < 2 ? B_NECK : B_CHEST;
+            p.pinRate[j * p.cols + i] = RATE[j];
+        }
+    }
+    p.finalise();
+    return p;
+}
+
 export function makePanels() {
-    return [makeRobe(), makeMantle(), makeSleeve(0), makeSleeve(1)];
+    return [makeRobe(), makeMantle(), makeSleeve(0), makeSleeve(1), makeScarf()];
 }
@@
     update(dt, fig, ch) {
+        if (!isFinite(dt) || dt <= 0 || !isFinite(ch.velocity.x) || !isFinite(ch.velocity.z)) return;
         // Two sub-steps at 30 Hz and below. Verlet with hard pins is stable but
```

Deliberately excluded from Step 4b, each a later step with its own gate:
per-panel drag or damping fields, diagonal shear links, extra substep
tiers, vertical apparent wind, shader tip gradient or woven border, cloth
on cloth collision against the mantle, and any palette change. The
pristine quadratic drag already streams cloth at surf speed, and r5-09
records a same-shape harness stable to 45 m/s apparent wind.

## Risks

Top risk, collapse or twist at speed. The solver has ring, down, and
bending links with zero diagonal shear links, and drag applies per
particle with zero dependence on face orientation, so a flattened tube
can flatten further or roll into a rope under sustained apparent wind plus
index-hashed turbulence. Mitigations are all literals above: 0.036 m
through-thickness, 0.30 pin floor, short 1.05 m arc, tight row spacing,
welded top row with a 40-rate second row anchoring orientation. Residual
risk stays real and the screenshot gate decides. A collapsed ring also
zeroes the reconstructed normal in sampleCloth, which can blacken or
vanish the tail alone; geometry thickness is the Step 4b defence, and a
shader normal guard is a separate later step if the gate shows it.

NaN. SNOWFLOW_NOTES.md dt rule applies: clamp and damp pass NaN through
forever. Hunk 3 returns early on non-finite or non-positive dt and on
non-finite character velocity, closing the wind poisoning path into every
panel. All bind literals are finite, every rest length exceeds 0.01 m,
solveLink already guards d below 1e-7, and _collide already guards d below
1e-6 plus a zero-length capsule axis. Upstream NaN in skin matrices would
still vanish garments with the figure; that chain belongs to the
controller guard already landed as commit 4ebf2bc, and cloth stays a
downstream victim there.

Reserved WGSL words. Zero shader lines change, so compile risk from this
step is near zero. New identifiers are JS only: makeScarf, RATE, CY, CZ,
rx, rz. The banned list from SNOWFLOW_NOTES.md (patch, filter, pass,
sample, type, match, move, final, common) stays untouched.

warmUp. Zero new materials. The tail joins the existing clothMesh under
clothMat, and character.js warmUp already gates clothMat plus the depth
and prepass cloth materials behind whenReady. Added vertices compile
inside pipelines that already exist.

Stock materials. Zero stock materials enter the scene. The tail renders
through the custom WGSL cloth path with the shared sky, shadow, and
palette uniforms, matching the custom WGSL rule for new systems.

Secondary risks. Torso capsule push-out can shove upper rows sideways if
the drape starts inside radius 0.175; CZ literals move clear by row 3 and
the welded plus 40-rate rows hold the top. Mantle clipping can occur
during sharp turns since cloth on cloth collision stays out, matching
every original panel. Solver cost rises about 24 percent on a tiny base,
and vertex cost rises by 16 texture taps on 1,653 added verts across
three passes.

## Screenshot gate criteria

Player POV in Anthony Chrome, same viewpoint family as the Step 2b plus
Step 3 gate, five shots in one session:

1. Rest, 3 seconds standing: tail drapes behind the mantle as a wide flat
   ribbon, top tucked under the face wrap, tip near mid-thigh, clear of
   the robe, spice trim colour matching the face wrap.
2. Walk forward 5 seconds: tail sways with gusts, keeps ribbon width,
   zero clipping through the mantle back.
3. Full-speed downhill surf, straight, 5 seconds: tail streams flat
   behind the character, width at the tip stays above one third of rest
   width, arc length reads steady with zero visible stretch past about
   15 percent, zero rope twist sustained past 1 second.
4. Hard left turn then hard right turn at speed: tail swings wide,
   recovers to the stream line, zero wrap around the torso or arms.
5. Stop and settle 3 seconds: tail returns to the rest drape with zero
   residual twist, zero jitter, zero vanished or black panel.

Scene-level checks on every shot: dunes, golden ridges, hooded character,
and footprint track match the Step 4a green shot; robe, mantle, and
sleeves match their prior behaviour; boot reaches gameplay with zero
console errors and zero black scene.

## Revert point and triggers

Revert point: the Step 4a commit once its gate passes, with Step 2b
cbfb94a plus Step 3 86ed9a8 as the last fully green fallback pair already
proven in Anthony Chrome. Step 4b lands as its own commit after 4a, per
the one-system rule in SNOWFLOW_NOTES.md.

Revert action: git revert of the single Step 4b commit. Manual fallback
removes the same three hunks: the M_TRIM import token, makeScarf plus its
makePanels entry, and the guard line. Panel indices 0 to 3, texture rows
39 of 64, palette, and every other system return to the exact prior state,
since the panel holds zero persisted state and zero saved data.

Revert triggers, any one suffices: black scene or boot throw; tail
vanished or black at rest; sustained rope twist or width collapse at
speed per shot 3; persistent mantle or torso clipping per shots 2 and 4;
robe, mantle, or sleeve behaviour change against the 4a shot; frame time
regression visible in the gate session. On any trigger, revert first,
then re-propose smaller, with pin floor, thickness, and arc length as the
first literals to revisit.
