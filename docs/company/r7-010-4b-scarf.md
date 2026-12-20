# r7-010 Step 4b scarf streaming panel, plain words

Role: plain-words explainer for Anthony. No source files edited.
Gate so far: Step 2b plus Step 3 PASSED in Anthony Chrome. Step 4a pushing.
This note proposes Step 4b only. One file changes: `src/character/cloth.js`.

## Teach-back: what the original code already does

Think of each garment as a grid of beads joined by string.

- Four grids exist today: robe 36x12, mantle 28x7, two sleeves 10x8.
  `makePanels()` in cloth.js returns those four. There is no scarf grid yet.
  The face wrap you see is a fixed band on the head, drawn in build.js.
- Every bead has a home spot on the body, one bone, and a pull strength
  called `pinRate`. Infinity means welded to the body. 10 to 60 follows
  closely. 1 to 5 reads as loose cloth. 0.2 to 0.5 is gentle shape memory.
- Each frame the solver moves beads with Verlet steps: old motion carries
  forward, gravity pulls down, wind pushes. Wind here means apparent wind,
  field wind minus your own speed. Drag grows with speed squared
  (`drag = 0.085 * wmag`), so fast riding lays cloth flat behind you
  for free. That one line is why a scarf will stream.
- Then six rounds of string checks (`ITERATIONS = 6`) pull neighbours back
  to their rest lengths, around the ring, down the panel, and a soft
  bending check two rows apart. Welded beads never move in these checks,
  so a loose tip can never drag the neck wrap off.
- Last, beads get pushed out of body capsules. Each panel picks which
  capsules it tests through its `collide` mask.
- Drawing is separate from simulation. character.js packs all bead
  positions into one 48x64 texture, rows 0 to 3 for bones, row 4 upward
  for cloth. The cloth shader smooths the coarse grid into a surface.
  Beauty, shadow, and depth passes all read the same surface.

Room check, from character.js panel setup:

- Panels used: 4 of 6 slots in `_panelParams` (`Float32Array(6 * 4)`).
- Texture rows used: 4 bone rows plus 35 cloth rows = 39 of 64.
- Widest panel: robe at 36 of 48 columns.
- A 16-row scarf lands at 55 of 64 rows, 5 of 6 slots, 12 columns wide.
  Nine rows and one slot stay spare. Overflow would throw a named error
  at boot, loud and early.

One catch shapes the whole design: every panel is a closed tube. The ring
wraps from the last column back to column 0, in the solver and in the
shader. So the scarf gets authored as a flattened tube: wide across,
thin through, like a ribbon with a tiny bit of thickness. Thickness
matters. A perfectly flat ring has zero-length links at the fold, and
zero links invite NaN normals in the shader.

## Exact proposed diff

Three small hunks, all in `src/character/cloth.js`. Zero shader change.
Zero character.js change. Zero new material. Zero new uniform.

Hunk 1, reuse the trim colour slot the face wrap already wears:

```diff
-import { M_ROBE, M_MANTLE } from "./build.js";
+import { M_ROBE, M_MANTLE, M_TRIM } from "./build.js";
```

`M_TRIM` is slot 5 in build.js. Step 4a palette work recolours that slot,
so scarf, face wrap, and trim match as one set automatically.

Hunk 2, one new panel maker after `makeSleeve`, before `makePanels`:

```js
function makeScarf() {
    const p = new ClothPanel({
        name: "scarf", cols: 12, rows: 16, matId: M_TRIM,
        renderCols: 28, renderRows: 56,
        weaveU: 0.48, weaveV: 1.05,
        aoTop: 0.75, aoBottom: 0.55,
        collide: C_TORSO, groundRows: 0,
    });

    const RATE = [
        Infinity, Infinity, 18, 8, 4, 2.2, 1.4, 0.95,
        0.7, 0.55, 0.45, 0.38, 0.34, 0.32, 0.30, 0.30,
    ];

    for (let j = 0; j < p.rows; j++) {
        const v = j / (p.rows - 1);
        const cy = 1.515 - 0.90 * v;
        const cz = -0.170 - 0.38 * v * v;
        const rx = 0.105 - 0.045 * v;
        const rz = 0.016 - 0.007 * v;
        for (let i = 0; i < p.cols; i++) {
            const a = (i / p.cols) * Math.PI * 2;
            const o = (j * p.cols + i) * 3;
            p.bindPos[o] = rx * Math.sin(a);
            p.bindPos[o + 1] = cy;
            p.bindPos[o + 2] = cz + rz * Math.cos(a);
            p.bone[j * p.cols + i] = j < 2 ? B_NECK : B_CHEST;
            p.pinRate[j * p.cols + i] = RATE[j];
        }
    }
    p.finalise();
    return p;
}
```

Why these literals, in plain words:

- 12 columns give 6 beads per flat face. The smoothing shader keeps the
  ribbon read from 6 samples. 16 rows over roughly 1.05 m of cloth gives
  link spacing near 0.07 m, finer than the robe hem spacing the solver
  already handles, so stretch at speed stays small.
- Width starts at 0.21 m (`rx` 0.105 each side) and tapers to 0.12 m at
  the tip. Thickness starts at 0.032 m and tapers to 0.018 m. Every ring
  link stays well above the solver zero guard, so rest lengths stay real
  numbers and the shader normal stays finite.
- The drape hangs behind the body. Front is +z in this code, so the
  centre line sits at z -0.170 at the neck and curves to z -0.550 at the
  tip, y dropping 1.515 to 0.615. At mantle hem height the scarf sits
  near z -0.31, clear behind the mantle back edge near z -0.21. At rest
  it reads as a tail down the back. At speed, apparent wind lifts it.
- Two welded rows at the neck fix the ribbon orientation where it leaves
  the wrap. One welded row can still pivot and seed a twist. Two rows
  pin the flat face direction. Head turns move those rows through
  `B_NECK`. The tail rides `B_CHEST`, so looking around leaves the
  streaming part calm.
- Pull strength decays from 18 into the 0.30 shape memory band, the same
  tip value the robe hem uses. Shape memory holds the drape at rest and
  resists collapse into a rope. Wind drag at riding speed overwhelms a
  0.30 pull with ease, so streaming stays free.
- `collide: C_TORSO` only. The torso capsule radius is 0.175, and the
  first free row already sits outside it, so collision acts as a guard
  rail with no visible pop. Arms and legs stay untested, matching the
  cost pattern of every other panel. `groundRows: 0` keeps the tip off
  the terrain clamp. The rider stands on the worm later, and a ground
  clamp would fight the drape whenever the worm runs low.

Hunk 3, append last so panels 0 to 3 keep their meaning everywhere:

```diff
 export function makePanels() {
-    return [makeRobe(), makeMantle(), makeSleeve(0), makeSleeve(1)];
+    return [makeRobe(), makeMantle(), makeSleeve(0), makeSleeve(1), makeScarf()];
 }
```

Hunk 4, one NaN and dt guard line at the top of `ClothSolver.update`:

```diff
     update(dt, fig, ch) {
+        if (!(dt > 0) || !isFinite(ch.velocity.x + ch.velocity.z)) return;
         let h = Math.min(dt, 1 / 30);
```

Why this line earns its place: Verlet carries motion as `pos - prev`.
With dt 0 the step still adds that old motion once per call, so repeated
zero-dt frames walk every garment away from the body. The controller dt
guard from commit 4ebf2bc covers the known title-gate path. This line
covers the cloth directly, and it also stops a NaN velocity from writing
NaN into every bead forever. Existing guards stay untouched: `solveLink`
returns under `d < 1e-7`, collision skips under `d < 1e-6`, capsule length
falls back to `1e-6`.

## Risks, named plainly

- Collapse or twist at speed, the top risk. A ribbon with weak shape
  memory folds into a rope, and a rope spins. Mitigations already in the
  literals: two welded rows, 0.30 tip pull, real thickness, short 1.05 m
  length, fine 0.07 m links. If the gate still shows twist, the first
  tuning move is raising the last four rates 0.34, 0.32, 0.30, 0.30 to
  0.45 each. One line, then re-shoot. Diagonal shear links stay parked
  for a later step.
- NaN. Sources: dt 0 drift, NaN velocity, zero-length ring links, NaN
  skin matrices from upstream. Guards: hunk 4, thickness literals, the
  existing solver guards. A NaN panel clips away and vanishes. It cannot
  paint the frame black, since cloth vertices cover a human-sized area
  and the fragment stage stays opaque. Vanishing scarf plus live scene
  points at cloth. Black frame points upstream, per SNOWFLOW_NOTES.md.
- Reserved WGSL words. Zero shader lines change, so zero new WGSL
  identifiers exist. New JS names are `makeScarf` and `scarf`, both safe.
  The banned list from SNOWFLOW_NOTES.md stays respected by construction.
- warmUp. The scarf joins the existing cloth mesh and `clothMat`, which
  character.js already warms up with `whenReady` behind the loading
  screen, shadow and prepass twins included. `panelParams` already flows
  to all three cloth shaders. Nothing new compiles at first frame.
- Stock materials. None added. The scarf wears the custom WGSL cloth
  material through slot 5, same as robe and mantle. The black-scene
  lesson about Babylon StandardMaterial with no warm-up stays honoured.
- Clipping through mantle or hood. Rest drape clears the mantle by
  roughly 0.08 m. Gusts at standstill may brush it. Cloth on cloth
  collision exists nowhere in the original, and adding it here would
  break the smallest-diff rule. Judge the brush in the screenshot.
- Shadow cost. Render grid 28x56 adds about 3,000 triangles across the
  beauty, shadow, and prepass passes combined per pass set. Solver adds
  192 beads. Both sit well inside the existing budget.

## Screenshot gate criteria, Anthony Chrome, player POV

Shoot four frames: standing at rest, W walk, fast downhill run, hard turn
at speed. Pass needs every line true:

1. Scene alive: sand dunes, golden ridges, hooded character, footprint
   track, SANDWORM title flow intact. Zero black frame.
2. Rest frame: scarf tail visible down the back, flat ribbon width near
   shoulder width, tip above the robe hem, clear of the mantle edge.
3. Fast frame: scarf streams behind and lifts toward horizontal, width
   still reads as ribbon, zero rope twist, zero tip whip through the body.
4. Turn frame: scarf swings wide and settles, face wrap and hood stay
   put, head turn leaves the tail calm.
5. Robe, mantle, sleeves, and stillsuit palette from Step 4a look
   unchanged. Scarf colour matches the face wrap.
6. Scarf shadow tracks the tail on the sand in at least one frame.

Fail signs and first response: rope twist raises tip rates as listed
above. Vanished scarf checks console for the panel budget error and NaN
velocity. Black frame reverts first and investigates upstream second.

## Revert point

Land Step 4b as its own commit after the Step 4a gate passes. Revert
point is that Step 4a commit, the last green screenshot. cloth.js in the
clean tree still matches the original today, so reverting Step 4b means
removing `makeScarf`, the append, the `M_TRIM` import, and the guard line.
One commit, one revert, back to a proven frame.
