# 13 Trench Wake report

Employee 13. Mission: surf wake becomes sand trench walls behind a giant worm.
Wider, taller, sand coloured, slower collapse, always active while riding.

## Files touched

- `src/vfx/surfWake.js`
- `src/shaders/wake.vertex.wgsl` (comments only)
- `src/shaders/wake.fragment.wgsl`
- `src/shaders/lib/wake.wgsl`
- `docs/company/13-wake.md` (this report)

No other files edited.

## What changed

### Always active while riding (`surfWake.js`)

- The old gate was `ch.surf > 0.06 && ch.speed > 1.6`, and strength scaled by
  `ch.surf * clamp01((speed - 2.2) / 9)`. A surf blend still ramping up at
  spawn, or any change to surf semantics, could hide the wake at riding speed.
- New gate: speed alone, `ch.speed > 0.9`. Surf plays no part. Any riding
  pace, braking included, lays spine samples and raises walls.
- New strength curve: `0.30 + 0.70 * clamp01((speed - 1.0) / 11.0)`. The floor
  keeps walls standing at a crawl. Full height arrives at 12 m/s cruise.
- Plume gate dropped its surf term too: speed above 2.2 m/s only.

### Taller, wider, slower collapse

- `MAX_HEIGHT` 2.4 m to 4.8 m. Straight cruise raises about 3.0 m of wall
  amplitude each side. A hard carve piles 4.8 m outside and 1.15 m inside.
- Side share raised: straight running gives each wall 0.62 of base (was 0.45),
  inside wall of a hard carve keeps 0.24 (was 0.05). A giant body displaces
  sand on both sides at all times.
- `LIFE` 0.88 s to 2.6 s, and the fall envelope softened from quadratic to
  `pow(1 - age, 1.35)`. At half life a wall holds 39 percent of its height,
  up from 25 percent. Trench length runs about 31 m at 12 m/s and 51 m at
  19.5 m/s.
- Spine grew to match: `SPINE_MAX` 96 to 160, `SPINE_STEP` 0.30 m to 0.55 m,
  covering about 88 m. Lattice columns 128 to 192 (6,912 verts, 12,988 tris).
- `BOW_LEAD` 0.55 m to 2.2 m. The walls converge ahead of the rider, near the
  worm head.
- Rise shape stretched: full height a few metres behind the head, matching
  the bigger body.

### Wall shape (`lib/wake.wgsl`)

- `WAKE_LATERAL` 0.70 to 0.95. The section runs wide like heaped sand. Crest
  sits about 1.8 amplitudes out from the wall base.
- Curl sweep cut back: tangent reaches 88 degrees running straight and about
  153 degrees at the hardest carve (was 95 to 284 degrees). Sand leans a
  little at the crest, then slumps. The plunging overhang is gone.
- Curl values from the CPU lowered to match: 0.08 to 0.60 (was 0.26 to 1.0).
- Wall base offset `l0` widened: 1.25 m at the bow spreading to 2.2 m behind
  it (was 0.24 m to 0.68 m). The trench floor clears a giant body.
- Base sunk 0.35 m (was 0.10 m) to meet a deeper trench floor.
- Lump field: bigger clods (frequencies roughly halved), stronger (0.085 to
  0.11), slower drift.
- Erosion: narrower crest band, later whole-wall dissolve (age 0.78, was
  0.68), larger tear cells, drift speeds roughly halved. Walls crumble at a
  stately pace.
- Section integral checked numerically before editing: crest height lands at
  0.88 to 1.12 times amplitude across the new curl range, so `WAKE_NORM`
  stays 3.35.

### Sand colour (`wake.fragment.wgsl`)

- Albedo: dark compressed sand at the base (0.50, 0.34, 0.19) to pale dry
  crest (0.80, 0.62, 0.38), a spice orange breath low on the wall, slight
  paling with age. The blue-white snow albedo is gone.
- Roughness 0.80 to 0.94. Wrap diffuse 0.66 to 0.30.
- Thickness 0.92..0.32 to 0.98..0.62, subsurface strength factor 0.45 to
  0.22. Metres of sand pass little light; the warm glow rims the crest edge.
- Barrel occlusion floor 0.30 to 0.38, cave tint blue to warm amber
  (1.05, 0.82, 0.62). Shaded sand stays golden.
- Grain glints kept as sand sparkle, factor 0.5 to 0.35. Coarse grain normal
  perturbation raised 0.10 to 0.14.
- All snow-era comments in the four owned files rewritten for sand. Zero em
  dashes remain. Remaining snow names are registry include names
  (`snowWake`, `snowNoise`, `snowShading`) and shared function names
  (`snowSubsurface`, `snowGlints`), kept for interface stability.

### Plume (`surfWake.js`)

- Emission mirrors the new wall: base offset matches `l0` in the shader,
  grains leave from the upper face band at 1.05 to 1.85 amplitudes out.
- Curtain puffs bigger (0.10 to 0.26 m), faster, longer lived. Thrown clods
  bigger, thrown harder, more of them. Drift dust spreads across a 4.4 m
  trench, hangs higher, lives 2.2 to 4.4 s.
- Sample span covers the first 9 m of wall. Rate 72 per metre (was 88),
  balanced by the larger grains.

## API and interface stability

- `SurfWake` constructor, `update`, `warmUp`, `setEnabled`, `registerPrepass`,
  `material`, `mesh`, `dispose` unchanged. Verified by diffing method names
  against HEAD.
- Shader uniforms, varyings, samplers, includes and lib function signatures
  (`wakePoint`, `wakeScalars`, `wakeEroded`, `wakeSection`, `wakeSpine`)
  unchanged. Verified by diffing declarations against HEAD. The depth and
  prepass shaders pick up the new wall shape through the shared lib with no
  edits on their side.
- Settings keys `S.wakeHeight` and `S.wakeSpray` still drive height and plume
  density.

## Checks run

- `node --check src/vfx/surfWake.js`: pass.
- API diff against HEAD: identical.
- Shader interface diff against HEAD: identical apart from the intended
  `WAKE_LATERAL` constant value.
- Em dash grep across the four owned files: zero hits.
- Section integral simulated in Python across curl 0.08 to 1.0 before and
  after: crest height and lateral reach as reported above.
- Amplitude simulated across speeds 1 to 25 m/s: walls stand at every riding
  pace, full height from 12 m/s.
- No build run. Other employees hold concurrent edits across the tree, so the
  CEO integration build is the honest test.

## Risks

- Wall footprint is large by design. Straight cruise puts crests roughly 7 m
  each side of the centre line, a hard carve about 10 m on the outside. If
  the camera arm or dune scale makes that swallow the frame, the first dials
  are `MAX_HEIGHT` and `WAKE_LATERAL`.
- Spine covers about 88 m. Above roughly 34 m/s the 2.6 s life outruns the
  spine and the far tail can end with a faint cut edge 88 m behind. Raise
  `SPINE_MAX` or `SPINE_STEP` if top speed lands past that.
- Albedo values are a first pass against an unseen terrain palette. Employee
  2 owns terrain sand; the wall may need a small albedo match after the CEO
  sees both together.
- Plume grain sizes assume the spray material reads size the same way it did
  for snow. Employee 12 owns particles; check the combined look at
  integration.

## Requests for CEO

- None blocking. Optional: after integration, eyeball wall width against the
  worm body diameter from employee 6 and the camera arm from employee 10.
  `BOW_LEAD` (2.2 m) and `l0` (1.25 m to 2.2 m) are the two numbers that
  should agree with the head position and body radius.
