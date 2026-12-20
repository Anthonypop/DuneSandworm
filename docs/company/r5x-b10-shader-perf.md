# R5X B10 Shader performance: cost per system and quality scaling plan

Scope: pristine code in `~/workspace/snowflow-reference` only. Read only apart
from this note. No owned files edited. All costs below are estimates from code
structure: pass count, target sizes, pixel coverage, loop counts, texture taps
and geometry counts. The VM has no WebGPU adapter, so no measured frame times
exist in this note. Treat every number as a ranking tool for scaling decisions,
then confirm on Anthony desktop Chrome with the overlay GPU timer
(`stats.gpuMs`, fed by WebGPU timestamp queries in `src/main.js`) and the
median and p99 frame times in `src/core/perf.js`.

## 1. Reference frame and method

Reference: 1920 by 1080, resolutionScale 1.0, pristine defaults. That means
preset ultra, deformResolution 2048, and taa, ssr, dof, bloom, grain and
sharpen all true. One unit below equals one percent of that frame GPU cost in
typical riding gameplay, with spells idle unless stated. Ranges cover camera
angle (sky share), spell activity and spray density, which move coverage a lot.

Two structural facts drive almost everything:

1. The terrain mesh is drawn five times per frame: three shadow cascades, one
   depth prepass, one beauty pass. It holds 166,468 quads (332,936 triangles)
   across 8 clipmap rings of 160 by 160 quads, with 207,368 lattice vertices.
   Every terrain vertex runs the clipmap placement plus a 4 tap bicubic height
   fetch (`sampleHeightBicubic` in `lib/clipmap.wgsl`), so terrain vertex work
   alone runs near one million vertex invocations per frame before fragment
   work starts.
2. Fixed size targets ignore resolutionScale. Shadow cascades stay 3 by
   2048 by 2048 (12.6 Mtexels) and the deformation sim stays 2048 by 2048
   (4.2 Mtexels, twice a 1080p frame) at every render scale. Lowering render
   scale shrinks beauty and post work only. Fixed passes set the floor.

## 2. Cost per system, ranked

| Rank | System | Est. share | Why, from the code |
| --- | --- | --- | --- |
| 1 | Terrain beauty fragment (`snow.fragment.wgsl`, 598 lines, 7 includes) | 28 to 40 | Covers roughly 60 to 85 percent of pixels. Per pixel: aux tap, filtered fine terrain, 5 deform taps inside the 80 m window, up to 3 detail normal scales (triplanar on steep faces, up to 9 taps), cavity tap, glints, subsurface, sky LUT tap, 4 spell lights, aerial perspective, plus PCSS shadow at 8 blocker taps plus 12 filter taps, doubled in cascade cross-fade bands. |
| 2 | Post chain, 9 passes (`postChain.js`) | 15 to 25 | Five full resolution passes (ssr, taa, dof, composite, sharpen) plus shafts and bloom at quarter and sixteenth resolution. Detail in section 3. Every pass stays attached when toggled off and becomes a full screen copy, so a disabled pass still costs bandwidth. |
| 3 | Shadow cascades (`shadows.js`, depth vertex shaders) | 8 to 14 | Three 2048 square R32F targets with depth buffers, cleared and rasterised every frame. Casters: terrain in all 3 cascades, character body and cloth in 2, wake in 2, crystals in 2. Fragment work is trivial; vertex displacement, rasterisation of 333k terrain triangles three times, and target bandwidth carry the cost. |
| 4 | Deformation sim (`deformSim.fragment.wgsl`) | 5 to 10 | One full pass over 2048 by 2048 RGBA16F every frame: 5 neighbour taps, an upwind tap, scroll and relax maths, then a brush loop over live brushes (cap 96). Minimum traffic is about 67 MB read plus write per frame, about 4.0 GB/s at 60 fps, before tap overhead. At 1024 the same maths costs one quarter. |
| 5 | Depth prepass (`depthPass.js`, prepass vertex shaders) | 3 to 6 | Full resolution RGBA16F, nearest sampling, terrain plus character, wake and crystal casters re-run their displacement vertex shaders. Cheap fragment, real vertex and bandwidth cost. Feeds TAA, SSR, DOF and shafts, so it cannot be cut while any of those stay on. |
| 6 | Sky beauty (`sky.fragment.wgsl`) | 1 to 5 | Sky pixels only, so cost tracks horizon height in frame. One LUT tap plus mountain ridge noise. The expensive scattering integral (32 view steps, 8 light steps per step, in `lib/atmosphere.wgsl`) runs only in the 512 by 256 LUT bake, and only when the sun moves. Amortised cost per frame is near zero. |
| 7 | Wake (`wake.fragment.wgsl`, 311 lines plus `lib/wake.wgsl`) | 1 to 4 | Small mesh (128 by 18 grid, two sides, about 8.6k triangles) with a heavy fragment: PCSS shadow, spell lights, atmosphere. Cost tracks how much of the near field the trench wall fills. Also drawn into 2 cascades and the prepass. |
| 8 | Spray particles (`spray.fragment.wgsl`, capacity 5120 quads) | 1 to 5 | Alpha blended, no depth write, back faces drawn. Fragment runs PCSS, spell lights and atmosphere per covered pixel, with overdraw in dense plumes. Idle cost is small; carve and spell bursts set the peak. CPU pool update over 5120 slots is separate and already timed as cpu wake+spray. |
| 9 | Character, cloth and fur (`char`, `cloth`, `fur` shaders) | 1 to 3 | Heavy fragment per pixel (329 line char fragment, same lighting includes) over tiny coverage. Fur is the spike risk: 22 hood shells plus 18 cuff shells, alpha tested, drawn double sided, plus cloth and body in 2 cascades and the prepass. Cost grows fast when the camera closes in. |
| 10 | Spells: water body and crystals (`water`, `crystal` fragments) | 0 idle, 3 to 8 active | Transparent, double sided, so near and far walls both shade. Water fragment is 359 lines with absorption, refraction style taps, PCSS and spell lights. Crystals cap at 96 instances of 13 verts, cheap geometry, pricey fragment. Idle cost is the spell light loop taxed on every receiver, counted inside ranks 1, 7, 8 and 9. |
| 11 | One time bakes | Load only | Height 4096, aux 2048, detail 1024, sky LUT 512 by 256 plus 64 by 32 SH copy. All manual refresh. They cost boot time and VRAM, zero frame time. Keep it that way: any new bake belongs behind the loading screen. |

Embedded taxes worth naming, because they hide inside the big ranks:

- PCSS shadow lookup: 20 taps per receiver pixel, 40 in cross-fade bands.
  Terrain, wake, spray, character, water and crystals all pay it. This is the
  single largest tap count in the frame.
- Spell lights: `SPELL_LIGHT_MAX` is 4, and three receiver functions loop over
  all 4 with an early continue on zero attenuation. Idle spells still cost the
  loop and uniform reads on every terrain pixel.
- Aerial perspective and atmosphere terms run per receiver pixel in every
  beauty fragment. Cheap individually, paid five or more times over through
  overdraw and coverage.

## 3. Post chain split

Pass sizes from the table at the top of `postChain.js`. Babylon sizes a pass
by the texture of the pass after it, so declared ratios read backwards; the
render sizes below are the effective ones.

| Pass | Renders at | Work per pixel | Est. share |
| --- | --- | --- | --- |
| ssr | Full | Early out unless the prepass specular mask is set (ice). March is 28 steps plus 5 refine steps where it runs. | 0.5 to 1 idle copy, 3 to 6 on ice heavy frames |
| taa | Full | 9 current frame taps for the neighbourhood clamp, 5 history taps, depth tap, reprojection maths. RGBA16F history read plus write. | 4 to 7 |
| shafts | Quarter | 24 depth steps toward the sun, gated by sun on screen. | 0.5 to 1.5 |
| bloomA, bloomB, bloomC | Quarter, sixteenth, sixteenth | 13 tap downsample twice, 9 tap tent blur. | 1 to 2 total |
| dof | Full | Gather of 16 taps times 2 textures, gated by circle of confusion; most pixels early out. | 1 to 2 typical, more with far field in frame |
| composite (tonemap) | Full | AgX or ACES curve, bloom near and far taps, shafts tap, grain hash, vignette, plus 6 extra scene taps for speed streaks while riding. | 3 to 5 |
| sharpen | Full, 8 bit | 5 taps. | 0.5 to 1 |

Post total 15 to 25 follows from five full resolution RGBA16F passes. Each
full pass at 1080p moves at least 16.6 MB in and 16.6 MB out, so the chain
floor is bandwidth, and it scales with the square of resolutionScale.

## 4. What scales with what

| Knob | Scales | Does not scale |
| --- | --- | --- |
| resolutionScale | Beauty fragments, prepass, all post passes, overdraw. Pixel work follows scale squared: 0.85 gives 72 percent, 0.7 gives 49 percent, 0.6 gives 36 percent. | Shadow cascades, deform sim, vertex counts, bakes. |
| deformResolution | Deform sim pass and its bandwidth, quadratically. 2048 to 1024 saves about 4 to 7 units; 1024 to 512 saves about 1 to 2 more. | Everything else. Read once at construction, so a live switch needs a rebuild or a boot time pick. |
| ssr, dof toggles | The march and gather work. The pass copy remains. | Prepass, which TAA and shafts still need. |
| taa toggle | History taps and jitter. The copy remains, and glints and shadow rotation lose their resolver, so aliasing rises. | Post bandwidth floor. |
| Shadow map size | Cascade raster and bandwidth, quadratically. Halving far cascades saves roughly 2 to 4 units. | PCSS tap count in receivers. Needs plumbing first, section 5. |
| PCSS tap counts | Every receiver fragment, linearly in taps. 8 plus 12 down to 4 plus 8 cuts shadow lookup taps by 40 percent. | Cascade rendering. |
| Particle and spray density | Spray coverage and overdraw. | Pool capacity and CPU scan. |
| Spell activity | Water and crystal coverage, spell light attenuation work. | The 4 light loop itself. |

## 5. Quality scaling plan

Keep pristine defaults as the top tier. Tiers are deltas over defaults, and
every tier lists the full cost key set, so switching up restores what
switching down lowered. The pristine table has a restore flaw: ultra is an
empty object, so balanced then ultra restores nothing. Fix that first, with
ultra listing the default value of every cost key. Boot behaviour stays
identical because the listed values equal the defaults.

Proposed tiers, using existing keys first, then new plumbing in order:

| Tier | resolutionScale | deformResolution | ssr | dof | taa | shafts | bloom | grain | sharpen | Est. frame vs ultra |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Ultra (pristine defaults) | 1.0 | 2048 | on | on | on | on | on | on | on | 100 |
| High | 1.0 | 1024 | on | on | on | on | on | on | on | 93 to 96 |
| Balanced | 0.85 | 1024 | off | off | on | on | on | on | on | 68 to 78 |
| Low | 0.65 | 512 | off | off | on | off | on | off | on | 45 to 58 |
| Potato (integrated GPU rescue) | 0.5 | 512 | off | off | off | off | off | off | on | 32 to 45 |

Notes on the choices:

- TAA stays on down to Low. It resolves the glint hash and the PCSS rotation
  noise by design, and it lets a 0.65 render scale read far better than the
  pixel count suggests. Sharpen stays on for the same reason; it is the
  cheapest pass in the chain.
- Bloom stays on at Low. At quarter and sixteenth resolution it costs 1 to 2
  units and carries sun and glint glow identity.
- Grain off at Low saves little GPU and removes noise that low resolution
  TAA then has to fight. Keep the toggle honest in the overlay either way.
- Exposure, sun, fog and tonemap stay out of every tier. Tiers differ in
  cost and sharpness, never in light.

New plumbing, ranked by saving per unit of risk. Each item is a proposal to
the owning department or CEO, since B10 writes notes only:

1. PCSS tap tier define. Pass blocker and filter counts as shader defines
   per tier (ultra 8 plus 12, balanced 6 plus 10, low 4 plus 8). Saves on
   every receiver at once. Risk: shadow edge noise at low counts, partly
   hidden by TAA. Needs material rebuild on tier switch, or a uniform loop
   bound with a hard cap.
2. Shadow cascade sizes per tier, far cascades first (2048, 1024, 1024 at
   balanced; 1024, 512, 512 at low). Prerequisite: `shadowTexel` is baked
   as 1/2048 into every receiver material today, so texel size must move
   into per cascade params and the lookup must read it from there before
   any size changes. Splits stay 26, 95, 330 at every tier; the 0.88 CPU
   overlap and the 12 percent shader cross-fade are coupled to them.
3. Detail normal scale count by distance tier. Terrain fragment already
   fades three scales by footprint; a low tier define can drop the finest
   scale and the triplanar branch on steep faces. Saves taps on the largest
   coverage surface in the game.
4. Spell light cap by tier (4 ultra, 2 low) as a define shared by
   `lib/spellLights.wgsl` and the CPU uniform packer. Small saving, zero
   visual change while fewer spells run than the cap.
5. Fur shell count by tier (22 plus 18 ultra, half at low). Shells are
   geometry, so this needs a rebuild path or prebuilt LOD meshes. Only
   worth it if close camera frames show up in p99.
6. Terrain ring count or grid size by tier. Largest vertex saving available
   and the riskiest: clipmap morph bands, deform coverage and shadow fit
   all assume the current lattice. Last resort, behind a screenshot gate.

Dynamic resolution, after tiers exist:

- Drive resolutionScale from `stats.median` and `stats.p99` plus
  `stats.gpuMs` where timestamp queries exist. Step by 0.05 inside the tier
  band (for example balanced 0.7 to 0.95), with a hold time of about one
  second and separate up and down thresholds, so the scale settles instead
  of hunting.
- Call `post.resetHistory()` on every scale change, since history and
  reprojection assume the old size. The resize observer already clears
  history validity; a scale change through hardware scaling needs the same
  treatment verified.
- Never change deformResolution or shadow sizes dynamically. Both are
  construction time sizes with rebuild costs and visual pops. They belong
  to the boot tier pick.

Worm headroom: the pristine frame has no worm. A segmented worm body with a
fragment in the wake class (PCSS, spell lights, atmosphere) at 5 to 15
percent coverage lands near 2 to 6 units, plus cascade and prepass draws if
it casts. Balanced tier savings (about 22 to 32 units) cover that with room
to spare. Budget rule for B department: every new shader feature states its
coverage, tap count and tier behaviour in its note, and Medium class tiers
stay playable on a mid GPU.

## 6. Verification plan on real hardware

1. Fresh load per tier on Anthony desktop Chrome. Record overlay GPU ms,
   median, p99, draw calls, at a fixed viewpoint, then while riding, then
   with each spell active. Compare against the ranges in section 2 and
   correct this note with measured shares.
2. Toggle one system at a time through the overlay (ssr, dof, taa, shafts,
   bloom) and record GPU ms deltas. Remember the copy floor: a toggle delta
   understates full pass removal.
3. Switch tiers down then up in one session and confirm every cost key
   returns to its tier value, light identical apart from sharpness.
4. Screenshot gate per tier at the same viewpoint: shadow edges, glints,
   trench detail and sky must hold identity at balanced and low.
5. Watch p99 during spell casts and breach style bursts. Average cost
   decides tiers; p99 decides whether dynamic resolution earns its place.

## 7. Risks and open questions

- Estimates assume a mid discrete GPU where fragment work dominates. On
  integrated GPUs, bandwidth bound passes (post chain, deform sim, shadow
  targets) weigh more, and the potato tier matters more than ultra polish.
- WebGPU timestamp support varies by adapter. Where `gpuMs` reads zero,
  fall back to frame median and p99, and say so in the report.
- Any tier change to shadow size, PCSS taps or detail scales touches shared
  includes. Owners: shading library and shadow lookup changes go through
  their departments, with the cascade debug views checked after.
- Deform resolution changes trench texel size (3.9 cm at 2048 over 80 m,
  7.8 cm at 1024, 15.6 cm at 512). Berm and track readability at low needs
  a screenshot check, since the worm trench is a headline feature.
