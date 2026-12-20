# R5B-27 Cross-check: reserved WGSL words in pristine shaders

Employee 27 reassigned. Scope: read-only scan of every pristine shader in
`~/workspace/snowflow-reference/src/shaders/`, cross-checked against the
reserved word list in `r5-27-qa-build.md` section 2. Only this note was
written. No code edited, no build run.

## Method

- 58 `.wgsl` files, 7,529 lines: 44 entry shaders with `fn main`, 14 shared
  libraries under `lib/`, 90 Babylon `#include<...>` lines.
- Comments stripped with line numbers kept, then every code token matched
  against the 26 WGSL keywords plus the reserved word list. Declaration
  positions checked separately: `let`, `var`, `const`, `override`, `fn`,
  `struct`, `alias`, Babylon `uniform` / `varying` / `attribute`, function
  parameters, and struct fields. That is 2,215 declaration positions, 948
  unique names, plus 443 parameter and field positions.
- Comment text scanned on its own, because prose vocabulary is where the
  next identifier usually comes from.

## Verdict

Pristine is clean. Zero reserved words used as identifiers, zero keyword
names, zero names starting with an underscore, zero case variants such as
`Patch` or `Filter`. The traps are all in the dialect, the comments, and
the near-miss names that sit one shortening away from a compile failure.

## Trap 1: pristine speaks Babylon dialect, and two dialect words are reserved

The only reserved words in pristine code are `varying` (130 declarations)
and `attribute` (35 declarations). Both are Babylon shader dialect.
Babylon rewrites `attribute`, `varying`, and `uniform` declarations (320
uniforms) into generated `VertexInputs`, `FragmentInputs`, and
`FragmentOutputs` structs plus a uniforms struct before Tint ever sees the
text. Entry points are real WGSL: `@vertex` / `@fragment` with `fn main`
in all 44 entry shaders.

Consequences for anyone editing or validating:

1. A raw WGSL validator pointed at a pristine file flags 165 reserved
   dialect lines, 320 `uniform` lines, and 90 `#include` lines. Every one
   is a false positive. Validation has to run on the Babylon assembled
   module, or the scanner has to whitelist dialect words in leading
   declaration position only.
2. The whitelist is positional. `varying vUV: vec2f;` is legal Babylon
   dialect. `let varying = ...` and `let attribute = ...` are reserved
   word failures. Same spelling, opposite verdicts, decided by position.
3. Copying a pristine shader into a raw WebGPU page, a Tint test, or a
   Naga check fails on line one of the declarations. The file is WGSL
   only after Babylon preprocessing.
4. Renaming dialect declarations to please a raw validator breaks the
   Babylon binding. The fix for a validator complaint here is to fix the
   validator setup.

## Trap 2: the comment vocabulary is a loaded gun

Reserved words appear in pristine comments at these counts. Comments are
legal. The risk is an editor lifting the prose word into a declaration,
exactly how `let patch` blacked the scene in round 3.

| Word | Comment hits | Where the temptation lives |
|---|---|---|
| `pass` | 55 | depth pass, shadow pass, beauty pass talk in nearly every file |
| `filter` | 22 | shadow filter in `lib/shading.wgsl`, deform filter in `lib/deform.wgsl` |
| `smooth` | 20 | smooth dunes, smooth valleys, smoothstep discussion |
| `cast` | 14 | cast shadows, warm cast, spell cast |
| `shared` | 12 | shared includes, shared vertex |
| `macro` | 8 | macro landform, the terrain scale name |
| `static` | 7 | static vertex buffers |
| `patch` | 7 | snow patch, worked patch, scoured patches |
| `use`, `target`, `get` | 6 each | plain English verbs and nouns |
| `set` | 5 | set against, set how many |
| `match` | 4 | must match the other shader |
| `move`, `self`, `coherent` | 3 each | move together, self-shadow, wavefront coherent |
| `common`, `compile`, `varying` | 2 each | common case, does not compile |
| `layout`, `attribute`, `class`, `throw`, `become`, `using`, `regardless`, `Self` | 1 each | spine texture layout in `lib/wake.wgsl:15` is the classic |

English function words are the deepest layer: `of` 498, `as` 199, `this`
149, `from` 135, `with` 114, `where` 83, `do` 17 in comments. All are
reserved. A helper named `from`, `with`, or `of` reads natural in JS and
dies in WGSL.

Pristine already documents the sharpest one. `lib/terrain.wgsl:219` says
to use `scour` because `patch` is a reserved keyword in WGSL, and line 220
declares `let scour`. Sand work inherits this: a sand patch, a spice
patch, and a worked patch all want the same banned name. Use `scour`,
`patchAmt`, or `patch01`.

## Trap 3: near-miss names that must keep their suffix

These pristine identifiers are legal only because a prefix or suffix keeps
them off the reserved spelling. Shortening any of them during a cleanup
or a sand rename creates the round 3 bug again.

| Safe name in pristine | Location | Banned shortening |
|---|---|---|
| `filterR` | `lib/shading.wgsl:303` | `filter` |
| `prefilter` | `post/bloomDown.fragment.wgsl:28` uniform | `filter` |
| `brightPass` | `post/bloomDown.fragment.wgsl:38` | `pass` |
| `smoothMin`, `smoothMax` | `lib/noise.wgsl:218`, `:223` | `smooth` |
| `selfAO` | `fur.fragment.wgsl:99` | `self` |
| `terrainMacro`, `terrainMacroD`, `macroAmp` | `lib/terrain.wgsl:37`, `snow.vertex.wgsl:35` | `macro` |
| `cocOf` | `post/dof.fragment.wgsl:63` | `of` |
| `normalFromGradient`, `uvFromView`, `viewFromDepth` | shading and post libs | `from` |
| `samplePos`, `sampleHeightBicubic`, `sampleCloth`, `sampleCascadeTex`, `ClothSample` | `post/taa.fragment.wgsl:64` and libs | `sample` |
| `scour` | `lib/terrain.wgsl:220` | `patch` |

`sample` deserves its own line. It is a context-dependent interpolation
sampling name in WGSL, alongside `flat`, `linear`, `perspective`,
`centroid`, `center`, `first`, and `either`. Pristine code contains zero
`sample` and zero `flat` tokens. Keep it that way: `samplePos` style
names only.

## Trap 4: predeclared and context names already shadowed in pristine

Legal today, fragile under edits, because the shadow hides a builtin
inside that scope:

- `step` declared with `let` three times: `lib/ridge.wgsl:168`,
  `lib/ridge.wgsl:258`, `snow.fragment.wgsl:245`. Inside each scope the
  builtin `step()` function is unreachable. Adding a `step()` call below
  one of these lines fails with a confusing type error.
- `size` as a uniform (`deformSim.fragment.wgsl:50`), as a parameter in
  `lib/clipmap.wgsl:56`, `lib/deform.wgsl:16`, `:26`, `:53`, and as a
  `let` at `deformSim.fragment.wgsl:78`. `size` is also a WGSL attribute
  name.
- `id` as a parameter (`detailBake.fragment.wgsl:22`) and as a `let` in
  `detailBake.fragment.wgsl:39`, `lib/shading.wgsl:125`,
  `lib/terrain.wgsl:91`. `id` is also a WGSL attribute name.
- `center` as a uniform (`deformSim.fragment.wgsl:48`), `off` as a `let`
  twice in `lib/shading.wgsl`, and `position` as the vertex attribute in
  19 shaders. All three are context-dependent WGSL names.
- `main` in 44 entry shaders. A helper named `main` inside any `lib/`
  include collides with the entry point in every assembled module that
  includes it. Library files currently declare no `main`.

Rule for new code: shadow nothing. Pick `stepVec`, `texSize`, `cellId`,
`centre` style names, which pristine already uses elsewhere.

## Trap 5: GLSL habits

Pristine carries Babylon dialect words from the GLSL family, so GLSL
reflexes feel at home here and mostly fail in WGSL. Reserved GLSL words
to ban from new identifiers: `varying` and `attribute` as names,
`precision`, `highp`, `mediump`, `lowp`, `layout`, `smooth`,
`nointerpolation`, `noperspective`, `invariant` is context-dependent,
`centroid` and `sample` and `flat` are context-dependent, `demote`,
`discard` is a keyword with 10 legitimate uses in pristine, `texture`
style names stay safe only with a suffix such as `textureSampler` (6
uniforms in pristine). Case matters too: `Self` and `self` are both
reserved, as are `NULL`, `null`, and `nullptr`. A capitalised variant
such as `Patch` compiles and still reads as a trap for the next editor,
so ban case variants in review even though the compiler allows them.

## Correction to the r5-27 list

The reserved list printed in `r5-27-qa-build.md` section 2 contains 145
words. It includes `binding_array` and omits `non_coherent` and
`noncoherent`. The current WGSL specification reserved list contains 146
words, includes `non_coherent` and `noncoherent`, and omits
`binding_array`. Pristine contains none of the three words, so the scan
result is unchanged either way. A scanner should use the 147 word union
of both lists. Extra words in a ban list cost nothing, and `binding_array`
still appears in some toolchains.

## Scanner rules this scan supports

1. Strip comments first. Comment hits are a watch list, never a failure.
2. Whitelist `attribute`, `varying`, and `uniform` only as the leading
   word of a declaration line, plus `#include<...>` lines. Flag the same
   spellings anywhere else.
3. Fail on any reserved word or keyword as a declared name, parameter, or
   struct field, using the 147 word union list.
4. Warn on declared names that shadow builtin functions or
   context-dependent names: `step`, `sample`, `flat`, `center`, `size`,
   `id`, `position`, `main` in a library file.
5. Warn on case-insensitive matches to reserved words, and on names
   starting with an underscore. WGSL reserves double underscore prefixes,
   and pristine uses no leading underscore at all.
6. Safe rename patterns, all proven in pristine: add a suffix
   (`filterR`, `patchAmt`, `active01`), add a prefix (`brightPass`,
   `prefilter`, `selfAO`), or pick the domain word (`scour`, `drift`,
   `kernel`, `kind` for `type`, `fetch` for `get`, `matchAmt`,
   `targetPos`, `castShadow`, `sharedAmt`, `fixed` for `static`).

## Bottom line

Pristine shaders pass the reserved word scan with zero identifier hits.
The live risks for sand conversion work are `patch` from the prose,
`filter` and `pass` and `smooth` from near-miss shortenings, `sample`
from GLSL habit, and a raw validator crying wolf over Babylon dialect
until everyone ignores it. The scanner rules above close all five.
