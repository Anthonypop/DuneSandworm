# R5X A06 Spells Reader: strands and the light pool

Dept A6 Reading Academy teach-back.
Source read line by line: `~/workspace/snowflow-reference/src/spells/`, 10 files, 3,271 lines.
Scope of this note: how spells claim and write water strands, and how they declare lights into the shared pool. Spell feel, spray, terrain brushes, and crystal rendering appear only where they explain those two contracts.

## 1. Inventory

| File | Lines | Role in this note |
| --- | ---: | --- |
| `spellSystem.js` | 329 | Owns the five spells, the shared context, frame order, dispatch, external light consumers |
| `waterBody.js` | 423 | The strand pool: one mesh, one material, eight strands |
| `spellLights.js` | 87 | The light pool: four slots, declared fresh each frame |
| `bending.js` | 168 | Shared easing, parallel transport, ground ray, aim point |
| `sweep.js` | 324 | Spell 1: one sheet strand, one light |
| `ribbon.js` | 741 | Spell 2: one tube strand from recorded tip history, zero lights |
| `bloom.js` | 312 | Spell 3: one tube strand, two lights |
| `crystallize.js` | 184 | Spell 4: zero water strands, one light, plants crystals |
| `crystals.js` | 392 | A second fixed pool, 96 prisms, also a light consumer |
| `vortex.js` | 311 | Spell 5: three tube strands, one light |

## 2. The mental model in one paragraph

A spell owns behaviour. It owns almost no rendering state.
Each frame it writes a spine into borrowed rows of a shared data texture, sets four per-strand parameters, and optionally declares point lights into a shared four-slot array.
`WaterBody` turns every live spine into one draw through a static lattice whose vertices carry only `(column, ring, strand)` indices.
`SpellLights` holds no persistent lights at all: spells re-declare their lights every frame, and silence is the teardown.
Both pools are fixed size, preallocated, and silent on exhaustion. That silence is a design choice with consequences, covered in sections 7 and 10.

## 3. Frame order is the contract

`SpellSystem.update(dt, cameraPos)` at `spellSystem.js:156` runs in this order:

1. Advance time, copy settings into context: `ctx.sprayScale = S.spellSpray`, `lights.scale = S.spellLight`.
2. Copy aim from the camera rig forward vector. The player points with the camera.
3. `lights.begin()` clears the light count.
4. Dispatch input, or cancel every spell when `S.showSpells === false`.
5. Update spells in fixed order: Sweep, Ribbon, Bloom, Crystallize, Vortex. This order later decides light priority under contention.
6. Ease the casting pose from Ribbon activity or time since last cast.
7. Push the completed light pool into every registered external consumer material.
8. `water.update(dt, cameraPos)`, then `crystals.update(dt, cameraPos)`. Each pushes its own uniforms, including `lights.apply(material)`, inside its update.

Two orderings matter most.
Lights clear before spells run and upload after spells run, so a spell that ended last frame cannot keep lighting the scene.
Strand rows and terrain brushes are written during spell update, before the terrain simulation pass in `main`, so the mark and the mesh agree in the same frame.

Dispatch detail, `spellSystem.js:195` to `spellSystem.js:272`:

- Key 2 is a hold. It is polled every frame through `holdRibbon(input.spellHeld2 || this.debugRibbon)`. The debug flag exists so a console hold survives the next poll.
- Keys 1, 3, 4, 5 are edge triggered through `cast(key)`.
- Sweep receives flattened aim, normalised in the ground plane, so looking at the sky cannot launch the crescent upward. It also adds camera trauma 0.12.
- Bloom and Crystallize share targeting: `aimPoint` from the eye along camera forward, capped at 22 m of ray with a 13 m fallback. The cap keeps the effect at a readable size when the ray would otherwise land on a far ridge.
- Vortex triggers at the player and adds trauma 0.10.
- `cast(2)` also routes to `holdRibbon(true)`, so console casting and key casting share one path.

The shared `SpellContext` carries controller, figure, rig, terrain, deform field, spray, water, crystals, lights, time, spray scale, and a `handPosition` callback.
`_handPosition` at `spellSystem.js:141` falls back to a point 0.35 m in front of the chest, 1.25 m up, offset 0.28 m to the side, when the figure is missing or hidden. Spells therefore always have a sane origin.

## 4. The strand pool: `WaterBody`

### 4.1 Sizes, and why each number exists

Constants at `waterBody.js:40` to `waterBody.js:89`:

| Constant | Value | Reason recorded in the source |
| --- | ---: | --- |
| `STRAND_MAX` | 8 | Must match `array<vec4f, 8>` in `water.vertex.wgsl` |
| `STRAND_COLS` | 64 | Spine samples per strand. Raised from 48 for Vortex helices: spline radial error falls with the square of sample spacing, and 64 takes the scallop under one percent of tube radius |
| `LATTICE_COLS` | 176 | Spine vertices per strand. Nearly three vertices per sample, so spline curvature between samples renders as curve rather than polygon |
| `RING` | 24 | Vertices around the section. Twelve showed a readable dodecagonal silhouette at two metres. Ring 23 coincides with ring 0 on a tube, and the duplicated seam lets one lattice serve the open sheet profile |
| `PROFILE_TUBE` | 0 | Closed swept tube |
| `PROFILE_SHEET` | 1 | Open sheet, used by Sweep through the wake section integral |

Samples and vertices are deliberately decoupled.
Samples are CPU authored spine data in a texture.
Vertices are a fixed GPU lattice that samples a spline through that data.
Raising one without the other either wastes upload or reintroduces segmentation.

### 4.2 Storage layout

`_texData` is one `Float32Array(STRAND_COLS * STRAND_MAX * 3 * 4)`, uploaded as a float RGBA `RawTexture` of width 64 and height 24, nearest sampling, clamp wrap (`waterBody.js:100`).
Three texture rows per strand:

| Row | Contents |
| --- | --- |
| `strand * 3 + 0` | `(x, y, z, radius)` per column |
| `strand * 3 + 1` | `(rightX, rightY, rightZ, twist)` per column |
| `strand * 3 + 2` | `(dist, age, foam, flatten)` per column |

`_params` is `Float32Array(STRAND_MAX * 4)`: `(profile, milkiness, alpha, columnCount)` per strand.
`_used` is a plain boolean array of length 8.

The mesh from `buildLattice` at `waterBody.js:386` contains no world geometry.
Each vertex position is `(column, ring, strand)`.
Indices form quads between adjacent columns and rings, per strand, in one buffer: `(176 - 1) * (24 - 1) * 6 * 8 = 193,200` indices, 64,400 triangles, 33,792 vertices.
The mesh is always selected as active, never pickable, world matrix frozen, bounding info sync disabled. Culling is effectively opted out because the vertex shader builds real positions from the texture.

Material facts that affect strands (`waterBody.js:137`):

- WGSL `ShaderMaterial`, alpha blending on, back face culling off, depth write off.
- Rendering group 2, alpha index 0: water draws with spray, after the opaque pass, water first.
- Uniforms include sun, spherical harmonics, three shadow cascades, fog, ambient, subsurface, glint, depth tint, plus `SPELL_LIGHT_UNIFORMS` spread in from `spellLights.js`. The exported uniform name list exists so material constructors cannot drift from the shader include.
- Samplers: `waterTex`, `skyLUT`, `cascade0` to `cascade2`.

### 4.3 The strand API

`acquire()` at `waterBody.js:177`: linear scan for the first unused slot, marks it used, clears it, returns the index. Returns `-1` when all eight are held. First fit means low indices get reused first, which keeps warm-up strands 0 and 1 in normal service after `finishWarmUp` clears them.

`release(s)` at `waterBody.js:189`: bounds checked, marks unused, clears. Clearing zeroes the three texture rows and the four params. Zero radius collapses every vertex of the strand onto one point, triangles lose area, and the rasteriser skips them. Release is therefore also the off switch, and draw cost in vertex count stays constant regardless of how many spells are live.

`clear(s)` at `waterBody.js:196`: fills `64 * 3 * 4 = 768` floats with zero and zeroes params. Note that `acquire` also clears, so a recycled strand can never show the previous owner's tail columns beyond the new column count. The shader also receives the column count, giving two layers of protection.

`setParams(s, profile, milkiness, alpha, count)` at `waterBody.js:215`: writes the four params. Count under 2 becomes 0, count over 64 clamps to 64. Milkiness runs 0 for clear water to 1 for opaque slush. Alpha 0 hides the strand.

`column(s, c, x, y, z, radius, rx, ry, rz, twist, dist, age, foam, flatten)` at `waterBody.js:241`: bounds checks the column, then writes the three rows with stride arithmetic. Field meanings:

- Column 0 is the head, the leading edge. Every spell honours this, so `age` and `u` always mean distance behind the leading edge, and the relief field drifts the right way.
- `radius` is in metres and must taper near zero at both ends, or the tube shows its open section as a disc of backface.
- `right` is a reference frame vector. It need not be exactly perpendicular to the tangent because the shader re-orthogonalises. It must be parallel transported along the spine, covered in section 6.
- `twist` is section roll for a tube and curl for a sheet. Same slot, profile decides meaning.
- `dist` is metres along the spine and drives the relief field.
- `age` is 0 at the head to 1 at the tail.
- `foam` is 0 to 1.
- `flatten` is vertical squash of the section, 1 meaning round. Ribbon drives it below and above 1 through its aspect logic.

There is no validation of strand index in `column` or `setParams`. Callers guard `strand < 0` themselves, each in a slightly different way, covered in section 7.

### 4.4 Upload and visibility

`update(dt, cameraPos)` at `waterBody.js:261`:

- Counts live strands: alpha over 0.003 and column count at least 2.
- `mesh.isVisible = live > 0 && S.showSpells !== false`.
- When invisible, it returns before uploading the texture or pushing uniforms. Stale texture content can sit on the GPU while hidden because nothing draws it, and the next visible frame uploads fresh data first.
- When visible, it uploads the whole `_texData` array and pushes all uniforms, ending with `lights.apply(m)`.

Whole-array upload every visible frame is the simple correct choice at this size: 6,144 floats, 24 KB.
`triangles` getter reports `live / 8` of the lattice triangle count. Treat it as an overlay estimate. The GPU still processes the full lattice vertex count whenever the mesh is visible.

### 4.5 Warm-up

`warmUp(x, y, z)` at `waterBody.js:327` writes two synthetic strands and leaves them standing: strand 0 as a 24-column tube with sinusoidal radius, strand 1 as a 24-column sheet with curl 0.6. Both profiles must rasterise, because they are different code paths through the vertex shader.
The recorded reason is precise: `isReady()` compiles shader modules, while the WebGPU render pipeline is keyed on blend state, depth state, cull mode, and target formats, and is built only when the mesh actually draws. Hiding the mesh during warm-up moves a roughly 250 ms pipeline build onto the first cast.
`finishWarmUp()` clears strands 0 and 1, uploads, hides the mesh. `SpellSystem` calls it after the warm-up frames in `main`, never inside `warmUp` itself.

## 5. Who holds which strands

| Spell | Strands | Profile | Columns written | Milkiness | Alpha source |
| --- | ---: | --- | ---: | ---: | --- |
| Sweep | 1 | Sheet | 48 | 0.48 | `clamp01(env * 1.4)` |
| Ribbon | 1 | Tube | Live tip plus up to 46 samples, capped at 64 | 0.14 | `clamp01(blend * 1.3)` |
| Bloom | 1 | Tube | 34 | 0.42 | `clamp01(env * 1.5)` |
| Crystallize | 0 | None | None | None | None |
| Vortex | 3 | Tube | 64 per helix | 0.88 | `clamp01(env * 1.3)` |

Maximum simultaneous demand is 6 of 8 strands. Headroom is 2.
Recasts reuse the held strand instead of stacking: Sweep, Ribbon, Bloom, and Vortex all acquire only when their stored index is under 0, and a recast resets spell time or state on the same strand.
Crystallize spends its budget in the crystal pool instead: 34 prisms per formation against a 96 slot pool, roughly two formations plus change.

Milkiness reads as a material dial per spell.
Ribbon at 0.14 is clear moving water.
Bloom at 0.42 and Sweep at 0.48 sit in slush territory, with the source warning that Sweep under about 0.4 reads as glass and over about 0.6 loses the water entirely.
Vortex at 0.88 is lifted snow with just enough transparency for the far side of the column to show through the near side.

## 6. How each spine is authored

### 6.1 Shared primitives: `bending.js`

- `clamp01`, `clampRange`: plain clamps.
- `smooth01`: Hermite smoothstep on a normalised parameter.
- `bell(t)`: `sin(pi * t)` squared. Zero at both ends with zero slope, used for every amplitude envelope so arcs have no visible corner at spawn or despawn.
- `expDamp(cur, target, rate, dt)`: frame-rate-independent exponential approach.
- `transport(out, o, right, t0, t1)` at `bending.js:65`: rotates the reference right vector by the minimal rotation taking tangent `t0` to tangent `t1`, via axis-angle and Rodrigues rotation, then renormalises. Near-parallel tangents return the frame unchanged. The source rejects Frenet frames, which flip at inflections, and up-referenced frames, which degenerate at vertical. A figure-eight has two inflections by definition, so transport is load-bearing for Ribbon.
- `groundRay` at `bending.js:114`: marches in 0.6 m steps against the CPU height mirror, then bisects 8 times for centimetre accuracy. A ray starting below the surface is treated as above, so targeting from inside a drift hits the far side.
- `aimPoint` at `bending.js:154`: returns the ray hit, or steps the fallback distance along flattened aim and drops onto the surface.

Allocation discipline: module-scope scratch arrays (`_rgt`, `_tan`, `_aim`, `_hand`, `_splits`) are reused everywhere. Headers state allocation per frame as none for `spellSystem.js`, `waterBody.js`, `spellLights.js`, `crystals.js`, and `bending.js`.

### 6.2 Sweep: a translating arc

`Sweep.update` at `sweep.js:95`. Life 2.4 s.
Speed decays from about 12.7 m/s toward 1.2 m/s: `11.5 * exp(-t * 1.15) + 1.2`. Launched, then coasting.
Envelope: rise over 0.26 s, fall quadratic to zero across the last 45 percent of life.
The crescent keeps fixed curvature radius `CURVE = 5.5` m and translates. Span opens instead: half-angle grows from 0.52 to 0.96 radians as reach grows, and height `PEAK = 2.15` m thins by `1 / (1 + spread * 0.45)`.
Each of 48 columns sits on the arc at terrain height minus 0.13 m, sunk so the wall base meets the trench floor. Amplitude is `height * bell(u)`, so horns taper to nothing and the sheet degenerates onto its own spine at the ends.
Right vector is the outward radial `(rx, 0, rz)`. Twist slot carries curl: `0.48 + 0.47 * bell(u) * (0.45 + 0.55 * rise)`, pushed toward the plunging limit so the sheet hooks over its own face.
Foam is `0.30 + 0.45 * bell(u)`. Dist is `reach + u * 2.0`. Age is life fraction. Flatten is 1.
Centre column position is captured during the loop for the light and is the only column the light knows about.

### 6.3 Ribbon: a recorded history

`Ribbon` at `ribbon.js:74` is the deepest strand writer. Core decision, stated in its header: the ribbon is a record of where its tip has been. The body follows the path the tip drew, which gives momentum, lag, and a tail that eats itself after release.

State: ring buffer of 46 samples (`_x`, `_y`, `_z`), plus `_spd`, the tip speed at commit time, plus tip position and velocity, phase, blend, and throw state.
Samples commit every `STEP = 0.20` m of tip travel, so full length is about 9.2 m of spine.

While held, `_driveTip` at `ribbon.js:245`:

- Target is hand position plus 2.5 m along camera forward, plus a Lissajous figure-eight in the camera right and up plane, plus 0.34 m lift.
- Figure-eight: `a = sin(phase) * 1.70 + sin(phase * 0.41 + 1.7) * 0.44`, `b = sin(phase * 2 + 0.4) * 0.92 + sin(phase * 0.73 + 0.2) * 0.26`, phase advancing at 2.55 rad/s. The 2:1 ratio makes the eight. Two incommensurate harmonics make the pattern precess so it never retraces itself exactly.
- The pattern sits high enough that the bottom lobe only occasionally reaches snow. Scoring every pass would plough a furrow.
- Tip follows the target through a stiff spring, `k = 210`, damping `c = 2 * sqrt(k) * 0.92`, integrated with `h = min(dt, 1/60)`. Close to critical: momentum rounds the path while the spine length carries the lag.
- Tip clamps to terrain height plus 0.10 m, with downward velocity reflected at 0.25. Skimming is where scoring comes from.

On release, `_retire` at `ribbon.js:342` keeps integrating the same head point with the same velocity. Forces change: velocity direction steers onto the throw direction at rate `THROW_STEER = 5.5` per second, thrust `62 * exp(-throwT * 3.0)` along aim, gravity 9.81, quadratic drag, speed capped at `THROW_SPEED = 21` m/s.
Throw direction is camera forward with `+0.18` added to Y before normalising, so the body arcs.
Tail drain runs throughout: one sample per `TAIL_LIFE / SAMPLES / rate` seconds, `TAIL_LIFE = 1.25`, rate rising with throw time, and rate 7.0 after splash. The rising rate guarantees termination.
Impact pins the head, zeroes velocity, fires `_splash`, and the tail pours into the impact point. The source explicitly rejects clamping and sliding, which read as a snake.
Blend target stays 1 while held, stays near 1 for 1.5 s of flight, then falls across 1 s. A flying body keeps its thickness until it has spent itself.

`_writeStrand` at `ribbon.js:516` resolves history into columns:

- Column 0 is the live tip. Committed samples follow behind it. This was a rewrite: samples alone advance the head in 20 cm jumps, three or four still frames then a teleport, at exactly the point the eye tracks.
- Frame seeds from any perpendicular to the first tangent, then transports sample by sample. Degenerate segments near the tip are guarded with a `1e-5` length check so no NaN tangent appears.
- Radius profile: `smooth01(u / 0.10) * (1 - u)^1.05`. Pointed head, shoulder behind it, taper everywhere, no plateau. A constant radius stretch is the definition of a cylinder in this codebase.
- Thickness from recorded speed: `stretch = clampRange(1.35 - spd * 0.055, 0.55, 1.35)`. Slow at the end of a swing means bunched and thick. Fast means stretched thin. Mass conservation as the variation source, so nothing repeats periodically.
- `rad = 0.205 * profile * stretch * blend`.
- Flatten: section aspect 1.55, reduced toward the ground by clearance. `flat = 1.55 * (1 - 0.72 * ground)`, where ground rises to 1 within 0.06 m of the surface and fades by 0.41 m. Near snow the ellipse spreads across the surface.
- Foam combines head tearing, ground drag, and thin stretch: `(1 - smooth01(u / 0.16)) * 0.55 + ground * 0.5 + (1 - stretch) * 0.45`, clamped.
- Twist is `time * 2.4 + dist * 1.35`. With an elliptical section, twist rolls the broad face over along the body. That rolling broad face is the ribbon reading.

Side effects while held or flying: `_score` brushes only the head-end 11 samples, every other one, only within 0.34 m of ground, at most once per 1/60 s of accumulated time, shallow with packing and glaze. `_shed` emits droplets off the whole body at 130 per second scaled, capped at 30 per frame, with velocity estimated from spine spacing. `_burst` shears 70 droplets off the body at release.

One dead field to know about: `_right`, a `Float32Array(SAMPLES * 3)` described as transported frame storage, is allocated in the constructor and never read or written again. Transport happens live in `_writeStrand` into local variables. Harmless, and a trap for anyone assuming frames persist between frames. They do not. The seed perpendicular is rebuilt every frame, so section roll continuity comes from twist and transport within the frame.

### 6.4 Bloom: a leaning column

`Bloom._column` at `bloom.js:111`. Column life 1.75 s, fallout 3.4 s after, total active 5.15 s. The strand is held for the whole active window, including fallout, with alpha driven to 0 by envelope after collapse.
Height 5.6 m, girth 0.66 m. Rise from 0.10 s over 0.34 s, hold, collapse from 0.95 s over 0.80 s by running height back down. Mass withdraws into the crater rather than fading.
34 columns, column 0 at the head, `u` running downward, `h = 1 - u` as height fraction.
Lean is random per cast, magnitude 0.16, applied with `h * h` weighting, plus sway `sin(t * 3.1) * 0.12`. Two degrees of drift removes the rendered primitive reading.
Radius shape: `0.42 + 0.58 * bell(h * 1.15) + 0.55 * smooth01((h - 0.72) / 0.28) + 0.75 * (1 - smooth01(h / 0.22))`, times girth, envelope, and a travelling ripple `0.9 + 0.2 * sin(u * 9 + t * 6)`. Waisted middle, flared head, broad foot.
Foam peaks at head and foot. Twist is `t * 1.5 + u * 4`. Dist is `u * top`. Flatten is 1.
Burst events fire once at `t >= 0.10`: crater brush, outer ring brushes, 430-particle throw, trauma 0.28. Column, crater, ring, and light spike are one event by construction.

### 6.5 Vortex: three helices at full column width

`Vortex._helices` at `vortex.js:110`. Ramp 0.55 s, hold 3.0 s, fade 1.1 s, total 4.65 s. Column follows the player every frame.
Three helices, phase offset by thirds of a turn, each writing all 64 columns. This spell is the reason `STRAND_COLS` is 64.
Height 4.8 m scaled by envelope. Turns 1.35 from ground to top. Spin rate `5.2 + 2.4 * env` rad/s, and spin keeps advancing through the fade so the last frame is a fading column still turning.
Radius of the helix path: `(2.55 - 1.15 * h) * (0.78 + 0.34 * bell(h * 1.2))`. Wide at the base where snow is picked up, waisted, narrower at top.
Tube radius: `0.125 * bell(u * 0.92 + 0.04) * env * (0.78 + 0.34 * sin(u * 3.4 + time * 2.2 + hIdx))`. Thin on purpose. Helices give shape, grains give mass. Modulation stays monotonic in `u` with one slow term, because distance-keyed terms alias against sample spacing and pinch the tube into vertebrae.
Twist carries no distance term: `time * 0.7 + hIdx * 2.1`. A distance term would spiral the relief field into a screw thread on a round section. Ribbon wants exactly that spiral because its section is elliptical. Same slot, opposite rule, decided by section shape.
Grains emit along the same helix equations with tangential velocity, life 0.30 to 0.56 s, rate 2,600 per second scaled by envelope, capped at 260 per frame. The particle system knows nothing about vortices. Swirl lives entirely in birth position and velocity.
Strip brushes rotate with the column, ring radius growing 0.9 to 3.1 m while holding and retreating during fade, with depression sign flipped to give snow back as loose berm.

### 6.6 Crystallize and the crystal pool

Crystallize writes zero strand columns. Its geometry budget is `CrystalField` in `crystals.js`, a second instance of the same pool pattern:

- `CRYSTAL_MAX = 96` prisms, one mesh, one material, one draw.
- Static lattice: 13 vertices per crystal, two rings of six plus apex, `position` carrying `(crystal, vertex, 0)`. Indices: 96 * 6 * 3 triangles.
- Data texture 96 wide, 3 rows: `(x, y, z, height)`, `(axisX, axisY, axisZ, radius)`, `(growth, seed, tint, unused)`.
- CPU side lifetime arrays stay out of the texture: `age`, `life`, `grow`, `alive`, plus a `_next` round-robin cursor.
- `plant` at `crystals.js:191` scans from `_next` for a dead slot. Pool full drops the new crystal silently. One missing prism in a cluster is invisible, and hunting the oldest costs more than it returns at this count.
- `update` at `crystals.js:226` ages every live crystal, writes growth 0 to 1 during grow, holds 1 through life, then sublimates across 6 s by retreating growth to 0. Dead crystals have growth 0, collapsing triangles onto the base point.
- Texture uploads when visible or dirty. Uniforms push only when visible. Same visibility economy as water.
- Material: alpha combine with depth write forced on, back face culling off, rendering group 1 with terrain. Refracted lookup already carries what sits behind the ice, so blending order against snow stays correct while prisms avoid blending over each other.
- Shadow casting registered for 2 cascades. Depth prepass registration writes the specular mask, the only non-zero writer, letting the reflection pass early-out on frames with no ice.
- Warm-up plants one crystal with life 999, advances it past growth, leaves it standing through warm-up frames, then `finishWarmUp` zeroes the whole field. Same pipeline lesson as water, with a recorded 156 ms first-cast cost when hidden.

Planting pattern in `crystallize.js:110`: 34 crystals over 0.85 s along a golden-angle spiral, angle step 2.39996323 rad, radius `0.18 + sqrt(n01) * 2.05`, height up to 1.75 m at centre scaled down outward, tilt leaning outward with radius, grow time 0.45 to 1.0 s, stand time 34 s plus up to 8 s random, then 6 s sublimation.
Glaze brushes land at trigger time, before the first prism is tall, so ice never stands on ordinary snow. The ice channel decays on a fifteen-minute constant, outliving the geometry by an order of magnitude.

## 7. Strand exhaustion and failure behaviour

Each spell handles a failed acquire differently. Know these before porting:

| Spell | On `acquire()` returning -1 |
| --- | --- |
| Sweep | `trigger` returns before resetting state. A previously active sweep keeps its old origin and clock. An inactive sweep stays inactive |
| Ribbon | `trigger` still sets `held` and `active`, seeds if needed. First `update` sees strand under 0, sets `active = false`, returns. `held` stays true until release or cancel, and `castBlend` reads `ribbon.active`, so pose stays sane |
| Bloom | `trigger` sets target, clock, lean, `active = true` regardless. `_column` returns early, so no strand and no lights. Crater, throw, and fallout still run. The spell reads as burst and weather with no column |
| Vortex | Missing helices skip in `_helices`. Strip, grains, and light still run. Partial helix counts degrade shape gracefully |
| Crystallize | No strand involved. Crystal pool exhaustion drops individual prisms |

With maximum demand at 6 of 8, exhaustion needs a future spell, a leaked strand, or warm-up strands still held. The failure modes above are the safety net, and they degrade to partial effects rather than crashes. One gap: `column` and `setParams` trust the strand index, so a caller bug writing strand 8 or higher would write outside the intended rows of `_texData`. Typed array writes past the end are ignored in JavaScript, and negative indices are ignored too, so the failure stays silent and visual.

Release paths: every spell releases in `_end`, called on natural expiry and from `cancel`. Ribbon `cancel` deliberately skips the throw. Settings toggle and pointer lock loss are not the player throwing anything. `SpellSystem.dispose` disposes water and crystals only. Spells hold no GPU resources of their own.

## 8. The light pool: `SpellLights`

### 8.1 Shape

`spellLights.js:18` to `spellLights.js:87`. `MAX_SPELL_LIGHTS = 4`, matching `SPELL_LIGHT_MAX` in `lib/spellLights.wgsl`.
Storage is two preallocated arrays and a count:

- `pos`: `Float32Array(16)`, `(x, y, z, radius)` per slot. Radius is metres, falloff reaching exactly zero at radius.
- `col`: `Float32Array(16)`, `(r, g, b, intensity)` per slot. Colour linear and unnormalised.
- `count`: live slots this frame.
- `scale`: multiplier driven by the overlay setting `S.spellLight`, so the whole effect can be A/B tested. Applied to intensity at declaration time. Colour channels stay unscaled.

`SPELL_LIGHT_UNIFORMS = ["spellLightPos", "spellLightCol", "spellLightCount"]` is exported and spread into consumer material constructors. Water and crystals both do this. External consumers registered through `addConsumers` must declare the same names in their own constructors.

### 8.2 The three methods

`begin()` sets `count = 0`. Nothing else clears. Stale positions and colours remain in the arrays, gated by count in the shader.

`add(x, y, z, radius, r, g, b, intensity)` at `spellLights.js:57`:

1. Returns silently when the pool is full.
2. Returns silently when intensity or radius is zero or negative. Rejected declarations consume no slot, so an enveloped spell at zero strength frees its slot for later spells in the same frame.
3. Writes position and radius, writes colour, writes `intensity * scale` into the fourth colour channel, increments count.

Edge worth knowing: the intensity check runs before scaling. With `scale = 0`, a positive declaration still consumes a slot and stores intensity 0. A/B testing at scale 0 therefore preserves slot contention exactly, which is arguably correct for a comparison, and worth deciding consciously in a port.

`apply(m)` at `spellLights.js:82` uploads both whole arrays with `setArray4` and the count with `setFloat`. Whole-array upload is deliberate: a partial upload would leave the tail holding a stale radius, and the shader gate is count rather than contents.

### 8.3 Who consumes, and when

Three consumer groups receive the same pool:

1. External materials registered through `SpellSystem.addConsumers(...mats)` at `spellSystem.js:124`. Null entries are skipped. The system pushes to them after every spell has declared, because the pool is complete only then, later than those systems run their own uniform pushes. One list in one file answers who is lit by a spell. Header examples: snow, robe, wake, airborne spray.
2. The water material, via `lights.apply(m)` at the end of `WaterBody._pushUniforms`, called from `water.update` after external consumers.
3. The crystal material, via `lights.apply(m)` at the end of `CrystalField._pushUniforms`, called from `crystals.update`, last in the frame.

All three uploads happen in the same frame the lights were declared, after the last declaration, before rendering. One description lights every surface, which is the stated point: a spell lighting only itself reads as a glow pasted over the scene.

Visibility interaction: water and crystals skip uniform pushes while invisible. That is safe because invisible meshes do not render, and the next visible frame pushes fresh values before drawing. External consumers receive pushes every frame regardless of spell activity, including count 0, which is how last frame lighting switches off.

## 9. Who declares which lights

| Spell | Lights | Position | Radius | Colour | Intensity |
| --- | ---: | --- | ---: | --- | --- |
| Sweep | 1 | Centre crest column, raised by `height * 0.55` | 9.5 | `(0.42, 0.74, 1.0)` | `13.0 * env` |
| Ribbon | 0 | None, deliberate | None | None | None |
| Bloom | 2 | Crater at `y + 0.35`; head at 92 percent of column height with lean | 11.0; 7.5 | `(0.44, 0.78, 1.0)`; `(0.55, 0.82, 1.0)` | `22.0 * env`; `9.0 * env` |
| Crystallize | 1 | Formation centre, `y + 0.55` | 7.5 | `(0.52, 0.80, 1.0)` | `(0.35 + 12.0 * form) * (1 + ember)` |
| Vortex | 1 | Player position, terrain height plus 1.3 | 9.0 | `(0.46, 0.74, 1.0)` | `9.0 * env` |

Placement logic per spell:

- Sweep light rides low at mid-crest so it grazes the channel being cut rather than lighting it from above. Declared after columns are written, using the captured centre column.
- Bloom splits crater and head. The crater light does the real work on rim and fallout, making a hole full of light. Head light is secondary. Both scale with column envelope, so light dies as the column collapses even though fallout continues for 3.4 s. Fallout grains near the base lose their uplight during the long tail. That is the shipped behaviour, whatever the header hopes for glinting.
- Crystallize light is bright while forming: `form` falls from 1 to 0 across 0.9 s after planting, so intensity starts near 13.7 with ember modulation and settles near 0.39. Ember is `0.10 + 0.06 * sin(t * 1.7)`, a slow breathing term.
- Vortex light sits at the player, inside the column, radius 9. Intensity follows envelope through ramp, hold, and fade.
- Ribbon declares nothing, and the source argues the case at length after `_writeStrand`: the other four spells are events where light reads as energy doing work, while bent water is water being moved, and a blue glow would claim the water is luminous. The ribbon is lit by the same sun as everything else. Cost accepted: no through-scatter demonstration on this spell.

Colour family is consistent: blue-dominant, red channel 0.42 to 0.55, green 0.74 to 0.82, blue pinned at 1.0. One palette across five spells, varied by intensity and radius.

## 10. Light contention: the arithmetic that decides

Maximum simultaneous declarations: Sweep 1, Bloom 2, Crystallize 1, Vortex 1, Ribbon 0. Total 5 against a pool of 4.
Declaration order is spell update order: Sweep, Ribbon, Bloom, Crystallize, Vortex.
So when all four lighting spells are active with positive intensity in one frame, Vortex declares fifth and its light is dropped silently. The vortex column, grains, and strip still run. The scene simply loses the player-centred uplight for those frames.

Mitigations already in the design:

- Envelopes gate declarations. A spell at envelope 0 declares intensity 0 and consumes no slot. Contention needs genuine overlap at strength.
- Lifetimes stagger naturally. Sweep lives 2.4 s, Bloom column about 1.75 s, Crystallize declares for about 2.45 s, Vortex 4.65 s. Full overlap needs deliberate rapid casting.
- The fifth light being dropped is the documented failure choice. Growing the array would tax every snow fragment with a longer shader loop.

Priority is implicit in update order. Sweep outranks Bloom, Bloom outranks Crystallize, Crystallize outranks Vortex. Anyone reordering `this.spells` in the constructor silently reprioritises lighting. In a port, either keep that coupling visible or add an explicit priority field to `add`.

One discrepancy to carry forward: the Crystallize header and light comment describe a low ember lasting as long as the formation stands, about 34 s. The code sets `active = false` at `t > PLANT_TIME + 1.6`, about 2.45 s after trigger, and light declaration lives inside `update`. The ember therefore ends with the spell, while prisms stand for roughly 34 to 42 s and glaze persists far longer. Formation lighting after 2.45 s comes from sun, sky, and any other spell. Decide in the port whether the comment or the code is the intent. Keeping the light alive for the full stand time would also hold one of four slots for half a minute per cast, which changes contention maths materially. The code as shipped is the safer budget.

## 11. Teach-back: the two contracts

Strand contract, as a checklist for a new spell:

1. Acquire once, store the index, reuse on recast, release on end and cancel.
2. Guard every write path against index under 0, and decide what partial effect remains when acquisition fails.
3. Write columns head first. Column 0 is the leading edge. Age runs 0 at head to 1 at tail.
4. Taper radius near zero at both ends. No plateau.
5. Transport the right vector along the spine. Seed from any perpendicular, then carry it with minimal rotation.
6. Choose twist semantics by section shape. Elliptical sections want distance twist. Round sections want none.
7. Keep radius modulation band-limited against column spacing. Fine detail belongs in the relief field.
8. Call `setParams` every frame with profile, milkiness, alpha, and live column count. Alpha at or under 0.003 plus count under 2 means the strand does not keep the mesh visible.
9. Write terrain brushes and spray from the same spine maths the mesh draws, in the same frame.

Light contract, as a checklist:

1. Declare every frame while the effect should light the scene. Stop declaring to switch off. No teardown exists or is needed.
2. Scale intensity by the same envelope that drives geometry, so light and mass rise and fall together.
3. Place lights where the energy is: crater floor, crest centre, column core. Placement beats intensity.
4. Budget against four slots shared by every spell. Two-light spells spend half the pool.
5. Remember declaration order is priority order.
6. Register every material that should answer spell light, with the three uniform names declared in its constructor.
7. Push after the last declaration. Pulling early reads an incomplete pool.

## 12. Porting notes for DuneSandworm

- Keep the pool shapes. Eight strands and four lights are shader loop and texture size commitments. Changing either means touching the WGSL array sizes in the same change.
- The strand texture layout is the API. Any sand analogue, such as a worm wake sheet or a thrown sand ribbon, can write the same three rows and inherit spline, relief, foam, and lighting behaviour.
- Sweep already proves the sheet profile carries a ground wave. A sand crescent is a parameter change: milkiness toward opaque, foam toward dust, curl toward the plunging limit, colour through the material rather than the strand data.
- Ribbon history recording is the transferable idea for anything with momentum: record the head path at fixed travel steps, draw the record, drain the tail. Live tip as column 0 is the detail that removes head stutter.
- Light declaration per frame suits transient effects. Persistent emitters need a different owner, because this pool forgets everything each frame by design.
- Decide the two open questions consciously: explicit light priority versus update order, and Crystallize ember duration versus slot budget.
- Warm-up must rasterise real geometry for every profile and material variant. Module compilation alone leaves pipeline builds on first cast.

## 13. Verification anchors

- Strand sizes: `waterBody.js:40`, `waterBody.js:54`, `waterBody.js:69`, `waterBody.js:86`.
- Strand API: `waterBody.js:177`, `waterBody.js:189`, `waterBody.js:196`, `waterBody.js:215`, `waterBody.js:241`.
- Upload and visibility: `waterBody.js:261`. Warm-up: `waterBody.js:327`, `waterBody.js:366`.
- Light pool: `spellLights.js:18`, `spellLights.js:24`, `spellLights.js:40`, `spellLights.js:57`, `spellLights.js:82`.
- Frame order and consumers: `spellSystem.js:124`, `spellSystem.js:156`, `spellSystem.js:195`, `spellSystem.js:212`.
- Ribbon history and strand writing: `ribbon.js:245`, `ribbon.js:342`, `ribbon.js:516`.
- Bloom column and lights: `bloom.js:111`, `bloom.js:185`. Sweep strand and light: `sweep.js:95`, `sweep.js:188`.
- Vortex helices and light: `vortex.js:103`, `vortex.js:110`.
- Crystallize light and expiry: `crystallize.js:74`. Crystal pool: `crystals.js:33`, `crystals.js:191`, `crystals.js:226`.
- Transport and aim: `bending.js:65`, `bending.js:114`, `bending.js:154`.
