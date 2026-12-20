# R5B-21 Cross-check: props material rules in r5-22

Employee 21, reassigned. Scope: read-only cross-check of the material
section of `r5-22-props.md` against `src/game/props.js`, wiring in
`src/main.js`, the pristine reference, my own `r5-21-objectives.md`
material rules, and `r5x-d04-props.md`. Only this note was written.
`node --check src/game/props.js` passes. No source edited.

## Verdict

The r5-22 material description matches the code claim by claim. The
risk sits in what the section leaves out, and in one direct conflict
with r5-21 that the CEO needs to settle before props re-enter.

## Claims verified against code

| r5-22 claim | Code evidence | Result |
|---|---|---|
| Zero stock lights, black ambient, every pristine material is custom WGSL | Pristine grep: 16 `new ShaderMaterial`, zero `StandardMaterial`, zero `PBRMaterial`. `main.js:137` keeps `scene.ambientColor` black with the pristine comment | Holds |
| Diffuse only stock material renders black | Follows from the lightless scene. `flatMaterial` at `props.js:79` sets `disableLighting = true`, emissive carries colour, diffuse holds the same value, specular zero | Holds |
| Vertex colours baked at construction carry shading depth | `bakeTint` writes a 4 float colour buffer per source mesh. `skyShade` brightens and warms sky facing facets, cools undersides. Rock strata, marker cap and band, spice falloff all bake this way | Holds |
| Vertex colour multiplies emissive, instances share geometry, zero per frame cost | Babylon default `useVertexColors` is true, and the stock defines gate on a present colour buffer. 10 source meshes, 110 instances, 10 materials: 7 solid, 3 spice | Holds |
| Baked terms key off local up, so instance yaw stays believable | Every tint function reads local normal y or local y. No world sun direction is baked | Holds |
| Spice adds alpha, vertex alpha falloff, depth offset minus 2, group 2 | `props.js:460` sets alpha 0.85 and `zOffset` minus 2. Halo vertex alpha fades 0.92 to 0. `hasVertexAlpha` is set on the spice source and again on every pool mesh. Solids take group 1, spice group 2 at `props.js:529` | Holds |
| Depth stays uncleared between groups | `main.js` calls `setRenderingAutoClearDepthStencil` false for groups 1 and 2, carried from pristine | Holds |
| No shadow cascade, no depth prepass | No registration call for props in `main.js`. `receiveShadows` false, `isPickable` false at `props.js:524` | Holds |
| Spice emissive peaks past 1.3 in red | Pulse crest: k reaches 1.30, red writes 1.02 times k, peak 1.326. Alpha breathes 0.80 to 0.94 in the same write | Holds |
| Darkest rock near 0.17 before vertex shading | `propRockDark` is (0.17, 0.13, 0.11). After the darkest baked tint the red channel falls near 0.045. Dark against sand, still positive, still inside the silhouette | Holds, with the qualifier doing real work |

Two small drifts from the wording, both harmless today:

1. Diffuse equals emissive only at construction. The spice pulse
   rewrites emissive every frame and leaves diffuse at
   (0.90, 0.38, 0.07). A future lit pass would need the pulse to
   write diffuse too, or accept the split.
2. Spice alpha 0.85 is only the construction value. The first
   `update` overwrites it with the 0.80 to 0.94 breathing range.

## The conflict the CEO must settle

r5-22 and r5x-d04 call the stock route safe. r5x-d04 rule 1 goes
further: `StandardMaterial` only, no new `ShaderMaterial`, no new
WGSL for props.

r5-21 reaches the opposite call for the same pattern in objectives:
the stock family is the only new pipeline family in a custom WGSL
scene, it compiles outside the warm-up contract, and the smallest
fix replaces it with one tiny unlit WGSL pair. r5-21 names props as
carrying the same risk, and notes the same shader pair could serve
props flat colours with one extra attribute for vertex tint.

Both notes agree on the facts. They disagree on the remedy. Keeping
stock materials for props while converting objectives leaves one
stock family in the scene, so the isolation experiment stays muddy.
Converting both costs one shared shader pair plus a vertex colour
attribute and varying for props. That call belongs to the CEO, and
it should land before the r5x-d04 gate sequence starts, since Gate 1
solids would otherwise lock in whichever family is live.

## Gaps in the r5-22 material section

1. Warm-up. The section never mentions it. Props has no `warmUp`
   method, and the warm-up block in `main.js` awaits terrain, worm,
   figure, spray, wake, spells, sky, depth pass and post. Props and
   objectives are skipped. In normal mode the 10 prop materials
   first compile inside the three warm-up frames. In safe mode they
   are hidden before warm-up and compile live at toggle on. Either
   path breaks the pristine contract from r5-21: every material
   awaited behind the loading screen, real state standing through
   the warm frames. Count is smaller than objectives, 10 materials
   against 32, and the failure shape is the same.
2. Aerial perspective. Every pristine shader takes fog uniforms and
   fades into dust haze with distance. Stock prop materials take no
   fog at all, since the scene sets no Babylon fog mode. Recycled
   props land 155 to 222 m out with full emissive contrast while
   the dunes around them sit hazed. Expect pop in and a too crisp
   read at spawn distance. The Gate 4 screenshot in r5x-d04 is the
   right place to judge it. A WGSL conversion would close this gap
   with the same fog uniforms every other system already pushes.
3. Merge safety is asserted, never checked. Rocks, markers and
   spice bake tint before `MergeMeshes`, so the colour buffer must
   survive the merge or every instance flattens at once. Trees bake
   after merging and are safe by construction. r5x-d04 rule 7 asks
   for a colour buffer check after any merge change. No such check
   exists in code today. One headless assert per source mesh would
   settle it: colour buffer present, 4 floats per vertex.
4. Back face culling keeps the stock default, and spice discs opt
   out through `DOUBLESIDE` geometry. That pairing is correct for
   flat discs tilted to slope, and it goes unstated in r5-22. Worth
   one line in the owner note so a later cleanup keeps both halves.

## Black scene position, cross-checked

r5-22 exonerates props as a whole frame cause on structure: bounded
count, small scale, emissive positive colour, no fullscreen surface,
F2 toggle isolates the system in one click. Each structural point
checks out against the code above.

r5-21 ranks objectives plus props as prime suspect on process: new
pipeline family, no warm-up, safe mode hiding exactly those two
systems. That also checks out.

The two verdicts can both stand. Props alone look unable to black a
frame through colour or coverage. The shared stock family plus the
missing warm-up remains the one unproven compile path in the scene.
The F2 toggle test r5-22 proposes is still the cheapest witness, and
it should run with objectives toggled separately, since the current
props toggle also flips every `spice` and `bloom` named mesh. As
wired today, that toggle tests both systems together and clears
neither one alone.

## Smallest next steps, in order

1. CEO settles the family question: stock for both game systems, or
   one shared unlit WGSL pair for both. Record the call in
   `COMPANY.md` so r5-22, r5-21 and r5x-d04 stop contradicting.
2. Whichever family wins, add `warmUp` to props and objectives and
   await both in the main warm-up block, markers and props visible
   through the three frames, safe mode re-hide after.
3. Split the debug toggle so props and objectives flip separately.
   One isolation click per system, as r5-22 already assumes.
4. Add the headless colour buffer assert for the 10 source meshes.
5. Judge haze mismatch and spice blowout from the Gate 3 and Gate 4
   ride POV screenshots in Anthony Chrome. Tune from those shots
   only.

## Files touched

- `docs/company/r5b-21-crosscheck.md` (this note) only. Code,
  pristine reference and sibling notes untouched.
