# Employee 29, README, round 2

## What changed

- Added a Version 2 max shaders section to README.md. It covers dune
  crests and slip faces, ripple and grain detail, spice flecks, warm
  bounce and rim light, dust haze and sun glow, worm ring shading and
  mouth sheen, rider weave and backlit scarf, lit spray and trench
  walls, glowing abilities, and the warm filmic grade.
- Noted that costly effects scale with the quality preset, with Medium
  as the default for a mid range GPU.
- Play link kept near the top: https://dunesandworm.vercel.app
- Controls checked against src/core/input.js, src/game/hud.js,
  src/game/touch.js, and index.html. Fixes made:
  - Arrow keys added beside W, A, S, D.
  - Backquote added beside F1 for settings.
  - Click to lock the mouse and Esc to release added.
  - Touch buttons added: steer, boost, brake, breach, and one ability
    button cycling 1 to 5.
  - Ability names and the hold on Spice Ribbon match the HUD and code.
- Objective tightened to the code values in src/game/objectives.js:
  12 spice blooms in 120 seconds.
- Quality note added: the pick is saved for the next load.

## Kept intact

- Credit to Noniv and Snow Flow under the MIT licence, with the repo
  link and the LICENSE pointer.
- Fan-made, non-commercial note, word for word.
- LICENSE file untouched. Git diff for LICENSE is empty.

## Files touched

- README.md
- docs/company/r2-29-readme.md (this report)

## Checks run

- Grep for em dashes in README.md: zero.
- Grep for the banned negative pattern: none.
- Grep confirms the play link, Noniv credit, MIT licence lines, and
  fan-made note are present.
- Controls read from code, listed above. Right mouse surf stays out of
  the README because riding is always on in the controller.
- No JS files touched, so no node check was needed.

## Risks and requests for CEO

- The v2 section describes the round 2 shader missions from
  COMPANY.md. If a listed effect gets cut during integration, trim
  that line before the v2 push.
- README diff against HEAD looks large because the round 1 README is
  still uncommitted in the working tree.
