# Employee 15 reassigned: cross-check of r5-14 light pool

Scope: `r5-14-abilities1.md` light pool section, checked against
`r5-15-abilities2.md` and pristine source in `~/workspace/snowflow-reference`,
with a divergence check against the current `~/workspace/DuneSandworm` tree.
Read only. This note is the sole write.

## Verdict

r5-14 is correct on every load-bearing claim. Cap, declaration counts,
update order priority, the known loser, and the cost of raising the cap all
verify against pristine source. Three refinements and one current-tree
divergence follow. None changes the Step 6 decision.

## Claim by claim

| r5-14 claim | Check |
| --- | --- |
| `MAX_SPELL_LIGHTS` is 4, matching `SPELL_LIGHT_MAX` in `lib/spellLights.wgsl` | Confirmed. `spellLights.js:18`, `spellLights.wgsl:31`. Uniform arrays are `array<vec4f, 4>` in the WGSL header. |
| `lights.add(x, y, z, radius, r, g, b, intensity)` silently drops past the cap | Confirmed. `spellLights.js:58` returns once `count >= MAX_SPELL_LIGHTS`. No warning, no queue. |
| `S.spellLight` scales every intensity at declaration time | Confirmed. `spellSystem.js:161` copies it into `lights.scale` before `begin()`, and `add()` multiplies at `spellLights.js:66`. |
| Declaration order follows spell update order, earlier spells win | Confirmed. Array is Sweep, Ribbon, Bloom, Crystallize, Vortex (`spellSystem.js:95`), updated in a plain loop at line 172. |
| Pristine full overlap: Sweep 1, Ribbon 0, Bloom 2, Crystallize 1, Vortex 1, total 5 against cap 4 | Confirmed by grep. Five `lights.add` sites in pristine spells: sweep 188, bloom 185 and 189, crystallize 97, vortex 103. Ribbon has none, per the deliberate comment at `ribbon.js:625-632`. |
| Adding the Ribbon tip light makes 6, Vortex loses first at full overlap | Confirmed. Vortex declares last, so its light is the first dropped once six positive declarations land in one frame. |
| Raising the cap means editing `spellLights.js`, `lib/spellLights.wgsl`, and every material reading the uniform array | Confirmed, and r5-15 says the same. JS constant, WGSL constant, plus the `array<vec4f, 4>` declarations in every including shader. Own step, shader owner present. Agreed. |
| Lights clear before spells declare and upload after the final declaration | Confirmed with one detail. `begin()` at `spellSystem.js:167` only resets `count` to 0. The arrays keep stale values, `apply()` uploads the whole array plus count, and the shader loop gates on count. Stale tail slots never render. Outside consumers apply at lines 187 to 189, then `water.update` and `crystals.update` apply to their own materials (`waterBody.js:309`, `crystals.js:299`). Same pool, same frame, no ordering hazard. |

## Refinements r5-14 leaves implicit

1. Zero intensity declarations consume no slot. `add()` also returns on
   `intensity <= 0` or `radius <= 0` (`spellLights.js:59`), checked before
   the slot is taken. Envelope tails therefore free their slot on the exact
   frame intensity hits zero. Bloom never reaches its lights at all once
   `env <= 0.002` (`bloom.js:123`), so its two slots release together when
   the column dies, roughly halfway through the spell life. The oversubscription
   window is narrower than "all five active" suggests: every spell must be
   active and inside its lit envelope in the same frame.
2. The scale check runs before scaling. With `S.spellLight` at 0, spells
   still consume slots and upload zero intensity. Harmless for A/B testing,
   worth knowing before anyone reads slot counts at scale 0 as pool health.
3. The proposed Ribbon light inherits a guard. Placed after the live
   `setParams` in `_writeStrand`, it sits below the `n < 3` early return
   (`ribbon.js:521`), so a degenerate body declares nothing. Intensity
   `7.0 * blend` stays positive while the spell is active, so Ribbon holds
   its slot through the whole hold and throw, including low blend frames
   where the light is nearly invisible. That is the real price of the slot:
   it is spent early in update order, second of five, ahead of Bloom.

## Current tree divergence, flag for CEO

The live `DuneSandworm` tree has already moved past the r5 baseline. Grep
finds seven `lights.add` sites: Sweep 1, Ribbon 1 (tip light landed,
radius 7.0, intensity `8.5 * blend` with breathing and thrown boost),
Bloom 3, Crystallize 1, Vortex 1. Cap is still 4 in both files.

Bloom's third site is the fallout ember (`bloom.js:223`). It starts at
t = 1.40 s while the column lights run until the envelope dies near
t = 1.75 s, so Bloom can declare three lights in one frame during that
overlap window. Consequences at full overlap in the current tree:

- Six declarations in the normal case, seven during the Bloom ember
  overlap. Vortex loses in both cases, as r5-14 predicted.
- During the ember overlap with Sweep and Ribbon also lit, Bloom's own
  ember is the fifth declaration and drops, then Crystallize and Vortex
  drop behind it. The ember only lights the fallout when at most one of
  Sweep and Ribbon is lit, or after the column envelope dies.
- Crystallize is now a possible loser too, in frames where Sweep, Ribbon,
  and Bloom's three lights fill the pool ahead of it.

This matches the r2 feature set r5-14 and r5-15 both parked outside the
smallest Step 6 diff. The behaviour is graceful, since every drop is
silent and local. The team should still name the losers in advance:
Vortex always, Bloom ember and Crystallize during the ember overlap.

## Agreement between the pair

r5-14 and r5-15 tell one story. Both count 5 pristine declarations
against cap 4, both name Vortex as first loser, both keep the cap raise
out of Step 6, and the warm light colours agree across all five spells.
Employee 15 signs the r5-14 light pool section as written, with the
refinements above on record.
