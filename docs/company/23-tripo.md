# 23 Tripo 3D Models

## Update Dec 20, 2026: two models generated with Anthony permission

Anthony gave explicit permission to spend Tripo credits. Two text-to-model generations ran, one at a time, each with a stable idempotency key, zero retries. Both succeeded on the first submission. Both GLBs downloaded into `public/models/`. Game code stays untouched. The CEO integrates only if clean, and v1 ships procedural regardless.

### Model 1: hero sandworm

- File: `public/models/worm.glb`, 479,228 bytes (0.46 MiB), sha256 `ba4300378e1dba505000be860971a7858830f0fac9dff3e88d7607e9d52926d1`
- Generation task: `01a292de-0562-75cb-a206-b4012f90ff81`, status success, created 2026-12-20T09:52:33Z, finished 2026-12-20T09:53:24Z
- Model ID: `01a292de-cc79-748a-a818-c7b9e7216347`
- Export task: `01a292df-2a34-7c53-88a0-9742104ae530`, export ID `01a292df-3dc5-7881-9aca-73d3ceaac63b`, format glb, status success
- Idempotency keys: `sandworm-hero-worm-2026-12-20-v1` and `sandworm-hero-worm-export-2026-12-20-v1`
- Prompt: "Giant desert sandworm game character, one huge segmented ringed worm body arcing up out of the sand in a tall curve, massive circular open mouth at the head with concentric rings of sharp teeth inside, armoured ridged hide in warm tan and rust brown tones, tapered tail buried in a small sand mound at the base, stylised low poly game asset, clean silhouette, single creature only, centred, no rider, no text, no logos"
- Preview check: segmented ringed body in a tall C arc, circular mouth with visible teeth, warm tan and rust palette, tapered tail. The sand mound from the prompt is missing, and the tail tip floats, so placement needs the tail buried under terrain. Strong title or menu hero candidate.

### Model 2: desert rider

- File: `public/models/rider.glb`, 692,608 bytes (0.66 MiB), sha256 `3d3f4717a1863a815e711be8e719a142e1a7b2ba44559eef089688e61acdea1d`
- Generation task: `01a292df-ce56-715b-b18b-2fe93a6e74d8`, status success, created 2026-12-20T09:54:30Z, finished 2026-12-20T09:55:20Z
- Model ID: `01a292e0-920b-75b5-98a6-47303a830ebf`
- Export task: `01a292e0-d39b-73cf-a373-dd2a6589f4ed`, export ID `01a292e0-eb4f-7631-8211-6e464e8ca44e`, format glb, status success
- Idempotency keys: `sandworm-desert-rider-2026-12-20-v1` and `sandworm-desert-rider-export-2026-12-20-v1`
- Prompt: "Desert rider game character standing in a heroic surfing stance, wearing a dark charcoal full-body stillsuit-style desert survival suit with ribbed tubing details, hood up, face partly covered by a wrap, long flowing sand-coloured scarf and cloak streaming behind, boots, gloves, utility belt, spice orange accent straps, stylised low poly game asset, full body visible, single character only, centred, plain background, no text, no logos"
- Preview check: dark hooded suit, face wrap, sand scarf and cloak, orange belt accents, boots and gloves all read clearly. Pose came out standing with arms down, closer to a statue than a surfing stance. Good title screen figure or distant standing figure. The rideable rider stays procedural for cloth flow and stance control.

### Generation settings and credit note

- Tool: `tripo_text_to_model`, already allowlisted in the connector helper. Settings for both: `family` `smart_mesh`, `model_version` `Nexus-v2.0-20260801`, `texture` true, `texture_quality` `standard`, `face_limit` 10000.
- Submit and poll responses showed no credit charge, matching the connector doc warning. Credits spent: not shown by the tools. Two generations plus two exports ran, zero retries.
- Prompts stayed original, with zero brand names and zero franchise terms.

### GLB structure, measured from the files

Both files share the same clean shape:

- glTF 2.0 binary, generator Tripo, valid `glTF` magic.
- 1 mesh, 1 node, 1 material, 1 image, 1 texture. Zero animations, zero skins. Static statues, so all motion stays procedural.
- Worm: about 22,567 triangles, 18,717 vertices. Rider: about 22,268 triangles, 23,156 vertices. Triangle counts run past the 10000 face limit, so `face_limit` likely counts quad faces before triangulation. Budget roughly 22k triangles each at integration time.
- Local bounds normalised: height exactly 1.0, base at y 0, centred on x and z. Worm bounds x -0.166 to 0.166, z -0.494 to 0.494. Rider bounds x -0.265 to 0.265, z -0.306 to 0.306. Scaling is a single uniform multiply, and ground placement needs zero origin fix.
- Required extensions on both: `KHR_mesh_quantization` and `EXT_meshopt_compression`. The Babylon glTF loader must handle meshopt decoding, or the CEO re-exports without compression. Verify this first during integration, since a missing decoder fails the whole load.
- Combined download: 1,171,836 bytes, about 1.12 MiB for both. Each file sits far under the 5 MB guide and under the 3 MB acceptance gate from the evaluation below.

### Integration notes for the CEO

1. Add `@babylonjs/loaders` `^9.18.0` to match core, import the glTF loader, load from `/models/worm.glb` and `/models/rider.glb` with `SceneLoader.LoadAssetContainerAsync` or `ImportMeshAsync`. Vite copies `public/` into `dist/` verbatim.
2. Confirm meshopt support in the installed Babylon version before wiring anything else. Fallback paths: register a meshopt decoder, or re-export from Tripo with different settings, or decompress the GLBs offline and commit the larger files.
3. Set `renderingGroupId = 1` on loaded meshes and register depth prepass casters, per the evaluation below.
4. Material story stays the main cost: the scene has zero stock lights and black ambient, so PBR materials need a custom WGSL shader sampling the base colour texture, or stock lights added for these meshes alone.
5. Best first use: title or menu hero pair, worm arcing behind the rider, lazy loaded after boot so shipping stays unblocked. Second use: a distant breaching worm silhouette, tail buried, slow rotation for life.
6. Licence check still stands: confirm Anthony plan tier wording in Tripo Studio before these files ship in the public repo, and add a README credit line for Tripo generated assets.
7. Repo policy call still stands: `.gitignore` declares source only, and these two GLBs total about 1.12 MiB of binaries.

The original evaluation follows, unchanged, since its integration pricing and risk notes still hold.


## Final call

Ship v1 with zero Tripo generations. Keep the rideable worm and the rider procedural. Keep props procedural for v1 as well. Revisit one Tripo prop only after v1 is live and Anthony asks for it by name.

Reason in one line: a static GLB buys surface detail for one prop, and it costs a new loader dependency, a multi-megabyte asset, custom shader work to match the scene lighting, and a licence check. The procedural route already covers the worm, the rider, the scarf, and the props with zero download weight.

## What I checked

### Account access, read only

Ran the harmless read from the connector doc on Dec 20, 2026:

```text
echo '{"page_size":2}' > /tmp/tripo-list.json
python3 ~/workspace/custom-connectors/custom.tripo/bin/client.py call-tool --name tripo_list_model_assets --arguments-file /tmp/tripo-list.json
```

Result: success, exit code 0. Account access works. The first page returned 2 models, both `image_to_model`, both `model_version` `Nexus-v2.0-20260801`, both `risk_level` `normal`, created 2026-12-20T09:44:12Z and 2026-12-20T09:46:19Z. Model IDs: `01a292d6-6094-776d-93cc-a447ede246c5` and `01a292d8-4e5e-70e1-b9bd-e7251138e360`. A `next_page_token` came back, so the account holds more than 2 models. Preview links in the response are signed and short-lived, so they stay out of this report.

No generation was submitted. No credits were spent in this pass, per the CEO decision in the task brief.

### Codebase fit for GLB loading

Read `package.json` (read only) and searched `src/` for loader usage.

- Dependencies today: `@babylonjs/core` `^9.18.0` and `@babylonjs/materials` `^9.18.0`. Vite `^8.1.5` for build.
- `@babylonjs/loaders` is absent from `package.json` and absent from `node_modules/@babylonjs/` (only `core` and `materials` are installed).
- Zero loader code exists in `src/`: no `SceneLoader`, no `ImportMesh`, no glTF references anywhere. Every mesh in the game is procedural geometry built in code.
- There is no `public/` directory yet. A GLB would create `public/models/`, and Vite copies `public/` files verbatim into `dist/`.
- `.gitignore` blocks image and video binaries with the comment "the repo is source only". A `.glb` file slips past those patterns today, so committing one needs an explicit CEO call on repo policy.

Loading a GLB therefore requires all of this new work:

1. Add `@babylonjs/loaders` at a version matching core, `^9.18.0`, so the glTF plugin registers with the same Babylon release.
2. Import the glTF loader module for its side effect, then load with `SceneLoader.LoadAssetContainerAsync` or `ImportMeshAsync` from `@babylonjs/core`.
3. Place the file under `public/models/` and fetch it by URL at runtime. Vite leaves it out of the JS bundle, so it can lazy load after boot and stay cacheable on Vercel.
4. Set `renderingGroupId = 1` on every loaded mesh, matching the opaque scene group in `src/main.js`.
5. Handle scale, origin, and facing by hand. Tripo exports arrive in their own units and orientation, so the loader code needs a normalisation step measured from the bounding box.
6. Register every loaded mesh with the depth prepass in `src/render/depthPass.js`. `registerCaster(mesh, material)` takes a custom material that declares `viewProjection`. Skipping registration leaves the prop missing from the depth texture, and the post chain reads that texture for screen-space effects, so silhouettes would halo.
7. Decide the material story, covered next. This is the expensive part.

### Material and lighting mismatch

`src/main.js` states the rule plainly: "No stock lights: every material here computes its own lighting." Ambient colour is black. Terrain, character, cloth, wake, spray, and spells all run custom WGSL `ShaderMaterial` programs that read the sky solve, the shadow cascades, the aerial perspective, and the four-slot spell light pool.

A Tripo GLB ships with PBR materials. Dropped in as-is, it gets:

- No sun, because the scene has no stock directional light.
- No sky ambient, because ambient colour is black and there is no environment texture.
- No custom shadow cascade sampling, no dust haze, no spell light response.
- A look that clashes with the warm sand grade and the post chain tonemap.

Fixing that means writing a new WGSL shader that samples the GLB base colour texture and plugs into the same sky, shadow, and haze uniforms as the terrain. That is real shader work, roughly the size of the worm shader task, for one prop. The cheap alternative, adding stock lights for the GLB alone, still leaves haze and spell lights missing and risks lighting other PBR surfaces later by accident.

### Bundle and download estimate

Estimates only. Nothing was installed, so treat these as planning numbers for the CEO to verify with a real build.

- `@babylonjs/loaders` glTF slice, tree-shaken through a direct glTF import: roughly 150 to 350 kB minified JS, roughly 50 to 110 kB gzipped. It lands in the main bundle unless the CEO splits it behind a dynamic `import()`.
- One GLB at `face_limit` 10000 with standard textures: roughly 2 to 8 MB as exported. Texture size drives most of that weight. A disciplined export with capped texture resolution can land near 1 to 3 MB.
- Runtime cost: one extra draw call per GLB mesh part, plus texture memory. Tripo exports can split one object into several meshes, so part count needs checking on arrival.
- Boot cost can stay zero if loading waits until after the title screen. First sight of the prop then waits on a multi-megabyte fetch, so spawn it far from the start or preload during the title.

For scale: the whole game today is procedural code and shaders with zero model downloads. One prop would become the largest single download in the game by a wide margin.

### Credits risk

From the connector doc, verified Dec 20, 2026:

- Generation spends the same Tripo Studio credits as the web app.
- The tools do not verify balance and give no spending cap guarantee.
- Submit responses may hide the charge, so cost per generation stays unknown until after the fact.
- A retry through MCP is a new full-price job. Free web retries do not apply through MCP.
- Plan concurrency slots are limited, so parallel batches can stall or fail.
- MCP results stay out of the Studio web asset library. Retrieval runs through this connector only, with short-lived download links.

Practical reading: one generation is a small, bounded spend with an unknown exact price. The risk grows through retries and second attempts, so any future run needs a hard cap of one submission, a stable idempotency key, and a poll before any resubmit.

### Licence risk

From the connector doc: free-plan licence wording conflicts across Tripo pages. Treat free-plan models as prototype-only until checked, and ship from a paid plan if the game earns.

Extra caution for this game:

- The game is a fan-made, non-commercial piece with a Snow Flow MIT credit and no copied Dune logos or assets. A Tripo asset adds a second rights layer on top of that.
- Prompts must stay original, with no brand names, no logos, and no franchise terms. The prompt below follows that rule.
- Before any GLB ships in the public repo, someone needs to read the current Tripo terms for Anthony's actual plan tier and save a dated note of the wording. The account plan tier is unknown from the read call I ran, and I did not probe further.

## Where a GLB could still win later

Ranked by value for money:

1. One hero prop, reused everywhere. A weathered marker monolith with carved rings, cloned and half-buried at varied scales and rotations. Close-up detail beats procedural low-poly here, and one asset serves the whole map.
2. Title hero. Weak fit. The title screen is DOM in `index.html`, the worm identity comes from the procedural model in motion, and a static GLB worm head would mismatch the worm the player rides.
3. Rider or worm replacement. Rejected. Undulation, breaching, spine following, and cloth flow all need procedural control every frame.

## Exact next steps, only if Anthony asks

1. Anthony confirms the Tripo plan tier in Studio and the licence wording for shipped game assets. Save a dated note in this file.
2. CEO approves exactly one generation, with the prompt below and a hard stop after one submission.
3. Submit once through the connector: `tripo_text_to_model` with a stable `idempotency_key` such as `sandworm-marker-2026-12-20-v1`, `family` `smart_mesh`, `model_version` `Nexus-v2.0-20260801`, `texture` true, `texture_quality` `standard`, `face_limit` 10000. These values mirror the verified Smart Mesh settings in the connector doc.
4. Poll `tripo_get_model_task` until a terminal status. On any unknown outcome, recover through `tripo_get_model_task_by_idempotency_key` before touching submit again.
5. Export with `tripo_export_model`, `format` GLB, `source_model_id` from the finished task, fresh stable `idempotency_key`. Poll, then fetch the download through `tripo_get_model_export` and save the file to `public/models/marker.glb` promptly, since the link expires.
6. Record task ID, model ID, file size, face count, mesh part count, and any credit charge the responses actually show.
7. CEO or package owner adds `@babylonjs/loaders` `^9.18.0`. Loader code lives in a new module the CEO assigns, wired in by the CEO through `src/main.js`.
8. Write the custom WGSL material for the prop, register depth prepass casters, set rendering group 1, normalise scale from the bounding box, lazy load after boot.
9. Acceptance gates, all required: GLB at or under 3 MB, at or under 10000 faces, build size delta measured and reported, side-by-side screenshot against the procedural prop at riding distance, licence note saved, README credit line added. Any gate fails, the GLB comes out and the procedural prop stays.

## Prompt text, ready for a future generation

```text
Single ancient desert marker monolith, one tall weathered sandstone slab standing upright, tapered top, deep carved concentric rings and worn grooves on the front face, chipped edges, sand-caked base, warm tan and rust stone colours, stylised game prop, clean silhouette, centred on origin, front facing camera, plain background, no ground plane, no characters, no text, no symbols, no logos
```

## Files touched

- `docs/company/23-tripo.md` (this report)
- `public/models/worm.glb` and `public/models/rider.glb` (generated in the Dec 20 update above)

## Checks run

- Read `COMPANY.md` and the Tripo connector doc in full.
- Ran one read-only Tripo call, `tripo_list_model_assets` with `page_size` 2. Success, 2 models returned, more pages available.
- Read `package.json`. Searched `src/`, `index.html`, and `vite.config.js` for loader and glTF references. None found.
- Listed `node_modules/@babylonjs/`: `core` and `materials` only.
- Read the scene setup in `src/main.js` and the caster API in `src/render/depthPass.js` to price the integration honestly.
- No generation submitted, no credits spent, no dependencies added, no other files edited.

## Risks

- Licence wording for the current plan tier stays unverified until Anthony checks Studio.
- Credit price per generation stays unknown until a submit response shows it, and it may stay hidden even then.
- Bundle numbers in this report are estimates. A real install plus build is the only proof.
- A future GLB could arrive with many mesh parts, oversized textures, or a broken origin. The acceptance gates above catch each case before shipping.

## Requests for CEO

- Confirm the v1 call: zero Tripo generations, procedural everything.
- Decide the repo policy question for binary assets before any GLB lands, since `.gitignore` currently declares the repo source only.
- If Anthony later approves one generation, assign the loader module owner and the shader owner in the same brief, since the material work is the real cost.
