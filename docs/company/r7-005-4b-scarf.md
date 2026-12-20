# R7-005 Step 4b scarf streaming panel: warmUp and uniform audit

Role: warmUp and uniform auditor. Scope: review plus exact proposed diff.
Zero source files edited. Sources: SNOWFLOW_NOTES.md, PROGRESS.md,
snowflow-reference/src/character/cloth.js, character.js, build.js, figure.js,
src/shaders/cloth.vertex.wgsl, clothDepth.vertex.wgsl,
clothPrepass.vertex.wgsl, lib/charSkin.wgsl, r6-a-02, r6-b-02, r6-a-09.
Clean tree cloth.js still matches the reference byte for byte. Clean tree
character.js carries only the Step 4a palette literals today.

## Verdict

GO after the Step 4a screenshot gate passes. One file changes:
src/character/cloth.js. Zero WGSL edits. Zero new materials. Zero new
uniforms. Zero character.js edits. Zero build.js edits. The existing cloth
pipeline already has spare capacity for a fifth panel, and every warmUp gate
already covers the mesh the scarf joins.

## Teach-back of the original code

Cloth panels are closed tubes of Verlet particles, cols around by rows down.
makePanels in cloth.js returns robe 36 by 12, mantle 28 by 7, and two sleeves
10 by 8. The solver welds row 0 with pinRate Infinity, then decays pinRate
down the rows toward 0.3 shape memory at the hem. Apparent wind equals field
wind minus character velocity, drag is quadratic at 0.085 times wind
magnitude, gravity is 9.81, damping is pow(0.90, h times 60), six constraint
iterations run per sub-step, and h clamps to 1/30 with two sub-steps below
55 Hz. Distance links wrap around the ring with (i + 1) % cols. The vertex
shader wraps u the same way in clothNode, with the comment that every garment
is a closed tube. An open ribbon therefore fights both solver and shader. A
flattened closed tube fits both with zero solver change.

character.js owns the transform texture, TEX_W 48 by TEX_H 64, bones in rows
0 to 3, cloth panels from CLOTH_ROW0 row 4. Current panels consume
12 + 7 + 8 + 8 = 35 rows, ending at row 39 of 64. _panelParams holds 6 vec4
slots and every cloth vertex shader declares panelParams as array of vec4f, 6.
A fifth panel at index 4 with 10 rows ends at row 49, inside both capacities
with room to spare. buildClothMesh iterates panels generically and writes
position as (u, v, panelIndex), uv from weaveU and weaveV, aux as
(matId, ao). _settleCloth and _uploadTransforms also iterate panels
generically. The face scarf today is rigid lofted geometry on B_HEAD in
build.js with material slot M_TRIM 5, and Step 4a already recoloured slot 5
to spice red 0.420, 0.130, 0.025. The streaming tail reuses slot 5, so tail
and face wrap match by construction.

## Exact proposed diff, src/character/cloth.js only

Change 1, import line. M_TRIM joins the existing build.js import:

```js
import { M_ROBE, M_MANTLE, M_TRIM } from "./build.js";
```

B_NECK already sits in the figure.js import list, so no second import change.

Change 2, new makeScarf function placed after makeSleeve, before makePanels.
Geometry: a flattened elliptical tube rooted behind the neck at bind centre
(0, 1.540, -0.085), streaming toward negative z, which is the back in bind
space, drooping to y 1.240 at the tip, with a slight lateral curve so the
tail reads from the chase camera. Cross-section half-width tapers 0.075 to
0.055 and half-thickness tapers 0.024 to 0.018, giving a ribbon read with a
closed-tube solve. Pin rates copy the mantle decay shape, extended to ten
rows, ending at the proven 0.3 shape-memory floor.

```js
function makeScarf() {
    const p = new ClothPanel({
        name: "scarf", cols: 8, rows: 10, matId: M_TRIM,
        renderCols: 24, renderRows: 36,
        weaveU: 0.34, weaveV: 0.68,
        aoTop: 0.85, aoBottom: 0.65,
        collide: 0,
    });

    const RATE = [Infinity, 40, 12, 4, 1.5, 0.8, 0.5, 0.35, 0.3, 0.3];

    for (let j = 0; j < p.rows; j++) {
        const v = j / (p.rows - 1);
        const cx = 0.040 * v * v;
        const cy = 1.540 - 0.300 * v * v;
        const cz = -0.085 - 0.620 * v;
        const rx = 0.075 - 0.020 * v;
        const ry = 0.024 - 0.006 * v;
        for (let i = 0; i < p.cols; i++) {
            const a = (i / p.cols) * Math.PI * 2;
            const o = (j * p.cols + i) * 3;
            p.bindPos[o] = cx + Math.sin(a) * rx;
            p.bindPos[o + 1] = cy + Math.cos(a) * ry;
            p.bindPos[o + 2] = cz;
            p.bone[j * p.cols + i] = B_NECK;
            p.pinRate[j * p.cols + i] = RATE[j];
        }
    }
    p.finalise();
    return p;
}
```

Change 3, makePanels gains one entry:

```js
export function makePanels() {
    return [makeRobe(), makeMantle(), makeSleeve(0), makeSleeve(1), makeScarf()];
}
```

collide 0 is deliberate for this slice. The torso capsule runs B_ROOT to
B_NECK at radius 0.175, and the scarf root sits inside that radius, so torso
collision would shove the loose rows away from the neck axis at rest and
fight the pin rates. Mantle clipping at rest is a gate check below; a capsule
tuned for the tail belongs in its own later slice if the gate shows clipping.

## WarmUp and uniform audit

Zero new pipelines appear. The scarf renders inside clothMesh through the
existing clothMat, clothDepth cascade materials, and clothPrepass material.
Character.warmUp already awaits whenReady for clothMat with clothMesh, for
every depth material with its mesh, and for every prepass material with its
mesh, all behind the loading screen. Pipeline count stays seven for the
character. Triangle growth is 24 times 36 times 2 = 1728, trivial beside the
robe.

Uniform audit for panelParams, the one uniform carrying panel layout:

| Consumer | JS uniform list | Setter | WGSL declaration |
|---|---|---|---|
| clothMat | _makeSurfaceMaterial pushes panelParams when isCloth | _pushUniforms setArray4 every frame | cloth.vertex.wgsl array vec4f, 6 |
| clothDepth x2 | _makeDepthMaterial pushes panelParams when isCloth | setArray4 at construction | clothDepth.vertex.wgsl array vec4f, 6 |
| clothPrepass | registerPrepass pushes panelParams when spec.cloth | setArray4 at construction | clothPrepass.vertex.wgsl array vec4f, 6 |

The constructor loop fills _panelParams slot 4 with (39, 8, 10, 0) from the
new panel automatically. Index 4 sits inside the declared size 6 in all three
shaders. matAlbedo and matParams already carry slot 5 values from Step 4a.
charTex already uploads every panel row each frame. Every name matches across
JS list, setter, and WGSL today, and this diff adds no name anywhere.

## Risks

NaN: the diff adds one division, v = j / (p.rows - 1) with rows fixed at 10,
plus finite literals throughout. Rest lengths come from finalise over the
bind ellipse; adjacent ring spacing stays above 0.02 and row spacing stays
near 0.07, so restU, restV, and restB all land well clear of the solver guard
at d below 1e-7. Existing guards stay untouched: solveLink returns early
below 1e-7, capsule code guards elen2 and d, h clamps to 1/30, and the NaN
guard commit 4ebf2bc keeps dt 0 out of the controller. Welded row 0 skips
the integrator through the isFinite pinRate check, exactly like the robe
waistband. _settleCloth seeds pos and prev from the skinned bind pose on the
first update, so the tail spawns at the neck with zero velocity.

Collapse and twist at speed, the top risk: apparent wind at surf speed gives
drag acceleration near 0.085 times 19 squared, roughly 30 metres per second
squared, triple gravity, so the tail lays out behind the figure hard. Three
features resist rope collapse: the 0.3 shape-memory pin floor the robe hem
already proves, bending links two rows apart at stiffness 0.22 on later
iterations, and the closed ring constraints holding the ellipse width.
Turbulence hashes off particle index, so rows flutter out of unison; the
flattened ellipse can still roll around its long axis if turbulence torque
wins over ring stiffness. Mitigation inside this diff: pin decay is gradual,
40, 12, 4, 1.5, so the root third stays body-led and only the tip runs free.
If the gate shows a spiral, the one-literal follow-up is raising the last
three rates from 0.35, 0.3, 0.3 to 0.6, 0.5, 0.5, in its own commit.

Reserved WGSL words: zero shader edits and zero new WGSL identifiers, so
patch, filter, pass, sample, type, match, move, final, and common risk stays
at zero. New JS identifiers are makeScarf and the imported M_TRIM, both safe.

Stock materials: zero added. Body, cloth, and fur keep custom WGSL
ShaderMaterials with whenReady gates, per the SNOWFLOW_NOTES.md rule learned
from the black scene. No StandardMaterial enters the tree.

Scope creep guard: this slice leaves the rigid face wrap, PARAMS slot 5
transmission, wind settings, and solver constants frozen. Transmission lift
from r6-a-09 stays a separate later slice with its own gate.

## Screenshot gate criteria, Anthony Chrome, player view

1. Title click path: scene loads, SANDWORM title clears, zero black frames.
2. Standing still 5 seconds: spice-red tail hangs behind the neck with a
   gentle droop, width holds as a ribbon, zero jitter, zero clip through
   hood or mantle, face wrap colour matches tail colour.
3. Walk forward: tail lags and sways, settles within about a second of
   stopping, robe, mantle, and sleeves behave as in the Step 2b plus 3 gate.
4. Downhill surf at full speed: tail streams behind near horizontal, holds
   ribbon width along its length, zero rope collapse, zero spiral twist,
   footprint track forms, camera follows.
5. Hard carve left and right at speed: tail whips across and recovers, zero
   wrap around the neck, zero pass through the torso.
6. Shadow check in sun: tail casts a moving shadow on the sand through the
   clothDepth cascades.
7. Sixty second mixed run: zero black frames, zero frozen cloth, tail still
   attached at the neck at the end.

Fail signs: tail missing, tail collapsed to a cord, visible spiral, tail
inside the mantle at rest, any black frame, robe or mantle behaviour changed.

## Revert point

Single-file diff, so revert is removing makeScarf, its makePanels entry, and
M_TRIM from the import in src/character/cloth.js. Last proven green is the
Step 2b plus Step 3 gate from Dec 20 19:01 HKT, with Step 4a stillsuit
palette pushing now and its gate pending. Step 4b lands only after the 4a
gate passes, in its own commit with its own screenshot gate, per
SNOWFLOW_NOTES.md safe diff rules.
