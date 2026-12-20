# 12 Sand Particles

Employee 12 report. Mission: spray becomes sand, with warm tan grains, a
denser plume, and dust that hangs longer.

## Files touched

- `src/vfx/particles.js`
- `src/shaders/spray.vertex.wgsl`
- `src/shaders/spray.fragment.wgsl`
- `docs/company/12-particles.md` (this report)

No other files edited. Callers were read only, by grep: `src/main.js`
constructs `SprayField(scene, terrain, sky, shadows)`, reads
`spray.material` and `spray.liveCount`, and calls `spray.update(dt, pos)`
plus `spray.warmUp()`. Emission callers are `snowContact.js`, `surfWake.js`,
and the five spell modules, all through
`emit(x, y, z, vx, vy, vz, size, life, kind, drag)`. Every signature is
unchanged, including `dispose()` and the `SPRAY_CAPACITY` export. Shader
uniforms, samplers, varyings, attributes, and include names are unchanged,
so the registry and material setup need no edits.

## What changed

Two populations now read as sand. Kind 0 is fine dust. Kind 1 is coarse
grain. Callers keep passing the same kind values they passed for powder and
clod, and the sand feel is applied inside `emit` and `update`, so no caller
needs retuning.

### particles.js

- Pool capacity 5120 to 8192, since longer lived dust holds more live
  grains at once and the plume needs the headroom. Cost: one 8192 pass per
  frame and a 256 KB data texture.
- `emit` scales life and size: dust life x1.45 and size x1.25, grain life
  x1.1 and size x1.15. The plume gets denser and stays up longer from the
  same emission counts.
- Default drag: dust 5.2 to 3.6, grain 1.1 to 0.85. Explicit caller drag
  values pass through untouched.
- Fall behaviour splits by kind. Dust uses effective gravity 2.6 and
  terminal speed 0.5 m/s, so it floats down and hangs. Grains use gravity
  9.81 and terminal speed 2.6 m/s, so thrown grit keeps its arc and lands.
  The old single terminal speed was 1.9 m/s for everything.
- Wind take splits by kind. Dust takes 1.6x the wind vector, so the trail
  streams downwind as a hanging curtain. Grains take 0.35x and mostly keep
  their thrown velocity.
- Dust puffs expand more as they age, growth 1 + 2.0 x age01, up from
  1 + 1.3 x age01. Grains gain a slight spread, 1 + 0.25 x age01.
- Alpha curve hangs longer. Fade exponent 1.35 for dust and 1.8 for grains,
  replacing the old squared fade for both. Fade in is faster, over the
  first tenth of life.
- Ground contact stops grains harder, horizontal velocity x0.15, and ages
  landed particles at 3.5x rate, so settled dust clears and airborne dust
  keeps hanging.
- Comments rewritten from snow to sand across the file.

### spray.fragment.wgsl

- Albedo is warm tan in linear space. Dust `vec3(0.72, 0.53, 0.32)`, pale
  sun bleached tan. Grain `vec3(0.60, 0.40, 0.21)`, deeper toward rust.
  Old snow albedo was `vec3(0.92, 0.94, 0.98)`.
- Per-particle seed jitter multiplies albedo by 0.88 to 1.12.
- Rare spice flecks: about 6 percent of seeds blend 65 percent toward spice
  orange `vec3(0.82, 0.36, 0.09)`.
- Alpha density up: dust 0.36 to 0.42, grain 0.55 to 0.62.
- Edge profile: dust softer, exponent 1.6 to 1.35, with a larger radial
  wobble, 0.42. Grain edge harder, smoothstep from 1.0 to 0.55, wobble
  0.24.
- Wrap diffuse 0.75 to 0.45, so lit and shade sides separate like mineral
  grains.
- Forward scatter warms to amber tint `vec3(1.15, 0.80, 0.48)`, phase g
  0.55 to 0.45, coefficient 0.85 to 0.70, and grains take less of it,
  factor 1 - 0.65 x kind. Dust glows against the sun and grains stay mostly
  opaque.
- Sky fill warmed with tint `vec3(1.06, 0.92, 0.74)` plus a tan ground
  bounce `vec3(0.42, 0.28, 0.14)` that grows toward the puff underside.
- Grain sparkle: a tight noise threshold adds warm glints
  `vec3(1.0, 0.82, 0.55)` on grains in direct sun. Dust stays matte.
- Shadow lookup, spell light, and aerial perspective paths unchanged.

### spray.vertex.wgsl

- Spin rate splits by kind: dust turns slowly at 1.1, grains tumble at 3.2.
  Old single rate was 3.0 for everything.
- Comments rewritten from snow to sand. Interface untouched.

## Checks run

- `node --check src/vfx/particles.js` passes.
- Grep for em dashes across the three owned source files: none.
- Grep for the banned negative parallelism pattern across the three owned
  source files: none.
- `git diff` on both shaders filtered to uniform, varying, attribute, var,
  and include lines: only local variable lines changed, so the shader
  interface is stable.
- Caller grep across `src/` confirmed the full public API surface before
  editing. No caller file was modified.
- WGSL was checked by reading against the existing includes
  (`noise2`, `wrapDiffuse`, `phaseMie`, `shIrradiance`, `sunShadow`,
  `spellLightingParticle`, `applyAerial` keep their old call shapes). A
  full build was left to the CEO integration pass, per company plan.

## Risks

- Optical density rose a lot: bigger dust, longer life, slower fade, higher
  fragment alpha, larger pool. The plume could read as an opaque tan wall
  at high speed and hide the worm. First tuning knobs if so: dust fragment
  alpha 0.42, `LIFE_SCALE_DUST` 1.45, and the dust fade exponent 1.35.
- Dust gravity 2.6 makes thrown dust rise high on strong upward emission,
  for example ability bursts. It should look like a dust column. If it
  balloons, raise `GRAVITY_DUST` toward 4.
- Pool at 8192 doubles the quad count to 16384 triangles, all alpha
  blended. Fine on Medium and High. Low preset may want a smaller pool,
  which would need a settings hook owned elsewhere.

## Requests for CEO

- None blocking. Two optional follow-ups for other owners: the wake and
  contact emitters could raise dust emission counts now that the pool is
  bigger, and the Low quality preset could cap particle capacity through
  settings if frame time needs it.
- The shader include names still carry the old snow prefix
  (`snowNoise`, `snowShading`, and friends). Renaming them touches the
  registry, so it sits with the CEO or the shader owners.
