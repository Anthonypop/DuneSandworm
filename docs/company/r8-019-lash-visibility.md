# r8-019 Lash visibility

Verdict: tiny size reads as capture artefact. Pale colour reads as a real palette weakness. Hold shot first. One literal after, only if the held body still reads pale.
Gate state: Steps 4a, 5, 6 PASSED Dec 20 19:19 to 19:22 HKT. Lash cast twice, tiny pale puff in stills. Step 4b gate pending.

## Teach-back of original mechanism

Sources read line by line: SNOWFLOW_NOTES.md, PROGRESS.md, r7-021-6-spells.md, src/spells/ribbon.js, src/spells/spellSystem.js, src/core/input.js, src/spells/bending.js, src/shaders/water.fragment.wgsl.

Timing and hold:
- Key 2 is a hold cast. input.js sets spellHeld2 on Digit2 keydown, clears it on keyup, blur, and pointer lock loss. spellSystem.js _dispatch polls holdRibbon each frame. Keydown runs ribbon.trigger. Keyup runs ribbon.release, which throws the body.
- Blend eases toward 1 at rate 5.5 per second while held, ribbon.js update. Blend reaches 0.42 at 0.1 s, 0.67 at 0.2 s, 0.94 at 0.5 s. Radius scales with blend. Alpha scales with blend times 1.3, ribbon.js:622.
- Phase runs at 2.55 rad per second. One figure-eight loop takes about 2.46 s.
- Body is a record of tip travel. Samples commit every 0.20 m. SAMPLES is 46, full spine near 9.2 m. Tip speed in the loop runs near 3 to 6 m per second, so filling the spine takes roughly 1.5 to 3 s of hold.
- A tap gives a short, thin stream near the hand. A 2.5 s hold gives the full arc. Same code, very different stills.

Aim:
- Held target sits at hand plus camera forward times 2.5 m, plus camera right times a, plus camera up times b, plus 0.34 m lift. a peaks near 2.14 m, b peaks near 1.18 m. Pattern plane faces the camera, so a steady level aim gives the broadest read.
- Spring k is 210, damping near critical. Tip tracks the target closely. Spine history carries the lag.
- Release steers the head onto camera forward plus 0.18 up, steer rate 5.5 per second, speed cap 21 m per second, gravity on. Throw flies away from the viewer and foreshortens fast. ribbon.js header warns of this in plain words.
- Tail drains over TAIL_LIFE 1.25 s, faster after splash at rate 7.0. Release fires a 70 droplet burst. Splash fires 280 plus droplets. A late still shows spray puff with the body already drained.

Body and colour:
- Radius peaks at RADIUS 0.205 m times profile times stretch times blend. Profile tapers with pow(1-u, 1.05). Fast tip travel thins the body, stretch floor 0.55. Section aspect 1.55 flattens the tube, twist rolls the broad face, edge-on sections nearly vanish by design.
- Lash declares zero spell lights. Other four spells declare lights. Original comments give the reason: bent water lit by the same sun as the ground.
- Milkiness is 0.14 at ribbon.js:622, lowest of the shared water spells. Sweep 0.48, Bloom 0.42, Vortex 0.88. r7-021 proposed 0.34 for Ribbon. Live tree still carries 0.14, so that row never landed. Step 6 changed the shared shader instead: WATER_ABSORB vec3f(0.30, 1.05, 3.30), scatterTint amber, slushAlbedo vec3f(0.80, 0.53, 0.26), foamAlbedo vec3f(1.0, 0.66, 0.28).
- Thin body gives short light path. Fat part radius near 0.15 m, head-on path near 0.18 m, transmit near red 0.95, green 0.83, blue 0.56. Mid body path is shorter and paler still.
- Milkiness drives three shader terms. Slush mix is vMilk times 0.85, so 0.119 at 0.14. Scatter factor is 0.55 plus 1.3 times vMilk, so 0.73 at 0.14. Sky reflection factor is 1 minus vMilk times 0.88, so 0.88 at 0.14. Low milk means clear body, pale sky rim, weak opaque fill.
- Original blue body over white snow carried strong hue contrast. Amber body over golden sand carries weak hue contrast. Value contrast has to carry the read now, and milkiness is the value knob.

## Defect proven, or capture artefact

Size: capture artefact, defect unproven.
- Tiny puff fits a tap, a short hold, a late still after release, or a still taken during the end-on throw. Code predicts each case.
- Gate brief records zero hold duration, zero shot delay after keyup, zero aim. Two casts with the same capture timing repeat the same artefact.
- Shared water body rendered for keys 1, 3, 5 in the same gate, so strand upload and shader compile stand proven.

Pale colour: real weakness, proven by code values.
- Milkiness stayed at the clear-water value 0.14 while shared colours moved amber onto amber sand.
- Thin radius, short path, zero spell light, and pale sky rim all push the same way.
- Even a perfect hold shot will read thinner and paler than the other four abilities.

## Exact smallest next diff proposal

Step one, zero code: re-gate with timed hold shots below.

Step two, only if the held shot still reads pale: one numeric literal, one file.
- File: src/spells/ribbon.js line 622.
- Old: water.setParams(s, PROFILE_TUBE, 0.14, clamp01(this.blend * 1.3), n);
- New: water.setParams(s, PROFILE_TUBE, 0.34, clamp01(this.blend * 1.3), n);
- Effect: slush mix 0.119 to 0.289, scatter factor 0.73 to 0.99, sky reflection factor 0.88 to 0.70. Body gains opaque amber mass, loses pale sky wash.
- Radius, timing, aim, alpha, spray, lights, shared shader stay frozen. Keys 1, 3, 5 keep their passed look.
- RADIUS 0.205 stays frozen in this diff. Radius 0.205 to 0.24 is the next knob, own commit, own shot, only if milkiness alone falls short.
- Hint text with a hold cue is a later UI step, own commit.

## NaN guards

- Proposed diff touches one finite literal. Zero dt code, zero division, zero damp calls, zero new identifiers, zero uniform change, zero warmUp change. Shader files untouched, reserved WGSL word risk stays zero.
- expDamp with dt 0 returns current blend unchanged, safe in this path. Controller dt guard from commit 4ebf2bc stays untouched.
- Existing spine guards stay frozen: tangent length floor 1e-5 in _writeStrand, degenerate segment skip before tangent division, transport early return at s below 1e-7 in bending.js, hypot fallbacks with || 1 in release and splash.
- Optional guard line at ribbon update entry, separate commit only if CEO wants it: if (!Number.isFinite(dt) || dt <= 0) return;

## Gate screenshot needed

Player POV in Anthony Chrome, live build, open flat sunlit sand, camera steady, aim level.

1. Hold key 2 for a full 3 s. Shot at 2.5 s, key still down. Pass mark: figure-eight arc spans wide, amber body separates from sand along most of its length, hand link visible, head foam visible, tail taper visible.
2. Release after that hold. Shot near 0.3 s after keyup. Pass mark: thrown arc reads as a curved stream heading away, spray burst around it.
3. Splash shot. Pass mark: droplet fan plus score mark on sand. Spray puff alone passes here, body drain by then is intended.
4. After the milkiness diff, repeat shot 1 from the same spot and aim. Pass mark: clear value gain, zero flat white core, zero muddy brown tube.

Record hold duration and shot delay next to each shot. A tap cast proves nothing and fails this gate by design.

## Risks

- Milkiness 0.34 may read muddy over golden sand, the risk r7-021 flagged for this spell. Trim path: 0.24 as a second single-literal try.
- Scatter factor rise lifts brightness. Amber clipping watch from the Step 6 gate applies. Pale gold core signals overshoot.
- Camera swing during hold stretches the arc thin and edge-on. Steady camera gives a fair read.
- Players may tap key 2 and miss the spell. Hold cue in hint text fixes the teaching gap in a later UI step.
- Adding a spell light to Lash breaks the original design call and pressures the four slot light pool. Keep zero lights.

## Revert point

Step 6 commit 5040c4a, gate PASSED Dec 20 19:19 to 19:22 HKT, with Step 4a c0f3038 and Step 5 eb53fd1 under it. Milkiness diff lands as its own commit after the held shot. Revert restores 0.14 at ribbon.js:622, one line, zero state migration.
