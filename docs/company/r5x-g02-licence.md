# Dept G2: Credits and Licence Audit

Date: 2026-12-20. Scope: read-only audit. This note is the only file written.

## Verdict

LICENSE is untouched. Credits are present in the repo. Two small gaps are flagged for the CEO below.

## LICENSE versus pristine

Pristine reference: `~/workspace/snowflow-reference/LICENSE`, commit 5450397, per COMPANY.md Round 3.

Checks run:

- `sha256sum` on both files. Both hash to `b108a76735ab7cc0eab686fc3e85ca668bdb8866977093846d01bac5b6440453`.
- `cmp` on both files. Result: identical, byte for byte.
- `wc -c` on both files. Both are 1076 bytes.

Content summary: MIT License, Copyright (c) 2026 Maksymilian Dendura, standard permission grant, condition that the copyright notice and permission notice stay in all copies or substantial portions, standard as-is warranty disclaimer.

Conclusion: the DuneSandworm LICENSE matches the pristine Snow Flow LICENSE exactly. Nobody has edited it. Keep it that way. Any future credit additions belong in README or UI text, with LICENSE left alone.

## Credits present

- README.md, Credits section: "Built by Anthony with Muse agents." Engine credit reads "The engine is based on Snow Flow by Noniv, used under the MIT licence" with the link https://github.com/Noniv/snowflow_demo and a line pointing at the LICENSE file in the repo.
- README.md, Fan-made note: fan-made, non-commercial, no affiliation with the Dune rights holders, original art and code, no copied Dune logos, film stills, book text, or assets.
- package.json: `"license": "MIT"`, name sandworm, fan-made wording in the description.
- src/main.js header, line 5: "Built on the Snow Flow engine by Noniv, MIT licence."
- COMPANY.md line 3 records the standing rule: Snow Flow by Noniv, MIT licence, LICENSE kept untouched, credit in README.
- Em dash check: zero em dashes in README.md, LICENSE, and index.html.

## Gaps flagged for the CEO

1. Copyright holder name. LICENSE names Maksymilian Dendura. README credits the handle Noniv. Both point at the same author, and the LICENSE file itself carries the legal notice, so the MIT condition is met in the repo. Adding the full name next to the handle in README would make the credit unambiguous for a casual reader. Proposed line for the README owner: "The engine is based on Snow Flow by Noniv (Maksymilian Dendura), used under the MIT licence". Proposal only. This audit made no edit.

2. Deployed build carries no licence text. The `dist/` output holds assets, index.html, and models. No LICENSE copy ships with it, and index.html shows no credit line. The MIT condition asks for the copyright and permission notices in all copies or substantial portions of the software. The GitHub repo satisfies this. The Vercel-served build is a separate copy and currently shows no notice. Cheap fixes for the CEO to choose from: add a small credits line on the title screen naming Noniv and the MIT licence, or place a copy of LICENSE under `public/` so Vite ships it with the build, or do both. The title screen line also gives players visible credit, which the repo README cannot do.

3. Tripo models add a second rights layer. `public/models/worm.glb` and `public/models/rider.glb` ship with the game. Docs/company/23-tripo.md already flags this layer and the unknown credit charge. This audit adds one point: README credits cover Snow Flow and Anthony only. If the GLBs stay in the shipped build, a short Tripo generation credit line in README would close the loop. CEO call, tied to the Tripo ship or hold decision.

## What was checked and how

- Hash, byte compare, and size compare of LICENSE against the pristine reference.
- Text search for credit, licence, copyright, Noniv, and Snow Flow across README.md, package.json, COMPANY.md, index.html, and src/main.js, excluding node_modules and dist.
- Directory listing of dist/ and public/models/ for shipped licence text and model assets.
- Em dash count in README.md, LICENSE, and index.html.

No files were edited, moved, or built. The only write is this note.
