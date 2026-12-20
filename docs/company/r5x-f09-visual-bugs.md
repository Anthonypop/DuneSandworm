# Dept F9, Visual Bug Log

Date: 20 Dec 2026. Department F, QA and Screenshot. Read only pass.
This note is the only file touched. No game code edited.

Sources viewed first hand: all six files in `screenshots/`
(`28-title.png`, `27-gate-title.png`, `28-fallback.png`,
`27-gate-fallback.png`, `28-ride-pov.png`, `27-gate-gpu.png`).
Sources read: `docs/company/28-qa-visual.md`,
`docs/company/r5-28-qa-visual.md`, `COMPANY.md`, `PROGRESS.md`.

Status words used below: Fixed means a later screenshot or the
progress log shows the fix. Open means seen and still unproven fixed.
Unverified means no screenshot exists that could show it either way.

## Headline

Gameplay visual QA has never passed on VM evidence. Every screenshot
on disk shows DOM or a browser block page. Zero frames show the 3D
scene. The only real gameplay frame seen so far is Anthony Round 3
frame in his own Chrome, and it was near-black. COMPANY.md records
Step 1 gate passed in Anthony Chrome on 20 Dec 2026, 18:41 to 18:43
HKT, snow scene rendering, W moving downhill with track, camera
following, green base commit 25e6800. No PNG of that frame sits in
`screenshots/` yet, so this log cannot mark the black scene closed
from pixels on disk.

## Bug table

| ID | Bug | Severity | Status | Evidence |
|---|---|---|---|---|
| F9-01 | 3D scene uniformly near-black, faint reddish vignette, HUD live over it | Blocker | Open on disk evidence, Step 1 snow pass reported in COMPANY.md | Anthony frame per COMPANY.md Round 3, r5-28 |
| F9-02 | Auto-start before click, timer and speed moving with no input | High | Open | COMPANY.md Round 3, r5-28 |
| F9-03 | Ride POV evidence mislabelled, fallback pixels under a POV name | High, process | Open | `28-ride-pov.png` byte identical to `28-fallback.png`, MD5 fb881a5fad9ba4cdfdef06b2f5d4dae5 |
| F9-04 | GPU gate evidence is a Chrome block page | Medium, process | Open | `27-gate-gpu.png`, "This page is blocked" |
| F9-05 | Boot progress bar nearly invisible, faint hairline, no visible fill or track | Medium | Fixed per PROGRESS.md, fuller bar in `27-gate-title.png` | `28-title.png` vs `27-gate-title.png` |
| F9-06 | Fallback step 4 points at a Low button the fail screen lacks | High | Fixed, button present in `27-gate-fallback.png` | `28-fallback.png` vs `27-gate-fallback.png` |
| F9-07 | No favicon, browser request for `/favicon.ico` misses | Low | Fixed per PROGRESS.md | 28-qa-visual harness note 6 |
| F9-08 | Title fade-in cut off on fast WebGPU failure, quality picker and controls may never appear | Medium | Open | 28-qa-visual harness note 4, live capture timing 600 ms and 1200 ms |
| F9-09 | Controls card pairing weak, keys far left, labels far right, wide empty gap | Low | Open, visible in both title shots | `28-title.png`, `27-gate-title.png` |
| F9-10 | Controls card bottom edge cuts the background dune arc, arc reappears both sides | Low | Open, visible in both title shots | `28-title.png`, `27-gate-title.png` |
| F9-11 | Quality save note small and low contrast on brown | Low | Open, visible in both title shots | "Your pick is saved for the next load." |
| F9-12 | "1 to 5" mixes boxed keys with plain lowercase "to" | Low | Open, visible in both title shots | Controls card, abilities row |
| F9-13 | Title block uses centre third, large empty side margins at 1600x900 | Low, taste | Open | Both title shots |
| F9-14 | Fallback screen has no SANDWORM wordmark or eyebrow, feels anonymous | Low | Open, still absent in `27-gate-fallback.png` | Both fallback shots |
| F9-15 | Fallback text block sits low and left of centre, large empty top half | Low | Open, same position in both fallback shots | Both fallback shots |
| F9-16 | Mouse wheel zoom works in code and README, title controls card omits it | Low | Open per 28-qa-visual | Controls card in both title shots |

## Detail per bug

### F9-01 Black scene

Seen by Anthony, confirmed by parent check in his Chrome. HUD live,
timer and speed running, 3D scene uniformly near-black with a faint
reddish vignette, from the title backdrop onward. r5-28 explains the
masking stack: HUD is DOM at z-index 40, numbers come from CPU state,
title backdrop is CSS, vignette gives the black frame a finished
edge. Centre pixels decide. Any future frame with a uniform
near-black centre fails on sight, whatever the HUD says.

### F9-02 Auto-start

Timer and speed move before any click. COMPANY.md Round 3 lists this
as a second bug beside the black scene. It also hides F9-01, since
moving DOM numbers mimic a running game. Retest rule from r5-28:
timer starts only after the click, outside `?shot=` mode.

### F9-03 and F9-04 Mislabelled evidence

`28-ride-pov.png` and `28-fallback.png` share MD5
fb881a5fad9ba4cdfdef06b2f5d4dae5, verified again in this pass.
The POV name sits on fallback pixels. `27-gate-gpu.png` shows a
Chrome policy block page. Two title shots and two fallback shots pad
the set to six files with zero scene frames. Fix requested in r5-28:
rename or delete both files, reserve the words pov and ride for
frames with a visible 3D scene, MD5 every new shot against the
folder.

### F9-05 Boot bar

In `28-title.png` the bar above SUMMONING THE WORM reads as one faint
hairline. In `27-gate-title.png` the same bar renders fuller and
clearly visible. PROGRESS.md lists the bar among fixed visual bugs.
Closed, with a recheck at the next title capture.

### F9-06 Fallback Low button trap

In `28-fallback.png` step 4 says pick Low quality on the title
screen, and the title screen is gone, with no Low button on the fail
screen. In `27-gate-fallback.png` step 4 points at the button below
and a USE LOW QUALITY AND RELOAD button sits under the steps.
Fixed in pixels. Closed.

### F9-07 Favicon

28-qa-visual records the `/favicon.ico` miss. PROGRESS.md lists
favicon among fixed visual bugs. No screenshot can prove it. Closed
on log evidence, cheap to recheck in a network tab.

### F9-08 Fade-in cut off on fast failure

Live capture in 28-qa-visual: title mid fade at 600 ms, dim, tagline
and quality and controls still invisible, fallback in place by
1200 ms. On a fast failing machine the player never sees the full
title. Suggested fix in 28-qa-visual: faster fade, or hold title
until the first boot phase resolves.

### F9-09 to F9-13 Title polish, still visible

All five remain visible in both title shots viewed in this pass.
Controls pairing gap is worst on the right column, S then a long gap
then brake at the card edge. The dune arc crossing sits at the card
bottom edge. The quality save note is the lowest contrast text on
screen. The abilities row mixes boxed 1 and 5 with plain "to". Side
margins suit the elegant brief and still read sparse at 1600x900.
None blocks play. Batch them into one title polish pass.

### F9-14 and F9-15 Fallback layout

Both fallback shots share the same layout: no wordmark, block low
and left, empty top half. The Low button fix landed, the layout fix
requested in 28-qa-visual has no pixel proof yet. Heading, steps,
orange numerals, and the stage line all read clean.

### F9-16 Wheel zoom missing from title card

28-qa-visual controls check: wheel zoom works in code, README lists
it, title card omits it. Arrow keys and backquote settings also work
in code and appear on neither card nor README. Decide list or leave
as quiet extras, then make card and README agree.

## Unverified, no frame exists

Each item below has zero screenshot coverage. Treat every one as
unknown until a POV frame from Anthony Chrome shows it.

1. Worm body, ring segments, mouth, teeth, proportions, clipping.
2. Rider figure, stillsuit palette, stance on the worm back.
3. Scarf cloth streaming at speed, backlit translucency.
4. Dune colours, sand shader, glints, trench and berm shading.
5. Spray particles, wake walls, dust trail.
6. HUD, compass, spice markers over live dunes, readability in play.
7. Abilities 1 to 5, breach arc, landing spray and shake.
8. Props, rocks, spice patches, floating or sunken placement.
9. Post chain at Low, Medium, High, exposure, bloom, vignette.
10. Touch controls on a real touch device.
11. F1 settings overlay over a live scene, F2 debug panel frame.
12. Safe mode frame from `?safe=1` beside its normal twin.

Root cause of the gap: the VM has no WebGPU adapter.
`navigator.gpu.requestAdapter()` returned null in every variant
tried, exact console words in 28-qa-visual. VM shots count for title
and fallback DOM only.

## Known good, seen in pixels

1. SANDWORM wordmark, tagline, thin rules, spice orange diamond.
2. Quality picker with Medium clearly selected in spice orange.
3. Sand and ink palette, no clipping, no overlap, no snow words.
4. Fallback heading, plain steps, stage named in exact words.
5. Controls rows match README and code, wheel row aside, per
   28-qa-visual.

## Retest checklist for the next capture set

1. Capture in Anthony Windows Chrome, production URL, hard reload,
   full viewport 1600x900, quality Medium, commit hash recorded.
2. Name shots by what pixels show. Pov and ride only with a visible
   3D scene. MD5 the set, zero duplicates allowed.
3. Pair each gameplay shot with a `?debug=1` twin, F2 panel open.
4. Centre region tripwire from r5-28: near-black pixels under 5
   percent of the middle region, three luminance bands, horizon or
   silhouette findable in two seconds.
5. Confirm timer and speed stay still before the first click.
6. Re-shoot title and fallback after polish, check F9-08 to F9-16
   one by one against this log.
7. File the Step 1 snow pass frame into `screenshots/` so F9-01 can
   close on pixels, then repeat per system as the rebuild lands.

## Requests for CEO

1. Rename or delete `screenshots/28-ride-pov.png` and
   `screenshots/27-gate-gpu.png`.
2. Land the Step 1 snow POV PNG plus debug twin in `screenshots/`.
3. Batch F9-08 to F9-16 into one title and fallback polish pass,
   owned by title and loading owners.
4. Hold shipped and playable language until a production POV set
   passes in Anthony Chrome, per r5-28.
