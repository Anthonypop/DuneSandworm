# R2-12 Sand Particles

Employee 12, round 2 max shaders. Mission: lit spray grains, sun through
the spray curtain, airborne dust motes, denser breach plume.

## Files touched

- `src/vfx/particles.js`
- `src/shaders/spray.vertex.wgsl`
- `src/shaders/spray.fragment.wgsl`
- `docs/company/r2-12-particles.md` (this report)

No other files edited. Callers were read only.

## API stability

- Constructor `SprayField(scene, terrain, sky, shadows)` unchanged.
- `emit(x, y, z, vx, vy, vz, size, life, kind, drag)` unchanged. Kind 0
  dust and kind 1 grain behave as before for every existing caller.
- `update(dt, cameraPos)`, `warmUp()`, `dispose()`, `liveCount`,
  `material`, and the `SPRAY_CAPACITY` export unchanged.
- One additive method: `breachBurst(x, y, z, vx, vz, strength, launch)`.
  It needs one CEO wiring step in `src/main.js`, detailed below. Until
  that lands, the burst code sits dormant and the game runs as before,
  with the mote and shading work live immediately.
- One new shader uniform, `glintIntensity`, declared in the material
  uniform list and pushed every frame from settings. Registry and
  sampler setup need no edits. Varyings and attributes unchanged.

## What changed

### Airborne dust motes

- The last 384 pool slots form a reserved mote slice. Caller emission
  scans only the first 7808 slots, so ability bursts and motes can
  never starve each other. Total capacity stays 8192.
- Motes are kind 2. They spawn in a disc up to 28 m around the camera,
  weighted low over the sand, drift with the wind at half strength,
  wander on two seed hashed sines, lift off the surface instead of
  settling, and recycle when they die or fall behind the rider.
- Live target follows the quality preset: Low 96, Medium 224, High 384.
  Respawn clamps to 32 per frame, so terrain lookups stay bounded and
  the first fill spreads over a few frames.
- Mote life runs 6 to 11 seconds with a slow fade in and out, so
  recycling never pops. Radius runs 1.6 to 4.4 cm, with a gentle size
  pulse in the vertex stage.
- Fragment path for motes is short: one phase function, a twinkle, near
  and far fades. Shadow cascades, noise, and aerial perspective are
  skipped. Alpha keys off the sun angle, so motes sparkle looking
  toward the sun and all but vanish down-sun.

### Sun through the curtain

- Transmission term: sunlight through the thin rim of each dust puff,
  gated by a sharp backlit factor and the shadow mix. The curtain edge
  burns silver-amber against the sun while the core stays dense.
- Core shading darkens the thick middle of a puff and its underside,
  giving the lit rim contrast to stand against.
- Forward scatter lobe tightened for dust (g 0.55, grains keep 0.35),
  coefficient 0.70 to 0.80, so the curtain flares as the sun enters the
  frame. Spice flecks smoulder orange in backlit views.
- Dust alpha 0.42 to 0.46 for a denser curtain, balanced by the core
  shading. A near fade stops a puff crossing the camera from washing
  the frame, and the vertex stage clamps angular size as a share of
  view distance for the same reason.

### Lit grains

- Coarse grains gain a tight half-vector specular, power 32 as a
  multiply chain, on top of the existing noise glint. The glint now
  also gates on the diffuse term, so shaded faces stay quiet.
- Both terms scale with the `glintIntensity` quality setting: Low
  0.22, Medium 0.42, High 0.60. Direct sun and shadow still gate them.

### Denser breach plume

- `breachBurst` throws three layers from a ring around the body:
  curtain dust for mass, ballistic grains for reach, fine hanging dust
  for the curtain left behind. A share of the throw fans backward
  against travel. Launch uses a narrower ring and taller sheet;
  landing uses a wider ring and lower radial throw.
- Count scales with the wake spray quality setting and strength, hard
  capped at 420. Medium strength 1 gives about 176 grains at launch
  and 240 at landing, on top of the trench spray the contact system
  already throws. Low gives about 99 and 135. High gives 264 and 360.

## CEO wiring request

One edit in `src/main.js`. Declare `let wasAirborne = false;` beside
`let prev` and `let time`, then inside the run loop after
`character.update(dt, rig);`:

```js
if (character.airborne && !wasAirborne) {
    spray.breachBurst(
        character.position.x,
        terrain.heightAt(character.position.x, character.position.z),
        character.position.z,
        character.velocity.x, character.velocity.z,
        0.7 + 0.6 * character.speed01, true
    );
}
wasAirborne = character.airborne;
if (character.landedPulse) {
    spray.breachBurst(
        character.position.x,
        terrain.heightAt(character.position.x, character.position.z),
        character.position.z,
        character.velocity.x, character.velocity.z,
        0.8 + 0.7 * character.speed01, false
    );
}
```

The rising edge of `airborne` fires only when a breach truly starts,
so cooldown and mid-air presses stay quiet. If the combined landing
plume reads too dense beside the contact spray, lower the landing
strength first.

## Checks run

- `node --check src/vfx/particles.js` passes.
- `npm run build` passes, exit 0, built in 13.78 s. The usual chunk
  size warning only. New code confirmed in the bundle by string search
  for `breachBurst` and the new shader comments.
- Em dash and banned phrasing grep over the three owned files: clean.
- Babylon WGSL processing checked in the installed package: main
  returns the generated `fragmentOutputs`, so the mote early exit uses
  `return fragmentOutputs;` to match.

## Honest limits and risks

- The VM has no WebGPU adapter, so no ride POV screenshot exists for
  this work. WGSL compiled only as far as the Vite build takes it,
  which bundles shader text. First real compile and the visual tuning
  check still need Anthony desktop Chrome, per the screenshot gates.
- Frame cost is an estimate. Motes add at most 384 tiny billboards
  with a short fragment path, plus up to 32 terrain lookups on respawn
  frames. The curtain adds a handful of multiply chains per fragment
  and one extra specular chain on grains. No new texture fetches, no
  new passes. Overdraw from the denser curtain and breach burst is
  the main cost, and both scale down on Low.
- Mote brightness against the sun and transmission strength are tuned
  by arithmetic against the existing diffuse level. Either could read
  hot in HDR with bloom. First POV check should look at a backlit
  curtain and a sun-facing ride, then trim the mote glow coefficient
  (1.9) or transmission coefficient (0.50) if they flare.
- Emission headroom drops from 8192 to 7808 slots. The heaviest
  ability bursts sit far below that, and a full pool still drops
  grains quietly.
