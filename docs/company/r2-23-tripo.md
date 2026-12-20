# 23 Tripo Models, Round 2

## Final call: HOLD

Hold both Tripo GLBs out of v2. Keep them local in `public/models/`, keep the procedural worm and rider as the shipped identity, and spend round 2 effort on shaders for the models players actually ride.

Three blockers stand today, and each one alone justifies the hold:

1. Licence tier stays unresolved. The connector gives zero account, plan, credit, or licence data, so nobody can prove these files may ship in a public repo.
2. Binary delivery stays blocked. The GitHub snapshot push carries UTF-8 text only, and `.gitignore` already excludes `public/models/`. The GLBs cannot ride the current release route as files.
3. Scene integration still needs real work: a new loader dependency, a custom WGSL material, depth prepass and shadow caster registration, plus title staging and camera framing. Meshopt decoding looks solved by Babylon itself, covered below. The rest is a day or two of careful work for a static title statue.

The models themselves are good. Round 1 preview checks passed, sizes are small, and structure is clean. The hold is about rights, delivery, and integration cost. Quality is not the problem.

## Licence tier: what the reads actually proved

Checked Dec 20, 2026, read calls only, zero generations, zero credit spend:

- Read the Tripo connector doc in full. Its licence line says free-plan wording conflicts across Tripo pages, free-plan models count as prototype-only until checked, and a paid plan is the safe ship route if the game earns.
- Ran `list-tools`. The server exposes 40 tools. Zero tools read account, plan, subscription, credit balance, quota, tier, or licence state. Every tool creates, reads, lists, or edits assets and tasks.
- Ran `tripo_list_model_assets` with `page_size` 2. Success, exit code 0. The first page returned our two round 1 models, rider first, worm second, both `text_to_model`, both `Nexus-v2.0-20260801`, both `risk_level` `normal`, with a `next_page_token` for more pages. Fields per model: `create_time`, `image_expires_at`, `image_url`, `model_id`, `model_version`, `risk_level`, `source_task_id`, `source_task_type`. Zero plan fields, zero licence fields, zero credit fields.
- Ran `tripo_get_model_asset` for the worm model `01a292de-cc79-748a-a818-c7b9e7216347`. Success. Same summary fields plus `part_names` empty and `parts_known` false. Again zero tier data.

Conclusion: the licence question cannot resolve through this connector. The API surface simply has no window into billing or plan state. One human check in Tripo Studio closes it: Anthony opens his account or billing page, reads the plan name, and saves a dated screenshot or note of the licence wording for generated models in shipped games. Until that note exists, treat both GLBs as prototype-only, exactly as the connector doc instructs. Shipping them into a public GitHub repo plus a public Vercel site is distribution, and distribution is where licence wording bites.

Extra weight on this point: the game already carries a fan-made, non-commercial note plus the Snow Flow MIT credit. A Tripo asset adds a second rights layer with unknown terms. Guessing here risks a takedown or a forced asset swap after players have seen the title screen.

## The two files, re-measured

Re-read both GLB headers Dec 20, 2026. Round 1 numbers hold exactly:

- `public/models/worm.glb`: 479,228 bytes, sha256 `ba4300378e1dba505000be860971a7858830f0fac9dff3e88d7607e9d52926d1`
- `public/models/rider.glb`: 692,608 bytes, sha256 `3d3f4717a1863a815e711be8e719a142e1a7b2ba44559eef089688e61acdea1d`
- Combined: 1,171,836 bytes, about 1.12 MiB.
- Each file: glTF 2.0 binary, 1 mesh, 1 node, 1 material, 1 JPEG base colour texture, zero animations, zero skins. About 22k triangles each. Height normalised to 1.0, base at y 0, centred on x and z.
- Each material: PBR metallic-roughness, metallic factor 0, roughness 0.9, double-sided.
- Required extensions on both: `KHR_mesh_quantization` and `EXT_meshopt_compression`.

## Integration cost, priced honestly

### Meshopt decoding: likely free, one check left

Babylon glTF loader supports both required extensions. Meshoptimizer documentation states Babylon supports `EXT_meshopt_compression` in version 5.0 and later with no extra setup, and `KHR_mesh_quantization` from 4.1. Babylon typedoc for `GLTFFileLoader` lists extension options for both. This project runs `@babylonjs/core` `^9.18.0`, far past those versions, so decoding should work once the loaders package lands.

One caveat stays open: some Babylon setups fetch the meshopt decoder from a Babylon CDN at runtime. A follow-up search for the decoder URL in version 9 failed with a local search worker error, so this point stays unverified here. Integration must check the network tab on first load. A CDN decoder fetch adds a third-party runtime dependency, an offline failure mode, and a possible content security surprise. Self-hosting the decoder file or confirming a bundled decoder closes the question. Budget 30 minutes for the check and any pinning.

### Loader dependency and loading code: small

- `@babylonjs/loaders` is absent from `package.json` and from `node_modules/@babylonjs/`, which holds `core` and `materials` only. Zero loader code exists in `src/` today.
- Add `@babylonjs/loaders` `^9.18.0`, import the glTF loader behind a dynamic `import()` so title-first paint stays light, load with `SceneLoader.ImportMeshAsync` or the asset container API, scale from the known normalised bounds, set `renderingGroupId = 1`.
- Round 1 estimate stands: roughly 150 to 350 kB minified JS for the tree-shaken glTF slice, roughly 50 to 110 kB gzipped. A real build is the only proof.
- Effort: 1 to 2 hours including a load failure fallback that keeps the title screen alive when a fetch fails.

### Custom WGSL material: the real cost

`src/main.js` states the scene rule: no stock lights, every material computes its own lighting, ambient colour black. A stock PBR material from the GLB renders black or near black in this scene, with zero sky ambient, zero cascade shadows, zero dust haze, and zero spell light response.

The fix is a new WGSL shader pair sampling the GLB base colour texture and plugging into the shared libraries: `snowShading` for wrapped diffuse and sky ambient, `snowShadowLookup` for cascade shadows, `snowAtmosphere` for haze. The worm fragment shader runs 377 lines with those same includes, so a hero material lands around 150 to 250 lines of WGSL plus registry lines in `src/shaders/registry.js`, uniform wiring in the loader module, and tuning passes against screenshots. Texture colour space handling needs care, since the JPEG arrives as sRGB and the post chain applies its own grade.

Cheap alternative, stock lights for the hero pair alone, still misses haze and shadows, and it invites future PBR surfaces to light by accident. Skip it.

Effort: 3 to 6 hours, plus screenshot tuning time on Anthony desktop Chrome, since this VM has no WebGPU adapter.

### Depth prepass and shadows: easy to forget, visible when missing

Every opaque mesh registers a depth prepass caster with a custom material declaring `viewProjection`, per `src/render/depthPass.js`. The post chain reads that depth for TAA, light shafts, depth of field, and reflections. A hero mesh missing from the prepass gets halo silhouettes and wrong occlusion. Shadow cascades need the same treatment, with depth vertex variants like the existing `wormDepth` and `wormPrepass` shaders.

Effort: 1 to 2 hours for both meshes, reusing the existing prepass fragment shader.

### Title staging: design work hiding inside a tech task

The title screen is a DOM overlay in `index.html` above the live scene, with click to ride. A 3D hero pair needs a stage: fixed world placement near spawn, camera framing that reads behind the wordmark, scale choice for a worm arc plus a standing rider, tail burial for the floating tail tip, and a decision on what happens at ride start. Options include fading the pair out, leaving it as a distant landmark, or moving it far from the start. Each option changes gameplay sightlines. The rider pose reads as a statue with arms down, so close framing exposes the pose. The hero worm also differs from the procedural worm the player rides, so side-by-side visibility invites mismatch comments.

Effort: 2 to 4 hours plus Anthony screenshot approval.

### Binary push limits: the hard delivery blocker

Release prep in `docs/company/30-release.md` records the snapshot limits: at most 2000 files, at most 16 MiB of UTF-8 content, manifest at most 1 MiB, zero NUL bytes, UTF-8 decode per file. GLB files are binary and fail that gate by construction. `.gitignore` also lists `public/models/` under a stay-local comment, so the manifest selection excludes them today. Vercel deploys from the GitHub repo, so a file outside the repo never reaches players.

Three delivery routes exist, each with a price:

1. Base64 text in repo. Both GLBs encode to 1,562,448 characters, about 1.49 MiB of text, well inside the 16 MiB snapshot limit. A build step or a small runtime decode turns text back into a Blob URL for the loader. Price: ugly diffs, repo bloat, one decode path to maintain, and the licence question stays fully open because distribution still happens.
2. Anthony pushes the binaries with his own git. Cleanest repo result, standard `public/models/` serving, cacheable on Vercel. Price: manual step outside the agent release flow, plus a `.gitignore` policy change from the CEO.
3. External file hosting with a runtime URL. Price: a new hosting dependency, CORS and uptime risk, and a public asset link outside version control. Weakest option for a game repo.

Effort: 1 to 3 hours for route 1, under an hour of Anthony time for route 2.

### Total

Roughly 8 to 16 focused hours across loader, shader, casters, staging, delivery, and screenshot gates, spread over a day or two with Anthony in the loop for visual approval. Runtime cost after shipping stays tiny: 2 draw calls, about 45k triangles, 1.12 MiB of downloads lazy loaded after boot. The cost sits in build time, rights risk, and delivery plumbing. The payoff is a prettier title screen for a game whose procedural worm already carries the identity in motion.

## Why hold wins for v2

- Round 2 is a max shaders pass. The same hours poured into worm skin, sand, sky, and post shaders improve every second of play. A title statue improves the first ten seconds.
- Licence proof is a five minute human check. Guessing wrong costs a public asset removal later.
- Delivery needs a CEO policy call on binaries in the repo. That call deserves its own decision, clear of shader work.
- The files stay safe locally with hashes recorded. Holding loses nothing. Both models remain ready for a title hero pass the moment rights and delivery clear.

## Exact next steps to flip this to ship

1. Anthony checks Tripo Studio account or billing, records plan name plus licence wording for shipped game assets, dated, in `docs/company/23-tripo.md`. Paid plan wording that permits game distribution clears step 1. Free plan wording with prototype limits keeps the hold.
2. CEO picks a delivery route: Anthony manual git push of `public/models/` with a `.gitignore` exception, or base64 text with a decode step. Record the choice in `COMPANY.md`.
3. CEO assigns one owner for a new hero module plus shader files, with registry lines and `src/main.js` wiring done by the CEO.
4. Owner adds `@babylonjs/loaders` `^9.18.0` behind dynamic import, loads both GLBs lazy after boot, verifies meshopt decode in the network tab, and pins or self-hosts the decoder if Babylon fetches it from a CDN.
5. Owner writes the WGSL hero material on the shared shading, shadow, and atmosphere includes, registers depth prepass and shadow casters, stages the pair behind the title, and defines ride-start behaviour.
6. Gates before ship: build passes with bundle delta reported, title screenshot approved by Anthony on desktop Chrome, load failure leaves title usable, README gains a Tripo credit line, licence note from step 1 sits in the repo.
7. Any gate fails, the pair comes back out and the procedural title stands. Rollback stays cheap while the hero lives in one module behind one flag.

## Files touched

- `docs/company/r2-23-tripo.md` (this report, the only file owned and edited)

## Checks run

- Read `COMPANY.md` round 2 section, `docs/company/23-tripo.md`, and the Tripo connector doc in full.
- Tripo reads only: `list-tools` (40 tools, zero account or plan tools), `tripo_list_model_assets` page size 2 (success, our two models first), `tripo_get_model_asset` for the worm (success, zero tier fields). Zero generations, zero exports, zero credit spend.
- Re-measured both GLB headers, sizes, and sha256 hashes. Round 1 numbers confirmed.
- Read `package.json`, `.gitignore`, `src/main.js` lighting setup, `src/render/depthPass.js` caster API, `src/shaders/registry.js`, and `docs/company/30-release.md` snapshot limits.
- Web check on Babylon meshopt support: meshoptimizer docs and Babylon typedoc confirm loader support for both required extensions. Decoder CDN question stays unverified after a search worker failure, flagged as an integration check above.

## Risks

- Licence wording could still block distribution even on a paid plan if terms restrict game use or require attribution in a specific form. Step 1 wording decides.
- Babylon decoder sourcing in version 9 stays unverified here. A CDN fetch would add a runtime dependency worth removing.
- Bundle size for the loaders package stays an estimate until a real install and build.
- Title staging could fight the round 2 title UI work from employee 17. Coordinate framing before either side locks layout.

## Requests for CEO

- Confirm the hold for v2, or override with a delivery route plus an owner assignment.
- Ask Anthony for the five minute Studio plan check when convenient. That single answer unlocks or closes this whole thread.
- Keep `public/models/` gitignored until the licence note lands.
