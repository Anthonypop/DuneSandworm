# Dept G8: Open issue list, ranked

Compiled 2026-12-20 from the r5 employee notes (30 files) and the r5x
department notes present at compile time (67 files). Read only except
this note. No code was checked for this list, so every item is
doc-reported open. Verify against the current tree before acting,
since Step 1 (pristine snow base) already passed its screenshot gate
in Anthony Chrome and some faults below belong to the older broken
tree or to a later rebuild step.

Ranking rule: blast radius first. Ship blockers and black-scene
causes rank above wrong pixels, wrong pixels above feel, feel above
paperwork. Duplicates across notes are merged into one item with all
sources named.

## P0: fix or decide before the next step lands

1. **Two step numbering schemes.** Employee notes put palette at
   Step 2 and audio at Step 10. The QA visual note shifts every
   number by one. Screenshots, commits and reports can point at the
   wrong gate until the CEO publishes one canonical list in
   COMPANY.md. Sources: `r5x-g09-next-steps.md`,
   `r5x-g03-changelog.md`, `r5-28-qa-visual.md`.

2. **dt equals 0 NaN chain.** Title frames fed dt 0 into the
   controller, acceleration divided by zero, lean and carve went NaN
   and stayed NaN, camera roll went NaN, scene rendered black with a
   live HUD. Shot mode masked it. Root guard plus finite checks at
   the camera, worm and restart boundaries are still the named fix,
   and the manual entry gate (no shot param, click, ride, shoot) is
   still requested. Sources: `r5-11-movement.md`,
   `r5-10-camera.md`, `r5-29-readme.md`, `r5x-c03-undulation.md`
   Gap 3, `r5x-e09-restart.md`, `r5-27-qa-build.md`.

3. **Visual proof depends on Anthony Chrome.** The VM WebGPU adapter
   status is claimed fixed in harness flags and unproven by a fresh
   capture. Vite build passes prove nothing about WGSL compile.
   Mislabelled evidence is still in circulation:
   `screenshots/28-ride-pov.png` matches the fallback PNG byte size.
   Requests still open: one harness run with adapter JSON filed, a
   centre-region pixel tripwire, rename or delete the mislabelled
   shots, keep `?safe=1` and `?debug=1` working. Sources:
   `r5-27-qa-build.md`, `r5-28-qa-visual.md`,
   `r5-30-release.md`, `r5x-g09-next-steps.md`.

4. **No WGSL validation on the VM.** Reserved words already caused
   one blackout (`patch`). A `scripts/` reserved word scan and a
   true validator choice (Tint, Naga, or a Chrome compilation probe)
   both wait on a CEO decision. Source: `r5-27-qa-build.md`.

5. **Tripo hero held on three gates.** Licence unknown (connector
   cannot answer it, five minute human Studio check unlocks it),
   binary delivery undecided (snapshot push is text only,
   `public/models/` is gitignored, Vercel will not contain the GLBs),
   and scene integration priced at 8 to 16 hours with a custom WGSL
   material. Keep the hold until the licence note lands. Sources:
   `r5-23-tripo.md`, `r5x-c10-tripo-hero.md`,
   `r5x-g02-licence.md`, `r5x-g07-vercel.md`.

6. **Deployed build carries no licence text.** The repo satisfies
   the MIT condition. The Vercel build is a separate copy with no
   LICENSE and no credit line. Cheap fixes named: title screen
   credit, LICENSE under `public/`, or both. README also credits
   the handle Noniv while LICENSE names Maksymilian Dendura.
   Source: `r5x-g02-licence.md`.

7. **Live build identity unproven.** Deploy notes disagree on the
   live title and page size, and local dist differs from both.
   HTTP 200 proves reachability only. A fresh check must tie the
   production page to the intended commit and asset hash. Vercel
   Node version and public sourcemaps also need a deliberate call.
   Sources: `r5x-g07-vercel.md`, `r5x-f04-deploy.md`,
   `r5-30-release.md`.

8. **Public words ahead of the live build.** README describes a
   later version while the live link serves the Step 1 snow scene.
   README shader claims and performance silence need trimming to
   what the live build actually does, with the current step named.
   Sources: `r5x-g09-next-steps.md`, `r5-29-readme.md`.

## P1: wrong pixels or broken systems in upcoming steps

9. **Sky, sand and post gains stack warm.** Sky review rates the
   full diff HIGH brightness risk: stacked global gain, aureole
   spread, every horizon term peaking in one band, beam and sky
   disagreeing on dust extinction. Sand review adds bounce squaring
   the albedo, triple-counted warmth, snow translucency still on,
   wet-looking roughness, red channel clipping first. Post grade
   must land as its own gated diff, exposure held. Sources:
   `r5x-b02-sky-shader.md`, `r5x-b01-sand-wgsl.md`,
   `r5x-b03-post-grade.md`, `r5-04-sky.md`, `r5-05-post.md`.

10. **Bloom threshold units disagree with the comments.** Comments
    claim exposed units, the shader reads raw scene radiance, so
    bloom energy scales with the exposure slider in a way nobody
    tuned. Any fix must change wiring and knee in one diff.
    Sources: `r5x-a04-post-reader.md`, `r5x-a09-load-bearing.md`.

11. **Two worm builders, two animals.** Live `worm.js` builds a
    63 m worm with a rider station. Unused `wormGeometry.js`
    builds a 42 m worm with different attribute semantics. A
    wholesale swap changes contact height and shader tuning in one
    move. Canonical dimensions, contract freeze and losing-builder
    deletion all need CEO confirmation. Worm skin adds open items:
    ring relief sign, dust strength under the rider, hide
    brightness against AgX, spell light radius on a large tube,
    depth and prepass drawing the undisplaced tube. Sources:
    `r5x-c01-worm-body.md`, `r5x-b04-worm-skin.md`,
    `r5-06-worm-geometry.md`.

12. **Worm clock disagrees with controller clock.** Worm h cap is
    0.1, controller cap is 1/30, so undulation outruns ground
    travel below 30 fps and the peristaltic pulse aliases on
    hitches. Phase and shader clock also grow without bound,
    harmless for normal sessions. Source: `r5x-c03-undulation.md`.

13. **Restart semantics undecided.** R today resets objectives and
    clock while the rider keeps position, velocity, trauma, cloth
    state, spray and live casts. CEO call needed: fresh run at
    spawn, or fresh hunt in place. Source: `r5x-e09-restart.md`.

14. **Compass spawn mismatch and facing choice.** Camera yaw starts
    at 2.4 rad, facing at 0, so the first frame disagrees with
    itself. Compass centres on worm facing, and that choice needs
    play confirmation before any rewire. Compass and timer also
    collide top centre in the HUD. Sources: `r5-24-compass.md`,
    `r5x-d08-hud-icons.md`, `r5x-d09-compass.md`.

15. **Abilities light pool and balance unproven.** Vortex can lose
    its light at full overlap, glaze channel warmth needs
    confirmation, Step 6 scope needs a CEO confirm. Cooldown and
    balance numbers have zero playtest data, and the Ribbon hold
    cap changes a mechanic. Sources: `r5-14-abilities1.md`,
    `r5x-e03-abilities-balance.md`, `r5x-a06-spells-reader.md`.

16. **Touch gaps hit in the first minute.** No drag look, no pinch
    zoom, breach tap only, no mute or restart path, ability
    cycling costs five taps, first touch only reveals buttons,
    hint copy names keys on a phone. Sources:
    `r5x-e08-touch.md`, `r5-25-touch.md`.

17. **Audio levels unheard.** Every level is reasoned, none has had
    a listening pass in a real browser. Sub sine vanishes on
    laptop speakers by design, autoplay behaviour varies, worm
    sound layers risk mud on small speakers. Sources:
    `r5-16-audio.md`, `r5x-c09-worm-sound.md`.

## P2: feel, polish and player-facing gaps

18. **No performance numbers on named hardware.** README stays
    silent on frame times until measured. Build QA flags a main
    chunk of 1,442.64 kB (377.04 kB gzip) and public sourcemaps.
    HUD backdrop blur is the named first cut if Medium frame time
    tightens. Sources: `r5-29-readme.md`, `r5x-f03-build-qa.md`,
    `r5-18-hud.md`, `r5-26-performance.md`.

19. **Accessibility options proposed, none built.** Reduced motion
    stops at the title screen, nothing in the 3D scene reads it.
    HUD labels sit at 10 to 11 px and 0.72 alpha. Timer urgency is
    colour only. Motion master control ranks first in the plan.
    Source: `r5x-e10-accessibility.md`.

20. **Difficulty and scoring await playtest calls.** Tier set,
    Free Ride timer presentation, timeup ranking against a slow
    win, and the pace hint all need decisions backed by playtest
    numbers. Sources: `r5x-e06-difficulty.md`,
    `r5x-e05-timer-score.md`.

21. **Screenshot-decided tuning pile.** Scarf transmission, spray
    colour, glint flicker, shadow reach at low preset, breach
    apex and landing hardness, mouth tooth roots at breach peak,
    spice patch alpha sorting, mesa and dune scale steps. Each
    note names its gate shots. None can close on numbers alone.
    Sources: `r5x-b05-scarf-shader.md`,
    `r5x-b06-particles-shader.md`, `r5x-b09-glints.md`,
    `r5x-b08-shadows.md`, `r5x-c04-breach.md`,
    `r5x-c02-mouth-teeth.md`, `r5x-d03-spice-patches.md`,
    `r5x-d01-dunes.md`, `r5x-d02-mesas.md`.

22. **Path following weaknesses.** Corner cutting by construction,
    linear scan per station, neck seam in fast carve changes, and
    a reverse-travel fold if reverse is ever added. Phase 1 timing
    and file ownership wait on the CEO. Source:
    `r5x-c05-path.md`.

23. **Props parked list.** Shadow and prepass registration,
    collision, footprint sampling for wide rocks, custom shader
    with live sun uniform, new prop kinds, Tripo props. Each waits
    for its gate and an owner. Source: `r5x-d04-props.md`.

24. **Timer display rounding.** 14.9 seconds reads 0:15 in low-tier
    orange. Flagged in two prior maps, still open for a
    floor-display call. Source: `r5-18-hud.md`.

## P3: paperwork and hygiene

25. **COMPANY.md and PROGRESS.md disagree.** Ship status, gate
    status, headcount, current scene and method all conflict
    across the two files. PROGRESS.md skips Rounds 2, 3 and 5.
    Source: `r5x-g04-upkeep.md`.

26. **Browser matrix gaps in README.** No minimum versions, no OS
    list, no mobile browser named, no per-browser or per-GPU test
    results. Source: `r5x-f07-browser-matrix.md`.

27. **Release mechanics need owners.** Marker planting needs
    index.html owner hands each release, the manifest command sits
    under a security flag, changelog home and hash-filling owner
    are undecided, SNOWFLOW_NOTES home and publish timing are
    open. Sources: `r5-30-release.md`, `r5x-g03-changelog.md`,
    `r5x-g05-notes-outline.md`.

28. **Frozen quirks recorded, not fixed.** First-frame draw count,
    partial triangle estimate, ridge inscatter running hot,
    heightfield header drift, hood yaw wrap, dead state fields,
    post chain dispose with no caller, bloom pyramid cost when
    bloom is off. Each has a named reason for staying frozen.
    Source: `r5x-a09-load-bearing.md`.

29. **One text fix not landed.** The `whenReady` timeout message in
    `gpuUtil.js` still carries dash punctuation. Console-facing,
    zero behaviour change. Source: `r5-20-loading.md`.

## Closed or cleared, kept off the list on purpose

- Sand, sky, deformation, wake, compass and loading palette values
  were each cleared as black-scene causes in their r5 notes. The
  convicted causes were the reserved WGSL word and the dt 0 NaN
  chain, items 2 and 4 above.
- Step 1 snow base passed its gate in Anthony Chrome on
  2026-12-20. Sand and worm POV gates remain open under item 3.
- Production build passes with exit code 0. Runtime, WGSL compile
  and visual correctness stay unproven by that pass, per
  `r5x-f03-build-qa.md`.
