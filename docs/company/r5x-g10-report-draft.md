# G10 Final Report Draft: SANDWORM Milestone Report

Dept G, Release and Comms. Skeleton only. Plain words.
Date: Dec 20, 2026.
Status: draft. Fill each bracket before this goes out.

## 1. One line summary

[One plain sentence. Example shape: SANDWORM reached ___ milestone
on ___ date, and the next step is ___.]

## 2. What the game is

SANDWORM is a fan made sandworm riding game for the browser.
The player rides a giant sandworm across endless dunes.
The player carves through sand, breaches into the air, and
collects spice blooms.

Goal in a run: collect 12 spice blooms in 120 seconds.
Follow the compass to the next bloom. Press R to restart.

Play link: https://dunesandworm.vercel.app
[Check the link again on the day this report goes out. Write the
date and time checked here: ___]

## 3. Milestone reached

Milestone name: [___]
Date reached: [___]
Who signed it off: [___]
Proof link or commit: [___]

Known facts to use or cut, from project records:

- Round 1: 30 employees delivered. Terrain, sand shader, sky,
  worm, rider, scarf, controls, movement, particles, wake,
  abilities, audio, title, HUD, overlay, loading, objectives,
  props, compass, touch, performance, QA, README, and release
  prep all landed and were integrated.
- Round 2: a shader pass across the whole desert. Dunes, worm,
  rider, scarf, sand spray, trench, abilities, crystals, vortex,
  and the final grade all got richer detail. Medium preset stays
  the default.
- Round 3: black scene debug notes were written for terrain,
  includes, sky, post, character, camera, title, settings, and
  main.
- Round 5: the team grew to 101 agents. CEO plus the first 30,
  plus 70 new agents in 7 departments of 10. A Reading Academy,
  B Shader Lab, C Worm Division, D World and Art, E Gameplay,
  F QA and Screenshot, G Release and Comms.
- Step 1 screenshot gate passed in Anthony Chrome on Dec 20, 2026,
  18:41 to 18:43 HKT. The snow scene renders, W moves downhill
  with a track, and the camera follows. Green base commit 25e6800.

[Add the new milestone facts here. One fact per line. Add a source
for each fact: file, commit, screenshot, or live check.]

## 4. What works now

Fill one line per item. Keep words plain. Link proof where it exists.

- Start and title screen: [works / partial / broken] [proof: ___]
- Ride and steer: [___] [proof: ___]
- Boost, brake, and breach: [___] [proof: ___]
- Abilities 1 to 5: [___] [proof: ___]
- Spice blooms, compass, and timer: [___] [proof: ___]
- HUD and settings overlay: [___] [proof: ___]
- Sound, mute, and restart: [___] [proof: ___]
- Touch controls: [___] [proof: ___]
- Quality presets Low, Medium, High: [___] [proof: ___]
- Loading screen and fail messages: [___] [proof: ___]

## 5. Checks done

Only list checks that were really run. Write the result plain.

| Check | How it was run | Result | Date |
|---|---|---|---|
| Build | npm run build | [pass / fail] | [___] |
| Preview server | [___] | [___] | [___] |
| Title screen screenshot | Real player view, viewed by eye | [___] | [___] |
| Ride screenshot | Real player view, viewed by eye | [___] | [___] |
| Live site fetch | [___] | [___] | [___] |
| GitHub push read back | [___] | [___] | [___] |

Rule for this section: code reading alone never counts as visual QA.
A visual check counts only after a real screenshot was viewed.

## 6. What is still open

- [Open item 1. Owner: ___. Due: ___.]
- [Open item 2. Owner: ___. Due: ___.]
- [Open item 3. Owner: ___. Due: ___.]

Known open threads to confirm or cut:

- Ride view screenshot gates on the live build. The VM WebGPU
  adapter returns null, so ride shots need Anthony desktop Chrome.
- Tripo models held out of v1. A hero sandworm model at 0.46 MiB
  and a desert rider model at 0.66 MiB exist locally. The shipped
  worm and rider are procedural. Licence tier, file size route,
  and shader fit still need checks before the models ship.
- [Any bug found in the last playtest: ___]

## 7. Risks and blockers

- Browser need: Chrome or Edge on desktop, current version, with
  WebGPU and hardware acceleration on. There is no WebGL fallback.
- [Risk 2: ___]
- [Blocker 1, and who can clear it: ___]

## 8. Who did what

One line per department. Link the note file for each claim.

| Dept | Work this milestone | Note file |
|---|---|---|
| A Reading Academy | [___] | [docs/company/r5x-a___.md] |
| B Shader Lab | [___] | [docs/company/r5x-b___.md] |
| C Worm Division | [___] | [docs/company/r5x-c___.md] |
| D World and Art | [___] | [docs/company/r5x-d___.md] |
| E Gameplay | [___] | [docs/company/r5x-e___.md] |
| F QA and Screenshot | [___] | [docs/company/r5x-f___.md] |
| G Release and Comms | [___] | [docs/company/r5x-g___.md] |
| CEO | Integration, gates, push | [___] |

## 9. Next steps

In order. One owner and one date each.

1. [Next step. Owner: ___. Date: ___.]
2. [Next step. Owner: ___. Date: ___.]
3. [Next step. Owner: ___. Date: ___.]

Build one system at a time, with a screenshot gate after each system.

## 10. Links

- Play: https://dunesandworm.vercel.app
- Repo: [___]
- README: README.md in the repo root
- Progress log: PROGRESS.md in the repo root
- Company plan: COMPANY.md in the repo root
- Screenshots: [___]

## 11. Credits and licence note

Built by Anthony with Muse agents.
The engine is based on Snow Flow by Noniv, used under the MIT licence.
SANDWORM is fan made and non commercial. It has no link to the Dune
rights holders. All art and code in the game are original.

## 12. Sign off checklist

- [ ] Every bracket above is filled or cut.
- [ ] Every fact has a source: file, commit, screenshot, or live check.
- [ ] Play link was opened and checked today. Date written in section 2.
- [ ] Screenshots in this report were viewed by eye.
- [ ] Open items each have an owner and a date.
- [ ] Plain words pass done. Short lines. No jargon without a plain gloss.
- [ ] CEO read and approved the final text.
- [ ] Anthony read and approved the final text.

Signed: [name, date]
