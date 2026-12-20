# E5 Timer and Score: Scoring Design

Scope: design only. No code changes in this note.

## Where the game stands

- One run: collect 12 spice blooms inside 120 seconds (`SPICE_GOAL` and
  `TIME_LIMIT` in `src/game/objectives.js`).
- `objectives.score` is an alias for the spice count. There are no points,
  no grade, and no saved best.
- The clock already waits for the first click, so it never burns behind
  the title. Frame dt is clamped to 0.1 s, so a tab switch cannot eat the
  run. Collects are checked before the clock ticks, so a bloom grabbed on
  the final frame wins. Keep all three behaviours.
- HUD timer tiers already exist: warn at 30 s, low under 15 s, critical
  at 5 s. Bloom pulse quickens under 15 s. Keep both.

The gap: two winning runs look identical today. A slow safe win and a
fast stylish win earn the same "12 / 12". Score exists to separate them
and to give a finished run a reason to restart.

## Design rules

1. The win condition stays plain: 12 spice before the clock ends. Points
   never gate the win.
2. Points come only from collect events and the win. No points for
   distance, raw speed over time, or spell casts. Those are farmable by
   riding in circles or spamming keys.
3. The clock stays fixed at 120 s. Collecting grants no time back. A
   fixed clock keeps scores comparable between runs and keeps the HUD
   urgency tiers meaningful. An endless mode can break this rule later,
   as its own mode with its own best score.
4. Every bonus maps to a skill the game already teaches: ride fast,
   keep momentum between blooms, breach through a bloom.
5. One number on the HUD during play. Detail waits for the end screen.

## Scoring formula

Per bloom collected:

| Part | Points | Rule |
| --- | --- | --- |
| Base | 1,000 | Every collect |
| Speed | 0 to 500 | Linear from 18 m/s (0) to 37.5 m/s (500), using `controller.speed` at the collect frame, rounded to the nearest 10 |
| Chain | 0 to 500 | Collect within 9 s of the previous collect to grow the chain. Bonus is 100 x (chain - 1), capped at 500 |
| Breach | 250 | Collect while `controller.airborne` is true |

Speed anchors come from the controller caps: cruise 26 m/s earns about
210, boost 30.5 earns about 320, sprint plus boost 37.5 earns the full
500. Slow careful riding still scores the base, so a first win never
feels punished.

Chain window: respawns land 95 to 175 m ahead. At cruise that is roughly
4 to 7 s of riding, so 9 s rewards a clean line and forgives one wide
carve. Two misses in a row break the chain. The chain timer shows as a
thin bar under the spice count only while a chain of 2 or more is live.

On a win only:

- Time bonus: 50 points per whole second left on the clock
  (`Math.floor(timeLeft) x 50`). Finishing with 30 s left adds 1,500.
  This makes the clock worth racing even after the win looks safe.
- No time bonus on timeup. Points earned still count toward the best.

Typical totals: base is 12,000. A cruise speed win with a steady chain
and 30 s spare lands near 19,000 to 20,000. A sprinting run with breach
collects and 45 s spare can pass 23,000.

## Grades

Shown on the win screen only. Timeup shows spice and points with no
grade, so a near miss reads as progress.

| Grade | Points |
| --- | --- |
| S | 23,000 and up |
| A | 19,000 to 22,999 |
| B | 15,000 to 18,999 |
| C | Any other win |

These thresholds are provisional. Calibrate after 10 or more recorded
winning runs: S should sit near the top decile, A near the median good
run. Adjust thresholds freely. Keep the formula stable once a best score
exists, or version the saved best (see below).

## Timer presentation

- Keep `m:ss` with ceiling seconds for most of the run.
- Under 10 s, switch to tenths (`0:09.4`). The final approach to a bloom
  is a photo finish and the player should see it. Use tabular numerals
  so the width does not jitter.
- Add a pace hint, small, under the timer: par pace is one bloom per
  10 s. Show `PACE +1` when spice collected is ahead of
  `floor(elapsed / 10)`, `PACE -1` when behind, nothing when even.
  Text plus sign, never colour alone. Hide it for the first 10 s while
  the first bloom is still ahead.
- End screen shows finish time (elapsed, to tenths), fastest split
  between two collects, and longest chain. Splits make the next run
  concrete: beat your slowest leg.

## HUD and feedback

- Spice block gains a second line: points, right aligned, tabular
  (`14,320`). Spice count stays the big number. Points are the quiet
  number.
- On collect, the existing `+1` floater becomes the gain, for example
  `+1,460`, with a small tag when a bonus fired: `CHAIN x4` or
  `BREACH`. One floater at a time, latest wins, matching the current
  pulse behaviour.
- Win message becomes a short breakdown, three lines max:
  `Spice 12,000 / Style 5,320 / Time 1,500` then `Grade A. Press R to
  ride again`. Timeup: `9 of 12 spice. 11,840 points. Press R`.
- Reduced motion: the HUD already disables pulse animation under
  `prefers-reduced-motion`. Floaters should fade in place there.

## Saved best

- Store one record in localStorage under `sandworm-best-v1`:
  `{ points, spice, won, timeLeft, grade, date }`. Save the best points
  run and the best win separately if they differ; show the win record on
  the title, the points record after a timeup.
- Guard reads and writes with try and catch, same as the quality setting
  in `src/core/loading.js`. Corrupt or missing data means no best shown.
- `NEW BEST` tag on the end screen when the run beats the record.
- The `v1` suffix matters. If the formula ever changes, bump the key so
  old scores never compete with new ones.
- Runs touched by debug toggles, freeze time, or screenshot mode are
  unscored: no save, and the end screen says `unscored run` in small
  text. A score the player cannot trust is worse than none.

## Implementation sketch

All scoring lives in `Objectives`, beside the state it reads. No new
system, no per frame allocation.

New public fields:

- `points`, `chain`, `chainTimeLeft`, `elapsed`
- `breakdown` as a fixed object: `{ base, speed, chain, breach, time }`
- `lastGain` as a fixed object: `{ total, chain, breach, at }` for the
  HUD floater
- `splits` as a preallocated array of 12 numbers, plus `splitCount`
- `grade` after a win, else null

Changes:

- `_checkCollects` already loops markers and knows the collect frame.
  Pass `controller` in (it has `speed` and `airborne`) and score there,
  before the win check, so the twelfth bloom earns its bonuses too.
- `update` decrements `chainTimeLeft` while playing and resets `chain`
  to 0 on expiry. `elapsed` accumulates the same clamped step as the
  clock.
- The win branch adds the time bonus once and sets `grade`.
- `restart` zeroes every scoring field. It already resets spice, clock,
  and blooms in any state.
- `score` getter: point it at `points` and update the header comment.
  Grep first for readers that expect the spice count; the HUD reads
  `spice` directly, so the alias is free to move.
- Event strings stay `collected`, `won`, `timeup`. Main and audio keep
  working untouched. HUD `update` gains `points`, `chain`,
  `chainTimeLeft`, and `pace` fields, all optional.
- Pause: `visibilitychange` to hidden should freeze `gameDt` the same
  way the pre click state does, and opening the settings overlay should
  pause the clock too. The dt clamp already covers the worst case; this
  makes the pause honest and visible.

Edge cases to honour:

- Two blooms inside the collect radius on one frame: both score, chain
  grows by one per bloom, order follows the marker loop. If the second
  is the twelfth, the win fires after both are scored.
- Collect on the final frame still wins, per the current check order.
  Time bonus uses the clock value at that moment, likely 0.
- Restart mid chain clears chain, splits, and points. No partial credit
  carries over.
- Breach bonus needs `airborne` true on the collect frame. Landing the
  same frame as the collect counts as grounded. Fine either way; pick
  this and test it.

## Tests

Headless logic tests, same stubbed style as the objectives report:

- Speed bonus at 18, 26, 30.5, and 37.5 m/s; capped above, zero below.
- Chain grows inside 9 s, holds at the 500 cap, resets after expiry,
  and the boundary at exactly 9.0 s counts as alive.
- Breach bonus only while airborne.
- Win adds `floor(timeLeft) x 50` once; timeup adds nothing.
- Grade thresholds at each boundary value.
- Restart zeroes points, chain, splits, and breakdown.
- Best record round trip, plus corrupt JSON and blocked storage.
- Double collect in one frame, including as blooms 11 and 12.

Playtest checks:

- First time players still read the goal as 12 spice, not points.
- Median winning score and finish time recorded across 10 runs before
  locking grade thresholds.
- Screenshot at 9 s left: tenths readable, timer and compass clear of
  each other, pace hint legible at chase distance.

## Open questions

- Should a timeup run with 11 spice and high style outrank a slow C win
  on the title screen? Current design says no: the win record leads.
- Does the pace hint help or nag? Ship it small, cut it if playtests
  show players watching the hint instead of the dunes.
