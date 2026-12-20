# Employee 27, Build and Deploy QA, Round 4

Scope read line by line: COMPANY.md, package.json, vite.config.js, index.html, plus README.md head, LICENSE head, .gitignore, and the existing dist/index.html head. No code edits in this report. No build was run for this report. COMPANY.md records that the step 1 build passes locally and commit 25e6800fe9677f2f644f52c3c81adebe1ada058c was pushed to Anthonypop/DuneSandworm main. That record still needs the deployed check and the parent Chrome screenshot gate below before anyone calls step 1 green.

Core rule from COMPANY.md: build success and HUD alone never count as playable. Every gate needs three proofs together: the right commit deployed, a changed string visible in the deployed page, and a parent screenshot in Anthony Chrome showing the scene rendering with the character moving.

## 1. package.json, line by line

- Line 2, name "dunesandworm": the step 1 package name change. It has no runtime effect and Vercel ignores it. Useful as a repo identity check only.
- Line 3, version "1.0.0": untouched original value. Do not use it as a deploy marker, since no step bumps it.
- Line 4, description "Real-time procedural snow rendering tech demo (Babylon.js / WebGPU)": still the original snow wording. A later cleanup candidate. It never reaches the built page, so it cannot prove a deploy.
- Line 5, type "module": required, since vite.config.js and src/main.js use ES module syntax.
- Lines 6 to 10, scripts: dev runs vite, build runs vite build, preview runs vite preview. These three are the whole build surface. Vercel framework detection for Vite uses the build script and serves dist by default, so no vercel.json is required for the current shape.
- Lines 11 to 19, keywords: webgpu, babylonjs, wgsl, snow, terrain, procedural, graphics. Original list, snow keyword included. Cosmetic only.
- Line 20, license "MIT": matches the untouched LICENSE file. Keep.
- Lines 21 to 24, dependencies: @babylonjs/core and @babylonjs/materials, both caret range ^9.18.0. Runtime code, so both ship in the bundle.
- Lines 25 to 27, devDependencies: vite ^8.1.5. Build tool only, absent from the output.
- Missing fields worth noting: no engines field and no .nvmrc in the tree, so the Node version on Vercel is whatever the project default is. Vite 8 needs a modern Node. If a Vercel build ever fails at install or at vite startup, pin Node first, before touching game code. No private field either, which is harmless here since nothing publishes this package.

Risk: caret ranges plus package-lock.json. Vercel installs from the lockfile when it is present and in sync. If package.json changes without a matching lockfile update in the same push, Vercel can resolve newer Babylon or Vite versions than the local build used, and local green stops matching deployed behaviour. Rule: package.json and package-lock.json always travel in the same commit, and a dependency change gets its own step and its own screenshot gate.

## 2. vite.config.js, line by line

- Line 1: imports defineConfig from vite. No plugins anywhere in the file, so the build is plain Vite plus Rolldown under the hood.
- Lines 4 to 7, server: port 5173 with strictPort true. Local dev only. strictPort means a busy 5173 fails loudly instead of silently serving on 5174, which protects screenshot QA from shooting a stale server. Vercel never reads this block.
- Lines 8 to 11, build: target "esnext" and sourcemap true. esnext keeps modern syntax as written, which fits a WebGPU demo that already demands Chrome 113 or newer. Sourcemap true emits a .map file beside every chunk in dist/assets, confirmed in the current dist listing. Cost: larger upload and full readable source on the public deploy. Benefit: readable stack traces in Anthony Chrome console during gates. Keep during rounds, revisit before any public launch.
- Line 12, comment: .wgsl files arrive through ?raw imports, so shader text is inlined into the JS bundle as strings. Consequence for QA: a shader-only change still changes the hashed JS bundle name, so the bundle hash check below catches palette and shader steps too.
- Line 13, assetsInclude for .hdr and .env files: original setting. The demo generates everything on the GPU and ships no HDR files, so this line is inert today. Leave it, since removing it is a diff with zero gain.
- Absent settings that matter: no base, so Vite defaults to root path "/". Built index.html therefore references assets with absolute paths such as /assets/index-HASH.js, and index.html loads /src/main.js the same way in dev. That works at a Vercel domain root. It breaks under a subpath host such as a GitHub Pages project path, where every asset would 404 and the page would sit on the boot screen. Decision: Vercel root domain is the deploy target, and any subpath mirror needs a base change as its own reviewed diff.
- No manual chunk splitting: Babylon lands in large hashed chunks, visible in dist/assets as many small loader chunks plus the main index chunk. A chunk size warning in build output is expected and is not a failure. A missing chunk at runtime is a failure, and only the screenshot gate catches it.

## 3. index.html, section by section

- Doctype, html lang en, charset utf-8, viewport with viewport-fit cover: standard shell, untouched.
- Title, line 5: "SANDWORM step 1 snowflow copy". This is the step 1 changed-string marker. It is the only SANDWORM string in the page, and it survives into dist/index.html unchanged, confirmed in the current dist copy. The browser tab in the gate screenshot should show this exact title.
- Style block, root variables: ink, ink-2, frost, frost-dim, accent, all cool blue snow palette values. Step 2 and step 3a own these. Until then their presence proves the copy is still 1:1.
- Canvas #view: fixed, full screen, touch-action none, tabindex 0 for keyboard focus. This is the render surface. A black screenshot with HUD visible means this canvas never got a frame, which is the round 1 to 3 failure shape.
- Boot overlay #boot: wordmark "SNOWFLOW", tagline "a study in snow", progress bar #boot-bar, phase text #boot-phase starting at "initialising". All original snow wording, owned by step 3a. QA use: if a gate screenshot still shows the boot overlay, loading stalled, whatever the build log said. The .gone class fades it out once loading completes.
- Hard failure #nogpu: hidden by default, shown when WebGPU is missing, text names SNOWFLOW and asks for Chrome 113+. QA use: this screen in a gate screenshot means the browser or GPU path failed, and the step is not green even if the deploy is correct.
- Hint #hint: "click to look, wasd to move, f1 for settings", hidden until the show class lands. Its presence in a screenshot proves boot finished. It proves nothing about rendering, per the COMPANY.md lesson.
- Final script tag: module script loading /src/main.js. Single entry point. Everything the page runs flows from this one import graph, which is why leftover repo files listed in section 6 never load.

## 4. Build and Vercel verification method, every step

Run this sequence for step 1, step 2, each step 3 sub-step, and step 4. One system per commit, one push per step, one gate per push.

1. Pre-push local build. From the tree root: npm install once, then npm run build. Pass condition: exit code 0 and a fresh dist/index.html plus dist/assets with hashed chunk names. Record the main index chunk hash, for example index-BAsGULYo.js in the current dist. Then npm run preview and open the local preview page once, checking the tab title marker and that the boot overlay clears. Local preview catches asset path errors that the dev server hides.
2. Changed-string check, local. Search dist/index.html for the step marker string from section 5. It must appear exactly once in the title. For steps whose change lives in JS or WGSL, also confirm the main chunk hash differs from the previous green step hash. Same hash means the change never entered the bundle.
3. Push and deploy identity. Push the single step commit to Anthonypop/DuneSandworm main. In the Vercel dashboard, open the new deployment and confirm three fields: source commit SHA equals the step commit, build command is the Vite default running npm run build, output directory is dist. There is no vercel.json in this tree, so any dashboard override of build command, output directory, root directory, or Node version is a silent divergence risk. Screenshot or copy those settings into the step report once, then re-check only when a deploy behaves oddly.
4. Changed-string check, deployed. Fetch the production URL HTML and search it for the step marker title and for the main chunk filename recorded in step 2 of this sequence. Both must match the local build. A marker match with an old chunk hash means a cached or partial deploy. A new chunk hash with an old marker means the wrong commit deployed. Either mismatch stops the gate, and the fix is a redeploy of the named commit, never a code tweak on top.
5. Cache discipline. The HTML file is the only unhashed asset, so a hard reload in Anthony Chrome, or a cache-busting query string on the URL, is part of every gate. Hashed chunks can stay cached safely, since a new build gives them new names.
6. Screenshot gate, parent in Anthony Chrome. Open the production URL, wait for the boot overlay to clear, click to capture the pointer, move with WASD, and take the screenshot mid-move. Pass condition per COMPANY.md: scene rendering, character visible and moving, tab title showing the step marker. Step-specific additions are listed in section 5.
7. Console check. With the page open, read the browser console. Pass condition: no red errors, no failed chunk or shader compile messages. Sourcemaps make any stack trace readable, which is the reason they stay on for now.
8. Record and revert point. Write the commit SHA, marker string, main chunk hash, deployment URL, and gate result into the step report. That commit becomes the new revert point only after the screenshot passes. A failed gate reverts to the last green commit and the step gets redone smaller, per COMPANY.md.

Failure triage order, fastest first: marker wrong means wrong commit or cache. Marker right and boot stuck means a runtime load failure, check console. Boot clears and canvas black means render failure, revert first and debug second. Scene renders and character frozen means input or controller, check click focus on the canvas before touching code.

## 5. Changed-string markers per step

One unique, greppable string per step, carried in the page title until step 3a gives the game its real title. Title text is ideal: it sits in index.html, copies verbatim into dist/index.html, shows in the browser tab inside every gate screenshot, and needs no code change beyond the one line each step already touches or can touch as a reviewed one-line diff.

- Step 1, 1:1 copy: title "SANDWORM step 1 snowflow copy" already in place, plus package name "dunesandworm" and the README head note as repo-side markers. Screenshot must show: snow scene, SNOWFLOW boot wordmark gone after load, character moving. Snow wording everywhere is correct at this step and proves the copy is faithful.
- Step 2, palette only: title becomes "SANDWORM step 2 sand palette". Screenshot must show sand-coloured ground and desert sky with the same character, same HUD, same SNOWFLOW boot text. Any layout or text change in the shot means the diff leaked beyond palette.
- Step 3a, title and HUD reskin: title becomes the real game title, proposed "SANDWORM", and boot wordmark and tagline change with it. Marker check then greps for the new wordmark string in deployed HTML and confirms "a study in snow" is gone. Screenshot must show the new boot screen clearing into the same playable scene.
- Step 3b, stillsuit palette and scarf: title marker "SANDWORM step 3b stillsuit" until launch naming settles, or keep the real title and rely on the chunk hash change plus a close character screenshot. Recommendation: keep step markers in the title through all of step 3, since tab text in screenshots has already proven its worth, and drop them in one final naming commit. Screenshot must show the character large enough to judge suit and scarf colours.
- Step 3c, surf wake trench colours: marker "SANDWORM step 3c wake". Screenshot taken mid-surf with the wake visible behind the character, since a standing shot cannot prove this step.
- Step 3d, spells renamed and recoloured: marker "SANDWORM step 3d spells". Screenshot with one spell mid-cast, plus the renamed spell labels visible if the HUD lists them.
- Step 3e, worm body added module: marker "SANDWORM step 3e worm". Screenshot with the worm body in frame. Also confirm the added module entered the bundle through the main chunk hash change, since a module nobody imports builds green and does nothing.
- Step 3f, riding mechanics: marker "SANDWORM step 3f riding". Screenshot mid-ride, character on the worm, wake or trench visible. A standing character beside the worm fails this gate.
- Step 3g, spice objective loop: marker "SANDWORM step 3g spice". Screenshot showing the objective HUD text and a spice pickup or counter change, proving the loop state moved.
- Step 3h, procedural audio: marker "SANDWORM step 3h audio". Screenshot alone cannot prove sound, so the gate adds Anthony confirming audible audio after a click, plus a mute toggle check. Autoplay rules mean silence before the first click is correct behaviour.
- Step 4, max shaders: marker "SANDWORM step 4 shaders". Screenshot at the same spot and sun angle as the step 3h gate shot, so the visual diff is comparable. Frame time from the F1 overlay recorded in the report, since this step trades performance for looks.

Marker hygiene: each step replaces the previous marker rather than stacking strings, and the deployed HTML search confirms the old marker is absent. That absence check is what catches a stale cached page that still shows a plausible title.

## 6. Leftover repo files note

COMPANY.md records the situation: the snapshot push cannot delete files, so old broken-tree extras still sit in the GitHub repo, named there as src/game, src/worm, and docs. They are unreferenced by the 1:1 copy entry point.

Why they do not load: index.html loads only /src/main.js, Vite bundles only modules reachable from that import graph, and Vercel serves only the dist output. Files outside the graph never reach the browser. The current local tree confirms the clean shape: src holds character, core, post, render, shaders, spells, terrain, ui, vfx, and main.js, with no src/game and no src/worm folders present locally. The docs folder locally holds only docs/company for these reports, so repo-side docs leftovers and local company reports share a folder name and need care during cleanup.

Real risks, in order:

1. Cleanup deleting the wrong docs. A future explicit cleanup step must list repo paths first, keep docs/company reports, and remove only the named leftovers. Deleting by folder name alone would take the company reports with it.
2. Search confusion. Grepping the GitHub repo for a system name can hit dead leftover code and mislead an employee into editing or copying from the broken tree. Rule: this local tree is the only source of truth, and the old tree at ~/workspace/DuneSandworm is reference only, per COMPANY.md.
3. Accidental import. If a future diff imports a path that exists only in the leftover repo files, local build fails while the repo looks plausible, or worse, the snapshot push resolves differently than the local tree. The local build in section 4 step 1 is the guard, since it builds from this tree alone.
4. Repo size and review noise. Leftovers inflate clone size and diff views. Cosmetic until cleanup, and cleanup stays a later explicit step with its own gate, since a deletion push that goes wrong could remove live files.

Related local leftovers: dist and node_modules exist in this tree and are covered by .gitignore, along with .vite, logs, .env files, editor folders, and image and video captures. They should never be pushed. COMPANY.md and docs/company are new round 4 files and are expected in the repo. The README still links the original snowflow-lilac.vercel.app demo and keeps the original text below the step 1 note, which is correct credit behaviour under the MIT licence, with LICENSE untouched. One caution: that link points at Noniv deployment, so nobody should mistake it for the SANDWORM production URL during a gate.

Also noted for the parent: this local clone still carries its original upstream remote configuration from the fresh clone of Noniv/snowflow_demo commit 5450397. Pushes to Anthonypop/DuneSandworm happen through the snapshot route COMPANY.md describes. Nobody should push from this tree directly without checking the remote target first, since a careless push would aim at the upstream repo.

## 7. Verdict for step 1

Deploy shape is sound: plain Vite build, dist output, root-path assets matching a Vercel domain root, single entry point, lockfile present, marker title already in place and confirmed in dist/index.html. Open items before step 1 counts as green: deployed HTML marker and chunk hash match against commit 25e6800, Vercel project settings recorded once, and the parent Chrome screenshot showing snow rendering with the character moving. Until that screenshot exists, step 1 is built and pushed, and playable remains unproven.
