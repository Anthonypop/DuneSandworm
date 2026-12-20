# Employee 29 Cross-Check: Diff Guard Review, Step 2 Palette r4-09 + r4-12

Scope: read-only diff guard review of the two Step 2 palette proposals,
`r4-09-sand-palette.md` (8 changed lines) and `r4-12-sky.md` (10 changed
lines), judged against the rejection rules in `r4-29-diff-guard.md`.
Sources live in `~/workspace/DuneSandworm-clean/docs/company/`.
Checked against the pristine reference `~/workspace/snowflow-reference`
and the current clean tree, where both diffs already sit applied.
Only this note was written. No code edited.

## Verdict

Approve 11 lines as written. Reject 5 lines. Approve 2 lines only with
corrected values listed below. Total reviewed: 18 lines.

The clean tree already carries 17 of the 18 proposed lines, including
every rejected line except the comment rewrite. A Step 2 gate screenshot
taken on the tree as it stands would judge palette plus a cirrus
coverage change plus a mismatched ridge and bounce pair. Fix or waive
the rejected lines before the gate, per the CEO actions at the end.

## r4-09 sand palette: approve all 8 lines

Every line is a numeric literal swap on an existing line. Zero new
identifiers, zero logic, zero mix weight, zero roughness, zero thickness
change. Rules 1, 4, 5, and 6 pass. The report names its files and shows
the line map first, so rules 2 and 3 pass.

| Line | Change | Verdict | Reason |
|---|---|---|---|
| snow.fragment.wgsl 320 | base albedo to vec3f(0.62, 0.42, 0.24) | APPROVE | Red led channel order, headroom under the frozen sun |
| snow.fragment.wgsl 326 | compressed to vec3f(0.46, 0.30, 0.165) | APPROVE | Darker than base in every channel, mix weight 0.85 held |
| snow.fragment.wgsl 331 | ice channel to vec3f(0.34, 0.22, 0.13) | APPROVE | Dark damp sand reading, gloss question stays a later diff |
| snow.fragment.wgsl 341 | rock pair to vec3f(0.045, 0.035, 0.028) and vec3f(0.11, 0.085, 0.065) | APPROVE | Warm brown grey, still darkest material in frame |
| snow.fragment.wgsl 371 | loose berm to vec3f(0.70, 0.49, 0.29) | APPROVE | Brightest sand state, berms stay readable against trench |
| snow.fragment.wgsl 511 | caveTint endpoint to vec3f(0.98, 0.66, 0.42) | APPROVE | Warm hollow tint, tie with shading line 88 preserved |
| lib/shading.wgsl 87 | shallowTint to vec3f(1.0, 0.90, 0.76) | APPROVE | Gentle warm thin edge transmission |
| lib/shading.wgsl 88 | deepTint to vec3f(0.98, 0.66, 0.42) | APPROVE | Identical triple to snow line 511, tie intact |

Brightness ordering verified with Rec.709 luminance: loose 0.520, base
0.450, compressed 0.324, ice channel 0.239, rock light 0.089, rock dark
0.037. The original ordering survives, so trail reading logic holds.
Every triple runs red ahead of green ahead of blue. The double warm
watch item in r4-09 section 4 stands: if drift lips blow out orange at
the gate, pull the two shading tints back first, keeping snow 511 equal
to shading 88.

Zero lines in `lib/terrain.wgsl` is correct. That file holds height,
mask, and fade constants only.

## r4-12 sky: 3 approve, 5 reject, 2 correct then approve

| Line | Change | Verdict | Reason |
|---|---|---|---|
| lib/atmosphere.wgsl 255 | grazing tint to vec3f(1.06, 1.0, 0.90) | APPROVE | Mirror of the cool tint, same magnitude, warm direction, weight 0.82 held |
| sky.fragment.wgsl 52 | ridge rock to vec3f(0.075, 0.058, 0.042) | APPROVE | Sits inside the terrain rock range from r4-09, luminance 0.061 between 0.037 and 0.089 |
| sky.fragment.wgsl 197 | cirrus base to vec3f(0.62, 0.58, 0.52) | APPROVE | Warm pale grey, blue lead removed, sunlit mix held |
| sky.fragment.wgsl 53 | ridge sand to vec3f(0.62, 0.45, 0.28) | REJECT as written, approve corrected | Value assumes a sand albedo employee 9 did not land. See coordination catch |
| sky.js 387 | bounce albedo to [0.60, 0.44, 0.27], renamed | REJECT as written, approve corrected value | Same assumed albedo, plus rename churn. See coordination catch |
| sky.js 256 to 258 | three SNOW_ALBEDO use sites renamed to SAND_ALBEDO | REJECT | Rule 4 structural change, zero pixel effect. Author already marked the rename hunk droppable |
| sky.js 357 | cloudAmount 0.55 to 0.35 | REJECT from Step 2 | Coverage change inside a colour constants diff, rule 1. Thinner cirrus confounds the palette gate read. Land it as its own small diff with its own screenshot |
| sky.js 386 | comment rewrite above the albedo constant | REJECT from Step 2 | Rule 4 comment rewrite. Belongs in the comment only pass r4-09 already flags. The clean tree kept the original comment, which matches this verdict and leaves one stale snow comment to fix in that pass |

## Coordination catch: ridge and bounce use the wrong sand

r4-12 assumed terrain sand vec3f(0.62, 0.45, 0.28) and set its own
coordination rule: if employee 9 lands a different base, scale bounce
to 0.97 times theirs and use their exact vec3 on the ridge line.
Employee 9 landed vec3f(0.62, 0.42, 0.24). The rule never got applied.

- Ridge sand as written runs green +0.03 and blue +0.04 over terrain
  sand, blue 16.7 percent high. Luminance 0.474 against terrain 0.450.
  Ridge faces will read paler and cooler than the ground they meet,
  exactly the horizon seam r4-12 section on risks warns about.
- Bounce as written divided by employee 9 sand gives ratios 0.968,
  1.048, 1.125. Green and blue bounce exceed the ground albedo feeding
  them. Original snow ratios were 0.971, 0.972, 0.963, all under 1.
- Corrected values: ridge sand vec3f(0.62, 0.42, 0.24), identical to
  snow line 320. Bounce [0.60, 0.41, 0.23], which is 0.97 times
  employee 9 sand rounded, ratios 0.968, 0.976, 0.958.

## Guard checks across both diffs

- Files touched: 5 source files, snow.fragment.wgsl, lib/shading.wgsl,
  sky.js, lib/atmosphere.wgsl, sky.fragment.wgsl. Every file is named
  in its report before landing. Rule 2 pass.
- Frozen systems: settings.js untouched in the clean tree. Sun defaults
  verified in place: sunAzimuth 118, sunElevation 13.0, sunIntensity
  4.2, sunTempWarm 1.0, exposure 0.105. Post, shadows, camera, frame
  loop untouched. Rules 6 and 7 pass.
- Whitespace: `git diff --check` clean, and the applied diff shows
  value lines only, 17 changed source lines total across the 5 files.
  Rule 5 pass.
- WGSL reserved words: zero new identifiers in either WGSL diff, so
  zero new reserved word risk. The JS rename is the only new name in
  either proposal, and it is rejected above on rule 4 grounds.
- Licence and credit: LICENSE sha256 in the clean tree matches the
  r4-29 reference value
  `b108a76735ab7cc0eab686fc3e85ca668bdb8866977093846d01bac5b6440453`.
  Rules 9 and 10 pass. The package-lock.json churn in the clean tree
  predates Step 2 and stays under the r4-29 Option A or B call.
- Applied state: clean tree diff against pristine shows exactly the
  Step 1 files plus the 5 Step 2 source files. No extra file rode
  along. The one proposed line missing from the tree is the sky.js
  comment rewrite, rejected above anyway.

## CEO actions before the Step 2 gate screenshot

1. Correct sky.fragment.wgsl line 53 to vec3f(0.62, 0.42, 0.24).
2. Correct sky.js line 387 bounce value to [0.60, 0.41, 0.23].
3. Restore cloudAmount to 0.55 at sky.js line 357, or record an
   explicit waiver and judge cirrus coverage inside the palette gate.
4. Drop the SAND_ALBEDO rename back to SNOW_ALBEDO at all 4 sites, or
   record a rule 4 waiver. Either way the stale snow comment above the
   constant joins the comment only pass after the gate.
5. Then run the gate: parent screenshot in Anthony Chrome, sand
   rendering, character moving, revert point 25e6800 held until then.
   Build output alone never counts, rule 13.

With actions 1 to 4 done or waived on record, Diff Guard approves the
Step 2 palette diff for the gate.
