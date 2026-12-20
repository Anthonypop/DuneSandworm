# Employee 14, Abilities I, Round 5 Study

Scope: pristine `src/spells/sweep.js`, `src/spells/ribbon.js`,
`src/spells/spellSystem.js` and `src/spells/waterBody.js` in
`~/workspace/snowflow-reference`, checked against prior maps
`14-abilities1.md`, `r2-14-abilities1.md`, `15-abilities2.md` and
`r2-15-abilities2.md`. Read only. This note is the sole write.

## Teach-back: the spell system in one pass

`SpellSystem` owns five spell objects, one shared strand renderer
(`WaterBody`), one crystal field and one spell light pool. It builds a single
`ctx` object in its constructor and hands that same object to every spell
(`spellSystem.js:74-95`). Spells reach the controller, figure, camera rig,
terrain, deformation field, spray, strand renderer, crystals, lights, clock,
spray scale and hand positions through `ctx`. There is no per spell service
lookup and no allocation in the frame path.

One `SpellSystem.update(dt, cameraPos)` call runs in a fixed order
(`spellSystem.js:156-193`):

1. Advance the spell clock, copy `S.spellSpray` and `S.spellLight` into the
   context and light pool, and refresh aim from `rig.forward`. The camera
   points. The figure follows.
2. `lights.begin()` clears last frame's light declarations.
3. Dispatch input, or cancel every spell when `S.showSpells` is false.
4. Update spells in array order: Sweep, Ribbon, Bloom, Crystallize, Vortex.
   Each live spell writes strand columns, declares lights, writes terrain
   brushes and emits spray during its own update.
5. Ease `castBlend` toward 1 while Ribbon is active or within 0.55 s of the
   last cast, then write the blend and aim onto the controller for the pose.
6. Push the completed light pool into every registered outside material.
7. `water.update(dt, cameraPos)` and `crystals.update(dt, cameraPos)` upload
   geometry data and uniforms last.

The order carries two hard constraints. Lights clear before spells declare
and upload after the final declaration, so a spell that ended last frame
stops lighting the scene. Brushes land before `terrain.update()` runs the
simulation pass in `main`, so a mark cut this frame deforms this frame. Any
Step 6 edit that moves these blocks breaks behaviour while looking harmless.

Dispatch (`spellSystem.js:195-273`):

- Key 1, Sweep: aim flattened to the ground plane, `sweep.trigger(ax, az)`,
  camera trauma 0.12. A skyward camera still sends the crescent along the
  ground.
- Key 2, Ribbon: polled hold through `holdRibbon(held)`. Press calls
  `ribbon.trigger()`, release calls `ribbon.release()`. `debugRibbon` forces
  the hold from the console so the poll does not cancel it next frame.
- Keys 3 and 4, Bloom and Crystallize: one `aimPoint` ray from the camera
  eye, capped at 22 m of ray with a 13 m fallback figure, then
  `trigger(x, y, z)` at the hit.
- Key 5, Vortex: `vortex.trigger()`, camera trauma 0.10.
- `cast(key)` stays public so console and future rebinding can fire spells
  without synthetic key events. `cast(2)` routes into the Ribbon hold path.

### Spell 1: Sweep

A crescent spine of 48 columns (`sweep.js:24`, `COLS`) translating outward.
Curvature radius stays fixed at 5.5 m while the arc half-angle opens from
0.52 to 0.96 rad as reach grows, so the wave keeps its shape and spreads
instead of ballooning around the caster (`sweep.js:26-48`, `140-145`). Life
is 2.4 s. Speed decays from about 12.7 m/s toward a walk. Height peaks at
2.15 m times a rise and quadratic fall envelope, thinned by spread. Each
column sits 0.13 m under `terrain.heightAt`, carries a bell tapered height,
a curl value in the twist slot, and a foam value heaviest at the centre
(`sweep.js:147-184`). `setParams` selects `PROFILE_SHEET`, milkiness 0.48,
alpha from the envelope, 48 columns. One light rides the centre crest at
55 percent of crest height, radius 9.5 m, colour `(0.42, 0.74, 1.0)`,
intensity `13 * env` (`sweep.js:188-191`).

Side effects match the drawing. `_plough` writes 13 yaw aligned brushes
every 0.25 m of travel, channel plus berm plus pack plus refreeze channels,
so trench depth holds steady across speed and frame rate
(`sweep.js:200-248`). `_spray` emits up to 150 particles per frame off the
crest, budgeted per metre travelled (`sweep.js:251-300`). Recast reuses the
held strand and restarts the wave. `_end` and `cancel` release the strand.
Sweep has no `release()` and no `held` field. The prior map's API sentence
lumped both spells together on that point. Ribbon alone carries the hold
pair.

### Spell 2: Ribbon

A held stream whose body records where its tip has been. The tip chases a
figure-eight target 2.5 m along the aim from the right hand, drawn in the
camera right and up plane with two extra harmonics so the pattern precesses
(`ribbon.js:261-306`). A stiff near critical spring, k 210, gives the tip
its lag and overshoot. The tip clamps 0.10 m above the terrain, and that
skimming contact scores the ground. Samples commit every 0.20 m of tip
travel into a 46 slot ring buffer, each with the tip speed at commit time
(`ribbon.js:308-329`). Speed becomes thickness later: fast samples stretch
thin, slow samples bunch fat, through `stretch` in `_writeStrand`
(`ribbon.js:594-598`). That one recording decision produces all the
non periodic thickness variation.

Release throws the head. Velocity keeps its value, steers onto the aim at
5.5 per second, thrusts, takes gravity and drag, caps at 21 m/s, and bursts
on ground contact through `_splash`: a wide low droplet fan, one strong
brush plus three satellite brushes, trauma 0.09, then the tail drains into
the pinned head at seven times rate (`ribbon.js:349-476`). While held or
flying, the tail retire rate climbs with throw time so the spell always
terminates. `blend` eases the whole body in and out. Nothing switches.

`_writeStrand` writes the live tip as column 0 and committed samples behind
it, killing the 20 cm head stutter a samples only spine would show
(`ribbon.js:478-517`). Radius profile points the head, shoulders, then
tapers with exponent 1.05 to a closed tail. Section aspect 1.55 flattens
further near the ground. Foam rises at the head, at ground contact and
where the body stretches thin. The reference right vector is parallel
transported sample to sample with `transport()` from `bending.js`, and the
twist slot carries `time * 2.4 + dist * 1.35`, so the elliptical section
rolls along the body (`ribbon.js:519-622`). `setParams` selects
`PROFILE_TUBE`, milkiness 0.14, alpha from blend, live column count. A
degenerate body under 3 columns writes alpha 0 and count 0. Pristine Ribbon
declares no light, with a long comment defending the choice
(`ribbon.js:625-632`). `_score` brushes only the head end where clearance
is under 0.34 m. `_shed` drops droplets off the whole body. `cancel` ends
the spell without throwing it, which the settings toggle and lost pointer
lock both rely on.

## Strand pool: `waterBody.js`

One mesh, one material, one draw, eight strands. `STRAND_MAX` is 8 and must
match `array<vec4f, 8>` in `water.vertex.wgsl`. `STRAND_COLS` is 64 spine
samples per strand. The drawn lattice is 176 columns by 24 ring vertices
per strand, a static index and position buffer holding only
(column, ring, strand) triples. The vertex shader builds real geometry from
a float data texture, 64 wide and 24 tall, three rows per strand:

- Row 0: position xyz, radius.
- Row 1: reference right xyz, twist or curl.
- Row 2: distance along spine, age, foam, flatten.

`acquire()` returns the first free strand index or -1. `release(s)` frees
and zeroes the strand. Zero radius collapses every vertex of that strand
onto one point, so dead strands cost degenerate triangles inside the same
draw call. `clear(s)` zeroes rows and params. `setParams(s, profile,
milkiness, alpha, count)` stores the per strand constants. Count under 2
stores 0. `column(s, c, x, y, z, radius, rx, ry, rz, twist, dist, age,
foam, flatten)` writes one sample and silently drops out of range columns.
Radius must taper near zero at both ends. The right vector must arrive
transported. The shader re-orthogonalises it, and a fixed up vector frame
would flip the section through vertical.

`update` counts live strands by alpha over 0.003 and count at least 2, sets
mesh visibility from that count and `S.showSpells`, then uploads the data
texture and pushes uniforms: camera, time, strand params, sun, shadow
cascades, fog, ambient, subsurface, glint, `waterDepthTint`, and the spell
lights through `lights.apply(material)`. Material state: alpha blending,
`ALPHA_COMBINE`, back face culling off, depth write off, rendering group 2,
alpha index 0. `registerPrepass` in `SpellSystem` registers crystals only.
The strand body stays out of the depth prepass on purpose, since a
translucent volume writing depth would hide the ground behind it from
screen space consumers.

Warm-up lays two synthetic strands, one tube and one sheet, forces the mesh
visible, and awaits pipeline readiness. `finishWarmUp` clears strands 0
and 1, re-uploads and hides the mesh. Both profiles need the exercise
because they take different vertex shader paths. One sharp edge:
`warmUp` writes strands 0 and 1 directly without marking them used, and
`finishWarmUp` clears without touching the used flags. The loading sequence
makes that safe. Casting during warm-up would acquire strand 0 over the
synthetic tube. Keep casts out of the warm-up window.

Pool arithmetic across all five spells: Sweep 1 strand, Ribbon 1, Bloom 1,
Vortex 3, total 6 of 8. Crystallize uses the crystal field. Two strands of
headroom exist. Exhaustion returns -1 and each spell checks it: Sweep
returns from `trigger` inactive, Ribbon ends on its next update. Failure
mode is a spell that does not appear. Nothing corrupts.

## Light pool

`MAX_SPELL_LIGHTS` is 4, matching `SPELL_LIGHT_MAX` in
`lib/spellLights.wgsl`. `lights.add(x, y, z, radius, r, g, b, intensity)`
silently drops declarations past the cap. `S.spellLight` scales every
intensity at declaration time. Declaration order follows spell update
order, so earlier spells win contested slots.

Pristine declarations at full overlap: Sweep 1, Ribbon 0, Bloom 2,
Crystallize 1, Vortex 1. Total 5 against a cap of 4. The pool is already
oversubscribed before any recolour. Adding the prior map's Ribbon tip light
makes 6 declarations, and Vortex, last in update order, loses its light
first whenever everything runs at once. That is a visual degradation with a
known loser. It stays acceptable for Step 6 as long as the team knows the
loser in advance. Raising the cap means editing `spellLights.js` and
`lib/spellLights.wgsl` together, plus every material reading the uniform
array. That belongs in its own step with a shader owner present.

## Load-bearing APIs: rename nothing here in Step 6

| Surface | Contract |
| --- | --- |
| `SpellSystem(scene, sky, shadows, terrain, controller, figure, rig, spray)` | Positional. `main` constructs it once. |
| `spells.update(dt, cameraPos)`, `cast(key)`, `holdRibbon(held)` | Frame entry, console cast, hold poll. |
| `addConsumers(...mats)`, `registerPrepass(depth)`, `activeCount`, `triangles`, `warmUp(x,y,z)`, `finishWarmUp()`, `dispose()`, `debugRibbon` | Outside materials, depth pass, overlay, loading screen, console. |
| `ctx` fields | controller, figure, rig, terrain, deform, spray, water, crystals, lights, time, sprayScale, `handPosition(which, out, off)`. Every spell reads these names. |
| `Sweep.trigger(ax, az)`, `update(dt)`, `cancel()`, `active` | Flat aim in, crescent out. |
| `Ribbon.trigger()`, `release()`, `update(dt)`, `cancel()`, `active`, `held` | Hold pair plus throw. `held` drives `holdRibbon` and the pose. |
| `WaterBody.acquire/release/clear/setParams/column/update` | Argument order in `column` and `setParams` is the data texture layout. |
| `STRAND_MAX`, `STRAND_COLS`, `PROFILE_TUBE = 0`, `PROFILE_SHEET = 1` | Shader array size, texture width, profile ids read by the vertex shader. |
| `ctx.lights.add(x, y, z, radius, r, g, b, intensity)` | Colour sits after radius. Easy to transpose during a recolour. |
| `ctx.deform.brush(x, z, radius, channel, berm, pack, glaze, yaw, a, b)` | Channel order is terrain state layout. Comments may rename glaze to spice crust. Values and order stay. |
| `ctx.spray.emit(x, y, z, vx, vy, vz, size, life, kind, drag)` | Kind 0 powder, kind 1 droplet or clod flag at call sites. |
| Uniform and sampler names in `_makeMaterial` | `waterTex`, `waterCols`, `waterTime`, `strandParams`, `waterDepthTint`, `SPELL_LIGHT_UNIFORMS` and friends. The WGSL declares these spellings. |
| Settings keys `S.showSpells`, `S.showCharacter`, `S.spellSpray`, `S.spellLight`, `S.waterDepthTint` | Settings UI and persistence read these keys. Labels may change. Keys stay. |

Internal names `ctx.water`, `WaterBody`, `waterBody.js`, `milkiness` and
`foam` as a parameter name stay untouched in Step 6. They read as water
vocabulary in code and cost nothing on screen. Renaming them touches every
spell, the shader interface and the settings keys for zero player visible
gain. Local variables inside one function are the safe rename tier.

## Cross-check against the spells pair, Employee 15

Prior map 15 owns Bloom, Crystallize, Vortex and the shared strand shader
(`water.fragment.wgsl`, `lib/water.wgsl`). Map 14 owns Sweep and Ribbon.
The seam is `setParams` milkiness plus profile. Employee 15 recoloured the
shared shader to spice absorption `(0.30, 1.05, 3.30)`, sand albedo
`(0.80, 0.53, 0.26)`, froth albedo `(1.0, 0.66, 0.28)` and warm scatter,
glint and light albedos. Sweep and Ribbon pick that palette up through the
same material. Their JS side contribution is milkiness, read as sand load,
plus light colour. Map 14 set Sweep density 0.80 and Ribbon density 0.52
against that palette. Map 15 warned that Ribbon at pristine 0.14 could read
over saturated under strong spice absorption. The 0.52 figure answers that
warning from the JS side.

Round 2 changed the deal. Map r2-14 added shader identity gates keyed on
radius and milkiness, then moved Sweep to 0.86 and Ribbon to 0.38 so the
gates open fully, with a pulsing Ribbon emissive and a Sweep crest seam.
Those densities only make sense with the r2 shader gates present. Step 6 is
a rename and recolour step, so it should land the Round 1 coherent set:
r1 shader palette from Employee 15, Sweep 0.80, Ribbon 0.52. Mixing r2
densities into an r1 shader, or r1 densities under r2 gates, gives a
ribbon that reads milky or a gate that never opens. Pick one set per step
and write the set name in the commit.

Light colours across the pair already agree: Bloom crater
`(1.0, 0.42, 0.10)`, Bloom head `(1.0, 0.58, 0.18)`, Crystallize amber
`(1.0, 0.50, 0.12)`, Vortex `(1.0, 0.55, 0.16)`. Sweep `(1.0, 0.55, 0.22)`
and Ribbon `(1.0, 0.42, 0.10)` from map 14 sit inside that family. Brush
glaze channel comments read as spice crust in both maps, values unchanged,
and the terrain shader owner confirms the channel renders warm. That
confirmation sits outside both employees and remains a CEO check.

## Black scene verdict

Verdict: these four pristine files do not explain an idle black scene.
Evidence, in order of strength:

1. The strand mesh starts invisible (`waterBody.js:130`) and `update` only
   shows it when a strand has alpha over 0.003, count at least 2, and
   `S.showSpells` allows it (`waterBody.js:267-272`). No cast, no draw.
2. Sweep and Ribbon start inactive and return from `update` immediately.
   Strand acquisition happens inside `trigger` only. Input dispatch is the
   sole path in, plus console `cast` and `debugRibbon`.
3. Even when drawn, the material blends alpha, writes no depth, and sits in
   rendering group 2 after opaque geometry. A strand can tint pixels it
   covers. It cannot black out terrain behind it through depth.
4. The one forced visible path is warm-up. It draws a 3 m tube and a 4 m
   sheet at the warm-up point, alpha blended, and `finishWarmUp` clears and
   hides them. A missed `finishWarmUp` call leaves two small warm shapes
   standing near spawn. Ugly, local, and visibly not a black frame.
5. Light declarations clear every frame before dispatch. A stuck light
   needs `SpellSystem.update` itself to stop running, which freezes far
   more than spells.
6. Guards cover the NaN routes inside these files: aim normalisation falls
   back to length 1, Ribbon degenerate tangents fall back to an older
   sample, transport handles the vertical case. A NaN arriving through
   `rig.forward` or `terrain.heightAt` originates upstream and would poison
   the camera or terrain first.

Residual risks worth one line each. A broken WGSL edit in the shared water
shader can fail pipeline creation during warm-up, which is why uniform
names stay frozen. Casting during warm-up overwrites synthetic strand 0.
Neither produces a black scene from a fresh load with no input. Hunt
elsewhere: presentation, scene clear, sky, terrain shading, post.

## Smallest Step 6 rename and recolour diff

Two files change. `spellSystem.js` and `waterBody.js` take zero edits.
Mechanics, timings, brush values, spray counts, pool sizes and every API in
the table above stay byte identical. The shared shader palette lands in the
same step from Employee 15, since JS density and light colour alone leave a
blue body under orange light.

### `src/spells/sweep.js`

1. Header and comments: slush, snow, board, refreeze become sand, rider,
   spice crust. The milkiness comment at `sweep.js:179-183` rewrites around
   opaque thrown sand with spice showing at thinning horns.
2. Local `foam` becomes `dust` at `sweep.js:169` and its use at line 174.
   Value formula unchanged.
3. `setParams` milkiness 0.48 becomes a named `SAND_DENSITY = 0.80`.
   Profile, alpha expression and column count unchanged.
4. Crest light colour `(0.42, 0.74, 1.0)` becomes `(1.0, 0.55, 0.22)`.
   Radius 9.5 and intensity `13.0 * env` unchanged.
5. Brush channel comments at `sweep.js:240-243` rename to channel, berms,
   packed sand, spice crust. All four values unchanged.

### `src/spells/ribbon.js`

1. Header and comments: water, snow, droplets, glaze become glowing spice,
   sand, spice grains, spice crust.
2. Local `foam` becomes `dust` at `ribbon.js:604` and its use at line 616.
   Formula unchanged. The `column` parameter name in `waterBody.js` keeps
   its spelling.
3. `_splash` becomes `_impact` and `_splashed` becomes `_impacted`, nine
   occurrences, all inside this file. Verified by grep. No outside caller.
4. Live `setParams` milkiness 0.14 becomes `SPICE_DENSITY = 0.52` at
   `ribbon.js:622`. The degenerate call at line 522 writes alpha 0 and
   count 0, so its milkiness never renders. Leave it, or set the same
   constant for tidiness. Smallest diff leaves it.
5. Replace the no light comment block at `ribbon.js:625-632` with one tip
   light declared after the live `setParams` call: position at the tip,
   radius 6.5, colour `(1.0, 0.42, 0.10)`, intensity `7.0 * this.blend`.
   Spice glows, and every sibling spell already declares a light. Accept
   the known pool outcome: Vortex loses its slot at full overlap.
6. Score and splash brush comments rename glaze to spice crust. Values
   unchanged.

### Deliberately excluded from Step 6

- `SPELL_LABEL` exports from map 14. Additive and harmless, and dead code
  until the HUD reads them. Add them in the step that wires the HUD list,
  with labels Sand Sweep and Spice Ribbon agreed there.
- Round 2 shader identity gates, emissive pulse, crest seam, density moves
  to 0.86 and 0.38, light radius and intensity bumps. That is a shader
  identity step with its own screenshot gate.
- Renaming `ctx.water`, `WaterBody`, `debugRibbon`, uniform names, settings
  keys, or the `foam` and `milkiness` parameter names.
- Raising `MAX_SPELL_LIGHTS`. Separate step, shader owner present.

## Checks for the Step 6 diff, when it lands

- `node --check` on both edited files.
- Grep both files for em dashes and for snow, slush, foam, ice, droplet,
  splash, glaze, freeze as whole words. Expect zero hits. Remaining `water`
  hits should be `ctx.water`, the `waterBody.js` import and shader path
  comments only.
- Grep `_impact` and `_impacted` counts against the nine pristine
  `_splash` and `_splashed` occurrences.
- Cast Sweep, hold and release Ribbon, then overlap all five spells and
  confirm the only casualty is the Vortex light.
- Ride POV screenshots for Sweep at full height and Ribbon held and thrown.
  Density 0.80 and 0.52 are reasoned from the shader blend. The screenshot
  decides. First dials: `SAND_DENSITY` and `SPICE_DENSITY` in JS, then
  `SPICE_ABSORB` blue channel in Employee 15 shader.

## Open items for CEO

1. Confirm Step 6 lands the Round 1 coherent set, with Round 2 identity
   work scheduled separately.
2. Confirm the terrain shader renders the glaze channel warm, per map 15.
3. Decide whether the Vortex light loss at full overlap is acceptable, or
   schedule the light pool raise with the shader owner.
