# Employee 29, README and diff guard, round 5 study

Study only. No source, README, LICENSE, or package.json file was edited.
Sources read: pristine `~/workspace/snowflow-reference` README, LICENSE,
and package.json; the current SANDWORM copies of the same three files;
prior maps `29-readme.md` and `r2-29-readme.md`; round 3 debug notes
`r3-02`, `r3-03`, `r3-05`, and `r3-08`; COMPANY.md locked decisions.
Live greps rechecked the current tree before writing this note.

## 1. What the comparison shows

| File | Pristine reference | Current SANDWORM | Verdict |
|---|---|---|---|
| LICENSE | MIT, copyright 2026 Maksymilian Dendura, 21 lines | Byte identical, same sha256 `b108a767...0453` | Keep untouched forever |
| package.json | name `snowflow`, snow description, snow and graphics keywords, license MIT, Babylon ^9.18.0, Vite ^8.1.5 | name `sandworm`, fan-made description, sandworm, desert, game, fan-made keywords; version, scripts, license, dependencies unchanged | Correct scope for employee 29 |
| README.md | 273 lines: SNOWFLOW, live link, browser floor, controls, deep system write-up, measured performance, run steps, layout, assets and licences | 110 lines: SANDWORM, play link, objective, controls, v2 shader list, presets, browser needs, run steps, credits, fan-made note | Right shape for players, two credit gaps and one overclaim, see section 2 |

Tree scale, for diff guard context: reference `src/` has 94 files,
SANDWORM `src/` has 107 files, and most shared files differ. New trees
are `src/game/` and `src/worm/`, plus four worm shaders. That scale is
exactly why every future diff needs a guard pass against the reference,
file by file, instead of a skim of the final file.

## 2. Teach-back: licence and credit rules

Say these back before touching any public text:

1. **LICENSE is frozen.** MIT requires the copyright notice and the
   permission notice in all copies or substantial portions. The holder
   named there is Maksymilian Dendura. Nobody edits, re-dates, or adds
   a second name to that file. Anthony credit lives in the README.
2. **Handle and holder are two facts.** README credits Snow Flow by
   Noniv with the repo link `https://github.com/Noniv/snowflow_demo`.
   LICENSE names Maksymilian Dendura. Keep both spellings exactly as
   sourced. Never swap one for the other, and never guess a fuller name.
3. **package.json license field stays `MIT`.** It matches LICENSE.
   Name, description, and keywords are the only fields employee 29 may
   change. Scripts, version, and dependency ranges belong to release.
4. **Dependency licences get named.** The pristine README states the
   runtime dependencies `@babylonjs/core` and `@babylonjs/materials`
   are Apache-2.0, and the build dependency Vite is MIT and does not
   ship in the output. The current SANDWORM README dropped both lines.
   Restore them in the credits area. Versions come from package.json:
   Babylon ^9.18.0, Vite ^8.1.5.
5. **Fan-made note stays verbatim in meaning.** Fan-made,
   non-commercial, no affiliation with the Dune rights holders, no
   Dune logos, film stills, book text, or copied assets. This note
   covers the Dune side. The MIT credit covers the engine side. One
   never substitutes for the other.
6. **Fix the overclaim.** Current README says "All art and code in
   this game are original." The engine is derived from Snow Flow under
   MIT, per COMPANY.md decision 1 and the credit two paragraphs above
   that line. Safer wording: new game code, worm, rider styling, and
   desert art direction are original to this project, built on the
   credited Snow Flow engine, with no copied Dune assets.
7. **No borrowed proof.** Pristine performance numbers (3.22 ms GPU
   frame, RTX 5070 Ti, 2560x1440) describe Snow Flow. They never move
   into the SANDWORM README. SANDWORM claims need SANDWORM measurements
   with machine, resolution, preset, and date attached.
8. **New assets restart the check.** Any future model, font, sound, or
   texture needs its licence recorded and a README credit line before
   it ships. Prior map `23-tripo.md` already sets that gate for GLBs.

## 3. Diff guard checklist

Run this on every proposed diff against `~/workspace/snowflow-reference`
plus the last known good SANDWORM state. One failed box sends the diff
back to its owner with the failing line cited.

### 3a. Structural rewrite rejection criteria

COMPANY.md decision 1: keep the Snow Flow engine, transform theme and
mechanics, no rewrite. Reject, or escalate to the CEO, when a diff:

- [ ] Moves, renames, deletes, or splits a reference file, or adds a
      parallel implementation of a system that already exists.
- [ ] Changes frame order in `src/main.js`, pass order in the post
      chain, or warm-up and loading order, without a written reason
      tied to a reproduced bug. Only the CEO edits `src/main.js`.
- [ ] Renames or retypes a uniform, varying, attribute, sampler,
      include, exported class, public field, or function signature
      that other files already call.
- [ ] Changes a texture format, buffer size, capacity constant, or
      layout row count in one place while a second place still derives
      from the old value. Coupled constants move together or stay put.
- [ ] Rewrites working math (noise, shading, cloth solve, camera damp,
      heightfield) when the mission asked for palette, constants, or
      labels. Colour work touches colour lines.
- [ ] Adds per-frame allocation, a new render pass, a new fullscreen
      quad, or a material with depth write, without a screenshot and a
      frame cost attached.
- [ ] Touches files outside the employee ownership list, or edits
      LICENSE, or edits package.json beyond name and description.
- [ ] Arrives with no reference mapping: owner cannot point at the
      pristine lines each hunk came from. Unmapped hunks get rejected
      until mapped.
- [ ] Claims "build passes" as shader proof. WGSL compiles at runtime
      in Babylon. Build success proves bundling only.

Acceptable without escalation: palette and constant tuning inside
owned files, renamed labels, additive modules under `src/game/` or
`src/worm/`, and a one-line bug fix with the failing line cited.

### 3b. Reserved WGSL words

- [ ] Scan every new identifier in the diff against the WGSL keyword
      and reserved word lists. Names to grep first, from this
      project history and the spec list: `patch`, `sample`, `filter`,
      `binding`, `groupshared`, `layout`, `smooth`, `varying`,
      `attribute`, `resource`, `shared`, `restrict`, `readonly`,
      `writeonly`, `static`, `extern`, `inline`, `namespace`, `this`,
      `super`, `type`, `where`, `with`, `yield`, `async`, `await`.
- [ ] Case history: round 2 sand code declared `let patch` in
      `snow.fragment.wgsl`. `patch` is reserved, so the snow material
      fails validation and loading stalls on a black frame
      (`r3-02`, `r3-03`). Current tree check: no `let patch` remains,
      and `lib/terrain.wgsl:226` documents the trap, naming `scour`
      as the safe word. Keep that comment.
- [ ] Comments may use reserved words freely. Declarations, parameters,
      struct fields, and function names may not.
- [ ] New helper names get checked against lib includes too, since
      include expansion shares one namespace per shader. A name defined
      twice after expansion fails compile the same way.

### 3c. dt rules

- [ ] dt is seconds, finite, and greater than zero at every `update`
      that divides by it, damps with it, or integrates with it.
- [ ] Clamp the top end (controller uses `Math.min(dt, 1 / 30)`,
      objectives clamp to 0.1 s) and guard the bottom end. A top clamp
      alone still passes dt 0 and NaN straight through.
- [ ] Every division by dt or by a dt-derived step carries an explicit
      guard, matching the existing `velocity.y` pattern:
      `h > 0 ? delta / h : 0`.
- [ ] Gate state, never time. Pausing the game by feeding dt 0 into a
      live controller is banned. Gate speed, input, or the clock
      instead, or early-return before any state mutation.
- [ ] NaN is sticky. `Scalar.Clamp`, `expDamp`, and `dampAsym` pass
      NaN through, and one NaN frame poisons lean, carve, camera roll,
      cloth targets, and wake amplitude for the whole session
      (`r3-08`).
- [ ] Live case still open in the current tree: `src/main.js:322`
      passes `gameDt = started ? dt : 0` into `character.update`, and
      `src/character/controller.js:210-211` divides by `h` with no
      guard, while line 204 guards `velocity.y`. Title frames make
      acceleration NaN before the first click. Shot mode hides it
      because `started` begins true. Any dt diff must test the plain
      load path: title frames first, click second, values finite.
- [ ] Tab switch, title screen, restart, and first frame after load
      each get one manual check after any timing change.

### 3d. Uniform wiring

Three-way match, every time, per material instance:

- [ ] Declared in WGSL: `uniform name: type;` inside the uniforms
      struct, with the type the JS setter will send.
- [ ] Listed in JS: the name sits in that material uniforms array, or
      in the shared constant list the material spreads in, such as
      `SPELL_LIGHT_UNIFORMS` for the terrain spell lights.
- [ ] Set every frame or in `onApply`: `setFloat`, `setVector2`,
      `setVector3`, `setMatrix`, or `setTexture` matching the declared
      type, fed from settings or state that exists at first render.
- [ ] Declaration order and JS list order agree, so the uniform buffer
      layout cannot shuffle (`r3-05` verified this across post passes).
- [ ] Zero is a safe value, or the setter is proven to run before the
      first draw. Case history: `warmGrade` 0 is neutral by design,
      while `invRes` 0 divides into NaN grain and poisons the frame.
      New uniforms state their zero behaviour in the report.
- [ ] Depth, prepass, and shadow variants of the same mesh get the
      same check. A uniform wired in the colour pass and missing in a
      depth pass still breaks that pass.
- [ ] Worked examples now wired correctly in the current tree:
      `wormTime` declared in `worm.vertex.wgsl:51`, listed at
      `src/worm/worm.js:297`, set at `worm.js:1012`; `dustAmount` in
      sky shader, list, and setter (`sky.js:140`, `sky.js:398`);
      `glintIntensity` across terrain, spray, wake, water, and crystal
      materials with matching setters; `warmGrade` in tonemap plus
      `postChain.js:178` and `postChain.js:349`. Copy this shape.

## 4. README step plan

Execute in order, one small diff, CEO review at the end:

1. Freeze check: `cmp LICENSE ../snowflow-reference/LICENSE` and a
   package.json diff limited to name, description, keywords. Stop if
   either moved.
2. Re-verify facts from code before writing: objective 12 blooms and
   120 seconds from `src/game/objectives.js` (`SPICE_GOAL`,
   `TIME_LIMIT`), controls from input, HUD, touch, and index.html,
   presets and Medium default from `src/core/settings.js` and the
   `sandworm-quality` storage key, play link live fetch.
3. Fix the originality line per rule 6 in section 2. Keep the Noniv
   credit, repo link, and LICENSE pointer in the same edit.
4. Restore dependency licence lines: Babylon core and materials,
   Apache-2.0, runtime; Vite, MIT, build only. One short paragraph
   under Credits.
5. Add a short debug section, only with params verified in
   `src/main.js`: `?debug=1` opens the debug panel, `?safe=1` forces
   original Snow Flow sun, exposure, and post values, `?shot=1`
   auto-rides for repeatable captures. State plainly that these are
   for bug reports, and ask reporters for browser, GPU, preset, and
   console errors.
6. Keep browser needs honest against the pristine floor: WebGPU
   desktop browser, Chrome or Edge current, hardware acceleration on,
   no WebGL fallback, boot screen names the failing stage.
7. Style pass: no em dashes, no banned negative pattern, short lines,
   controls table matches code key for key, ability names match HUD.
8. Final greps before handoff: em dash scan, Noniv credit present,
   MIT lines present, fan-made note present, play link present,
   LICENSE diff empty, package.json valid JSON.
9. Report to CEO with the diff summary and any fact that code and
   README still disagree on. Release and Vercel checks stay with
   employee 30.

## 5. Open flags for the CEO

- The dt 0 NaN chain in section 3c is still live in the current tree.
  README debug text helps reporters, and the guard fix itself belongs
  to the controller and main owners.
- README v2 shader claims describe round 2 missions. After the black
  scene fix lands and a real screenshot exists, trim any effect that
  did not survive integration.
- No SANDWORM performance numbers exist yet. README stays silent on
  frame times until measured on named hardware.
