# Dept G7 Vercel deploy verification checklist

Scope: read only checks plus this note. No deploy was run for this checklist.
Date prepared: 2026-12-20 HKT.
Production URL: https://dunesandworm.vercel.app
Dashboard: https://vercel.com/anthonypops-projects/dunesandworm

## Grounded config, checked locally 2026-12-20

- `vercel.json` sets `buildCommand` to `npm run build`, `outputDirectory` to `dist`, and `framework` to `vite`.
- `package.json` sets `build` to `vite build`. Dependencies are `@babylonjs/core` and `@babylonjs/materials` at `^9.18.0`, with `vite` at `^8.1.5` as a dev dependency.
- `package-lock.json` is present, so Vercel should install from the lockfile. Confirm the build log shows a clean install with no lockfile rewrite warning.
- `vite.config.js` builds with target `esnext` and `sourcemap: true`. Local `dist/` is about 12 MB. The main chunk `dist/assets/index-18CAmftT.js` is about 1.8 MB, and its map file is about 6.0 MB.
- `package.json` has no `engines` field. The lockfile records Vite needing Node `^20.19.0 || >=22.12.0`, so the Vercel project Node version must be checked by hand.
- No environment variable use was found in `src/`, `index.html`, `vite.config.js`, `vercel.json`, or `package.json` (searched for `import.meta.env`, `process.env`, and `VITE_`). The deploy should need zero env vars. If the dashboard holds any, ask why before signoff.
- No rewrites exist in `vercel.json`, and none are needed. This is a single page game with no client routes, and `index.html` sits at the repo root.
- Built asset paths are absolute, for example `/assets/index-18CAmftT.js`. The game must be served from the domain root. A preview served under a subpath would break asset loading.
- `public/models/` is listed in `.gitignore`, along with `dist/`, `node_modules/`, and `screenshots/`. Local `dist/models/` holds `rider.glb` (677 KB) and `worm.glb` (468 KB) only because Vite copies `public/` during a local build. A git based Vercel deploy will not contain those files.
- No code in `src/` loads a `.glb` file today, so the missing models are expected and harmless for the current build. The moment loader code lands, this becomes a release blocker until the models are committed or hosted elsewhere.
- `index.html` title is `SANDWORM`, the favicon is an inline data URI, and the entry script is `/src/main.js`. WebGPU is required, with a plain fallback screen when it is missing.

## Open discrepancy to resolve before signoff

- `docs/company/r5x-f04-deploy.md` recorded the live title as "SANDWORM step 1 snowflow copy" with a 6,839 byte page at 2026-12-20 18:45 HKT.
- A page fetch crawled 2026-12-20 10:22 UTC showed the title `SANDWORM` with the boot screen, quality picker, and controls card.
- Local `index.html` and `dist/index.html` both carry the title `SANDWORM`, and local `dist/index.html` is about 31 KB.
- Treat the live build identity as unproven until a fresh check ties the production page to the intended commit and asset hash. A bare HTTP 200 proves reachability only. It proves nothing about which build is live.

## Before deploy

- [ ] Confirm the commit to ship, and record its full SHA.
- [ ] Confirm the Vercel project is linked to the intended repo, with production branch `main`.
- [ ] Confirm dashboard build settings match `vercel.json`: build command `npm run build`, output directory `dist`, framework Vite, root directory at the repo root.
- [ ] Confirm the dashboard Node version satisfies `^20.19.0 || >=22.12.0`.
- [ ] Confirm no env vars are required, and none are set without a reason.
- [ ] Run `npm run build` locally from a clean checkout, with `public/models/` absent, and confirm it still passes. This mimics what Vercel sees.
- [ ] Decide on sourcemaps. With `sourcemap: true`, map files ship publicly and add most of the 12 MB output. Keep them only if that is a deliberate choice.
- [ ] Check the build output for chunk size warnings, and record the main chunk filename and size for the post deploy comparison.
- [ ] Confirm nothing in the diff starts loading `/models/*.glb`, `/screenshots/*`, or any other gitignored path.
- [ ] Note the current production deployment ID, so rollback has a named target.

## During deploy

- [ ] Watch the dashboard until the deployment for the intended commit reaches Ready.
- [ ] Read the build log end to end. Flag install warnings, Node version warnings, and any skipped or cached build step that looks wrong.
- [ ] Confirm the deployment is assigned to the production domain, and record the deployment URL and ID.
- [ ] Confirm preview deployments stay behind deployment protection if that setting is expected for this project.

## After deploy, identity checks

- [ ] Fetch https://dunesandworm.vercel.app fresh, bypassing cache, and confirm HTTP 200 over HTTPS.
- [ ] Confirm the page title is exactly `SANDWORM`.
- [ ] Confirm the HTML references the same hashed main chunk recorded before deploy, for example `/assets/index-18CAmftT.js` for the current local build. A different hash means a different build is live.
- [ ] Confirm response headers show the page served by Vercel, with HTML set to revalidate and hashed assets cached long term.
- [ ] Confirm the meta description and inline favicon render, with no 404 for a favicon file.
- [ ] Request a made up path and confirm the response is a clean 404, since no SPA rewrite is configured.
- [ ] Request `/models/worm.glb` and expect 404 for the current build. Record it as expected, tied to the gitignore note above.

## After deploy, play checks

Use Chrome or Edge on desktop, hardware acceleration on, since WebGPU is required.

- [ ] Boot screen shows the SANDWORM wordmark, tagline, loading bar, quality picker, and controls card.
- [ ] Loading completes and the click to ride hint appears, with no stuck phase text.
- [ ] Click locks the mouse and riding starts. Esc releases the mouse.
- [ ] W boosts, S brakes, A and D steer, mouse looks, wheel zooms, Shift sprints, Space breaches.
- [ ] Abilities 1 to 5 fire, F1 opens settings, M mutes, R restarts the run.
- [ ] A spice bloom can be collected, the compass points to the next bloom, and the timer and count update.
- [ ] Quality presets Low, Medium, and High each load after a reload, and the pick persists through the `sandworm-quality` local storage key.
- [ ] Console shows no errors, and the network panel shows no failed asset requests.
- [ ] Take two screenshots as evidence: title screen, and ride point of view. Compare against the local gate screenshots.
- [ ] Open the page in a browser without WebGPU and confirm the fallback screen names the problem and gives plain next steps, with a working Low quality reload button.
- [ ] On a touch device, confirm on screen buttons appear for steer, boost, brake, and breach, or confirm the fallback screen explains the limit cleanly.

## Performance and safety checks

- [ ] Check transferred size for the HTML, main chunk, and lazy chunks in the network panel. Confirm compression is active.
- [ ] Confirm the page reaches the click to ride hint on a mid range machine at Medium quality without a long stall.
- [ ] Confirm HTTPS is enforced and the certificate is valid for the production domain.
- [ ] Note that `vercel.json` sets no security headers. Vercel supplies HSTS. Adding a content security policy is optional, and any such change needs a full play test, since shader and worker loading can break under a strict policy.
- [ ] Confirm no secrets, tokens, or private files appear in the deployment output or build log.

## Rollback

- [ ] If identity or play checks fail, promote the previous production deployment from the dashboard instead of pushing a hurried fix.
- [ ] After rollback, repeat the title, asset hash, and click to ride checks on the production URL.
- [ ] Record what failed, the bad deployment ID, and the restored deployment ID in the release note.

## Signoff record

Fill this in at deploy time. Leave no field blank.

- Date and time checked (HKT):
- Commit SHA shipped:
- Deployment ID and URL:
- Production URL status and title:
- Main chunk filename served:
- Browser and machine used for play checks:
- Screenshots taken:
- Known expected gaps, for example `/models/*.glb` 404:
- Verdict: ship, hold, or rolled back, with one line of reason:
