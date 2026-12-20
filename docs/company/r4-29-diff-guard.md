# Employee 29, Diff Guard, Round 4 SANDWORM

Date checked: 2026-12-20 HKT.
Tree checked: `~/workspace/DuneSandworm-clean`.
Pristine reference: `~/workspace/snowflow-reference`.
Plan read first: `COMPANY.md` in the clean tree.

## Verdict

Step 1 fails the strict claim of exactly three changed files.
Four tracked files differ from the pristine reference.
Three files carry the intended step 1 edits.
The fourth file, `package-lock.json`, carries a mechanical lockfile regeneration.
LICENSE is untouched.
Credit for Snow Flow by Noniv is present at the top of README.md.
All 94 files under `src/` are byte identical to the reference.
`vite.config.js` and `.gitignore` are byte identical to the reference.

The game code itself is a clean 1:1 copy. The claim wording needs one correction, listed under Required fix below.

## Verification evidence

### Method

Commands run from `~/workspace`:

```sh
diff -rq --exclude=node_modules --exclude=dist --exclude=docs --exclude=COMPANY.md --exclude=.git snowflow-reference DuneSandworm-clean
diff -rq snowflow-reference/src DuneSandworm-clean/src
sha256sum snowflow-reference/LICENSE DuneSandworm-clean/LICENSE
cmp snowflow-reference/LICENSE DuneSandworm-clean/LICENSE
git -C DuneSandworm-clean diff --stat
git -C DuneSandworm-clean status --short
```

Exclusions, with reasons:

- `node_modules/` and `dist/`: build and install output, both listed in `.gitignore`, absent from the reference tree.
- `COMPANY.md` and `docs/`: round 4 company paperwork, untracked in git, outside the game code. This report itself lands in `docs/company/`.
- `.git/`: repository metadata.

### Result of the tree diff

Exactly four differing files were reported:

```text
Files snowflow-reference/README.md and DuneSandworm-clean/README.md differ
Files snowflow-reference/index.html and DuneSandworm-clean/index.html differ
Files snowflow-reference/package-lock.json and DuneSandworm-clean/package-lock.json differ
Files snowflow-reference/package.json and DuneSandworm-clean/package.json differ
```

Git agrees. Both trees sit at reference commit `5450397 Init`, and `git diff --stat` in the clean tree reports 4 files changed, 10 insertions, 34 deletions. `git status --short` shows those same four files modified, plus `COMPANY.md` untracked.

### The three intended edits

1. `package.json`, one line: `"name": "snowflow"` became `"name": "dunesandworm"`. Version, description, scripts and dependencies unchanged.
2. `index.html`, one line: `<title>SNOWFLOW</title>` became `<title>SANDWORM step 1 snowflow copy</title>`. Every other line, including all CSS, unchanged.
3. `README.md`, six lines added at the top, zero lines removed:

```text
# SANDWORM, step 1: Snow Flow 1:1 copy

This branch is an exact copy of Snow Flow by Noniv (MIT licence, LICENSE kept), pushed unchanged except package name, page title, and this note. It proves the original code renders and plays through this repo and Vercel before any sand changes land. Original README follows.

---
```

The original README follows in full below that note.

### The fourth file: package-lock.json

Line level diff of `package-lock.json` shows two kinds of change:

- Two `"name"` fields changed from `snowflow` to `dunesandworm`, mirroring the `package.json` rename.
- Ten `"libc"` arrays removed, six holding `glibc` and four holding `musl`, inside optional platform dependency entries. This pattern matches an npm install run on a machine whose npm version writes lockfiles without `libc` fields.

No dependency version changed. No dependency was added or removed. The risk to gameplay is nil. The risk to the step 1 claim is real, because the claim says exactly three files.

### LICENSE check

```text
b108a76735ab7cc0eab686fc3e85ca668bdb8866977093846d01bac5b6440453  snowflow-reference/LICENSE
b108a76735ab7cc0eab686fc3e85ca668bdb8866977093846d01bac5b6440453  DuneSandworm-clean/LICENSE
```

`cmp` reports the two files identical. The licence text keeps the MIT terms and the line `Copyright (c) 2026 Maksymilian Dendura`.

### Credit check

Credit is present in two places:

- README.md line 3 names Snow Flow by Noniv, states the MIT licence, and states LICENSE is kept.
- LICENSE itself carries the original copyright holder.

One wording nit for the CEO: README line 3 says the copy was "pushed unchanged except package name, page title, and this note". The lockfile regeneration makes that sentence inaccurate as written. Fix the sentence or restore the lockfile, per Required fix.

### Source tree check

- File count under `src/`: 94 in the reference, 94 in the clean tree.
- `diff -rq` on `src/`: no differences reported. Every JS file and every WGSL shader matches the reference byte for byte.
- `vite.config.js`: identical.
- `.gitignore`: identical.

## Required fix, CEO picks one

Option A, keep the lockfile consistent: amend `COMPANY.md` step 1 and README line 3 to say three intended edits plus a mechanical `package-lock.json` regeneration. The revert point commit stays as pushed.

Option B, restore the strict three file claim: restore `package-lock.json` from the pristine reference byte for byte, accept the stale `snowflow` name inside the lockfile, and note that the next `npm install` will rewrite it again. Any future install then needs the same restore step before commit, or the claim breaks again.

Diff Guard recommendation: Option A. A lockfile that matches `package.json` is the healthier repo state, and the honest sentence costs nothing. Option B buys a prettier claim and a recurring trap.

Until one option lands, Diff Guard status for step 1 is: code copy PASS, three file claim FAIL, LICENSE PASS, credit PASS.

## Rejection rules for later diffs

These rules apply to every step 2 and step 3 diff. A diff that trips any rule gets rejected and redone smaller, per the revert discipline in `COMPANY.md`.

### Scope rules

1. One system per diff, matching the roster row that owns it. A palette diff touches colour constants only. A text reskin touches strings and CSS only. Mixed diffs get split or rejected.
2. Every changed file must be named in the employee report before the diff lands, with the reason for each file. A changed file missing from the report is an automatic rejection.
3. The employee report must show the line by line map of the original Snow Flow file first. A diff arriving without that map gets rejected unread.
4. Structural rewrites get rejected: renamed functions, moved code blocks, new abstractions, reformatting passes, import reordering, line ending changes, and comment rewrites all count as structural. Small diffs change values, strings, or add one new module. Nothing else.
5. Whitespace only changes outside the edited lines get rejected. Editors must preserve the original formatting of every untouched line.
6. Frozen systems stay frozen until their step arrives: shadows and depth, post chain, camera rig, frame loop, and settings values outside the reviewed colour bearing list. A diff touching a frozen file before its step gets rejected.
7. Settings diffs list every changed value with old value, new value, and reason. Sun values stay frozen during step 2, per roster row 12.
8. New code arrives as an added module only, steps 3e to 3h. Edits to existing files in those steps stay limited to the smallest hook the module needs, shown line by line in the report.

### Licence and credit rules

9. `LICENSE` never changes. Any diff touching it gets rejected on sight, and the sha256 in this report is the reference value: `b108a76735ab7cc0eab686fc3e85ca668bdb8866977093846d01bac5b6440453`.
10. The Noniv credit note stays at the top of README.md through every later README edit. Removing or burying the credit gets the diff rejected.
11. `package.json` and `package-lock.json` change only in a diff whose stated purpose includes dependency or name changes. Lockfile churn riding along inside a palette or gameplay diff gets rejected. Run installs with the lockfile restore step, or declare the lockfile change in the report up front.

### Verification rules

12. Every diff gets checked against the pristine reference tree, `~/workspace/snowflow-reference`, plus the last green commit. The check is `diff -rq` with the exclusions used in this report, followed by a line level read of every differing file.
13. Build success alone never counts as playable. Each step needs the parent screenshot in Anthony Chrome showing the scene rendering, per `COMPANY.md`. A diff claiming green status on build output alone gets rejected.
14. Any step that breaks render reverts to the last green commit and gets redone smaller. Stacking a fix on top of a broken step gets rejected.
15. Changed strings get verified in the built output before the gate screenshot, per roster row 27. A title or HUD diff whose new string is missing from `dist/` gets rejected as unshipped.
16. Reports use no em dashes and avoid the banned negative parallelism phrasing, per `COMPANY.md`. Reports that break the house style get sent back for a rewrite. The code diff itself stays judged on code rules.

### Size guide

A healthy step 2 or step 3 diff reads in one sitting: a handful of files, each hunk explainable in one sentence. A diff needing a second sitting gets split. Diff Guard can ask for the split at any size, and the burden of proof sits with the larger diff.

## Reserved WGSL word checklist

WGSL reserves words that must never appear as identifiers in a shader module. A new variable, function, struct, or field named with a reserved word fails shader compilation, and the failure can surface as a black screen with the error buried in the console. Every shader diff in steps 2 to 4 gets checked against this list before the screenshot gate.

### How to check a shader diff

- [ ] List every new identifier the diff introduces: variables, functions, structs, struct fields, constants.
- [ ] Check each name against the keyword list and the reserved word list below.
- [ ] Check each name against the predeclared name traps below. Shadowing a built in function compiles in some scopes and then breaks calls later in the same scope, so new shadowing gets rejected even when the compiler accepts it.
- [ ] Grep the full shader tree for the new name to confirm no collision with an existing declaration in an included lib file.
- [ ] Confirm the screenshot gate shows the scene rendering, since a WGSL compile failure can leave a running page with a black canvas.

### Keywords, 26, never usable as identifiers

`alias` `break` `case` `const` `const_assert` `continue` `continuing` `default` `diagnostic` `discard` `else` `enable` `false` `fn` `for` `if` `let` `loop` `override` `requires` `return` `struct` `switch` `true` `var` `while`

### Reserved words, 146, never usable as identifiers

`NULL` `Self` `abstract` `active` `alignas` `alignof` `as` `asm` `asm_fragment` `async` `attribute` `auto` `await` `become` `cast` `catch` `class` `co_await` `co_return` `co_yield` `coherent` `column_major` `common` `compile` `compile_fragment` `concept` `const_cast` `consteval` `constexpr` `constinit` `crate` `debugger` `decltype` `delete` `demote` `demote_to_helper` `do` `dynamic_cast` `enum` `explicit` `export` `extends` `extern` `external` `fallthrough` `filter` `final` `finally` `friend` `from` `fxgroup` `get` `goto` `groupshared` `highp` `impl` `implements` `import` `inline` `instanceof` `interface` `layout` `lowp` `macro` `macro_rules` `match` `mediump` `meta` `mod` `module` `move` `mut` `mutable` `namespace` `new` `nil` `noexcept` `noinline` `nointerpolation` `non_coherent` `noncoherent` `noperspective` `null` `nullptr` `of` `operator` `package` `packoffset` `partition` `pass` `patch` `pixelfragment` `precise` `precision` `premerge` `priv` `protected` `pub` `public` `readonly` `ref` `regardless` `register` `reinterpret_cast` `require` `resource` `restrict` `self` `set` `shared` `sizeof` `smooth` `snorm` `static` `static_assert` `static_cast` `std` `subroutine` `super` `target` `template` `this` `thread_local` `throw` `trait` `try` `type` `typedef` `typeid` `typename` `typeof` `union` `unless` `unorm` `unsafe` `unsized` `use` `using` `varying` `virtual` `volatile` `wgsl` `where` `with` `writeonly` `yield`

Extra caution word: `binding_array` appears on older reserved lists and in some compiler keyword tables. Treat it as reserved in this project.

### High risk names for this project

These reserved words look like natural names for sand, worm, and spell work. Each one will break compilation as an identifier. Pick a longer name instead.

- `filter` for a sand or colour filter. Use `sandFilter` or `gradeFilter`.
- `smooth` for a smoothing factor. Use `smoothAmt` or `smoothing`.
- `match` for a colour match. Use `colourMatch`.
- `move` for worm movement. Use `wormMove` or `travel`.
- `pass` for a render pass. Use `sandPass` or `wormPass`.
- `patch` for a terrain patch. Use `dunePatch`.
- `active` for an active spell. Use `spellActive`.
- `shared` for shared uniforms. Use `sharedUniforms`.
- `static` for a fixed value. Use `const` with a descriptive name.
- `final` for a final colour. Use `finalColour`.
- `type` for a spell or material type. Use `spellType` or `matType`.
- `ref` for a reference value. Use `refValue`.
- `set` and `get` for accessors. Use `setSpice` and `getSpice` style names.
- `new`, `super`, `this`, `self` from JS habits. WGSL rejects all four.
- `sample` is a context dependent interpolation name. It works in `@interpolate(linear, sample)` position and causes confusion elsewhere. Avoid it as a variable name.
- `texture` and `sampler` are predeclared type names in WGSL grammar positions. Avoid both as variable names.

### Predeclared name traps

Built in functions and types share the namespace. New identifiers must avoid these names, because shadowing breaks later calls in the same scope:

`min` `max` `clamp` `mix` `step` `smoothstep` `pow` `exp` `exp2` `log` `log2` `sin` `cos` `tan` `asin` `acos` `atan` `atan2` `abs` `floor` `ceil` `fract` `sqrt` `inverseSqrt` `length` `distance` `normalize` `dot` `cross` `reflect` `refract` `textureSample` `textureLoad` `textureDimensions` `array` `vec2f` `vec3f` `vec4f` `mat3x3f` `mat4x4f` `f32` `i32` `u32` `bool`

Existing code note: the original shaders already declare `let step` in three places, `src/shaders/lib/ridge.wgsl` lines 168 and 258, and `src/shaders/snow.fragment.wgsl` line 245. That pattern ships in the reference and stays untouched under the small diff rule. New code must copy the caution, never the pattern. A diff adding a fresh shadow of a built in name gets rejected.

Current tree status: a grep for declarations using reserved words across `src/**/*.wgsl` found none. The only shadowing present is the original `let step` pattern above.

### Context dependent names, handle with care

These names carry meaning only in specific grammar positions, such as inside attributes. Reusing them as plain identifiers invites confusing errors. Avoid them for new declarations:

`align` `binding` `builtin` `compute` `fragment` `group` `id` `interpolate` `invariant` `location` `size` `vertex` `workgroup_size` `position` `front_facing` `frag_depth` `sample_index` `sample_mask` `perspective` `linear` `flat` `center` `centroid` `first` `either` `read` `write` `read_write` `function` `private` `uniform` `storage` `workgroup`

Source for the keyword, reserved, and context dependent lists: W3C WGSL specification, keyword and token summary, section 16, via the fileformats.org WGSL keyword index checked 2026-12-20.

## Summary for the CEO

- Code copy: clean. All 94 source files match the reference byte for byte.
- LICENSE: untouched, hash verified.
- Credit: present, README top and LICENSE copyright.
- Three file claim: fails on `package-lock.json` regeneration. Pick Option A or Option B above.
- Rejection rules and the WGSL checklist in this report govern every later diff until the CEO amends them.
