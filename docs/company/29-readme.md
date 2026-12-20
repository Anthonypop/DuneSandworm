# Employee 29: README and Licence

## What changed

- Rewrote README.md for SANDWORM. Sections: what it is, play link
  placeholder, objective, controls table, quality presets, browser
  needs, run locally, credits, fan-made note.
- Play link placeholder is PASTE_VERCEL_URL_HERE, with an HTML comment
  asking the CEO to swap in the final Vercel URL.
- Controls table covers W boost, S brake, A/D steer, mouse look, wheel
  zoom, Shift sprint, Space breach, abilities 1 to 5 (Sand Sweep, Spice
  Ribbon hold, Spice Bloom, Crystal Shards, Sand Vortex), F1 settings,
  M mute, R restart.
- Objective states 12 spice blooms before time runs out.
- Quality presets Low, Medium, High, with Medium as default.
- Browser needs: Chrome or Edge desktop, WebGPU, hardware acceleration
  on.
- Run locally: npm install, npm run dev, npm run build, plus preview.
- Credits: built by Anthony with Muse agents. Engine based on Snow
  Flow by Noniv under the MIT licence, with the link
  https://github.com/Noniv/snowflow_demo
- Fan-made note: non-commercial, no affiliation with Dune rights
  holders, original art and code only.
- package.json: name set to sandworm, description rewritten, keywords
  updated. Version, scripts, licence field, and dependencies left as
  they were.

## Files touched

- README.md
- package.json (name, description, keywords only)
- docs/company/29-readme.md (this report)

LICENSE left untouched.

## Checks run

- Read COMPANY.md before writing.
- package.json validated with python3 -m json.tool. Valid JSON.
- Grep for em dashes in README.md and package.json. None found.
- Grep for "not X but Y" phrasing in README.md. None found.

## Risks

- The Vercel placeholder needs the CEO swap before release, or the play
  link points nowhere.
- Controls and ability names follow the CEO brief. If Wave A or B
  changes a key or a name, the table needs a matching edit.

## Requests for CEO

- Fill the final Vercel URL in place of PASTE_VERCEL_URL_HERE.
- Confirm the timer length if you want it named in the objective
  section. The README keeps it general for now.
