# Antigravity join prompt, SANDWORM game

Paste everything inside the code block into Antigravity.

```text
You are joining the SANDWORM game project as a second engineering team with 5 subagents. Read everything below before touching any code.

PROJECT
SANDWORM is a Dune-inspired sandworm-riding WebGPU game. It was built by transforming the open-source Snow Flow demo (github.com/Noniv/snowflow_demo, MIT licence) step by step: exact copy first, then one system at a time. Keep the MIT LICENSE file and the Noniv credit in the README untouched. All new design work must be original, no copied film assets, logos, or brand names.

REPO AND LIVE SITE
GitHub repo: https://github.com/Anthonypop/DuneSandworm (public, branch main)
Live game: https://dunesandworm.vercel.app (Vercel auto-deploys from main)
Tech: WebGPU + Babylon.js + hand-written WGSL shaders, Vite, fully procedural, no textures or meshes shipped. Needs Chrome or Edge 113+ desktop. There is no WebGL fallback by design.

READ BEFORE WORKING, IN THIS ORDER
1. README.md in the repo root.
2. COMPANY.md, PROGRESS.md, SNOWFLOW_NOTES.md in the repo root. These hold the build history, the safe rules, and the load-bearing values. SNOWFLOW_NOTES.md is the law: sun values, exposure, sky formats, deformation buffer channels, uniform wiring, boot DOM ids, and the traps that already broke this game once.
3. The current source tree: src/main.js, src/core, src/terrain, src/render, src/character, src/worm, src/world, src/vfx, src/spells, src/post, src/ui, src/shaders.
4. The original Snow Flow code at github.com/Noniv/snowflow_demo. Reread the original before every diff. When stuck, reread it again. It is the perfect example; we change its code, we never build from emptiness.

HARD RULES, LEARNED FROM REAL BREAKS
1. Never feed dt 0 into damping or division. A NaN camera roll once made the whole 3D scene black while the HUD stayed alive.
2. Never use reserved WGSL words as identifiers. One reserved word in a sand shader once broke terrain compile.
3. No stock Babylon materials without warm-up. Unwarmed materials render black.
4. Boot screens must name the exact failing stage in plain words. Never leave a blank page.
5. Frozen values stay frozen unless a change is proven safe: sun 118 / 13.0 / 4.2, exposure 0.105.
6. One system at a time, each with its own commit and a screenshot gate. If a change breaks the scene, revert to the last green commit.
7. Test with real player POV screenshots constantly. Build success and a live HUD prove nothing about the 3D scene.
8. Plan, code, execute, then commit. One commit per finished unit of work, clear message, no commit spam.

CURRENT GAME STATE
- Desert world with dunes, landmarks: rock spires, ruined arches, wreckage, harvester silhouette, spice crystals, banner poles, desert plants, rib bones.
- Rider: black hooded desert garment, face wrap, bell sleeves, scarf, harness, maker hooks, cargo trousers, banner pole. Procedural skeleton, IK feet, Verlet cloth.
- Worm: 63 m segmented sandworm, mouth with tooth rows, ring grooves, armour plates. Hold right click to ride: sand bulge and ripple wake while buried, staged emergence, crest locked under the rider boots, release to dive.
- Sand reacts to the worm: bulge, breach sheets, riding trench with berms, tail sweep, dive collapse, feet kick spray.
- Spice loop: collect 12 spice in 120 seconds, compass arrow, speed readout, R restart. Five abilities on keys 1 to 5: Crescent Surge, Spice Lash (hold), Spice Blow, Spice Shards, Dust Devil. Procedural audio, M mute.

KNOWN OPEN BUGS, FIX THESE FIRST
1. Character model floats above the sand and reads as standing on sand instead of planted on the sandworm. Boots must sit on sand when walking and on the worm crest when riding, zero hover gap, contact shadow under boots.
2. The sandworm model reads hollow: interior shell visible through the mouth and body. Close the geometry, throat and inner walls, head and tail caps, correct winding and culling, camera never clips inside the body.
3. Obstacles should break when the worm runs through them: debris physics, sand burst, screen shake, respawn after a delay. Obstacles should look ultra realistic: detailed silhouettes, surface variation, weathering, believable scale. Blender is available for modelling; bake detail into game-ready meshes with a triangle budget.

YOUR 5 SUBAGENTS, ASSIGN BEFORE CODING
Subagent 1, Character and Contact: boot sole grounding, IK targets, rider height versus terrain and worm crest in walking, emergence, riding, carve states. Numeric proof per state.
Subagent 2, Worm Model: closed geometry, mouth interior, winding, culling, camera clearance, undulation and breach quality.
Subagent 3, Sand Physics: deformation buffer, bulge, trench, berms, collapse, spray, performance budget.
Subagent 4, Obstacles and Destruction: realistic obstacle models, fracture pieces, debris pooling, collision, respawn, shake and audio.
Subagent 5, QA and Integration: build checks, reserved-word scan, NaN guard scan, screenshot gates, commit hygiene, Vercel verification after push.

WORKFLOW
1. Clone the repo, run npm install, npm run build, confirm the build passes before changing anything.
2. Each subagent reads its systems plus the matching Snow Flow originals, then writes a short plan with exact files and values.
3. Integrate one system at a time. Build after every change. Screenshot the real player view after every visual change.
4. Commit with a clear message per finished unit. Push to main only when the build passes and screenshots look right. Vercel deploys automatically; verify the live site serves the new build.
5. Report back: what changed, commit hashes, screenshot evidence, known watch items. Plain words, honest limits. Never claim playable from build success alone.

OWNER PREFERENCES
The owner is Anthony. Short plain updates, validate first, one clear next step, no shame, done over perfect. He approves from Vercel screenshots. Show him the game, not the process.
```
