# r8-014 Lash visibility: capture artefact first, contrast risk second

Verdict: capture artefact, with one real contrast risk held open.
Evidence below. Zero source edited by this note.
Gate state from task brief: Steps 4a, 5, 6 PASSED Dec 20 19:19 to 19:22 HKT.
Lash cast twice in stills, seen as tiny pale puff.
Step 4b scarf gate still pending. Worm slices come next.

## Teach-back of original mechanism

Sources read line by line: src/spells/ribbon.js, src/spells/spellSystem.js,
src/core/input.js, src/spells/bending.js, src/shaders/water.fragment.wgsl,
SNOWFLOW_NOTES.md, PROGRESS.md, r7-021 and r7-025 spell notes.

- Key 2 is a hold cast. input.js:26 sets spellHeld2 on Digit2 keydown,
  clears it on keyup, blur, and pointer lock loss.
  spellSystem.js _dispatch polls holdRibbon every frame.
  Keydown calls ribbon.trigger. Keyup calls ribbon.release.
  A tap and a hold give two very different pictures by design.
- trigger seeds the tip at the right hand, blend starts at 0.
  update eases blend toward 1 at rate 5.5 per second while held.
  Radius scales with blend at ribbon.js:592.
  Alpha scales with blend times 1.3 at ribbon.js:622.
  After a 0.15 s tap blend sits near 0.56. After 0.5 s blend sits near 0.94.
- Held tip chases a figure-eight target. Target sits at hand plus
  camera forward times 2.5 m, plus camera right times a, plus camera up
  times b, plus 0.34 m lift. a peaks near 2.14 m. b peaks near 1.18 m.
  Phase speed is 2.55 rad per second, so one full loop takes near 2.5 s.
  Aim comes from the camera rig. The pattern plane faces the camera.
  Standing still with a steady camera gives the broadest read.
- The body is a record of tip travel. Samples commit every 0.20 m.
  SAMPLES is 46, so full body length caps near 9.2 m.
  Tip speed in the loop runs near 3 to 6 m per second.
  Filling the spine takes roughly 1.5 to 3 s of hold.
  Early frames show a short stream near the hand. Full arc needs time.
- Radius peaks at RADIUS 0.205 m times profile times stretch times blend.
  Profile tapers from head to tail with power 1.05, peak near 0.90.
  Fast tip travel thins the body, stretch floor 0.55.
  Section aspect 1.55 flattens the tube. Twist rolls the broad face.
  Edge-on sections nearly vanish. Original comments call this intended.
- Release throws the body. Head steers onto camera aim, thrust builds
  speed toward THROW_SPEED 21 m per second, gravity pulls it down.
  Tail drains over TAIL_LIFE 1.25 s, faster after ground splash, rate 7.0.
  Whole body can vanish inside one second after a low throw.
  Release also fires a 70 droplet burst. Splash fires 280 plus droplets.
  A still taken late shows spray puff with body already gone.
- Lash declares zero spell lights. Other four spells declare lights.
  Milkiness is 0.14, lowest of the shared water spells.
  Sweep sits at 0.48, Bloom 0.42, Vortex 0.88 per r7 notes.
  Thin body plus low milkiness plus zero light equals faint read.
  Step 6 amber body over golden sand lowers contrast further.
  Original blue body over white snow carried strong hue contrast.
  Amber over sand carries weak hue contrast. This part is a real risk.

## Defect proven, or capture artefact

Call: capture artefact for the tiny puff. Contrast defect stays unproven.

- Tiny size fits short hold or late still. Spine needs seconds to fill.
  Tail drain needs near one second to erase the body after release.
  Two casts in stills fit tap, release, screenshot after drain.
  Puff shape fits burst and splash spray counts in code.
- Pale colour fits thin amber body over sand at milkiness 0.14.
  Pale colour also fits spray albedo from Step 5.
  Colour alone cannot separate body from spray in a late still.
- Missing evidence: hold duration, shot delay after keyup, camera aim,
  distance to ground under the arc. Gate brief gives none of these.
  Code path shows a full arc must exist during a long steady hold,
  given Steps 4a, 5, 6 passed and other abilities rendered.
  Shared water body renders for keys 1, 3, 5, so strand upload works.
- Proof test is cheap. One held shot settles the question.
  Code change before that shot would tune against a guess.

## Exact smallest next diff proposal

Step one, zero code: re-gate Lash with timed hold shots, listed below.

Step two, only if held shot still reads pale against sand:
one numeric literal, one file.

- File: src/spells/ribbon.js line 622.
- Old: water.setParams(s, PROFILE_TUBE, 0.14, clamp01(this.blend * 1.3), n);
- New: water.setParams(s, PROFILE_TUBE, 0.34, clamp01(this.blend * 1.3), n);
- Milkiness 0.14 to 0.34. This matches the r7-021 proposal value.
  Slush mix rises, scatter term rises, body gains opaque fill.
  Radius, timing, aim, alpha, spray, lights stay frozen.
  Shared shader stays frozen, so keys 1, 3, 5 keep current look.
- Hold RADIUS 0.205 frozen in this diff. One knob per gate.
  Radius 0.205 to 0.24 is the next knob if milkiness alone falls short.
  Each knob gets its own commit and its own shot.

## NaN guards

- Proposed diff touches one finite literal. Zero dt code. Zero division.
- expDamp in bending.js passes dt through Math.exp. dt 0 gives blend
  unchanged, safe here. Controller dt guard from commit 4ebf2bc stays.
- Existing spine guards stay frozen: tangent length floor 1e-5 at
  ribbon.js _writeStrand, degenerate segment skip, release aim length
  fallback to 1, splash speed fallback to 1.
- Zero new identifiers. Zero uniform change. Zero warmUp change.
  Reserved WGSL word risk stays at zero, shader files untouched.

## Gate screenshot needed

Player POV in Anthony Chrome, live build, open flat sand, sunlit ground.

1. Hold key 2 for a full 3 s, camera steady, aim level at horizon.
   Shot at 2.5 s into the hold, key still down.
   Pass mark: figure-eight arc spans wide across frame, amber body
   separates from sand along most of its length, hand link visible.
2. Release after that hold. Shot near 0.3 s after keyup.
   Pass mark: thrown arc visible mid flight, head leading, tail trailing.
3. Optional third shot near splash. Spray puff alone passes here,
   since body drain by then is intended behaviour.

Fail rule: shot 1 pale or broken with key held at 2.5 s proves a real
contrast or body defect. Then apply the milkiness diff and reshoot shot 1.
Shot 1 strong closes this topic with zero code change.

## Risks

- Milkiness lift may read muddy, per r7-021 warning. Shot 1 decides.
- Milkiness lift raises scatter brightness. Amber clipping watch from
  Step 6 gate applies. Core going pale gold signals overshoot.
- Longer hold drains nothing and costs nothing in game terms.
  Hint text says 2 lash with zero hold cue. Players may tap and miss
  the spell. Hint wording is a later UI step, separate commit.
- Camera swing during hold stretches the arc thin and edge-on.
  Gate shots need steady camera for a fair read.

## Revert point

Last green: Step 6 abilities gate PASSED Dec 20 19:19 to 19:22 HKT,
Step 6 commit 5040c4a per PROGRESS.md, with 4a c0f3038 and 5 eb53fd1
under it. Milkiness diff lands as its own commit after the held shot.
Revert restores 0.14 at ribbon.js:622, one line, zero state migration.
