# Dept D3: Spice Patches Art, Glow Marker Design

Scope: design note only. Sources read: `src/game/props.js`,
`src/game/objectives.js`, `docs/company/r5-22-props.md`, and
`docs/company/r5-21-objectives.md`. No code changed.

## Design job

Spice needs two visual languages that share one colour family and stay
easy to tell apart at riding speed:

1. **Spice patch:** ambient ground dressing. It says the desert is rich
   and alive. It carries no reward, no direction, and no collection
   promise.
2. **Spice bloom marker:** the collectible objective. It says ride here
   next. It owns height, motion, and the strongest glow in the scene.

The split protects the objective loop. A player who chases a flat patch
and gets nothing learns to distrust orange. A player who can read shape
before colour trusts every marker. Shape does the first sort, brightness
does the second, motion confirms the third.

## Current state, grounded in code

### Ambient patches in props

- Pool: 24 patches inside the fixed 120 prop pool, three source meshes,
  instanced, three shared spice materials.
- Form: one merged mesh per variant. A radius 1 halo disc with 20 sides,
  a raised core disc at radius 0.48 and height 0.035, and six small
  faceted grains. Vertex colour and vertex alpha carry the falloff.
- Halo tint runs from `[1.12, 1.02, 0.88, alpha 0.92]` at the centre to
  `[0.52, 0.40, 0.30, alpha 0]` at the rim. Core tint runs from
  `[1.50, 1.28, 0.96, alpha 1]` to `[1.02, 0.86, 0.62, alpha 0.5]`.
  Grains use a bright sky shade near `[1.65, 1.34, 0.92]`.
- Material base colour is `(0.90, 0.38, 0.07)`, alpha starts at 0.85,
  `zOffset` is -2, rendering group is 2, and lighting is disabled with
  emissive colour carrying the visible result.
- Pulse: three phases, rate 2.1 radians per second, phase step 2.09.
  Emissive red moves through `1.02 * k` where `k` runs 0.86 to 1.30, so
  peak red passes 1.3 before vertex tint multiplies it. Alpha breathes
  from 0.80 to 0.94. Green warms slightly at the crest.
- Placement: ellipse scale x 1.7 to 3.3 and z 1.4 to 2.8, giving a patch
  roughly 3.4 to 6.6 m wide and 2.8 to 5.6 m deep. The disc tilts to the
  sampled slope, slope clamps at 0.6, lift is 0.16 m, minimum spawn
  distance is 11 m, corridor half width is 6 m, and steep ground over
  slope 1.0 gets rejected during placement tries.

### Collectible blooms in objectives

- Pool: five active blooms, collect radius 7 m, hover height 2.4 m,
  respawn range 95 to 175 m, recycle distance 280 m.
- Form per bloom: faceted icosphere core radius 1.7, halo sphere
  diameter 5.6, beacon cylinder height 42 m with top diameter 1.1 and
  base diameter 2.6, and a ground torus diameter 8 with thickness 0.22.
- Pulse: base rate 3.4 radians per second, sharpened crest, core
  emissive intensity 1.15 at trough and 2.6 at crest. The nearest bloom
  runs 1.35 times faster and 1.35 times brighter. Under 15 seconds the
  whole field quickens.
- Distance help: core, halo, and beacon widen with a far scale from 1 to
  2.3, based on distance over 70. The beacon top stays visible over a
  dune crest while depth testing hides its base behind sand.
- Burst on collect: expanding ring, flash sphere, and eight shards.
  Win state turns blooms gold and lifts them. Timeup dims and sinks
  them.

## Art direction

### One mineral, two behaviours

Keep spice orange as the shared mineral colour across rider trim, marker
stone bands, patches, blooms, and abilities. Vary behaviour by layer:

| Layer | Patch | Bloom marker |
|---|---|---|
| Silhouette | Flat ellipse on sand | Floating faceted core |
| Vertical signal | None | 42 m beacon |
| Ground signal | Soft stain with grain specks | Breathing ring at collect scale |
| Pulse | Slow, low, three shared phases | Faster heartbeat, nearest leads |
| Peak glow | Hot centre, brief bloom kiss | Strong crest, clear bloom halo |
| Meaning | Rich ground | Ride here |

The beacon stays exclusive to collectibles. The ground ring stays
exclusive to collectibles. Patches stay flat and quiet. Those three
rules give the player a grammar they can learn in one run.

### Patch anatomy

Build each patch in four readable bands, from centre outward:

1. **Hot heart:** small, near white orange, highest value in the patch.
   Keep it under one quarter of the patch width so it reads as a mineral
   concentration. Current core radius 0.48 inside halo radius 1 fits.
2. **Spice body:** saturated orange, alpha near solid at the inner edge,
   softening outward. This band carries colour identity at mid range.
3. **Dust halo:** lower saturation, warm brown orange, alpha falling to
   zero. This band blends the patch into sand and stops a hard decal
   edge.
4. **Grains:** six or so tiny bright facets scattered off centre. Grains
   give close range sparkle and scale. Keep them sparse. A dense grain
   field turns into noise under TAA and speed.

Add one darker stain ring between body and halo in a future art pass if
screenshots show the patch floating on bright sand. A thin umber edge,
alpha 0.18 to 0.28, grounds the glow the way a scorch mark grounds a
fire. Keep the edge broken and irregular in feel through ellipse scale,
yaw, slope tilt, and grain placement. Perfect circles read as UI.
Ellipses with varied yaw read as deposits.

### Bloom marker anatomy

Keep the four part stack, with each part doing one job:

1. **Core:** the collectible object. Faceted, floating, rotating, bobbing.
   The facet breaks catch the pulse crest and separate the core from a
   smooth UI orb.
2. **Halo:** atmosphere around the core. Alpha stays low, 0.10 to 0.24 in
   current tuning, so the halo suggests heat and dust in the air.
3. **Beacon:** long range navigation. Tall, narrow, translucent. It must
   read over crests at 100 m plus and fade in importance as the rider
   closes in, where core and ring take over.
4. **Ground ring:** landing and collection footprint. Diameter 8 sits
   close to the 7 m collect radius, so the ring teaches the true pickup
   distance through play.

Nearest bloom emphasis stays through brightness and pulse rate. Avoid a
fifth visual element for nearest state. Extra icons, arrows, or colour
swaps would fight the compass and clutter the dune line.

## Colour and glow budget

Use the existing palette anchors:

- Spice base: `#e8762c`
- Spice bright: `#ff9a3d`
- Patch material base: `(0.90, 0.38, 0.07)` before pulse and tint
- Bloom core ratio in play: green near 0.42 of red, blue near 0.06 of red
- Win gold ratio: green near 0.72 of red, blue near 0.20 of red

Glow budget by distance:

- **0 to 30 m:** patch detail matters. Grains, core edge, and halo falloff
  should survive. Bloom core and ring dominate. Beacon can feel faint.
- **30 to 100 m:** patch reads as a warm stain with a hot centre. Bloom
  core, halo, and beacon read as one vertical signal. Nearest bloom wins
  the eye through pulse.
- **100 to 238 m:** patch reads as colour flecks on the dune face. Keep
  peak value high enough to register, keep area small enough to avoid a
  field of competing targets. Beacon tops carry navigation.
- **Past 238 m:** patches recycle ahead. Blooms recycle at 280 m. Nothing
  important should depend on glow past those ranges.

Post bloom needs restraint. Patch peak red past 1.3 with core tint up to
1.5 can push the heart well past 1.0, which earns a soft bloom kiss at
the crest. The halo rim must stay under the bloom knee so the patch edge
stays dusty. Bloom core crest at 2.6, rising higher for nearest and win
states, owns the hard bloom. If a screenshot shows patches blooming as
wide discs, lower patch material alpha or core tint before touching the
post threshold. The threshold serves the whole scene, including sky,
sand highlights, and abilities.

## Motion design

- Patch pulse stays slow and shared across three phases. Rate 2.1 gives a
  period near 3 seconds. The field breathes without synchronising into
  one blink.
- Bloom pulse stays faster, base rate 3.4 with a sharpened crest. The
  heartbeat shape matters: long glow, bright crest, quick settle.
- Nearest bloom pulse and brightness lead the field. Urgency under 15
  seconds quickens every bloom, matching clock pressure.
- Spawn-in scale with overshoot stays for blooms. Patches recycle far
  ahead, so they need no spawn animation. Pop-in protection comes from
  spawn distance.
- Collect burst stays short at 0.8 seconds: ring, flash, eight shards.
  The burst confirms the pickup and clears the eye for the next beacon.

Reduced motion consideration: pulse is brightness motion in place, with
core bob at 0.45 m amplitude. Keep amplitudes in that range. Large scale
swings on patches would read as terrain movement and could unsettle the
riding line.

## Placement art rules

- Keep the 6 m corridor half width for patches. Spice near the line is
  welcome. Spice on the line implies a pickup and invites a swerve.
- Keep patches off steep slip faces. Slope rejection at 1.0 and tilt clamp
  at 0.6 protect the rim from clipping and floating.
- Favour dune shoulders, shallow bowls, and the lee side of crests.
  Patches in bowls read as collected deposits. Patches on knife crests
  read as decals pasted on a ridge.
- Vary ellipse ratio and yaw every placement. Current scale ranges give
  enough variety. Avoid near circular patches in a row.
- Density target: 24 patches across a 220 m scatter field feels rich at
  speed and sparse at rest. Raise count only with screenshot proof that
  mid range ground feels empty. Each added patch competes with bloom
  beacons for orange attention.

## Material and performance guardrails

- Keep patches instanced. Three source meshes, three materials, vertex
  alpha falloff, zero per frame allocation. Pulse writes three material
  colours and alphas per frame. That cost is trivial and stays.
- Keep rendering group 2 for patches, halos, beacons, and rings, with
  depth testing against group 1 terrain. Keep depth write off for blended
  parts. Keep `zOffset` at -2 for patches until slope screenshots prove a
  better value.
- The scene carries no stock lights. Emissive colour is the visible
  colour. Any future material swap must preserve values past 1.0 for the
  bloom pass and preserve vertex alpha on patches.
- Round 5 notes flag `StandardMaterial` in props and objectives as the
  odd family inside a custom WGSL scene. The art design here is material
  agnostic on purpose: flat emissive colour, vertex tint, vertex alpha,
  pulse through one uniform or colour write. A shader swap can carry the
  same look with a `glowColor` vec4 plus a vertex colour attribute.
- Alpha sorting risk sits where patch halo, bloom ring, spray, and water
  overlap. Low alpha, soft rims, and depth testing keep overlaps gentle.
  Screenshot the overlap case before adding layers.

## Failure modes to watch

1. **False target:** patch too bright, too round, or too close to the
   riding line. Fix through corridor, ellipse ratio, and peak value.
2. **Decal edge:** halo rim visible as a circle on bright sand. Fix
   through alpha falloff, darker stain ring, and slope tilt.
3. **Rim clip:** uphill rim buried, downhill rim floating. Fix through
   slope sampling, lift, and tilt alignment. Euler tilt plus yaw can
   drift from true slope direction, noted in round 5 props study.
4. **Bloom wash:** patch heart blooms into a wide disc and eats sand
   detail. Fix through core tint and alpha before post settings.
5. **Beacon clutter:** five beacons plus patch field turns the horizon
   into orange barcode. Fix through beacon alpha, nearest emphasis, and
   patch peak restraint at range.
6. **TAA sparkle:** grains shimmer at speed. Fix through grain size,
   count, and peak tint. Grains should glint, never strobe.
7. **Colour only coding:** orange on orange sand fails for some vision.
   Shape, height, ring, and motion carry the meaning. Colour supports.

## Screenshot acceptance checks

Judge from rider point of view on a real screen, in this order:

1. Opening frame: five bloom beacons chain ahead, patches fleck the
   ground, nearest bloom leads. One glance gives the first target.
2. Mid range at speed: patch and bloom sort correctly with no conscious
   effort. Flat means scenery. Vertical means collect.
3. Crest crossing: beacon top shows before core and ring. Patch rims stay
   planted on slopes with no floating edge.
4. Close pass: patch grains and halo falloff read as mineral dust. Bloom
   ring matches the felt collect distance.
5. Collect moment: burst ring, flash, and shards confirm pickup inside
   0.8 seconds, then the next beacon owns the eye.
6. Urgency and end states: pulse quickens under 15 seconds, win turns
   gold and lifts, timeup dims and sinks. Patch field stays calm through
   every state change.
7. Overlap stress: patch, bloom ring, spray, and ability glow in one
   frame. Layers stay separable, alpha edges stay soft, sand detail
   survives outside the glow cores.

## Smallest next art step

One screenshot pass, then one tuning pass. Capture opening, mid range,
crest, and close pass frames. Tune in this order: patch peak value,
patch halo alpha, beacon alpha at range, nearest emphasis. Leave
geometry, counts, placement, and post threshold alone until those four
values have screenshot evidence. The current structure already carries
the design. Tuning earns the polish.

## Files touched

- `docs/company/r5x-d03-spice-patches.md` (this note) only.
