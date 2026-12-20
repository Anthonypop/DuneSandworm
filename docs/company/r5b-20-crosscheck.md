# R5B-20 Cross-check: main boot against r4-01 and r4-02, warmUp rules

Scope: read-only cross-check of current `src/main.js` boot and warm-up
(lines 248 to 284, plus the loop seam at 286 to 424) against
`r4-01-main-boot.md` and `r4-02-frame-loop.md` in the clean tree, and
against the eight warmUp and whenReady rules in `r5-20-loading.md`.
Warm-up bodies spot-checked in terrain, character, worm, spray, wake,
spells, depthPass, and gpuUtil. Only this note was written. No code edited.

## Verdict

The warm-up contract holds. Current main keeps the r4 order, the sequential
awaits, the three warm frames, finishWarmUp after those frames, and
loading.done after runRenderLoop registration. The one new system since r4,
the worm, was inserted by the r4 insertion rule: construction at the 0.70
phase, shadow caster and prepass registered, update then warmUp inside the
0.78 block, before the warm frames.

Two gaps sit outside that contract, both in game-layer systems built before
warm-up but never warmed: objectives and props. One caveat sits inside it:
SAFE mode hides the worm before warm-up, and worm warmUp respects that
visibility flag, so SAFE warm frames may not rasterise the worm.

## Order against r4-01

r4-01 warm-up order was: shadows.update, sky.render, terrain.warmUp,
terrain.update, figure.update plus sync, figure.warmUp, spray.update plus
warmUp, wake.warmUp, spells.warmUp at offset (3, 0, 3), sky material
whenReady, depthPass.warmUp, post.update plus per-pass whenReady, three
warm frames, spells.finishWarmUp.

Current main, lines 250 to 284, is that order with two insertions:

1. `figure.figure.rootOffsetY = RIDER_BACK_OFFSET` before figure.update,
   so the figure poses on the worm back before compiling.
2. `worm.update(0, character, terrain)` then `await worm.warmUp()`
   between figure.sync and figure.warmUp. Worm warms before the figure
   materials, after terrain. Nothing downstream reads worm state during
   warm-up, so the slot is safe.

Phase fractions stay monotonic and in r4 order: 0.05, 0.12, 0.2, 0.34,
0.62, then the added 0.7 worm phase, 0.78 warm-up, 0.92 warm frames.
Labels are the reskinned set r5-20 verified. Fractions and call positions
match the r4-01 invariant 13.

Construction order also holds: registerShaders after engine init and
before Sky, sky.solve awaited before terrain, terrain.build awaited
before spawn height and contact, DepthPass after ShadowSystem and before
any caster registers, overlay before initInput, post after depthPass and
sky. Objectives, props, hud, compass, audio, touch, and the debug panel
construct after input and before warm-up, which keeps them out of the
dependency chain r4 froze.

One r4-01 invariant needs a decision, not a fix here: invariant 8 said a
new spell-lit surface joins spells.addConsumers in the same diff. The worm
is not in the consumer list at main.js line 201, and worm.js carries no
spell-light uniforms. That reads as a deliberate unlit worm, consistent
across both files. If spell light on the worm is ever wanted, it is a
consumer list change plus shader work, not a warm-up change.

## The eight r5-20 rules, checked

1. Correct isReady args. Pass. Every material call passes its own mesh
   with false: sky, snow, terrain prepass and depth, character body,
   cloth and fur each against their own mesh, cloth depth and prepass
   variants routed to clothMesh by name prefix, worm, spray, wake, water,
   crystal, and depthPass pairing each registered material with its own
   render list mesh. Post passes and sky LUTs and deform targets pass no
   args, as textures and passes should.
2. Every variant compiles separately. Pass. Terrain, figure, wake, worm,
   and crystals each warm beauty plus shadow depth plus prepass.
   depthPass.warmUp then re-checks every registered prepass material,
   which is redundant for those five and is the only cover for any caster
   whose owner forgot its own prepass warm call. Keep the redundancy.
3. Dependency order. Pass. Terrain warmUp warms deform targets and binds
   the deform texture before the snow material compiles. Sky LUTs warm
   inside sky.solve at the 0.2 phase, long before the sky material check
   at 0.78. Height bake before aux bake sits inside terrain.build,
   untouched by boot changes.
4. State posed before compiling. Pass. shadows.update and sky.render run
   first, terrain.update after terrain warmUp, figure update and sync
   before figure warmUp, worm.update before worm warmUp, spray.update
   before spray warmUp, post.update before the per-pass checks. Wake
   still gets no update call, same as r4: its synthetic spine plus
   pushUniforms inside warmUp does the posing.
5. Synthetic geometry real, visible, left standing. Pass with the SAFE
   caveat below. Wake lays its spine and sets isVisible true. Water
   builds tube and sheet strands, crystals plant one crystal, both set
   visible and push uniforms, and both stand through the three warm
   frames. Worm builds a straight worm at origin in its own update and
   sets mesh visibility from its visible flag. Spray is the thin one: it
   only checks material readiness, with no synthetic particles. Its pool
   may draw nothing in the warm frames, so its render pipeline can still
   bind first on a real spray frame. That is the pristine behaviour r4
   recorded, unchanged, and worth one measured check before anyone
   changes it.
6. finishWarmUp only after the warm frames. Pass. spells.finishWarmUp at
   line 284, after the three renders at 277 to 281, clearing water
   strands and the crystal. No other system needs a finish call: wake
   synthetic spine is overwritten by its first real update, and worm
   clears its seed flag inside warmUp so the first real update reseeds
   at spawn while the straight worm still rasterises in the warm frames.
7. Sequential awaits. Pass. Every warm call is awaited in line, including
   the post pass loop. First failure aborts boot into the single catch,
   label intact. No Promise.all anywhere in the block.
8. Labels are the diagnostic. Pass. Labels stay specific: snow material,
   terrainDepth plus index, character body, cloth and fur, worm material,
   worm prepass, spray material, wake material, water material, crystal
   material, sky material, prepass plus name, post plus name. Depth
   variants reuse their material names, which are specific enough to find
   the shader in the console.

## Seam against r4-02

The loop seam keeps the r4-02 shape. Warm frames render before the loop
exists, so no loop frame pays pipeline binding. prev is set before
runRenderLoop registration and before loading.done, so the first callback
delta can include loading teardown, bounded by the 100 ms dt cap, exactly
the quirk r4-02 froze. loading.done at line 423 runs after loop
registration at 295, and resetSpikes fires 800 ms after done, clearing
warm-up spikes from the readout. First-frame draw count still includes
the warm renders, since the draw counter installs in boot and latches on
the first loop frame. Frame two onward is clean. None of this moved.

New loop work since r4 (worm update, objectives, props, hud, compass,
audio, debug panel) sits inside the existing callback order and adds no
second loop, matching the r4-02 hook rule. Warm-up relevance is only
this: objectives.update and props.update run per frame on systems that
never warmed, which is the gap below.

## Gaps and caveats

1. Objectives and props never warm. Both construct at lines 216 to 217,
   before warm-up, and neither has a warmUp method or a whenReady call in
   main. Their materials are StandardMaterial, so the three warm frames
   compile whatever is visible and in frustum at spawn. Hidden geometry
   compiles on first use: the objective burst ring, flash, and shards on
   first collect, and any prop variant first scrolled into view. Cost is
   StandardMaterial scale, smaller than a WGSL spell pipeline, but the
   first collect is the worst frame to spend it on. r5-21 already
   proposes the objectives fix. Props needs the same treatment or a
   measured reason to skip it.
2. SAFE mode worm visibility. Safe mode calls
   debugPanel.setToggle worm false before warm-up, and worm warmUp sets
   mesh.isVisible from that flag. The whenReady checks still compile the
   shader modules, but the warm frames may draw no worm triangles, so
   the worm render pipeline binds on the first frame after someone
   toggles the worm back on in safe mode. Debug-only path, no player
   impact. Note it before trusting a safe-mode frame time.
3. No timeout around per-system warmUp in main. Unchanged from r4: the
   25 second whenReady budget covers every material check inside those
   methods, so a broken shader still names itself. A warmUp that hung
   outside whenReady would hold the loading screen with no message.
   No current warmUp body has such a step.
4. gpuUtil timeout message still carries dash punctuation, the one
   text-only fix r5-20 left open. Console-facing only.

## Checklist

1. r4-01 warm-up order preserved, worm inserted by the insertion rule: yes.
2. Phase fractions monotonic, warm-up owns 0.78 to 0.92: yes.
3. Eight r5-20 warmUp rules: seven clean passes, rule 5 pass with the
   spray and SAFE caveats above.
4. Three warm frames, finishWarmUp after them, done after loop
   registration, resetSpikes 800 ms after done: yes.
5. Open items for the CEO: objectives and props warm-up, spray synthetic
   particles if a hitch is ever measured, worm spell-light decision.
   None blocks boot as shipped.
