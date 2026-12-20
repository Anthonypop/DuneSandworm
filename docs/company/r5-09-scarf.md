# Employee 9, Round 5: Scarf Cloth Study

Scope: read-only study. Sources: pristine `src/character/cloth.js` and cloth
shaders in `~/workspace/snowflow-reference`, prior maps `09-scarf.md` and
`r2-09-scarf.md`, cross-checked against the character pair map
`r3-08-character-debug.md` and pristine `character.js` / `build.js` where the
texture and material slots live. No source files changed. This note is the
only write.

## Teach-back: how the pristine Verlet panels work

Pristine Snow Flow ships four panels and no simulated scarf:
`makePanels()` returns robe, mantle, sleeve0, sleeve1. The only scarf in the
pristine build is a static face wrap lofted in `build.js` on the head bone,
material slot `M_TRIM` (5). A flowing scarf is new work, and the panel system
already has room for it. Details below.

### The panel is a closed tube of particles

Each `ClothPanel` is a grid, `cols` around by `rows` down, and the ring
wraps: column `cols - 1` links back to column 0. Every particle carries a
bind-pose position, one bone index, and a `pinRate`. Rest lengths are
measured from the bind pose in `finalise()`: `restU` around the ring,
`restV` down the panel, `restB` two rows apart for bending. The authored
shape is the rest shape, so pleats baked into the robe and mantle bind pose
survive the solve and travel with the garment.

### Pin rate is the whole garment character

Each frame, every particle gets a kinematic target: its bind position pushed
through its bone skinning matrix, exactly where a rigidly skinned vertex
would sit. `pinRate`, in units of 1/second, says how hard the particle is
pulled toward that target:

- `Infinity`: welded. Waistband, collar, sleeve shoulder. The integrator
  and collision pass skip these particles, and `_anchors` snaps them onto
  the target every iteration.
- 10 to 60: follows the body with a frame or two of give.
- 1 to 5: loose follow. This band reads as cloth.
- 0.2 to 0.5: shape memory only. Stops a free hem collapsing into a rope.

Rate form matters. A per-frame blend factor changes meaning with frame rate.
The anchor pull uses `w = (1 - exp(-rate * h)) / ITERATIONS`, divided by the
iteration count so six constraint passes deliver the table rate once, rather
than six times.

### One solver step, in order

`ClothSolver.update(dt, fig, ch)`:

1. Step size: `h = min(dt, 1/30)`, split into two substeps when `h` exceeds
   `1/55`. Long steps let a hem overshoot through the legs before collision
   sees it.
2. Apparent wind: field wind from settings (`3.2 * S.windStrength`, gusted
   by two sines) minus the character velocity in x and z. Vertical velocity
   is ignored in the pristine solver, so a breach arc gives the cloth no
   extra press or lift. Standing still, gusts keep the robe alive. At surf
   speed, apparent wind does all the streaming work with no special case.
3. Integrate (Verlet): velocity is implicit, `pos - prev`, damped by
   `0.90^(h * 60)`. Acceleration is gravity plus quadratic drag,
   `0.085 * |wind|` times the wind vector, plus small per-particle
   turbulence hashed off the particle index so the garment never pulses in
   unison. Quadratic drag is the load-bearing choice for a scarf: at
   20 m/s apparent wind the drag acceleration is about 34 m/s squared,
   roughly 3.5 times gravity, so cloth lays out behind the rider on its own.
4. Constraints, 6 iterations (`ITERATIONS`), Gauss-Seidel. Each iteration
   runs `_anchors` then `_distance`: ring links and down links at stiffness
   1, bending links at stiffness 0.22 and only on the last 3 iterations.
   Solved hard and early, bending fights the distance links and the garment
   goes stiff. Welded particles have infinite mass in `solveLink`: they take
   none of the correction, so a hem can never drag a waistband off the hips.
   Mass weighting is binary, welded or free, which keeps the inner loop
   cheap.
5. Collision, once after the iterations: push particles out of body
   capsules, then clamp ground rows to terrain height plus 0.012 m.

Capsules: 9 total (torso, two per leg, two per arm), each with a mask bit.
A panel only tests capsules its `collide` mask allows: robe takes torso and
legs, mantle takes torso and both arms, each sleeve takes its own arm. This
masking is a cost control and a behaviour control at once. Ground rows: only
the robe sets `groundRows: 2`, because only its hem can reach the snow and
`heightAt` is a filtered lookup with real cost.

Allocation: none per frame. All state is typed arrays sized in the panel
constructor. Any scarf addition must keep that property.

### Rendering is decoupled from simulation

The render mesh carries no positions. `buildClothMesh` emits
`position = (u, v, panelIndex)`, weave UV, and `aux = (matId, baked AO)`
over a `renderCols` by `renderRows` grid per panel. The three cloth vertex
shaders (beauty `cloth.vertex.wgsl`, shadow `clothDepth.vertex.wgsl`,
prepass `clothPrepass.vertex.wgsl`) all include `snowCharSkin` and call the
same `sampleCloth`, so beauty, shadow, and prepass place the identical
surface by construction.

`sampleCloth` reconstructs the surface with bicubic Catmull-Rom over the
simulated node grid: 16 `textureLoad` taps per vertex, u wrapping around
the tube, v clamping at the top and bottom edges. Tangents come from the
basis derivative in the same taps, and the normal is `normalize(cross(pv,
pu))`, ordered to point away from the body. This is why a coarse sim grid
renders smooth: visible tessellation costs vertices only, and doubling it
costs the solver nothing. The fragment stage is shared with the body,
`char.fragment.wgsl`, keyed by the material slot in `aux.x`.

Two consequences for a scarf. First, the tube assumption is baked into the
shader: `clothNode` wraps u modulo cols. An open ribbon panel would sew its
two long edges together across the wrap. A scarf must be authored as a
flattened closed tube, wide across and thin through, exactly as the round 1
map did (0.21 m across, about 0.03 m through). Second, the normal comes from
the reconstructed surface, so a collapsed ring yields a zero or NaN normal.
The round 1 shader added an up-vector fallback for that case. Pristine has
no guard, and a NaN normal damages one panel, as covered in the verdict
below.

## Texture rows and slots: the hard limits

All per-frame transforms ride one RGBA32F texture, 48 by 64 texels
(`TEX_W`, `TEX_H` in pristine `character.js`), uploaded once per frame:

- Rows 0 to 3: bone skinning matrices, column equals bone index, row equals
  matrix column.
- Rows 4 and beyond (`CLOTH_ROW0 = 4`): cloth node positions, one rectangle
  per panel, `cols` wide by `rows` tall, stacked in `makePanels()` order.
  `character.js` assigns each panel its `nodeRow` and throws at construction
  if a panel is wider than 48 cols or the stack runs past row 64. Overflow
  is a loud boot failure with a named error, never a silent visual bug.
- `panelParams`: a uniform array of 6 vec4 slots, declared
  `array<vec4f, 6>` in all three cloth vertex shaders, holding
  `(nodeRow, cols, rows, 0)` per panel. The shader indexes it with
  `position.z`, the panel index baked into the render mesh. Panel order in
  `makePanels()`, mesh build order, and `panelParams` order must agree.
  Appending a panel last keeps indices 0 to 3 stable.
- Material slots are a separate budget: 8 palette slots in `character.js`,
  indexed by `aux.x`. Slot 5 is `M_TRIM`, already labelled trim and scarf in
  the pristine palette, already used by the static face wrap. A simulated
  scarf needs no new material slot and no palette change to render.

Pristine usage: robe 12 rows, mantle 7, sleeves 8 and 8, total 35 panel
rows plus 4 bone rows equals 39 of 64. Headroom is 25 texture rows, 2 panel
slots of 6, and 12 columns of width (widest panel is the robe at 36 of 48).
The round 1 and 2 maps spent part of that headroom on a longer robe (13
rows), longer cloak (10 rows), and the scarf (16 rows), landing at 59 of 64
with 5 panels. Both baselines leave room for the scarf proposed below.

## Load-bearing counts

Pristine panels:

| Panel | Sim grid | Particles | Render grid | Render verts | Triangles |
|---|---|---|---|---|---|
| Robe | 36 x 12 | 432 | 72 x 32 | 2,409 | 4,608 |
| Mantle | 28 x 7 | 196 | 64 x 22 | 1,495 | 2,816 |
| Sleeve x2 | 10 x 8 each | 80 each | 26 x 20 | 567 each | 1,040 each |
| Total | 35 rows | 788 | | 5,038 | 9,504 |

Solver load per substep: 2,112 distance links per iteration across all
panels (ring plus down plus bending), 6 iterations, anchors over 788
particles per iteration. Collision tests each free particle against only
the capsules its mask allows, at most 5 capsules for the robe. These counts
are tiny. The scarf in the round 1 map added 192 particles and 540 links,
about a quarter more solver work, and its headless harness held stable from
rest to 45 m/s apparent wind with arc length steady at 1.71 to 1.79 m.
Vertex cost is 16 texture taps per cloth vertex in each of the three
passes. Render rows are the knob for weave detail and silhouette, sim rows
are the knob for drape. Keep them separate in any tuning talk.

Numbers that carry behaviour and should change only with a test attached:
`ITERATIONS` 6, bending stiffness 0.22 on the last 3 iterations, drag
coefficient 0.085, damping base 0.90, gravity 9.81, substep split at
`1/55` with the `1/30` cap, capsule radii (torso 0.175, thigh 0.125, shin
0.098, upper arm 0.078, forearm 0.068), and each panel pin rate table. The
robe table runs Infinity down to 0.3 at the hem. The mantle runs Infinity
down to 0.45. Sleeves stay tight (50 down to 9 along the arm) and loosen
only past the wrist, 5 then 1.2 at the cuff, because a fully free sleeve
slides off the elbow.

## Black-scene verdict

Cloth is cleared. It cannot produce the uniform near-black frame with live
HUD, for four independent reasons:

1. Scale. Every panel is human sized, under half a metre across and under
   two metres long. Nothing in the cloth path is fullscreen, camera sized,
   or screen aligned. The vertex shaders only place garment vertices. The
   fragment stage is the shared character fragment, opaque with alpha 1.
2. NaN direction. If skin matrices go NaN, cloth targets go NaN and panels
   project to NaN clip space. NaN vertices get clipped and the garment
   vanishes. Vanishing is the opposite failure from covering the frame.
3. Budget failures are loud. Panel width past 48 cols or rows past 64 throw
   named errors at construction in `character.js`. The game would stop at
   boot with a message, matching the loading stage design, rather than
   render black with a running timer.
4. The character pair already traced the root cause elsewhere.
   `r3-08-character-debug.md` ranks the dt 0 title gate first: controller
   acceleration divides by zero, `lean` and `carve` go NaN, camera roll
   inherits NaN, the view matrix goes NaN, and every vertex in every system
   clips away, leaving clear colour under a live DOM HUD. In that chain the
   cloth is a downstream victim through NaN skin matrices, alongside the
   figure and the wake. Fixing cloth lines would leave the frame black.
   The fix belongs in the controller acceleration guard and the title gate,
   owned by the character and main pair.

One caution for sequencing: a scarf added before that fix inherits the same
NaN targets and vanishes with the rest of the figure. Judge the scarf only
after the lean fix lands, or in shot mode where the title gate is bypassed,
and judge it with a player POV screenshot per the standing gate rule.

## Smallest Step 4 scarf diff, inside the existing panel budget

One file, `src/character/cloth.js`. No solver change, no shader change, no
`character.js` change, no texture resize, no new material slot.

1. Import `M_TRIM` from `./build.js` alongside the existing `M_ROBE` and
   `M_MANTLE`. `B_NECK` and `B_CHEST` are already imported from
   `./figure.js`.
2. Add one `makeScarf()` panel maker, following the robe and mantle shape:
   - Grid 12 cols by 16 rows, render grid 28 by 56. Flattened tube, about
     0.21 m across and 0.03 m through, tapering to a soft point at the tip.
     Twelve columns give six samples per flat face, enough for the
     Catmull-Rom surface to hold the ribbon read. Sixteen rows over about
     1.8 m of cloth gives roughly 0.12 m link spacing, close to the robe
     hem spacing the solver already handles.
   - Bind pose drapes back and down in a shallow S from the neck, tip behind
     the knees. Shape memory holds the drape at rest, apparent wind streams
     it at speed. The round 1 harness measured this exact shape stable to
     45 m/s, so Step 4 reuses proven dimensions instead of inventing new
     ones.
   - Bones: wrap rows on `B_NECK`, tail rows on `B_CHEST`, so head turns
     leave the streaming tail alone.
   - Pin rates: Infinity at the wrap, then a decaying table into the 0.2 to
     0.5 shape memory band at the tip. This table is the primary tuning
     surface. Lower tip rates stream freer and collapse easier at rest.
   - `matId: M_TRIM`, so scarf, face wrap, and trim read as one garment set
     from slot 5. Colour work stays with the palette owner.
   - `collide: C_TORSO` only, `groundRows: 0`. The rider stands on the worm
     back, so a terrain clamp would fight the drape whenever the worm runs
     low. Cloth on cloth collision stays out, matching every pristine
     panel.
   - Weave and AO fields in physical metres, hem AO near 0.55, matching the
     robe convention.
3. Append `makeScarf()` last in `makePanels()`. Indices 0 to 3 keep their
   meaning in the mesh, `panelParams`, and texture stack.

Budget after the diff, pristine baseline: 5 panels of 6 slots, panel rows
35 plus 16 equals 51, plus 4 bone rows equals 55 of 64, widest panel still
the robe at 36 of 48 cols. Headroom left: 1 panel slot, 9 texture rows.
If the round 1 robe and cloak enlargements land in the same step, the total
is 59 of 64, still inside budget with 5 rows to spare. Either way the
construction-time guards in `character.js` verify the fit at boot.

Deliberately left out of Step 4, each a later step with its own screenshot:
per-panel drag, flutter, lift, and damping fields; diagonal shear links;
adaptive iterations and extra substep tiers; the vertex shader tip gradient,
backlit lift, and woven border from rounds 1 and 2; vertical apparent wind
for breach arcs. The pristine quadratic drag already streams cloth at worm
speed, and the round 1 stability work only becomes necessary if the POV
gate shows stretch, rope twist, or tip whip at full speed. Acceptance for
Step 4: build passes, boot reaches gameplay with finite lean and roll, and
a chase POV screenshot shows the scarf draped at rest and streamed flat at
speed, clear of the cloak, with no panel vanishing.
