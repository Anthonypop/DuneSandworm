# Dept E3: Abilities Balance

Scope: read-only review of the five abilities in `src/spells/`, plus prior
ability notes `14-abilities1.md`, `15-abilities2.md`, `r5-14-abilities1.md`
and `r5-15-abilities2.md`. This note is the sole write. No code changed.

## Current state

There are no ability cooldowns in code today. `spellSystem.js` dispatches
keys 1 to 5 straight into each spell `trigger()`, and a recast during an
active spell resets its clock and restarts the effect. Ribbon is the one
hold ability: press starts it, release throws it.

That freedom suits a sandbox toy. It also lets one key erase its own effect
mid-flight, stack terrain marks with no rhythm, and keep the shared pools
under constant pressure. Strand use at full overlap is 6 of 8. Light
declarations at full overlap exceed the 4 slot pool, so the last spell in
update order, Vortex, loses its light first.

Cooldowns below price three things: how long the mark persists, how much
terrain it changes, and how much shared pool it holds. There are no enemies
and no damage numbers, so spectacle and persistence carry the cost.

## The five roles

| Key | Ability | Role | Active life today | Proposed cooldown |
| --- | --- | --- | --- | --- |
| 1 | Sand Sweep | Directional wave. Bread and butter terrain cutter. | 2.4 s | 3.0 s from cast |
| 2 | Spice Ribbon | Held precision stream, then a thrown burst. Skill shot. | Held, then tail drain | 1.5 s after the spell ends |
| 3 | Spice Bloom | Targeted eruption. Crater maker and big moment. | 5.15 s total | 8.0 s from cast |
| 4 | Crystal Shards | Persistent landmark. Area decoration that stays. | Plants in 0.85 s, shards stand 34 to 42 s | 15.0 s from cast |
| 5 | Sand Vortex | Self aura. Moving spectacle that strips and returns sand. | 4.65 s | 10.0 s from cast |

### 1. Sand Sweep, 3.0 s

A crescent wave travels along the ground aim, ploughs a trench with berms,
and throws spray off the crest. It is the ability the player should reach
for while riding, so it stays frequent. A 3.0 s cooldown from cast leaves
0.6 s of quiet after the 2.4 s life ends. That gap stops trench spam from
turning every dune face into corduroy, and it keeps one strand plus one
light from living on screen permanently.

Tuning dial: if riding feels starved, drop to 2.5 s before touching wave
speed or height. If trenches still dominate the terrain, raise to 3.5 s.

### 2. Spice Ribbon, 1.5 s after it ends

The held figure-eight stream is the expressive ability. It scores the sand
where the tip skims, then release throws the head into a burst. Charging a
cooldown during the hold would punish the exact play the ability invites,
so the clock starts when the spell fully ends, after throw, impact and
tail drain. The 1.5 s pause reads as the rider gathering more spice, and
it prevents instant re-hold from hiding the impact.

Add one guard: cap a single hold at 8 s, then auto-release into the throw.
An endless hold pins one strand, one light and the casting pose forever.
Eight seconds is long enough for a full flourish and short enough to keep
the loop moving. Tune from playtest footage of real hold lengths.

### 3. Spice Bloom, 8.0 s

Bloom is the aimed eruption: column up in about 0.44 s, collapse by 1.75 s,
fallout curtain to 5.15 s, plus a permanent crater with a raised rim and
the strongest camera trauma of the set at 0.28. Two lights ride the column,
with an ember light through fallout. Eight seconds from cast gives roughly
2.85 s of clear air after fallout ends. The crater stays as the receipt,
so the wait costs little. Shorter than 6 s would let players crater a
whole slope in one pass and keep both Bloom lights near permanent.

### 4. Crystal Shards, 15.0 s

Crystal Shards plants 34 amber shards over 0.85 s, writes the spice stained
patch at full strength, and leaves shards standing 34 to 42 s. The crystal
pool holds 96 prisms, about 2.8 formations, and allocation is round robin,
so a fourth fast cast silently eats the oldest formation. A 15.0 s cooldown
keeps at most three formations alive inside one stand window, which matches
the pool instead of fighting it. This is the landmark ability. Players
should place it where they want a marker, then ride away and see it from
the next dune.

Tuning dial: if players want crystal gardens, raise pool size first and
only then shorten the cooldown. Shortening alone just overwrites sooner.

### 5. Sand Vortex, 10.0 s

Vortex follows the rider for 4.65 s (0.55 s ramp, 3.0 s hold, 1.1 s fade),
holds three of the eight strands, emits the heaviest grain load of the set,
and strips a ring of sand before giving it back during fade. Ten seconds
from cast leaves about 5.35 s of downtime, a little over half the cycle
quiet. That ratio keeps the vortex an event the player chooses for a crest
or a photo moment, and it frees strand and light headroom for the other
four abilities most of the time.

## Shared rules

1. Cooldown starts on successful cast, except Ribbon, which starts at spell
   end. A cast blocked by cooldown changes nothing and plays a small denied
   cue on the HUD row: grey flash plus remaining seconds to one decimal.
2. Recast during the active life is blocked for Sweep, Bloom, Crystal
   Shards and Vortex. Today a recast resets the clock and erases the
   running effect. Blocking protects the animation the player already paid
   for.
3. Global cast lockout of 0.35 s after any cast, Ribbon release exempt.
   This staggers the five casts enough that light pool loss at full overlap
   becomes a rare chosen stack, and it gives each cast its own pose beat.
   Full overlap stays possible on purpose. The known cost is the Vortex
   light, and the team already accepts that trade.
4. HUD shows each ability row in three states: ready (full colour), active
   (bright, life draining), cooling (grey with a radial sweep). Ready
   return gets one short flash. No sound needed for v1.
5. Cooldowns pause while the title or pause overlay covers the game, same
   as spell clocks. Warm-up casts during loading ignore cooldowns entirely,
   since warm-up exists to compile pipelines behind the loading screen.
6. Touch buttons follow the same numbers. One balance table, every input.

## What to measure in playtest

- Casts per minute per ability. Target shape: Sweep and Ribbon lead, Bloom
  and Vortex sit in the middle, Crystal Shards trails. If Bloom leads, its
  cooldown goes up before any visual change.
- Overlap seconds with four or five spells active, and how often the Vortex
  light drops. Rare is fine. Routine means the lockout or Vortex cooldown
  needs work.
- Ribbon hold length distribution, to set the hold cap from evidence.
- Terrain readability after five minutes of free play. If marks blur into
  noise, Sweep and Bloom cooldowns rise first, since they write the deepest
  permanent change.
- Crystal formations alive at once. Three is the design ceiling with the
  current 96 prism pool.

## Implementation sketch, for the owning department

Keep one table in `spellSystem.js`: cooldown per key, last cast time per
key, Ribbon end time. Check the table in `cast(key)` and `holdRibbon(held)`
before dispatch. Expose remaining time per key for the HUD. Spell files keep
their current `trigger`, `update` and `cancel` signatures untouched. That
keeps balance in one place and leaves every spell mechanic exactly as tuned.

## Risks

- Numbers above are reasoned from active lives, pool sizes and persistence,
  with zero playtest data behind them. Treat the first build as the test.
- Cooldowns change the feel of a toy that currently allows total freedom.
  If Anthony prefers pure sandbox, ship the HUD states and the recast block
  only, and keep cooldowns at zero behind a settings toggle for comparison.
- The Ribbon hold cap is the one change that alters a mechanic. It needs a
  screenshot and feel pass, since an auto-release mid-flourish could read
  as a bug.
