# r8-012 Lash visibility: employee 12

## Verdict first

Split verdict. Pale is a proven palette contrast defect. Tiny is a capture artefact until a held shot proves otherwise.

Evidence for pale: Step 6 changed the shared water palette in `src/shaders/water.fragment.wgsl` and left Lash milkiness at the original clear water value 0.14 at `src/spells/ribbon.js:622`. The r7-021 spells note proposed 0.34 for this exact row and warned the thin fast stream would suffer first. That row never landed. Every other spell got a milkiness lift or already sat high. Lash kept the lowest value in the set.

Evidence for tiny as artefact: `ribbon.js`, `spellSystem.js`, and `input.js` carry zero Step 6 edits in the working tree. Timing, aim, radius, and hold behaviour match the original line for line. A tap cast plus a late still gives a small puff by design, maths below. Two casts in stills prove the spell fires. They say nothing about held size.

## Teach-back of the original mechanism

Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-021-6-spells.md, `src/spells/ribbon.js` in full, `src/spells/spellSystem.js` dispatch, `src/core/input.js` key handling, `src/shaders/water.fragment.wgsl` body terms.

Hold behaviour:
- Key 2 is a hold. `input.js:100` sets `spellHeld2` on keydown, `input.js:106` clears it on keyup. `spellSystem.js` `_dispatch()` polls the flag every frame and calls `holdRibbon()`. Keydown edge triggers `ribbon.trigger()`. Keyup calls `ribbon.release()`.
- `cast(2)` from console calls `holdRibbon(true)` with no matching release. The next dispatch poll releases it unless `debugRibbon` holds it. Console taps give one frame of hold. Gate shots must use the real key.
- Blur clears `spellHeld2` at `input.js:56` and `input.js:112`. A focus loss mid hold throws the body early.

Aim behaviour:
- Tip target sits 2.5 m from the hand along camera forward, `ribbon.js:280`, plus a figure-eight in the camera right and up plane. Side swing amplitude reaches about 2.14 m. Vertical swing reaches about 1.18 m. Phase rate is 2.55 rad/s at `ribbon.js:253`, so one full eight takes about 2.46 s.
- A stiff spring, k 210, near critical damping, chases the target. The body is the recorded path of the tip. Samples commit every 0.20 m of tip travel, `STEP` at `ribbon.js:28`. Spine holds 46 samples, `SAMPLES` at `ribbon.js:26`, so full length reaches about 9.2 m of path.
- Full spine needs sustained tip travel. At figure-eight tip speeds the body fills over roughly 1.5 to 2.5 s of hold. A short tap records a short spine.
- Radius peaks at `RADIUS` 0.205 m, `ribbon.js:52`, scaled by profile taper, speed stretch 0.55 to 1.35, and blend. Fast tip sections stretch thin on purpose.

Timing behaviour:
- Blend eases toward 1 at rate 5.5/s while held, `ribbon.js:221`. Blend reaches 90 percent at about 0.42 s. Radius scales with blend, so early frames show a thin cord near the hand.
- Release throws the body. Head steers onto camera aim over about a fifth of a second, thrusts, caps at 21 m/s, arcs under gravity. Tail drains at `TAIL_LIFE` 1.25 s spread over 46 samples, faster as throw time grows.
- Ground hit splashes. Head pins, spray fan fires, tail drain rate jumps to 7.0. A full 46 sample body drains in about 0.18 s after splash. A still taken half a second after splash shows spray alone. Spray reads as a small pale puff. That matches the reported stills.
- Shed spray runs at 130 droplets per second while held. Release burst adds 70. Splash adds 280 to 470. Puff alone in frame means body already drained or blend still ramping.

Colour behaviour, the pale half:
- Body colour comes from `water.fragment.wgsl`. Path length keys off radius. Face-on path at radius 0.15 m is about 0.19 m. Transmit through `WATER_ABSORB` vec3f(0.30, 1.05, 3.30) gives about (0.95, 0.82, 0.54). Mild amber. Thin sections transmit even more evenly.
- Behind the body, refraction samples the sky LUT only. Terrain never enters the refraction term. Over golden sand the eye compares a pale sky tinted cord against bright sand. Hue contrast collapsed when the palette moved from blue over white snow to amber over gold sand.
- Milkiness 0.14 gives slush mix 0.119, scatter factor 0.73, and Fresnel sky reflection kept at 0.877 strength. Silhouette stays mostly sky. Original design wanted clear bent water with zero spell light. Clear plus amber plus gold ground equals low contrast. That chain is the defect.

## Smallest next diff proposal

One numeric literal. One file. Zero logic change. Zero new identifiers.

File: `src/spells/ribbon.js`, line 622.

Old:
`water.setParams(s, PROFILE_TUBE, 0.14, clamp01(this.blend * 1.3), n);`

New:
`water.setParams(s, PROFILE_TUBE, 0.42, clamp01(this.blend * 1.3), n);`

Why 0.42, above the r7 proposal of 0.34: the landed palette went deeper than r7 proposed. Scatter tint deep end sits at vec3f(1.0, 0.34, 0.05) and absorption blue coefficient sits at 3.30. Sand ground also reads brighter in the passed gate shots than r7 assumed. Value 0.42 gives slush mix 0.357, scatter factor 1.10, Fresnel sky kept at 0.63. Body gains opaque spice fill while refraction and glint still read. Value 0.42 matches the original Bloom milkiness, a proven mid value in this shader.

Hold these frozen in the same commit: `RADIUS` 0.205, `STEP`, `SAMPLES`, blend rates, spring, throw values, spray counts, all shader literals, all other spell milkiness rows. Radius lift is the second knob and gets its own gate only if this shot still reads thin at full hold.

## NaN guards

- This diff touches zero dt code, zero division, zero damp calls. One literal feeds `vMilk` through the existing strand params path.
- Existing guards stay frozen: release aim length fallback `|| 1`, strand tangent fallback at `tl < 1e-5`, segment guard `dl > 1e-5` before tangent division, splash speed fallback `|| 1`, spring step clamp `h = Math.min(dt, 1 / 60)`.
- Controller dt guard from commit 4ebf2bc stays untouched. SNOWFLOW_NOTES records dt 0 feeding acceleration division, NaN camera roll, black canvas with live HUD. Keep this slice clear of main loop, controller, and camera timing.
- Milkiness 0.42 sits inside the shader range already exercised by Sweep, Bloom, and Vortex values. No new uniform, no warmUp change, no reserved WGSL word risk.

## Gate screenshot needed

Player POV in Anthony Chrome on the live link, after push. Three shots, one cast each:

1. Held shot. Aim level at a dune face, hold key 2 for a full 2.5 s, screenshot while still holding near the end of the hold. Pass: figure-eight arc spans wide across frame, body reads spice amber against sand, thick shoulder near head, taper to tail, score lines under low passes. Fail: cord still pale or thin at full blend and full spine.
2. Throw shot. Hold 2 s, release, screenshot about 0.3 s after release. Pass: body arcs away broadside, bend from the swing still visible in the tail, spray shear at release.
3. Splash shot. Same throw, screenshot at ground hit. Pass: low wide spray fan, wet mark, body pouring into impact point. A puff in this shot alone is correct behaviour after drain.
4. Regression check in the same session: keys 1, 3, 5 unchanged, terrain and character match the passed Step 6 gate, console shows zero shader errors, boot clears the loading screen at normal speed.

Shot 1 decides. Shots taken on tap casts or after release cannot judge this diff.

## Risks

- Muddy body. Milkiness fills with slush albedo vec3f(0.80, 0.53, 0.26). Too much fill over gold sand reads brown rope. First trim: 0.42 down to 0.34, the r7 value, same one line.
- Plastic surface. Milkiness raises roughness floor in the glint term. At 0.42 the highlight widens. Watch shot 1 for moulded tube read. Trim path same as above.
- Scatter clipping. Scatter factor rises from 0.73 to 1.10, a 50 percent lift, red channel heaviest. Sun behind the arc could clip to pale gold at the head. AgX shoulder absorbs some. Fail sign is flat white head with hue gone.
- Contrast against sky. Held arc crosses sky at the top lobe. Amber against deep blue sky reads strong. Risk sits low. Sand crossing is the hard case and shot 1 aims there on purpose.
- Scope creep. Radius, blend rate, and spray tweaks tempt in the same commit. Each one muddies the gate verdict. Hold the line at one literal.

## Revert point

Step 6 head, commit 5040c4a per PROGRESS.md chain, with Steps 4a, 5, 6 gate passed Dec 20 19:19 to 19:22 HKT. Revert means restoring 0.14 at `ribbon.js:622`, or reverting the one line commit whole. Zero state migration. Step 4b scarf work in `src/character/cloth.js` stays independent of this slice.
