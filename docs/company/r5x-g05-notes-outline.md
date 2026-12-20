# Dept G5: SNOWFLOW_NOTES outline

Status: draft outline for CEO review. This note changes no live file.
Date: Dec 20, 2026.
Sources: the 30 Round 4 maps in
`~/workspace/DuneSandworm-clean/docs/company/r4-01` to `r4-30`,
plus COMPANY.md Round 3 and Round 5 entries for method and gates.
Pristine reference: `~/workspace/snowflow-reference`, commit 5450397.

## What SNOWFLOW_NOTES is for

One editor owned file that teaches a new agent the original Snow Flow
engine before that agent touches SANDWORM code. It answers three
questions per system: how the original works, which values stay frozen,
and where a later sand change is allowed to land. It holds no proposed
diffs as fact. Every proposal stays labelled with its step number and
its screenshot gate.

## Editorial rules

1. Pristine facts first, proposals second, clearly separated per section.
2. Every claim cites its r4 map. Line numbers come from the r4 map,
   then get rechecked against the pristine file before publish.
3. Frozen and FROZEN-COLOUR verdicts copy across exactly as r4-03 and
   r4-30 record them. No silent rewording of a verdict.
4. Added SANDWORM modules live in an appendix. They never blend into
   the pristine engine sections.
5. Plain words, short lines, no em dashes, no negative parallelism.
6. One owner per section. Section owners match the r4 map authors
   where possible, so questions route to the person who read the code.

## Proposed structure

### 0. Front matter

- What Snow Flow is: WebGPU snow demo by Noniv, MIT licence,
  hand written WGSL, everything generated on the GPU at load.
  Source: pristine README, checked against r4-27.
- How to use the notes: read order for a new agent, gate rules,
  the one system at a time rule from COMPANY.md Round 5.
- Credit and licence pointer. LICENSE stays untouched. Owner: G2.

### 1. Boot and frame loop

Sources: r4-01 main boot, r4-02 frame loop, r4-06 loading and GPU util.

- Boot order in execution sequence, warm-up steps, pipeline warm
  behind the loading screen.
- Frame order map and timing. Order is the behaviour.
- Failure paths: missing WebGPU, failed device init, named stage
  errors, no fallback branch in the original.
- Hook points for new systems, smallest diff shape.

### 2. Settings, presets, and performance

Sources: r4-03 settings defaults, r4-30 performance, r4-22 UI overlay.

- All 55 defaults with verdicts. Count check: 2 STEP2,
  20 FROZEN-COLOUR, 33 FROZEN.
- Preset matrix and its three traps, including the empty ultra preset.
- The ambientBlue dead knob flag.
- Perf overlay map, frame budget notes, measurement protocol.
  Measurements start only after a green gate.

### 3. Input and camera

Sources: r4-04 input, r4-05 camera.

- Controls map exactly as the original, pointer lock flow.
- Camera rig and mat4 maps, spawn numbers, surf numbers.
- Later worm framing diff shape, held until its step gate.

### 4. Terrain and heightfield

Sources: r4-07 heightfield, r4-08 clipmap.

- Bake map, heightAt contract: CPU grounding samples the same
  surface the GPU draws.
- Clipmap mesh, placement, and displacement maps. One static mesh,
  one draw call, placement in the vertex shader.
- Invariants list, plus the later dune scale proposal as text only.

### 5. Snow shading and palette

Sources: r4-09 sand palette, r4-12 sky, r4-13 shadows.

- Every snow colour constant with line numbers, plus colour inputs
  owned outside the shading files.
- Sun values frozen list. Sky and IBL map.
- Shadow cascade map, depth prepass, caster registration pattern.
  Babylon cascade generator stays unused, with the reason stated.
- Step 2 palette and desert colour diffs as labelled proposals,
  each with its gate ask and reserved WGSL word scan.

### 6. Post chain, tonemap, and bloom

Sources: r4-14 post, r4-15 tonemap.

- Pass order map, shader maps, uniform wiring table, frozen list.
- Exposure and bloom maths at defaults.
- The bloom comment mismatch flagged for gate verification.
- Later warm grade proposal as labelled text only.

### 7. Deformation, contact, and wake

Sources: r4-10 deformation, r4-11 contact, r4-19 wake.

- Buffer map and channel meanings. Toroidal addressing, ping-pong
  pass, scroll and relax and splat in one dispatch.
- Brush signature and all five stamps. Invariants per stamp.
- Wake map and colour inventory.
- Step 3c trench proposals, frozen list, gate checklist.

### 8. Character, cloth, and surf state

Sources: r4-16 skeleton, r4-17 geometry, r4-18 cloth, r4-24 riding.

- figure.js and controller.js section maps, skeleton, public state
  surface other systems read every frame.
- Palette slots and the design reasoning behind the values.
- Cloth and fur maps, headline finding first.
- Surf mechanics map, slope assist sign finding, dt zero and NaN
  guards, step 3f riding proposal with gate checks.

### 9. Particles and spells

Sources: r4-20 particles, r4-21 spells.

- Particle pool map and spray shader map. Pool API stays stable.
- Five spell map, shared systems map, where the names live today.
- Complete colour inventory for owned files, step 3d diff as text,
  boundaries between spell owners.

### 10. UI and overlay

Source: r4-22 UI, with r4-06 boot screen flow.

- index.html and overlay.js maps. Element ids that must survive.
- Complete text change list and colour mapping list for step 3a.
- Zero logic proof checklist, handed to the diff guard section.

### 11. Build, deploy, and QA method

Sources: r4-27 deploy, r4-28 screenshots, r4-29 diff guard.

- package.json, vite.config.js, and index.html line maps.
- Build and Vercel verification method, changed-string markers
  per step.
- Screenshot standards: standard shot set, gate list per step,
  pass and fail in plain words. UI alone never counts as playable.
- Diff guard rejection rules and reserved WGSL word checklist.
  This section is the contract every later step diff gets judged by.

### Appendix A. SANDWORM added modules

Sources: r4-23 worm, r4-25 objectives, r4-26 audio.

- Worm body design: reference patterns it copies, shader contract,
  smallest integration diff, open decisions for CEO.
- Spice objectives module design, HUD additions, stock material
  risk check.
- Audio module design, mute safe design, step 3h gate checks.
- Clear label on every page of this appendix: new code, no pristine
  counterpart, integration only after its step gate.

### Appendix B. Glossary and frozen values index

- One table: term, meaning, r4 source. Seed from the A7 glossary
  note once CEO approves its terms.
- Frozen values index: value, file, verdict, r4 source. Built from
  r4-03, r4-12, r4-14, and r4-30 so an editor can audit a diff in
  one lookup.

## Assembly order

1. Sections 1, 2, and 11 first. Boot, settings, and QA method are
   the safety rails every other section leans on.
2. Sections 4 to 7 next. Terrain through character is the render
   core the black scene debug in Round 3 traced.
3. Sections 3, 8, 9, and 10 after that, in step order.
4. Appendices last, once step gates confirm which added modules ship.

## Open questions for CEO

1. File home: repo root as SNOWFLOW_NOTES.md, or docs/ beside
   COMPANY.md? G5 recommends docs/, with a one line pointer in
   README credits.
2. Publish timing: draft now from r4 maps, publish after the Step 2
   palette gate, so frozen verdicts get one live confirmation.
3. Length cap: G5 recommends a hard cap per section, with detail
   staying in the r4 maps and the notes linking out to them.
