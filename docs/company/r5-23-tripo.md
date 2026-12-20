# 23 Tripo Models, Round 5 Study

## Teach-back in one paragraph

Two good statues sit in a locked drawer. The worm and rider GLBs exist on this machine, preview checks passed in round 1, and the files are small and clean. They stay held because three separate doors stay shut: nobody has proved the licence allows public distribution, the current release route carries text files only and the GLBs are binaries, and the game scene has no stock lights so the stock PBR material inside each GLB would render black until someone writes a custom WGSL material for it. Opening any one door alone ships nothing. All three need opening, in that order, and the black scene fix plus a visible title screenshot come before any hero work starts.

## Files re-checked this round

Read-only check, Dec 20, 2026. Zero generations, zero exports, zero credit spend, zero code edits.

- `public/models/worm.glb`: present, 479,228 bytes, sha256 `ba4300378e1dba505000be860971a7858830f0fac9dff3e88d7607e9d52926d1`
- `public/models/rider.glb`: present, 692,608 bytes, sha256 `3d3f4717a1863a815e711be8e719a142e1a7b2ba44559eef089688e61acdea1d`
- Combined 1,171,836 bytes, about 1.12 MiB. Sizes and hashes match round 1 and round 2 records exactly, so the held files are the same files that passed preview checks.
- Copies also sit in `dist/models/` from a local Vite build, since Vite copies `public/` verbatim. Those copies are inert files on disk. Nothing fetches them.
- Structure from prior rounds still stands: glTF 2.0 binary, 1 mesh, 1 node, 1 material, 1 JPEG base colour texture each, zero animations, zero skins, about 22k triangles each, height normalised to 1.0 with base at y 0. Required extensions: `KHR_mesh_quantization` and `EXT_meshopt_compression`.

## Black-scene verdict: none

The held GLBs have zero connection to the black scene. Evidence gathered this round:

- Search across `src/`, `index.html`, `package.json`, and `vite.config.js` for `SceneLoader`, `ImportMesh`, glTF references, `@babylonjs/loaders`, `worm.glb`, `rider.glb`, and `/models/` returned zero hits.
- `package.json` lists `@babylonjs/core` `^9.18.0` and `@babylonjs/materials` `^9.18.0` only. No loader package is installed.
- `.gitignore` excludes `public/models/` under the comment "screenshots and Tripo models stay local for now", so the files never entered the repo or the deployed site.

No loader code means no fetch, no meshopt decode, no material compile, and no draw call. A file nothing loads cannot darken a frame. Round 3 roster line 23 already said it plainly: "Tripo held, no render impact." This round confirms that line with fresh searches.

One warning worth keeping separate: if someone loads these GLBs with their stock PBR materials tomorrow, the statues themselves would render black or near black. `src/main.js` sets `scene.ambientColor` to black and states the rule in a comment: "No stock lights: every material here computes its own lighting." A black statue on a working scene is a future integration bug to avoid. It is a different failure from the current whole-scene black frame, and the two should never get merged in debugging.

## Blocker 1: licence

- The Tripo connector exposes zero account, plan, credit, or licence tools. Round 2 verified this with `list-tools` plus two read calls. The API cannot answer the licence question.
- Connector doc guidance stands: free-plan wording conflicts across Tripo pages, free-plan models count as prototype-only until checked, and a paid plan is the safe ship route if the game earns.
- Prompts stayed original with zero brand names and zero franchise terms. That settles the franchise layer. It settles nothing about the Tripo layer.
- Publishing to a public GitHub repo plus a public Vercel site is distribution, and distribution is where licence wording bites.
- The unlock is a five minute human check: Anthony opens Tripo Studio account or billing, records the plan name plus the licence wording for generated models in shipped games, dated, in `docs/company/23-tripo.md`. Until that note exists, both files stay prototype-only.

## Blocker 2: binary delivery

- The GitHub snapshot push carries UTF-8 text only: at most 2000 files, at most 16 MiB of UTF-8 content, zero NUL bytes. GLB files are binary and fail that gate by construction.
- `.gitignore` excludes `public/models/`, and Vercel deploys from the repo, so a file outside the repo never reaches players. Local `dist/models/` copies prove the point: they exist here and nowhere public.
- Route A, cleanest: Anthony pushes the two binaries with his own git after a CEO `.gitignore` exception. Standard `public/models/` serving, cacheable on Vercel, small manual step outside the agent release flow.
- Route B: base64 text in repo. Both GLBs encode to about 1.49 MiB of text, inside the snapshot limit, with a build step or runtime decode to a Blob URL. Price: ugly diffs, repo bloat, one decode path to maintain, and distribution still happens so the licence gate still applies in full.
- Route C, external hosting with a runtime URL: weakest. New hosting dependency, CORS and uptime risk, public asset link outside version control.
- Recommendation stays route A, and only after the licence note lands.

## Blocker 3: scene integration

Priced in round 2 at roughly 8 to 16 focused hours total. The parts:

1. Loader dependency. Add `@babylonjs/loaders` `^9.18.0` behind a dynamic `import()` so title first paint stays light. Round 1 estimate: roughly 150 to 350 kB minified JS for the tree-shaken glTF slice. A real build is the only proof. Load failure must leave the title screen fully usable.
2. Meshopt decoding. Babylon supports `EXT_meshopt_compression` from version 5.0 and `KHR_mesh_quantization` from 4.1, and this project runs core `^9.18.0`, so decoding should work once the loaders package lands. Open check: some Babylon setups fetch the meshopt decoder from a Babylon CDN at runtime. First load needs a network tab check, and a CDN fetch means pinning or self-hosting the decoder.
3. Custom WGSL material. The real cost, roughly 150 to 250 lines plus tuning. It samples the GLB base colour texture and plugs into the shared libraries for sky ambient, cascade shadows, and aerial haze. Texture colour space needs care: the JPEG arrives as sRGB and the post chain applies its own grade. Stock lights for the hero pair alone stay rejected: haze and shadows stay missing, and future PBR surfaces could light by accident.
4. Depth prepass and shadow casters. Every opaque mesh registers a caster through `registerCaster(mesh, material)` in `src/render/depthPass.js`, with a custom material declaring `viewProjection`. A hero mesh missing from the prepass gets halo silhouettes and wrong occlusion in TAA, light shafts, depth of field, and reflections. Shadow cascades need the same treatment.
5. Title staging. Fixed world placement near spawn, camera framing behind the DOM wordmark, scale choice, tail buried under terrain since the worm tail tip floats, rider kept at a distance since the pose reads as a statue with arms down, and a ride-start decision: fade out, leave as a distant landmark, or move far from the start. The hero worm also differs from the procedural worm the player rides, so keeping both out of the same frame avoids mismatch comments.

## Pristine shader registry pattern, studied this round

Reference: `~/workspace/snowflow-reference/src/shaders/registry.js`, commit `5450397`, 146 lines. Current game registry: 154 lines. The diff between them is exactly the worm addition: 4 import lines plus 4 entries in the `SHADERS` table, zero other changes. That diff is the template for adding a hero material safely.

How the pattern works:

- Shared libraries import as raw text with the `?raw` suffix and register into `ShaderStore.IncludesShadersStoreWGSL` under names like `snowShading`, `snowShadowLookup`, and `snowAtmosphere`. Shaders pull them in with `#include<snowShading>` style lines. One copy of each library serves every material, so lighting math cannot drift between surfaces.
- Whole shaders register into `ShaderStore.ShadersStoreWGSL` under Babylon names: `<name>VertexShader` and `<name>PixelShader`. A material then asks for `{ vertex: "worm", fragment: "worm" }` and Babylon resolves `wormVertexShader` plus `wormPixelShader`.
- `registerShaders()` runs once behind a `registered` flag, before any material is constructed. Registration is idempotent and order safe.
- Each `ShaderMaterial` declares its contract in JS: `attributes`, `uniforms`, `samplers`, and `shaderLanguage: ShaderLanguage.WGSL`. The worm material in `src/worm/worm.js` is the worked example: attributes `position`, `normal`, `uv` plus custom data, uniforms for camera, sun, cascades, and fog, samplers for `skyLUT` and the three cascade maps.
- Depth variants follow a naming rhythm: `<name>Depth` vertex for shadow cascades, `<name>Prepass` vertex for the camera depth prepass, and one shared `prepass.fragment.wgsl` for every caster with nothing to discard. It writes linear view depth from clip w plus a specular mask.

What a hero addition looks like under this pattern, when conditions below pass:

- New files: `hero.vertex.wgsl`, `hero.fragment.wgsl`, `heroDepth.vertex.wgsl`, `heroPrepass.vertex.wgsl`. The fragment includes `snowShading`, `snowShadowLookup`, and `snowAtmosphere`, mirroring the worm fragment includes.
- Registry change mirrors the worm diff exactly: 4 `?raw` imports plus 4 `SHADERS` entries named `heroVertexShader`, `heroPixelShader`, `heroDepthVertexShader`, `heroPrepassVertexShader`. Zero new `INCLUDES` entries, since the shared libraries already cover shading, shadows, and haze.
- One `ShaderMaterial` per statue with attributes `position`, `normal`, `uv`, the standard camera, sun, cascade, and fog uniforms, and samplers for the GLB base colour texture plus `skyLUT` and cascade maps. The loaded PBR material gets replaced, never kept.
- Both meshes get `renderingGroupId = 1`, matching terrain and worm in `src/main.js`, plus `registerCaster` calls for prepass and shadow depth.
- The whole hero lives in one module behind one flag, so rollback means flipping the flag and the procedural title stands alone again.

## Safe title hero conditions, all required, in order

1. Scene renders first. Black scene fixed, title and gameplay POV screenshots approved by Anthony on desktop Chrome. Hero work on a black frame stays banned, per the round 3 rule.
2. Licence note saved. Anthony Studio plan check recorded with date and wording in `docs/company/23-tripo.md`, permitting game distribution. Free-plan prototype wording keeps the hold with zero further work.
3. Delivery route chosen by CEO. Route A preferred: Anthony manual git push plus `.gitignore` exception, recorded in `COMPANY.md`.
4. Loader behind dynamic import, lazy after boot, with a load failure fallback that keeps the title usable. Meshopt decoder source verified in the network tab, self-hosted if Babylon reaches for a CDN.
5. Custom WGSL hero material built on the registry pattern above. Stock PBR material replaced on both meshes. Depth prepass and shadow casters registered. `renderingGroupId = 1` on both.
6. Staging approved by screenshot: worm arc behind the wordmark, tail buried, rider distant enough that the statue pose reads as a figure, ride-start behaviour defined, hero and procedural worm kept out of the same frame.
7. Gates before ship: build passes with bundle delta reported, title screenshot approved by Anthony, README gains a Tripo credit line, licence note sits in the repo, rollback flag tested by turning the hero off.
8. Any gate fails, the pair comes back out and the procedural title stands. Holding costs nothing: files stay hashed and ready in `public/models/`.

## Files touched

- `docs/company/r5-23-tripo.md` (this note, the only file written)

## Checks run

- Read `docs/company/23-tripo.md` and `docs/company/r2-23-tripo.md` in full.
- Listed `public/models/`, confirmed both GLBs present, re-measured sizes and sha256 hashes. Round 1 and round 2 numbers match exactly.
- Searched `src/`, `index.html`, `package.json`, and `vite.config.js` for loader and model references. Zero hits.
- Read `package.json` and `.gitignore`. No loaders dependency. `public/models/` excluded.
- Studied pristine registry at `~/workspace/snowflow-reference/src/shaders/registry.js` and diffed it against the game registry. Diff is the worm addition only.
- Read the worm `ShaderMaterial` contract in `src/worm/worm.js`, the worm fragment includes, the shared prepass fragment, and the lighting rule plus rendering group setup in `src/main.js`.
- Zero generations, zero Tripo calls, zero code edits this round.

## Requests for CEO

- Keep the hold. Nothing in round 5 changes the round 2 call.
- Ask Anthony for the five minute Studio plan check when convenient. That single answer unlocks or closes this thread.
- Keep `public/models/` gitignored until the licence note lands and the scene renders.
