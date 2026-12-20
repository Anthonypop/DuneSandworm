# R3-08 Character, cloth, VFX and spells debug audit

Scope: read-only diff of `src/character/*`, `src/vfx/*`, `src/spells/*` and the char, cloth, fur, spray, wake, water and crystal shaders in `~/workspace/DuneSandworm` against `~/workspace/snowflow-reference`. Hunt target: anything fullscreen or camera covering that could explain the SANDWORM black scene. No source files were changed.

## Verdict

The black scene is almost certainly not a mesh covering the camera. It is a NaN poisoned on the title screen, in the controller, that reaches the camera roll and therefore the view matrix. Every mesh in scope is either small, hidden at spawn, alpha blended, or degenerate when dead. The one system that can black out the whole frame from inside this scope is `src/character/controller.js`, through `lean` and `carve`.

## Ranked findings

### 1. CRITICAL: dt = 0 on the title screen makes lean and carve NaN forever, and the camera inherits it

Evidence chain:

1. `src/main.js:292-293` sets `started = !!SHOT` and only flips it on canvas click. `src/main.js:322-323` then passes `gameDt = started ? dt : 0` into `character.update(gameDt, rig)`. So in normal play, not shot mode, the controller is updated with dt 0 on every title frame. The reference has no title gate: `snowflow-reference/src/main.js:222` passes real dt.
2. `src/character/controller.js:165` sets `h = Math.min(dt, 1 / 30)`, so h is 0. Velocity does not change at h 0, so `src/character/controller.js:210-211` computes acceleration as `(0 - 0) / 0`, which is NaN. Note `velocity.y` at line 204 is guarded with `h > 0`, acceleration is not.
3. `latAcc` and `leanWant` become NaN. Babylon `Scalar.Clamp` is `Math.min(max, Math.max(min, value))`, which passes NaN through. `dampAsym` and `expDamp` also pass NaN through: `expDamp(0, NaN, rate, 0)` is NaN, and `expDamp(NaN, finite, rate, dt)` stays NaN. So `this.lean` and `this.carve` at `controller.js:227-228` are NaN from the first title frame and never recover after the click.
4. `src/main.js:338` passes `character.lean` into `rig.update`. `src/core/camera.js:280-283` sets `rollTarget = -lean * (...)` and damps `this.roll` toward it, so roll is NaN permanently. `src/core/camera.js:369` writes that roll into `cam.rotation.z`. A NaN camera rotation makes the view matrix NaN, so every vertex in every system projects to NaN clip space and the frame is clear colour or post-processed black. Debug toggles for sky, terrain, worm and props cannot help, and safe mode cannot help, because the camera itself is broken. Shot mode bypasses it, because `started` is true from the first frame, which fits a QA harness that only ever ran shot mode.
5. The same NaN also poisons the figure and cloth, which is why they would vanish even if the camera were fixed in isolation: `src/character/figure.js:282-284` rolls the body from `ch.lean`, line 345 yaws the head from it, and pitch reads the NaN acceleration at lines 270-278. Skin matrices go NaN, cloth kinematic targets go NaN, and the cloth NaN guard at `src/character/cloth.js:606` resets particles onto the NaN target, so the panels stay NaN. The wake stores NaN carve at `src/vfx/surfWake.js:341`; its clamp helpers pass NaN, amplitude goes NaN, `maxAmp` stays 0, and `surfWake.js:297` keeps the wake mesh invisible. That is a symptom, not a cover.

Reproduced in isolation with the same clamp and damp formulas: h 0 gives acceleration NaN, leanWant NaN, lean NaN, next frame lean still NaN, camera roll NaN.

Suggested fix, for the owner to apply: guard the acceleration division, for example `h > 0 ? (...) / h : 0`, matching the existing `velocity.y` guard. Belt and braces: early return in `update` when dt is 0, or pass real dt to the controller and gate speed instead. A one time sanitize of lean and carve would also unstick sessions, but the division guard is the root fix.

Fast confirmation on a real machine: load without shot mode, open the console, read `SANDWORM.character.lean`, `SANDWORM.rig.roll` and `SANDWORM.rig.camera.rotation.z`. All three should be NaN before any click. Load with `?shot=1` and they should be finite, with a visible scene.

### 2. HIGH: ground smoothing starts at y = 0, so spawn height and rootOffsetY are wrong until the ride starts

`src/character/controller.js:157` initialises `_groundSmoothY = 0`. Main sets `character.position.y = terrain.heightAt(0, 0)` after construction, but the first controller update overwrites it: `controller.js:195-203` damps `_groundSmoothY` from 0 toward ground height and writes `position.y = _groundSmoothY + breachHeight - _dip`. At dt 0 the damp does nothing, so `position.y` snaps to exactly 0 for the whole title screen. The reference snapped `position.y` toward `groundY` directly and had no separate smoothed field starting at zero.

Consequences:

1. `figure.rootOffsetY` in `src/main.js:327-329` becomes `0 + 1.2 - terrain.heightAt(x, z)` instead of about 1.2. The figure code itself is sound: `src/character/figure.js:239` defaults `rootOffsetY` to 0 and lines 305, 422, 438, 453 and 479 apply it consistently to pelvis, plants, swing feet and riding feet. The input value is wrong because the controller height is wrong.
2. The camera pivot targets `character.position`, so the title framing sits at y 0 while the terrain at the origin is the macro dune height, plausibly metres away from 0 in either direction. After the click, `_groundSmoothY` eases to ground at rate 26, so this self heals in a fraction of a second, but the title backdrop and the first click frames can sit inside or under a dune.
3. Cloth ground collision at `cloth.js:743-750` still tests against raw terrain height, with no root offset. That is fine while the rider is lifted 1.2 m over the sand, since the robe hem hangs near the feet on the worm back, above the terrain test. It only matters if rootOffsetY goes strongly negative, which is exactly what this bug does on the title screen when terrain height is positive.

Suggested fix: seed `_groundSmoothY` on the first update, or snap it when the gap is large. Seeding in the constructor does not work because main sets the spawn height after construction.

### 3. LOW: wake warm-up spine lingers in the count, but it cannot cover the camera

`src/vfx/surfWake.js:700` and `715-719` lay a synthetic 24 sample spine and set the mesh visible for warm-up. There is no finish step like the spells have. The first real update resolves amplitude from the ring arrays, which the synthetic spine never wrote, so strength is 0, amplitude is 0, and line 297 hides the mesh. If the player clicks and passes speed 0.9 within 0.4 s, `_maybeRestart` keeps the stale count and the spine briefly interpolates from zeroed samples near the origin. The rider spawns at the origin, so the visual cost is a short odd wall segment, sand coloured and opaque, not a black cover. Worth a finish step for cleanliness, not a black scene cause.

Wake scale check: `SPINE_MAX` 96 to 160, `COLS` 128 to 192, `MAX_HEIGHT` 2.4 to 4.8, `LIFE` 0.88 to 3.0, bow lead 0.55 to 2.2. Texture, lattice and uniforms all derive from the same constants (`surfWake.js:47`, `74`, `134-136`, `193-194`, `750-752`), and the shader reads `wakeCols` and `wakeRows` as uniforms. Lateral offset in `src/shaders/lib/wake.wgsl` tops out around 2.2 m plus amplitude share, so walls stand beside the worm, roughly 7 m out at most. Large, intended, and hidden at spawn because speed is 0 and the gate at `surfWake.js:297` needs count and amplitude.

### 4. Cleared: cloth panel scale

Panels went from four to five with the new scarf (`src/character/cloth.js:458`). Sizes stay human scale: robe half width about 0.36 m, mantle about 0.30 m, sleeves about 0.10 m radius, scarf 0.21 m across and about 1.8 m long (`cloth.js:182`, `253`, `314`, `393`). Render grids are modest, largest 72 by 36. Transform texture fit: rows 13 + 10 + 8 + 8 + 16 = 55 panel rows plus 4 bone rows = 59, inside `TEX_H` 64 at `src/character/character.js:33`, and five panels fit the six slot `panelParams` array and the `array<vec4f, 6>` in the cloth shaders. The new `sunDir` uniform in `cloth.vertex.wgsl` is already in the shared uniform list at `character.js:200` and is bound every frame at `character.js:450`. Cloth is opaque with alpha 1 in `char.fragment.wgsl`, so a NaN panel vanishes rather than covering the screen. No fullscreen risk.

### 5. Cleared: spray pool

Capacity 5120 to 8192 (`src/vfx/particles.js:61`), with a reserved 384 slot mote tail (`particles.js:70-71`). Arrays, data texture and lattice all size from `CAPACITY` (`particles.js:122-148`, `541-542`). Dead slots write size 0 and alpha 0 at `particles.js:402-407`, and the vertex shader collapses them. The new angular clamp in `spray.vertex.wgsl` caps dust radius at 0.30 of view distance and grain radius at 0.18, which is the opposite of a camera cover. Motes bypass that clamp but are 0.016 to 0.044 m radius and spawn 3 to 31 m from the camera (`particles.js:358`, `371-372`). The new `glintIntensity` uniform is declared in `spray.fragment.wgsl`, listed at `particles.js:178` and bound at `particles.js:522`. Alpha blended, group 2, no depth write. No fullscreen risk. One note: motes seed during warm-up `spray.update(0, ...)` because `_updateMotes` runs before the dt check when unseeded. Harmless, they are tiny and far.

### 6. Cleared: spell meshes at spawn

`spellSystem.js`, `waterBody.js`, `bending.js`, `spellLights.js` are byte identical to the reference. The changed spell files only retune colour, light, density, spray counts and lifetimes. The two spell meshes both start invisible (`waterBody.js:130`, `crystals.js:86`), become visible only with live strands or crystals (`waterBody.js:271`, `crystals.js:269`), and the warm-up geometry is small, near the rider, and taken down by `finishWarmUp` after the warm-up frames. Water and crystal fragments discard at low alpha and blend. Nothing stands at spawn in the first player frame, and nothing is screen sized.

### 7. Cleared: char, fur, water and crystal shaders

Vertex shaders for char, fur, water and crystal are byte identical to the reference, as are cloth depth and prepass, crystal depth and prepass, wake depth and prepass, and `lib/charSkin.wgsl`. Fragment changes are palette, panel detail, dust, rim, glint and erosion tuning. No new uniforms except the two checked above, both bound. Fur shells went down, 22 to 14 hood and 18 to 10 cuff, with shorter strand lengths in `build.js`, so fur is smaller than the reference, not larger. The stillsuit palette in `char.fragment.wgsl` is deliberately near black, slot 0 at about 0.02 linear, but that is a two metre figure against bright sand, and the spice slot is bright. It cannot black out the frame.

## What to test after the fix

1. Normal load, no shot param: title backdrop visible, rider on the worm, console values for lean, roll and camera rotation z all finite.
2. Click to start: scene stays visible, wake appears once speed passes 0.9, cloth streams, no NaN in `SANDWORM.character.carve`.
3. Shot mode still works, since it was the path that masked this.
4. Title framing height after the ground smoothing seed, so the rider is not sunk or floating behind the title.
