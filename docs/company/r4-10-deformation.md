# Employee 10, Deformation Buffer, Round 4

Role per COMPANY.md: inspect `src/terrain/deformation.js`,
`src/shaders/deformSim.fragment.wgsl`, and `src/shaders/lib/deform.wgsl`
line by line. Owned diff: none until green. Trench depth proposal comes
later, gated on the step 3c screenshot, revert point is the last green
commit. This report proposes no code change for steps 1 and 2.

Files read in full: deformation.js (295 lines), deformSim.fragment.wgsl
(242 lines), lib/deform.wgsl (74 lines). Caller and consumer files were
grepped only to ground the channel table and the trench numbers:
`src/character/snowContact.js`, `src/terrain/terrain.js`,
`src/core/settings.js`, `src/shaders/snow.fragment.wgsl`,
`src/shaders/terrainPrepass.vertex.wgsl`.

## Buffer map

### Geometry and storage (deformation.js lines 1 to 127)

- One persistent terrain state field, centred on the player, covering
  `COVERAGE = 80` metres square (line 38). Resolution is
  `max(512, S.deformResolution)` (line 51): 2048 texels across by default
  and on the high preset, 1024 on balanced. Texel size is 3.9 cm at 2048
  and 7.8 cm at 1024 (line 53).
- Two RGBA16F render targets ping-pong (lines 79 to 80, 99 to 127). Half
  float is a deliberate bandwidth choice: channel values sit near plus or
  minus 1 metre, where half float resolves well under 0.1 mm.
- Each target: bilinear sampling, wrap addressing on both axes, no
  mipmaps, `refreshRate = 0` so rendering is manual, `autoClear = false`
  because the sim pass writes every texel unconditionally.
- Addressing is toroidal. A texel stores state for a world position taken
  modulo the 80 m window, so following the player needs zero copying. The
  wrap seam sits at the window edge, far from the player.
- Brush staging is one preallocated `Float32Array` of
  96 brushes x 3 rows x 4 floats (lines 41 to 42, 62), exposed to the GPU
  as a 96 x 3 float `RawTexture`, nearest sampling, clamp addressing
  (lines 65 to 76). Zero allocation per frame.

### Brush write API (deformation.js lines 129 to 180)

`brush(x, z, radius, depth, berm, compression, ice, yaw, elongation, edge)`
queues one stamp for the current frame. Positions are absolute world
metres; the shader wraps them into the window. Guards: calls past 96
brushes in one frame drop silently, radius at or below zero drops, and a
brush farther than half the window plus twice its radius from the centre
drops (lines 148 to 154).

Staging layout, one column per brush, matching deformSim lines 37 to 40:

| Row | Contents |
|-----|----------|
| 0 | worldX, worldZ, radius (short axis, metres), elongation (long axis multiple, 1 = round) |
| 1 | cos yaw, sin yaw, depression amount, berm amount |
| 2 | compression, ice, edge roughness (default 1), seed from position |

The seed `(x * 0.37 + z * 0.71) % 100` (line 177) decorrelates rim wobble
and berm grain between stamps, so a line of prints avoids one repeated
silhouette.

Writers today: snowContact footfalls, walking scuff, and the three-brush
surf groove with side berms, plus spells (bloom, crystallize, ribbon,
sweep, vortex). Every surface mark in the game flows through this one
write path.

### Per-frame update (deformation.js lines 182 to 248)

1. Window centre snaps to texel boundaries (lines 194 to 196). An
   unsnapped centre would shift the toroidal mapping by a fraction of a
   texel each frame and the whole field would crawl.
2. Brush texture uploads when brushes were queued or a previous busy
   frame left a dirty tail; unused slots get radius 0 as a safety net
   (lines 200 to 202, 237 to 248).
3. Relaxation time banks on the CPU and spends in steps of at least
   `RELAX_STEP = 0.4` seconds (lines 44 to 45, 204 to 212). Reason: a
   400 second decay at frame cadence asks for a change under one
   half-float ULP, and rounding would turn it into a roughly ten second
   decay. Most frames therefore pass `dt = 0` to the shader, and every
   relax term is an exact no-op at `dt = 0`.
4. Uniforms set per dispatch (lines 217 to 227): previous target,
   centre, previous centre, size, resolution, banked `dt`, brush count,
   `S.refillRate`, `maxDepth = 0.55 * S.deformDepth`,
   `maxBerm = 0.34 * S.deformBerm`, wind angle from `S.windDirection`.
5. One render of the write target, then the ping-pong flips, the brush
   count resets, and the fresh target becomes `this.texture` for the
   terrain to bind (lines 229 to 234). Terrain simulates first and binds
   second, so marks land in the same frame they were stamped.

### Warm-up and teardown (deformation.js lines 250 to 295)

`warmUp()` compiles the pass and zeroes both targets behind the loading
screen. It runs two passes with the previous centre offset by 1e6 metres,
so every texel reads as newly scrolled in and the shader writes zero
through the normal code path. `dispose()` frees both targets and the
brush texture.

### Sim pass (deformSim.fragment.wgsl)

One full-screen fragment pass per frame, four jobs in fixed order
(lines 1 to 28):

1. Scroll (lines 87 to 103). `texelWorld` recovers the world position a
   texel stands for, choosing the branch nearest the window centre
   (lines 70 to 73). A texel outside last frame's window just wrapped in
   from the trailing edge, so it starts at zero and skips relaxation.
   Inside texels load centre plus four neighbours at one texel offsets.
2. Relax (lines 105 to 177), all terms scaled by the banked `dt`:
   - Diffusion, five-point Laplacian. Depression coefficient
     `min(0.22, 0.004 * k)` and berm coefficient `min(0.22, 0.012 * k)`,
     where `k = clamp(refillRate * dt, 0, 1)`. Berms diffuse three times
     faster than trench floors, so a trail softens from its edges inward.
   - Wind infill: state mixes toward the upwind neighbour sampled 1.6
     texels upwind, weight `min(0.2, 0.002 * k)`, depression at 0.6 of
     that weight. One-sided fill reads as weather.
   - Slump: `min(berm, dep) * min(0.6, 0.002 * refillRate * dt)` leaves
     both channels together, so piled mass falls back into its own hole
     and an isolated berm survives until diffusion takes it.
   - Decay, exponential, time constants at `refillRate = 1`: depression
     400 s, berm 250 s, compression 300 s, ice 900 s (lines 170 to 177).
3. Splat (lines 180 to 230). Each brush loads its three rows, wraps the
   offset into the window, and rejects cheaply past a reach of
   `radius * max(elongation, 1) * 1.6`. Survivors rotate into brush space,
   squash the long axis, and cut off past normalised distance 1.55.
   Profile: depression core is `1 - smoothstep(0.42, 1.0, dn)`, a flat
   floor with a fast shoulder. Berm is a Gaussian ring centred at
   normalised distance 1.04, just outside the rim, multiplied by noise
   grain between roughly 0.72 and 1.28. Angular noise wobbles the rim
   radius by up to 22 percent, scaled by the brush edge value. Depression,
   berm, and compression add; ice takes a max.
4. Clamp (lines 232 to 241). Depression caps at `maxDepth`, berm at
   `maxBerm`, compression and ice at 1. The cap is what stops a standing
   surfer digging an unbounded pit. Output is `vec4f(dep, berm, comp, ice)`.

### Read side (lib/deform.wgsl, 74 lines)

Three functions, shared by every consumer so all passes agree on vertex
placement:

- `deformUV` (lines 16 to 18): `fract(worldXZ / size)`, the toroidal wrap.
  The sampler must be in wrap mode.
- `deformFalloff` (lines 26 to 29): authority fades from full at 0.80 of
  the half window to zero at 0.96, measured on the larger axis (Chebyshev
  distance). With an 80 m window, full strength reaches 32 m from the
  player and zero lands at 38.4 m, before the seam. The fade hides the
  straight window edge.
- `deformHeight` (lines 53 to 74): net height `(berm - depression)`,
  gathered with a 3 x 3 binomial filter, taps spaced one clipmap vertex
  spacing apart, then multiplied by a caller scale and the falloff. The
  filter removes detail the current vertex lattice cannot carry, which
  keeps the surf groove from tearing into triangular peaks when a clipmap
  ring boundary slides across it. Vertices outside the falloff return
  zero before any fetch, so the 870 m clipmap pays almost nothing.

Consumers found by grep: snow.vertex (beauty displacement),
terrainDepth.vertex (shadow depth, so carved ground self-shadows),
terrainPrepass.vertex (same displacement, plus a direct ice-channel read
feeding a reflection mask), and snow.fragment (direct channel reads,
gradient by central difference for normals, berm and depth shading terms,
and the deform debug view showing `vec3f(depth * 2.5, berm * 5.0,
compression * 0.6)`).

One scaling detail matters for later tuning. The sim caps depression at
`0.55 * S.deformDepth`, and terrain.js passes `S.deformDepth` again as
the read-side height scale. Raising `deformDepth` therefore raises both
the stored cap and the displayed height, and a saturated trench grows
with the square of the setting. Berm caps scale with `S.deformBerm` on
write, while read height scales berm with `S.deformDepth` as well.
Defaults are all 1.0 (settings.js lines 55 to 59), so today the stored
caps read directly as metres: 0.55 m depression, 0.34 m berm.

## Channels

| Channel | Meaning | Units and range | Write rule | Decay at refill 1 | Read use |
|---------|---------|-----------------|------------|-------------------|----------|
| R | Depression depth, positive = pushed down | Metres, 0 to `0.55 * deformDepth` | Brush adds `depth * core` | 400 s, slowest diffusion | Subtracted in net height, gradient for normals, darkening and occlusion in fragment |
| G | Displaced mass, positive = piled up | Metres, 0 to `0.34 * deformBerm` | Brush adds `berm * ring * grain` | 250 s, diffusion 3x R, slumps into R | Added in net height, gradient, loose-surface albedo and roughness shift in fragment |
| B | Compression, packed surface | 0 to 1 | Brush adds `compression * core`, clamped | 300 s | Fragment surface state: denser, darker, tighter specular, less scatter |
| A | Ice, refrozen glaze | 0 to 1 | Brush takes max of `ice * core` | 900 s, near permanent in a session | Fragment reflectivity, prepass reflection mask |

Channel order and meaning are load-bearing across five shader files.
Renaming a channel's meaning, for example ice becoming wet sand or spice
residue, needs one coordinated diff across deformSim, snow.fragment, and
terrainPrepass, owned with employees 9 and 21 at step 3d at the earliest.
Step 3c keeps all four meanings and changes colour and depth feel only.

## Later trench proposal (step 3c and after, none until green)

Current surf groove numbers, from snowContact.js: groove radius
`SURF_WIDTH = 0.30` m, elongation 2.6, depth stamp `1.20 * k` and berm
stamp `0.30 * k` per frame, where `k = min(moved, 0.6) * surf * speedK`.
Side berm brushes sit at `0.30 * (1.5 + 0.5 * fast)` metres out, radius
0.285 m, berm-only stamps weighted toward the outside of a carve. Stamps
accumulate per metre travelled, so a sustained run saturates the 0.55 m
depression cap and the 0.34 m berm cap. In practice the caps, set in
deformation.js lines 225 to 226, are the trench depth control.

Sand reads differently from snow: dry sand trench walls slump toward the
angle of repose, berms spread low and wide, and wind refill is visible.
Proposal, as separate one-variable diffs, each with its own commit and
step 3c screenshot, in this order:

1. Shallower caps, this employee's file. `maxDepth` factor 0.55 to 0.40
   and `maxBerm` factor 0.34 to 0.26 (deformation.js lines 225 to 226).
   `S.deformDepth` stays 1.0, so the read scale stays 1.0 and the change
   is linear and predictable. Expected read: a 40 cm trench floor with
   26 cm walls, closer to sand a board can actually displace.
2. Faster heal, settings value with employee 3. `refillRate` 1.0 to 1.5
   shortens time constants to roughly 267 s depression, 167 s berm,
   200 s compression, 600 s ice, and strengthens diffusion, wind infill,
   and slump together. Watch footprints in the same shot; if prints die
   too fast, revert this one and take item 3 alone.
3. Faster berm collapse, deformSim only. Berm diffusion coefficient
   0.012 to 0.018 (line 120) or slump rate 0.002 to 0.003 (line 145),
   one line per commit. Walls melt into the trench while the floor holds.
4. Wider groove, employee 11's file. `SURF_WIDTH` 0.30 to 0.38 m in
   snowContact.js; side berm offset and radius scale from the same
   constant, so the whole trench widens in one value. Pair with item 1
   only after each has passed a shot alone.

Worm trench, step 3e and 3f era, reusing the same brush path: the worm
body stamps three brushes per frame in the surf pattern, one groove brush
at radius 1.2 to 2.0 m with elongation 2 to 3, depth scaled by distance
travelled in the `k` pattern from snowContact, plus two berm-only side
brushes. Compression near 0.5, ice 0, edge 1.0 for torn sand. Budget is
safe: 3 of 96 brush slots. Two hard limits to accept before reaching for
structural change: the depression cap from item 1 also caps the worm
trench unless the cap rises again, and falloff fades any trench past
32 m from the player, so a long worm scar behind the player disappears
at 38.4 m. Growing `COVERAGE` to 160 m would double texel size to 7.8 cm
at 2048 and leave a 20 cm boot print under three texels wide, which
kills rim detail. Keep 80 m and accept the fade first; revisit only with
a resolution increase and a performance measurement from employee 30.

Frozen in all of the above: toroidal addressing, ping-pong targets,
relax banking, brush texture layout, channel order, the binomial read
filter, and the falloff shape. Those carry the no-swim, no-tear, and
same-frame guarantees the rest of the terrain depends on.

Verification at the step 3c gate: parent screenshot in Anthony Chrome of
a straight surf run, a hard carve showing the outside berm, a stop at
speed showing the clamp floor, and a backtrack over a minute-old trench
showing refill. The deform debug view (`debugView: "deform"`) gives the
channel check in the same session: red trench floor, green berm walls,
blue compression core.
