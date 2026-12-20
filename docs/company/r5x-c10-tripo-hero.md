# C10 Tripo Hero: Integration Conditions

Dept C, Worm Division. Research only, Dec 20, 2026. Zero generations, zero Tripo calls, zero code edits. This note is the only file written.

## Call

Keep both GLBs held. The Step 1 screenshot gate passed in Anthony Chrome on Dec 20, 2026 at 18:41 to 18:43 HKT, per `COMPANY.md`: the snow scene renders, W moves downhill with a track, and the camera follows. That clears the old black scene precondition at baseline level. Three gates still block the hero pair: licence proof, binary delivery, and scene integration with a custom material. Each gate needs a named owner and a screenshot or document receipt before the pair ships.

The rideable worm and rider stay procedural. The Tripo pair is a title hero candidate only: static statues, placed once, removed or left distant at ride start.

## Held files, rechecked this round

Read-only check of `public/models/`, plus a parse of each GLB JSON chunk. No file was loaded into the game, decoded by Babylon, or modified.

| File | Bytes | sha256 |
| --- | ---: | --- |
| `public/models/worm.glb` | 479,228 | `ba4300378e1dba505000be860971a7858830f0fac9dff3e88d7607e9d52926d1` |
| `public/models/rider.glb` | 692,608 | `3d3f4717a1863a815e711be8e719a142e1a7b2ba44559eef089688e61acdea1d` |

- Combined size: 1,171,836 bytes, about 1.12 MiB.
- Sizes and hashes match `docs/company/23-tripo.md`, `docs/company/r2-23-tripo.md`, and `docs/company/r5-23-tripo.md` exactly. The held files are the same files that passed preview checks.
- Copies also sit in `dist/models/` at the same byte sizes, left by a local Vite build copying `public/` verbatim. They are inert files on disk. Nothing fetches them.
- Worm structure: glTF 2.0 binary, declared length equals file length, 1 mesh, 1 node, 1 material, 1 image, 1 texture, 0 animations, 0 skins. One primitive with `POSITION`, `NORMAL`, and `TEXCOORD_0`. 18,717 vertices, 67,701 indices, 22,567 triangles. Position bounds x -0.166 to 0.166, y 0 to 0.9995, z -0.494 to 0.494.
- Rider structure: glTF 2.0 binary, declared length equals file length, 1 mesh, 1 node, 1 material, 1 image, 1 texture, 0 animations, 0 skins. One primitive with `POSITION`, `NORMAL`, and `TEXCOORD_0`. 23,156 vertices, 66,804 indices, 22,268 triangles. Position bounds x -0.265 to 0.265, y 0 to 0.9995, z -0.306 to 0.306.
- Both materials: PBR metallic-roughness, base colour texture at index 0, metallic factor 0, roughness factor 0.9, double-sided.
- Both files require `KHR_mesh_quantization` and `EXT_meshopt_compression`.
- Height is normalised to about 1.0 with the base at y 0, so placement scale is one uniform multiply and ground contact needs zero origin fix. The worm tail tip floats in the preview record, so staging still buries the tail under terrain.
- Combined render weight: 44,835 triangles, 2 meshes, 2 base colour textures. Runtime cost stays small. Build cost and rights risk carry the price.

## Current wiring, rechecked this round

- Search across `src/`, `index.html`, `package.json`, and `vite.config.js` for `SceneLoader`, `ImportMesh`, `worm.glb`, `rider.glb`, `/models/`, `@babylonjs/loaders`, and glTF references returned zero hits.
- `package.json` lists `@babylonjs/core` `^9.18.0` and `@babylonjs/materials` `^9.18.0`, plus Vite `^8.1.5` as a dev dependency. No loader package is installed.
- `.gitignore` excludes `public/models/` and `screenshots/`, with a comment saying Tripo models stay local for now.
- Conclusion stands from r5-23: no loader code means no fetch, no meshopt decode, no material compile, and no draw call. The held GLBs have zero connection to any render fault, past or present.

## Gate 1: licence proof, before any integration work

Condition set, all required:

1. Anthony opens Tripo Studio account or billing and records the plan name, the date, and the licence wording for generated models in shipped games. The note lands in `docs/company/23-tripo.md`.
2. The wording must permit distribution through a public GitHub repo and a public Vercel site. Prototype-only or personal-use wording keeps the hold, with zero further hero work.
3. Attribution wording gets copied into the same note, so the README credit line can match it word for word.
4. Prompts already stayed original, with zero brand names and zero franchise terms, per the round 1 record. That covers the franchise layer. The Tripo layer stays open until step 1 lands.
5. The connector cannot close this gate. Round 2 verified zero account, plan, credit, or licence tools across 40 exposed tools. A human Studio check is the only route.

Failure mode if skipped: a public asset removal after players have seen the title screen, plus a forced swap under time pressure.

## Gate 2: binary delivery route, CEO decision

The snapshot push route carries UTF-8 text only, per r2-23 and r5-23: at most 2000 files, at most 16 MiB of UTF-8 content, zero NUL bytes. GLB binaries fail that gate by construction, and Vercel deploys from the repo, so a gitignored file never reaches players.

Routes, in preference order:

1. Route A, preferred: Anthony pushes the two binaries with his own git, after a CEO `.gitignore` exception for `public/models/worm.glb` and `public/models/rider.glb`. Standard `public/models/` serving, cacheable on Vercel, small manual step outside the agent release flow. Hashes above get verified again right before the push.
2. Route B: base64 text in repo, about 1.49 MiB of text for both files, inside the snapshot limit, with a build step or runtime decode to a Blob URL. Price: ugly diffs, repo bloat, one decode path to maintain. The licence gate applies in full either way, since distribution still happens.
3. Route C: external hosting with a runtime URL. Weakest. New hosting dependency, CORS and uptime risk, public asset link outside version control.

Condition: CEO records the chosen route in `COMPANY.md` before loader code starts. Route choice after shader work wastes the shader work if delivery stalls.

## Gate 3: loader and meshopt decode

Conditions:

1. Add `@babylonjs/loaders` `^9.18.0` to match core, behind a dynamic `import()` so title first paint stays light. Round 1 estimate for the tree-shaken glTF slice: roughly 150 to 350 kB minified JS. A real build is the only proof, and the bundle delta gets reported in the integration report.
2. Load lazy after boot, from `/models/worm.glb` and `/models/rider.glb`, through `SceneLoader.LoadAssetContainerAsync` or `ImportMeshAsync`.
3. Load failure leaves the title screen fully usable, with the procedural scene standing alone. A failed hero fetch must never block click to ride.
4. Meshopt check on first load: Babylon supports `EXT_meshopt_compression` from version 5.0 and `KHR_mesh_quantization` from 4.1, and core here is `^9.18.0`, so decoding should work once the loaders package lands. The open check is decoder sourcing. Some Babylon setups fetch the meshopt decoder from a Babylon CDN at runtime. First load needs a network tab check in Anthony Chrome. A CDN fetch means pinning or self-hosting the decoder before ship.
5. Whole hero lives in one module behind one flag. Rollback means flipping the flag. The flag-off path gets tested before ship, with a title screenshot as receipt.

## Gate 4: custom WGSL material, the real cost

The scene rule from `src/main.js`: no stock lights, every material computes its own lighting, ambient colour black. A stock PBR material from either GLB renders black or near black in this scene, with zero sky ambient, zero cascade shadows, and zero dust haze. Stock lights for the hero pair alone stay rejected: haze and shadows stay missing, and future PBR surfaces could light by accident.

Conditions, following the registry pattern priced in r5-23:

1. New shader files: `hero.vertex.wgsl`, `hero.fragment.wgsl`, `heroDepth.vertex.wgsl`, `heroPrepass.vertex.wgsl`. The fragment includes `snowShading`, `snowShadowLookup`, and `snowAtmosphere`, mirroring the worm fragment includes, so lighting math cannot drift between surfaces.
2. Registry change mirrors the worm diff against the pristine reference exactly: 4 raw imports plus 4 `SHADERS` entries named `heroVertexShader`, `heroPixelShader`, `heroDepthVertexShader`, and `heroPrepassVertexShader`. Zero new `INCLUDES` entries.
3. One `ShaderMaterial` per statue: attributes `position`, `normal`, `uv`; standard camera, sun, cascade, and fog uniforms; samplers for the GLB base colour texture plus `skyLUT` and the cascade maps. The loaded PBR material gets replaced on both meshes, never kept.
4. Texture colour space gets explicit handling. The JPEG base colour arrives as sRGB and the post chain applies its own grade. The title screenshot gate decides whether the pair sits inside the sand grade or floats above it.
5. Both meshes get `renderingGroupId = 1`, matching terrain and worm.
6. Depth prepass and shadow casters registered for both meshes through `registerCaster(mesh, material)` in `src/render/depthPass.js`, with a custom material declaring `viewProjection`. A hero mesh missing from the prepass gets halo silhouettes and wrong occlusion in TAA, light shafts, depth of field, and reflections.
7. Budget from r2-23 stands: roughly 8 to 16 focused hours total across loader, shader, casters, staging, delivery, and screenshot gates. The material alone runs roughly 150 to 250 lines of WGSL plus tuning.

## Gate 5: title staging, screenshot decided

Conditions:

1. Fixed world placement near spawn, camera framing that reads behind the DOM wordmark. Starting scale test: worm height in the 14 to 22 metre range, rider height in the 2 to 3 metre range for readability at title distance. Screenshots settle the final numbers.
2. Worm tail buried under terrain, since the tail tip floats and the prompt sand mound is missing from the model.
3. Rider kept at a distance. The pose reads as a statue with arms down, so close framing exposes the pose. Distance turns it into a figure.
4. Ride-start behaviour defined before ship: fade out, leave as a distant landmark, or move far from the start. Each option changes gameplay sightlines, so the choice gets a gameplay POV screenshot as receipt.
5. Hero worm and procedural worm kept out of the same frame. The two designs differ, and side-by-side visibility invites mismatch comments.
6. Title screenshot approved by Anthony on desktop Chrome, plus a narrow viewport crop check so the wordmark and hero arc survive mobile framing.
7. Palette order respected: sand conversion and title gates come first, one system at a time, per `COMPANY.md`. Hero staging against a snow palette proves nothing about the desert title.

## Ship checklist, all required, in order

1. Licence note saved in `docs/company/23-tripo.md`, dated, with plan name and wording permitting game distribution.
2. Delivery route recorded in `COMPANY.md`. Route A preferred.
3. Loader behind dynamic import, lazy after boot, failure fallback tested.
4. Meshopt decoder source verified in the network tab, self-hosted if Babylon reaches for a CDN.
5. Custom WGSL hero material built on the registry pattern. Stock PBR replaced on both meshes.
6. Depth prepass and shadow casters registered. `renderingGroupId = 1` on both meshes.
7. Staging approved by screenshot: worm arc behind the wordmark, tail buried, rider distant, ride-start behaviour defined, hero and procedural worm separated.
8. Build passes with bundle delta reported. Title screenshot approved by Anthony.
9. README gains a Tripo credit line matching the licence wording. Licence note sits in the repo.
10. Rollback flag tested off, with a title screenshot showing the procedural title standing alone.
11. File hashes re-verified against the table above at push time.

Any item fails, the pair comes back out and the procedural title stands. Holding costs nothing: files stay hashed and ready in `public/models/`.

## Hard limits

- Zero new generations. The company cap was at most 2, and 2 already ran on Dec 20, 2026 with Anthony permission. A third model needs a fresh CEO call plus fresh Anthony permission, outside this note.
- Zero hero work ahead of the licence note. Shader hours spent before rights clear are hours at risk.
- Zero stock lights as a shortcut. The custom material is the integration, and skipping it ships black statues.
- Dept C writes notes and proposals only. Loader code, shader files, registry lines, and `src/main.js` wiring go through the owning employees or the CEO, per the Round 5 expansion rules.

## Files touched

- `docs/company/r5x-c10-tripo-hero.md` (this note, the only file written)

## Checks run

- Read `docs/company/r5-23-tripo.md`, `docs/company/23-tripo.md`, and `docs/company/r2-23-tripo.md` in full.
- Read `COMPANY.md` Round 5 expansion line: Step 1 screenshot gate passed Dec 20, 2026, 18:41 to 18:43 HKT.
- Listed `public/models/` and `dist/models/`, confirmed both GLBs present at recorded byte sizes.
- Recomputed sha256 for both GLBs. Round 1, 2, and 5 hashes match exactly.
- Parsed each GLB header and JSON chunk read-only: mesh, node, material, image, texture, animation, and skin counts, primitive attributes, vertex and index counts, position bounds, material factors, required extensions.
- Searched `src/`, `index.html`, `package.json`, and `vite.config.js` for loader and model references. Zero hits.
- Read `package.json` and `.gitignore`. No loaders dependency. `public/models/` excluded.
- Zero generations, zero Tripo calls, zero code edits this round.

## Requests for CEO

- Keep the hold. Step 1 passing clears the baseline scene precondition and changes nothing about licence, delivery, or material cost.
- Ask Anthony for the five minute Tripo Studio plan check when convenient. That single answer unlocks or closes this thread.
- Record a delivery route choice only after the licence note lands.
- Sequence hero work after sand palette and title gates, one system at a time, with POV screenshots at each gate.
