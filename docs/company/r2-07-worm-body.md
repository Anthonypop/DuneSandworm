# Round 2, Employee 7: Sandworm Body

Mission: segment relief in the vertex stage, subtle breathing scale, mouth interior darkening data passed to the fragment stage.

## Files touched

- `src/shaders/worm.vertex.wgsl` (rewritten)
- `src/worm/wormGeometry.js` (additive exports, deeper baked occlusion)
- This report.

## What changed

### Vertex shader

All displacement runs along the vertex normal and scales with the local radius in `wormData.w`, so the head moves most and the tail tip stays put. Hide and lip slots displace. Mouth and teeth slots keep their CPU positions, so throat shape and tooth seating stay exact.

1. Segment relief. Plate phase comes from `fract(uv.x)`, the same phase the fragment shader bands on. The profile `pow(phase, 1.7) - 0.40` sits low at the groove and high at the rear edge, amplitude 3 percent of local radius. A per-plate hash varies plate height, and two integer harmonics around the body (`angle * 3`, `angle * 7`) break up machined regularity. Integer harmonics keep seam vertices in agreement, so the uv seam stays shut. Relief fades in behind the lip join, fades at the tail, runs at 45 percent strength on the lip slot, and weights toward flanks and belly so the dorsal ridge under the rider feet moves least. Typical crest lift is about 3 cm at the head ring and about 2 cm at the rider section.
2. Breathing. A slow swell travels head toward tail: `sin(wormTime * 0.9 - arc * 0.35)` at 1.1 percent of local radius, envelope holding the lip still and easing out toward the tail. Peak motion at the rider section is about 1.3 cm over a roughly seven second cycle.
3. Breach flare. The head section swells up to 0.8 percent of radius with `wormMouthGlow`, tying throat effort to the existing glow value. That uniform was already registered and set every frame, so this part needs no wiring.
4. Mouth interior darkening data. The varying list is unchanged, so the fragment interface holds exactly as round 1 shipped it. Darkening rides the existing `aux.y` baked occlusion channel: the vertex stage deepens occlusion with throat depth read from the negative arc value, down to a 0.32 multiplier at the throat floor for the mouth slot and 0.55 for deep teeth. Values interpolate across funnel rings, and the fragment ambient term picks the darkening up with zero fragment changes. Groove occlusion for the hide rides the same channel, up to 22 percent deeper at the groove floor. `vWorm.w` now carries the displaced radius for any fragment use Employee 6 wants. `vWorld` and `vViewDist` use the displaced position, so lighting and shadow lookup agree with the drawn surface.

### Geometry module

- New exports, additive only: `WORM_RELIEF` (relief, breathing and flare constants mirrored in the shader) and `wormPlateRelief(phase)` (the shared plate profile curve). `buildBody` now evaluates that curve, replacing the older inline `phase * phase` shape, so baked plates and shader relief rise together.
- Baked occlusion deepened: hide groove floor 0.80 to 0.74 base, throat funnel rows stepped down (deepest ring 0.12 to 0.07), throat cap 0.06 to 0.04, tooth roots 0.45 to 0.38.
- Attribute layout, material ids, defaults and every existing export are unchanged.

## CEO wiring request (required before ship)

The breathing term declares one new uniform, `wormTime`. Babylon builds the uniform buffer from the material uniforms list, so the declaration needs its list entry and a per-frame set in `src/worm/worm.js`, a file outside my ownership:

1. In `_makeMaterial`, add `"wormTime"` to the uniforms array.
2. In `_pushUniforms`, add `m.setFloat("wormTime", this._clock);`

The clock already exists and accumulates seconds. Until those two lines land, the worm material risks a shader compile failure on the unregistered uniform, so treat the wiring as part of integrating this change. If the CEO prefers zero wiring, deleting the `wormTime` declaration and the breathing block leaves relief, flare and mouth darkening fully working.

## Depth and prepass mismatch, stated plainly

`wormDepth.vertex.wgsl` and `wormPrepass.vertex.wgsl` draw the undisplaced tube, and they receive position only. Peak displacement in the colour pass is about 8 cm at the head ring in the theoretical worst case (relief crest plus breathing peak plus full flare), typically about 4 cm there and about 3 cm along the rider section. Shadow bias already sits at 0.02 with soft sampling, and prepass depth feeds post effects at metre scale, so the mismatch should stay invisible at ride distance. Matching the passes exactly would need `uv`, `aux` and `wormData` attributes plus `wormTime` and `wormMouthGlow` uniforms registered on the depth and prepass materials in `worm.js`, with the displacement block copied across. My call: accept the mismatch, spend the effort only if a screenshot shows shadow edge crawl on the head ring.

## Honest notes on the live path

The live worm mesh is built inside `src/worm/worm.js`; `wormGeometry.js` currently has no importer in `src/`. The vertex shader work applies to the live worm because both builders honour the same attribute contract. The geometry module changes apply the day the CEO swaps builders or copies the values across. For the live attributes, the matching baked-occlusion values in `worm.js` `_fillStaticAttribs` would be: groove base 0.80 to 0.74 with 0.26 slope, throat rows `[0.62, 0.44, 0.32, 0.23, 0.11]` in place of `[0.72, 0.58, 0.46, 0.36, 0.19]`, throat floor 0.06 to 0.04, tooth root 0.45 to 0.38. The vertex-stage darkening already improves the live mouth on its own, so those copies are polish, one small edit for whoever owns `worm.js` this round.

Ring spacing on the live tube runs 0.75 m to 2 m against a 1.35 m plate pitch, so relief samples coarsely along the body and reads as chunky segment steps. That suits a giant segmented animal, and the smooth profile keeps steps from looking like glitches. Normals stay as the CPU wrote them; the fragment groove banding carries the fine shading, and a normal tilt term would need a spine tangent attribute the contract lacks.

## Checks run

- `node --check src/worm/wormGeometry.js`: pass.
- Geometry built in plain node: 8,276 vertices, 14,884 triangles, all positions finite, relief profile -0.400 at phase 0 and +0.598 near phase 1, attribute layout `position:3 normal:3 uv:2 aux:2 wormData:4` unchanged, minimum mouth occlusion 0.04.
- `npm run build`: pass, built in 27.42 s, chunk size warning only (pre-existing). The new shader text (`wormTime`, `plateHash`) is present in the built bundle.
- Em dash grep over both owned files: zero hits.
- WGSL compile on GPU: untested. The VM has no WebGPU adapter, and Vite bundles WGSL as text, so the build proves bundling only. First real compile happens on Anthony desktop Chrome or any WebGPU machine after the `wormTime` wiring lands. Ride POV screenshots for relief and breathing likewise wait for that machine, per the screenshot gate rules.
