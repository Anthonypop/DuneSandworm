# R2-06 Sandworm Skin

Employee 6, round 2 max shaders pass. Owned file: `src/shaders/worm.fragment.wgsl`. This report: `docs/company/r2-06-worm-skin.md`.

## What changed

Ring segment shading (slot 0 hide, slot 1 lip):
- Sharper plate bands from the existing phase coordinate: dark groove core, lit crest band, shadowed rear overhang, stronger per-plate tone shift.
- Analytic plate height slope tilts the shading normal along the body through a screen-space cotangent frame built from uv derivatives. Each ring gets a lit front wall and a shadowed rear lip with zero geometry cost. A 14-facet wave around the body, phase shifted per ring, breaks the tube into plate facets. Derivative calls sit outside the slot branches for uniform control flow.
- Hairline cracks from ridged fine noise darken the hide, raise roughness, and feed the cavity term.
- Cavity term dims groove floors and crack lines in diffuse and ambient.

Sand dust coating:
- Dust mask from world-space sky facing, body topness, groove depth, crack lines, and patch noise. Gravity drives the film, so a carve roll moves the pale coating with the up-facing side. Crests stay cleaner, grooves hold the deepest dust.
- Dust mixes albedo toward pale sand, raises roughness, and lifts the rim weight.
- Sparse spice flecks sit in the dust: one hash per small cell, 64 sectors around the body for a seamless wrap, faded out with distance.

Sun fresnel rim:
- Grazing silhouette glow, cubed fresnel gated by sun facing, warm tint per slot. Strongest on dusty hide and the lip roll, softest on teeth. Shadow softens the term on the dark side.

Mouth wet sheen (slot 1 lip, slot 2 throat):
- Second tight GGX lobe, roughness 0.10 to 0.30 by wetness, layered over the base lobe. Lower lip runs wetter than upper lip. Throat wetness follows saliva streak lines between fold crests.
- Fold relief tilts throat normals around the funnel, so each fold crest catches its own highlight.
- Ambient sky fresnel sheen scales with wetness, so wet walls keep a soft sky reflection in shadow.

Teeth translucency (slot 3):
- Amber root to pale ivory tip gradient keyed on the baked occlusion ramp (0.45 root, 0.95 tip in worm.js), with enamel polish rising toward the tip.
- Back-scatter transmission through the thin tip glows warm ivory when looking into the sun. Lip roll and throat wall near the rim carry a smaller share of the same term. Shadow influence is softened so the body shadow map leaves the effect alive on the far side.

## Interface

Uniforms and varyings are unchanged. `wormMouthGlow` and `wormTint` keep their names, types, and meaning. Varyings read: `vWorld`, `vNormal`, `vUV`, `vAux`, `vWorm`, `vViewDist`. Verified against `worm.vertex.wgsl`, `wormGeometry.js`, and `worm.js` read-only. Shared includes used: `snowNoise`, `snowShading` (`wrapDiffuse`, GGX helpers, `fresnelSchlick`, `fresnelSchlickRough`, `backScatter`, `shIrradiance`), `snowAtmosphere`, `snowShadowLookup`. All were already in the include list.

## Cost estimate

Cheap by construction: one extra `noise2` call, two hash calls, one extra GGX lobe gated by wetness, one back-scatter pow, a few smoothsteps. Zero new texture fetches, zero new passes. Micro detail fades by view distance, ring relief fades past 60 m. Frame cost is an estimate only, the VM has no WebGPU adapter for measurement.

## Checks run

- `npm run build` exit 0 after the final edit, built in 31.27 s. The new shader text is present in the dist bundle (`wormFrame` found in the index chunk). Vite bundles WGSL as raw text, so the build proves bundling, and WGSL compilation itself happens at runtime in the browser.
- Style greps clean: zero em dashes, zero banned phrasing in the shader.
- No JS files touched, so no `node --check` applies.

## Risks and open items

- Visual QA still needs Anthony desktop Chrome. The VM has no WebGPU adapter, so ring relief sign, dust strength, rim balance, and tooth glow are tuned by reasoning over the existing values. First POV check should watch: crest highlight placement along each plate, dust coverage on the back under the rider, rim strength at silhouette against bright dunes, throat highlight tightness, tooth tip glow looking into the sun.
- Employee 7 owns vertex relief in round 2. Fragment slope tilt and vertex relief stack, so combined ring depth may read strong. First fix knob: `relief` 0.34 in the normal relief block.
- Employee 3 owns `lib/shading.wgsl` in round 2. This shader leans on `backScatter` and `fresnelSchlickRough` keeping their current signatures and sign convention.

## Requests for CEO

None. No registry, uniform, or wiring changes needed.
