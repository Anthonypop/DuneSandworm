# R5X E6 Difficulty: options plan

Dept E Gameplay. Scope: design note only. No code was changed.
Sources read: `src/game/objectives.js`, `src/game/hud.js`, `src/main.js`,
`index.html`, `src/character/controller.js`, and `README.md`.

## 1. Where difficulty lives today

The shipped run has one fixed shape, held in constants at the top of
`src/game/objectives.js`:

- Goal: collect 12 spice blooms.
- Clock: 120 seconds. Reaching zero ends the run in the timeup state.
- Active blooms: 5, placed ahead of the rider.
- Collect radius: 7 m, horizontal only, so a breach arc over a bloom
  still collects.
- First scatter: a staggered chain at 45, 72, 100, 128, and 156 m.
- Respawn after a collect: 95 to 175 m ahead, bearing within plus or
  minus 0.55 radians of facing.
- A bloom left more than 280 m behind recycles ahead again.
- Pace: one collect every 10 seconds wins. Average respawn distance is
  135 m, so a straight line at the 26 m/s cruise cap covers it in about
  5.2 seconds and leaves the rest as steering slack. Boost caps rise to
  30.5 m/s with W, 34 m/s with Shift, and 37.5 m/s with both held.

The HUD already reads `spice`, `spiceGoal`, and `timeLeft` from the
objectives object every frame, so a difficulty change needs zero HUD
work for the numbers. Two strings in `src/main.js` hardcode the goal
today: the opening message and the restart message both say "Collect 12
spice blooms". Those two lines are the only copy that must become
dynamic.

Quality and difficulty stay separate systems. Quality (Low, Medium,
High) is a graphics preset stored under `sandworm-quality`. Difficulty
is a run shape. A player on Low quality hardware may still want the
hardest run, and the title screen should keep the two pickers visually
distinct so nobody reads one as the other.

## 2. Recommended ship set: three tiers plus Free Ride

Names use desert words and state the deal in plain terms. The sub-label
under each button carries the numbers, matching the quality picker
pattern of a name plus a short sub-label.

| Tier | Button label | Sub-label | Goal | Clock | Seconds per bloom |
|---|---|---|---|---|---|
| Calm | Calm | 8 blooms, 2:30 | 8 | 150 s | 18.8 |
| Standard | Standard | 12 blooms, 2:00 | 12 | 120 s | 10.0 |
| Trial | Trial | 16 blooms, 2:00 | 16 | 120 s | 7.5 |
| Free Ride | Free Ride | No clock | none | none | none |

Standard keeps the exact shipped tuning. That protects every playtest
result gathered so far and gives the other tiers a known anchor.

### Tuning per tier

Only knobs that already exist as constants move. Active bloom count
stays at 5 in every tier, because the mesh pool is built once at
construction with 4 meshes per bloom. Changing the active count means
building the pool at the largest size and hiding extras, which is real
work for a small gain. Five blooms already give the player a choice of
lines.

| Knob | Calm | Standard | Trial | Free Ride |
|---|---|---|---|---|
| Spice goal | 8 | 12 | 16 | none |
| Time limit | 150 s | 120 s | 120 s | none |
| Collect radius | 9 m | 7 m | 5.5 m | 7 m |
| Respawn range | 80 to 140 m | 95 to 175 m | 110 to 190 m | 95 to 175 m |
| Placement spread | plus or minus 0.40 rad | plus or minus 0.55 rad | plus or minus 0.65 rad | plus or minus 0.55 rad |
| First scatter | 40, 64, 88, 112, 136 m | 45, 72, 100, 128, 156 m | 50, 80, 110, 140, 170 m | Standard chain |
| Recycle distance | 280 m | 280 m | 320 m | 280 m |

Why these numbers:

- Calm nearly doubles the time budget per bloom and pulls respawns
  closer with a narrower cone, so the next bloom usually sits near the
  current line. The wider 9 m radius forgives near misses while a new
  player learns steering, boost, and breach. Target feel: a first-time
  player who reads the controls wins inside three tries.
- Trial raises pace and precision together. Sixteen blooms in the same
  120 seconds cuts the budget to 7.5 seconds each, respawns land
  farther out and wider, and the 5.5 m radius asks for a clean line
  through the bloom centre. Average respawn distance rises to 150 m,
  about 5.8 seconds straight at cruise speed, so winning asks for
  boost discipline on the straights and early turns toward the compass
  bearing. Target feel: a player who wins Standard with 20 plus
  seconds spare still has to ride well here.
- Free Ride removes the clock and the goal. Blooms keep spawning,
  collecting still fires the burst and chime, and the spice counter
  keeps counting up. This serves players who came to ride the worm and
  practise abilities, and it doubles as a safe place to learn controls
  before a timed run. The HUD timer needs a calm state for this mode:
  `hud.js` already renders a non-finite `timeLeft` in calm colour, so
  passing `Infinity` or omitting the field keeps the timer quiet.
  Showing a dash or the word "Free" in the timer block is a small HUD
  follow-up for the HUD owner.

### What difficulty never touches

- Worm speed, turn rate, breach arc, and ability behaviour stay
  identical across tiers. The ride feel is the product. Difficulty
  changes the hunt, and the hunt only.
- Bloom visuals stay identical. Beacon height, pulse, and glow carry
  readability, and readability is an accessibility floor.
- The compass stays on in every tier. Hiding guidance punishes new
  players for a skill they have not built yet, and Trial already tests
  line choice with the compass visible.

## 3. Options considered and held

### Time bonus per collect

Each collect adds seconds to the clock, for example plus 4 seconds in a
90 second run. This creates a strong comeback feeling and softens one
bad turn. Held for now: it changes the meaning of the timer, needs new
HUD feedback to read clearly, and interacts with the urgency pulse
under 15 seconds. It fits a later endless mode better than the first
difficulty pass.

### Endless escalation

No goal. The clock starts at 60 seconds, each collect adds time, and
respawns push farther out as the count climbs. Score is blooms
collected. This is a clean fifth mode once the tier plumbing exists,
since it reuses the same config fields plus a per-collect time bonus
and a distance ramp. Held until the three tiers prove out.

### Adaptive difficulty

The game quietly widens the collect radius or pulls respawns closer
after repeated timeups. Held: invisible changes make results hard to
compare between players and hard to debug from a screenshot. A visible
Calm tier gives the same help with honest labelling.

### Separate assist toggles

Assists such as a larger collect radius or a slower clock could sit
beside difficulty as their own switches. Held for the first pass to
keep the title screen to one new picker. If assists arrive later, they
should stay independent of tier, so a player can run Trial with a wide
radius and still call the run Trial.

## 4. Implementation sketch for the owners

Owners by the company plan: objectives (employee 21), title screen
(employee 17), HUD (employee 18), README (employee 29), and the CEO for
`src/main.js` wiring. This note proposes the shape. Owners write the
code.

### Config object in objectives.js

Replace the goal, clock, radius, respawn, spread, first scatter, and
recycle constants with a preset table plus a selected config. Every
public field keeps its name and type, so HUD, compass, and restart
wiring stay untouched.

```js
export const DIFFICULTIES = {
    calm:     { label: "Calm",      goal: 8,        time: 150,
                radius: 9,   respawnMin: 80,  respawnMax: 140,
                spread: 0.40, first: [40, 64, 88, 112, 136], recycle: 280 },
    standard: { label: "Standard",  goal: 12,       time: 120,
                radius: 7,   respawnMin: 95,  respawnMax: 175,
                spread: 0.55, first: [45, 72, 100, 128, 156], recycle: 280 },
    trial:    { label: "Trial",     goal: 16,       time: 120,
                radius: 5.5, respawnMin: 110, respawnMax: 190,
                spread: 0.65, first: [50, 80, 110, 140, 170], recycle: 320 },
    free:     { label: "Free Ride", goal: Infinity, time: Infinity,
                radius: 7,   respawnMin: 95,  respawnMax: 175,
                spread: 0.55, first: [45, 72, 100, 128, 156], recycle: 280 },
};
```

Constructor takes an optional third argument, the difficulty key, and
defaults to `"standard"` when the key is missing or unknown. A
`setDifficulty(key, controller)` method swaps the config and calls
`restart(controller)`, so a change always starts a clean run with the
new goal, clock, and scatter. `restart` reads goal and clock from the
config instead of the old constants. Free Ride needs two small guards:
the collect check skips the win branch when the goal is not finite, and
the clock tick skips when the time limit is not finite. The urgency
pulse already keys off `timeLeft`, and an infinite clock never enters
the urgency window.

Expose `objectives.difficulty` as the current key and
`objectives.difficultyLabel` as the display name. The win and timeup
messages can then name the tier, for example "The spice is yours.
Trial complete. Press R to ride again".

### Title picker in index.html

Mirror the quality picker exactly, since players already learn that
pattern on the same screen:

- A `Difficulty` label with four buttons: Calm, Standard, Trial, Free
  Ride, each with the sub-label from the table in section 2.
- Storage key `sandworm-difficulty`, window value
  `window.__SANDWORM_DIFFICULTY`, default `"standard"`.
- `aria-pressed` and the selected class follow the quality picker
  behaviour. Storage failures fall back to the window value, same as
  quality.
- Placement: below the quality picker and above the controls card. The
  boot screen already carries a wordmark, tagline, quality picker, and
  controls, so the difficulty row must stay one compact row. On narrow
  screens the four buttons wrap to two rows of two.
- The picker stays live while loading. A pick made before the first
  click applies to the opening run. A pick made mid-run applies on the
  next restart, and the note under the picker says so in plain words:
  "Applies on your next run. Press R to start it now."

### Wiring in main.js (CEO)

- Read `window.__SANDWORM_DIFFICULTY` at boot and pass it to the
  `Objectives` constructor.
- Opening and restart messages use `objectives.spiceGoal`, with a Free
  Ride variant such as "Ride free. Gather spice as you please".
- A `?difficulty=` URL parameter overrides storage for QA captures,
  matching the existing `?shot=`, `?debug=`, and `?safe=` pattern. The
  parameter stays out of the player UI.
- The debug panel gains one read-only row naming the active difficulty,
  so a screenshot from Anthony machine states the tier on its face.

### HUD follow-up (optional, small)

- Free Ride timer text: show "Free" or a dash instead of a clock.
- A small tier label near the spice block, for example "Trial" under
  the spice count, so a shared screenshot carries its context. Keep it
  quiet: label size, muted colour, no new panel.

### README follow-up

One short section naming the four options with goal and clock, plus a
line stating that R restarts the current tier and the title screen
changes tier. The objective line in the README updates from a single
fixed goal to the Standard goal with the other tiers named.

## 5. Persistence and records

- The pick persists in localStorage under `sandworm-difficulty`, same
  device scope as quality. No account, no server.
- Best results, if added later, store per tier: fastest win time and
  best spice count in a timeup run, keyed by difficulty. Mixing tiers
  into one record makes the number meaningless.
- Changing tier mid-run never edits the live run. The run finishes
  under the rules it started with, and R begins the new tier. This
  keeps every result honest and every screenshot explainable.

## 6. Acceptance tests

Logic, headless with Babylon imports stubbed, following the employee 21
test pattern:

1. Each preset constructs with its goal, clock, radius, and scatter
   distances. An unknown key falls back to Standard.
2. Calm wins at 8 collects. Trial wins at 16. Standard still wins at
   12 with the clock frozen after the win.
3. Free Ride collects past 12 with no win event, no timeup event, and
   the clock never ticking.
4. Respawn distances and bearings stay inside each preset range and
   spread over many samples.
5. `setDifficulty` mid-run resets spice, clock, and scatter to the new
   preset. `restart` keeps the current preset.
6. Collecting the final bloom on the frame the clock hits zero still
   counts as a win in every timed tier.

Visual, per the screenshot gate rule:

1. Title screen POV shot showing quality and difficulty pickers
   together, checked for crowding at desktop and narrow widths.
2. Gameplay HUD shot per tier showing spice goal and clock, plus the
   Free Ride timer state.
3. Win message shot on Trial naming the tier.
4. Ride POV shots still need Anthony desktop Chrome, since the VM has
   no WebGPU adapter. Title and HUD DOM shots run here.

Playtest targets before tuning moves again:

- Calm: a new player wins within three tries.
- Standard: unchanged from today, since the tuning is unchanged.
- Trial: a player who wins Standard with 20 plus seconds spare wins
  Trial within five tries, and the win feels earned.
- Record tries, time left on wins, and spice count on timeups per
  tier. Tune one knob at a time from those numbers.

## 7. Risks

- Title screen crowding. The boot screen gains a fourth control group.
  Mitigation: one compact row, sub-labels carrying the numbers, and a
  screenshot check at narrow width before ship.
- Tier names reading as quality. Calm, Standard, Trial, and Free Ride
  avoid the Low, Medium, High vocabulary on purpose. Keep that
  separation in every label and README line.
- Trial frustration from wide respawns. A 0.65 radian spread at 190 m
  asks for a hard early turn. If playtests show repeated timeups near
  14 blooms, narrow the spread first and keep the goal and clock.
- Free Ride HUD confusion. A frozen or blank timer can read as a bug.
  The timer text follow-up in section 4 closes this.
- Scope creep into endless mode. The config table makes endless mode
  tempting in the same pass. Ship the four options first, gather
  playtest numbers, then decide.

## 8. Recommendation

Ship Calm, Standard, Trial, and Free Ride as one pass. Standard keeps
today exact tuning, Calm opens the game to first-time riders, Trial
gives returning riders a reason to chase a cleaner line, and Free Ride
serves the pure riding fantasy that brought players here. The work is
small: one preset table and two guards in objectives, one picker row
mirroring quality, two dynamic strings plus boot wiring in main.js, and
a README section. Endless escalation is the natural next mode once
these numbers have playtest receipts behind them.
