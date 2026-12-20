# R2-30 Release: Vercel verification and v2 changed-string method

Employee 30, Release, round 2. CEO does all pushes.
Files owned: vercel.json, docs/company/r2-30-release.md.
Files touched: docs/company/r2-30-release.md only. vercel.json stays unchanged, reasons below.

## Verdict

https://dunesandworm.vercel.app serves the SANDWORM game page. The domain returns the v1 title and boot copy, matching local index.html line for line on every string the text fetch extracts. A 404 page would carry none of these strings.

## Evidence, with timestamps

Method limit honoured: browser search and browser text fetch only. No live browser session, no clicks, no sign-in.

1. Text fetch of https://dunesandworm.vercel.app at 2026-12-20 18:22 HKT (10:22 UTC). Fetch header: page title SANDWORM, page crawled less than a minute ago, crawl stamp 2026-12-20 10:22 UTC. Extracted lines, 27 lines total:
   - Line 0: SANDWORM (page heading)
   - Line 2: Click to ride, W boost, Space breach (hint bar)
   - Line 4: SANDWORM (wordmark)
   - Line 6: Ride the great worm across endless dunes. (tagline)
   - Line 8: Summoning the worm (boot phase)
   - Line 10: Quality
   - Line 12: Your pick is saved for the next load. (quality note)
   - Line 14: Controls
   - Line 16: W boost, S brake, A D steer, Mouse look, Shift sprint, Space breach, 1 to 5 abilities, F1 settings, M mute, R restart
   - Lines 18 to 26: WebGPU fallback copy, headed WebGPU could not start in this browser.
2. Repeat text fetch in the same minute, 2026-12-20 18:22 HKT, returned identical lines with the same crawl stamp, 2026-12-20 10:22 UTC. Serving looks stable across both fetches.
3. Web search for the domain at 2026-12-20 18:22 HKT returned zero results for dunesandworm.vercel.app itself. Top hits were unrelated Dune film pages. Search index absence carries no deployment signal for a site shipped minutes earlier. The direct fetch above is the deployment evidence.
4. Local cross-check at 2026-12-20 18:22 HKT: every fetched string matches ~/workspace/DuneSandworm/index.html exactly. Tagline at line 486, boot phase at line 490, quality note at line 499, hint at line 480, fallback heading at line 523, title tag SANDWORM at line 8.

Context from the brief: v1 commit a7495f65058de4a4d6077c0761d9f3d1ac6a8f45 sits on Anthonypop/DuneSandworm main, pushed and read back by the CEO before this check. The live page serving v1 copy at 18:22 HKT lines up with that push having deployed. This check proves the production domain serves the game HTML. Asset loading and WebGPU rendering stay outside text fetch reach, see limits below.

## Honest limits of this method

- Text fetch extracts static HTML copy. It runs no WebGPU, so the fallback copy appearing in lines 18 to 26 is expected. That copy lives in index.html at all times, hidden during a successful boot.
- Script bundle names, shader code, and canvas rendering stay invisible to text fetch. Ride POV still needs Anthony desktop Chrome, per the screenshot gates in COMPANY.md.
- The meta description string from index.html line 6 stayed absent from the extracted text. Meta tags make poor verification markers under this method. Visible body copy makes a strong marker.

## v1 baseline strings, recorded 2026-12-20 18:22 HKT

Keep this table as the before picture for the v2 check.

| Slot | v1 string on live page |
| --- | --- |
| Title and wordmark | SANDWORM |
| Hint bar | Click to ride · W boost · Space breach |
| Tagline | Ride the great worm across endless dunes. |
| Boot phase | Summoning the worm |
| Quality note | Your pick is saved for the next load. |
| Controls line | W boost, S brake, A D steer, Mouse look, Shift sprint, Space breach, 1 to 5 abilities, F1 settings, M mute, R restart |
| Fallback heading | WebGPU could not start in this browser. |

## Changed-string verification method for v2

Goal: prove the production domain serves the v2 build after the CEO push, using text fetch alone.

### Step 1: plant one marker string before the push

Request for CEO and employee 17, owner of index.html in round 2: add one small visible version line to the boot card in index.html, under the quality note, with this exact text:

```text
v2 max shaders
```

Reasons for this exact string: short, plain, unique to v2, absent from the v1 live page, visible body copy so text fetch extracts it, ASCII only so extraction stays exact. Style it small and quiet in the existing boot card type. Player-facing wording stays tasteful.

Fallback marker, if employee 17 prefers a copy change over an added line: change the tagline or the quality note in index.html, and record the old and new strings in docs/company/r2-17-title-ui.md plus the CEO integration note before the push. Any changed visible string in index.html works, provided the exact new wording gets recorded before the push. Strings inside JS bundles, WGSL shaders, HUD code, and meta tags fail under text fetch, so keep the marker in index.html body copy.

### Step 2: record the before state

Before the CEO push, save the v1 baseline table above plus the fetch time. Confirm the marker string v2 max shaders is absent from the live page at that moment. The 18:22 HKT fetch already confirms absence for v1.

### Step 3: CEO pushes v2

CEO pushes to Anthonypop/DuneSandworm main and notes the push time in HKT plus the new commit hash. Vercel auto-deploys from main, same route as v1.

### Step 4: fetch and compare

After the push, fetch https://dunesandworm.vercel.app with browser text fetch and check four things:

1. Marker present: extracted lines contain v2 max shaders exactly. This is the pass signal for v2 serving.
2. Sanity strings present: SANDWORM title, Click to ride hint, Controls line. These prove the game page is serving, ruling out a 404 or a placeholder page.
3. Crawl stamp fresh: the fetch header crawl time sits after the CEO push time. A crawl stamp from before the push means the fetch copy predates v2, so the result proves nothing either way. Wait and fetch again.
4. Fallback copy present: WebGPU could not start in this browser. still appears in extracted text. Expected under text fetch, same as v1.

### Step 5: handle a stale or missing marker

If the marker is absent and the crawl stamp is fresh, wait and refetch at roughly 2, 5, and 10 minutes after the push, logging each attempt time in HKT. Vercel builds take time, and the production alias flips only after the build reaches Ready. If the marker stays absent past 10 minutes with fresh crawl stamps, CEO checks the Vercel dashboard deployment list for the v2 commit: build error, queued build, or alias still pointing at the v1 deployment. Report each attempt with its timestamp, pass or fail, with the exact lines seen.

### Step 6: close the loop

On pass, append to this file: v2 commit hash, CEO push time, first fetch time showing the marker, crawl stamp, and the marker line as extracted. Then Anthony opens the link in desktop Chrome for the ride POV check, which text fetch can never cover.

## vercel.json verdict: unchanged

Current content:

```json
{
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "framework": "vite"
}
```

This matches package.json, where build runs vite build, and Vite writes dist by default. V1 deployed and serves correctly under this config, proven by the fetches above, so the config needs no edit for v2. Rewrites stay unnecessary for a single page game with zero client routes. Custom cache headers add risk with zero gain here: Vercel revalidates index.html by default, and hashed asset filenames handle asset caching. Recommendation: CEO ships v2 with vercel.json exactly as it stands.

## Release notes draft for v2

For CEO use at push time, edit freely:

```text
SANDWORM v2: max shaders pass

Ride the great worm across endless dunes, gather spice, breach the sand.
Round 2 deepens the desert look across the whole scene: richer sand ripples
and grain glints, ringed worm skin with dust and sun rim, spice glow in the
trench, dust haze and sun shafts, lit spray, amber crystal abilities, and a
polished title screen. Quality presets Low, Medium, High stay in place,
Medium by default.

Play: https://dunesandworm.vercel.app
Controls: W boost, S brake, A D steer, Mouse look, Shift sprint,
Space breach, 1 to 5 abilities, F1 settings, M mute, R restart.
Needs WebGPU: Chrome or Edge on a desktop computer works best.

Fan-made and non-commercial. Built on Snow Flow by Noniv, MIT licence,
credit in the README.
```

## Risks and requests for CEO

1. Marker planting needs employee 17 or CEO hands on index.html, since employee 30 owns vercel.json and this report only. Please assign the v2 max shaders line, or record a fallback changed string before the push.
2. Text fetch proves HTML serving only. Bundle load, WebGPU boot, and ride visuals still need the screenshot gates plus Anthony desktop Chrome.
3. Search engines hold zero index record for the domain as of 18:22 HKT. Expected for a fresh deploy. Direct link sharing works today, proven by the fetches above.
4. If the v2 build fails on Vercel, the production alias keeps serving v1, and the marker check catches exactly that case: fresh crawl stamp, marker absent, v1 baseline strings intact.
