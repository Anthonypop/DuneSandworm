# r8-015 Lash visibility: capture artefact first, contrast risk second

Scope: note only. Zero source files edited.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-025-6-spells.md,
src/spells/ribbon.js line by line, src/spells/spellSystem.js dispatch,
src/core/input.js key handling, src/spells/waterBody.js setParams,
src/shaders/water.fragment.wgsl colour and alpha terms,
src/spells/bending.js expDamp, src/main.js dt lines.
Gate fact from CEO brief: Steps 4a, 5, 6 passed Dec 20 19:19 to 19:22 HKT.
Lash looked barely visible in stills, tiny pale puff, cast twice.

## Verdict

Capture artefact is the proven explanation for a tiny puff. A held-state
defect stays unproven until a true hold shot exists. One real contrast risk
sits underneath: amber body over golden sand has far less separation than
original blue body over white snow. That risk needs the hold shot to judge.
Changing code before that shot would tune blind.

## Teach-back: original Ribbon mechanism

Hold behaviour:
- Key 2 is the only held cast. input.js sets spellHeld2 true on Digit2
  keydown, false on keyup, blur, or pointer lock loss.
- spellSystem.js polls spellHeld2 every frame in _dispatch and calls
  holdRibbon. Keys 1, 3, 4, 5 fire on a press edge. Key 2 needs a hold.
- trigger() acquires a water strand and seeds the tip at the hand.
  release() throws the body. A tap therefore means trigger plus near
  instant throw, with almost no held phase in between.

Timing:
- blend eases toward 1 at expDamp rate 5.5 while held. Blend reaches
  about 0.42 at 0.10 s, 0.67 at 0.20 s, 0.94 at 0.50 s, near 1 at 1 s.
- Radius equals 0.205 m times profile times stretch times blend. A tap
  at 0.15 s caps blend near 0.56, so peak radius sits near 0.10 m.
- Spine holds 46 samples, one commit per 0.20 m of tip travel, so a full
  body spans about 9.2 m. Filling it takes sustained tip travel.
- Figure-eight phase advances at 2.55 rad/s, one cycle near 2.46 s.
  A short tap shows only the first reach outward from the hand.
- Alpha equals clamp01(blend times 1.3), so early frames also fade in.

Aim:
- Target equals hand plus camera forward times reach 2.5 m, plus camera
  right times swing a (amplitude about 2.14 m), plus camera up times
  swing b (amplitude about 1.18 m), plus 0.34 m lift.
- The swing plane faces the camera, so a held ribbon reads broadside.
  Early travel runs away from the hand along the aim, so a tap body
  foreshortens toward a dot. ribbon.js comments flag this exact trap
  for the throw: end-on length reads as almost nothing.
- A stiff spring (k 210, damping ratio 0.92) drives the tip, h capped
  at 1/60 s. The body records where the tip has been, giving lag.

Release:
- Head steers onto aim plus 0.18 lift at rate 5.5/s, thrust 62 decaying
  fast, speed capped at 21 m/s, gravity on, drag on.
- Tail drains at TAIL_LIFE 1.25 s across 46 samples, rate climbing with
  throw time. Ground hit pins the head, fires a wide low spray fan,
  and drains at rate 7.0, clearing 46 samples in about 0.18 s.
- Release also fires a 70 droplet burst off the body. Spray albedo from
  Step 6 reads 0.70, 0.49, 0.29. A tap still leaves that burst plus a
  short foreshortened body: a tiny pale puff matches the design exactly.
- Ribbon declares zero spell lights by design. Milkiness is 0.14, the
  lowest of the five spells. Sweep uses 0.48, Bloom 0.42, Vortex 0.88.

Colour path in water.fragment.wgsl:
- Clear body colour comes from refracted sky LUT times transmit, plus
  amber scatterTint (deep 1.0, 0.34, 0.05; pale 1.0, 0.70, 0.32), plus
  slush mixed at milk times 0.85, plus foam, plus sky reflection capped
  at Fresnel 0.72 scaled by (1 minus milk times 0.88).
- At milk 0.14, slush mix is only 0.119 and sky reflection keeps 0.877
  of its strength. Over bright sand, pale amber scatter and sky
  reflection sit close to the background hue. Original blue over snow
  had hue separation for free. Step 6 removed that separation, and
  r7-025 already ranked Lash as thinnest body with lowest clipping risk.

## Evidence table

| Observation | Code cause | Reading |
|---|---|---|
| Tiny puff, cast twice | Tap gives blend under 0.67, short spine, release burst of 70 pale droplets | Artefact, repeatable on every tap |
| Pale colour | Milk 0.14, zero lights, sky reflection strong, amber over sand | Real contrast risk, size unknown while held |
| Other abilities read well | Edge triggered, milk 0.42 to 0.88, own lights | Lash alone needs hold time to exist |

## Smallest next diff proposal

Step zero is a gate re-shoot with zero code change. Apply the diff only
if the held shot still reads pale against sand.

One literal, one file, src/spells/ribbon.js line 622 in _writeStrand:

    water.setParams(s, PROFILE_TUBE, 0.14, clamp01(this.blend * 1.3), n);
    water.setParams(s, PROFILE_TUBE, 0.40, clamp01(this.blend * 1.3), n);

Why this lever:
- Milkiness is a per-strand parameter, so only Lash changes. Shared
  water shader, other spells, uniforms, and warmUp stay untouched.
- Slush mix rises 0.119 to 0.34, giving the body an opaque amber core.
- Scatter factor (0.55 plus 1.3 times milk) rises 0.73 to 1.07.
- Sky reflection scale falls 0.877 to 0.648, cutting pale washout.
- Alpha mix moves toward taper, raising face-on opacity.
- Radius, timing, aim, throw, spray, and score values stay original.
  Feel and silhouette stay as designed. Only body density changes.
- 0.40 sits beside Bloom 0.42 and Sweep 0.48, a proven range in this
  same shader at frozen exposure 0.105.

Hold radius and blend rate steady in this step. A second lever in the
same commit would hide which change fixed the read.

## NaN guards

- Proposed literal 0.40 is finite and enters multiplication and mix
  terms only. Zero new division, zero new damp call, zero new uniform.
- Existing guards stay load-bearing: release aim length uses
  hypot(...) || 1, splash speed uses || 1, _writeStrand guards tangent
  length under 1e-5 and frame length under 1e-4, segment length check
  dl > 1e-5 skips degenerate tangents, alpha passes through clamp01.
- dt path: main.js caps dtMs at 100 and freezeTime gives dt 0.
  expDamp at dt 0 returns current blend. Spring step h equals
  min(dt, 1/60), so dt 0 moves nothing. Phase, score, shed, and tail
  drain all advance by dt and stay still at dt 0.
- Residual risk stays original: a NaN dt or NaN hand position would
  poison tip and blend for the life of the cast. rAF timestamps and
  the capped dtMs keep dt finite in practice. Any future dt hardening
  belongs in spellSystem.update as one finite check before dispatch,
  as its own commit with its own gate. Keep it out of this diff.

## Gate screenshots needed

Player POV in Anthony Chrome, clicked in, pointer locked, level aim,
open sand behind the character, default settings.

1. Held shot: press and hold 2 for a full 2 s, screenshot while still
   holding. Pass means a broadside amber figure-eight arc spans a
   large part of frame width, body hue separates from sand, head and
   tail taper clean, spray sheds off the body.
2. Release shot: from the same hold, release and screenshot about
   0.3 s later, aim level or slightly up. Pass means the thrown body
   arcs away on a curve with visible length before splash.
3. Tap control, optional: one quick tap of 2, screenshot at once.
   Expected result is the tiny pale puff. This frame proves the
   artefact reading and closes the question.
4. Idle frame after drain: sand, character, and track match the green
   Step 6 shot. Zero black canvas, zero console shader errors.

Fail route: held shot pale or thin against sand triggers the one
literal diff, then repeat shots 1 and 2. Held shot strong means zero
code change and a hint wording note for later UI work: 2 lash (hold).

## Risks

- Milk 0.40 could read as opaque sand sausage and lose the clear
  stream feel. The 0.40 value beside Bloom 0.42 limits that risk.
- Scatter and foam red could clip toward pale yellow at sun-facing
  crests, per r7-025 amber headroom warning. Watch crest cores in
  shot 1. Trim route is milk 0.32 before touching shared shader tints.
- Screenshot timing stays fragile: release plus ground hit drains the
  body in about 0.18 s. Aim level for shot 2 or the frame proves little.
- Pointer lock loss mid-hold throws the ribbon at once. A gate frame
  taken after a focus change shows a thrown or drained body.
- Shared palette: Lash at milk 0.40 joins the same density family as
  Surge and Blow. Per-spell hue split stays a later uniform step.

## Revert point

Last green: Step 6 commit 5040c4a per PROGRESS.md, gate passed with
Steps 4a and 5 on Dec 20. The proposed diff lands as its own commit.
Revert is one git revert of that commit, restoring milk 0.14, with
shader, uniforms, warmUp, and every other spell untouched throughout.
