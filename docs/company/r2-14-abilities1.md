# Employee 14, Abilities I, Round 2 Max Shaders

Mission: distinct shader identity for Sand Sweep and Spice Ribbon, spice glow ribbon with pulsing emissive feel.

## Shared shader safety (grep first)

`water.fragment.wgsl` plus `lib/water.wgsl` serve every strand spell. Callers found by grep:

- Sand Sweep: `PROFILE_SHEET`, density 0.86 after this pass, radius carries crest height up to about 2.15 m.
- Spice Ribbon: `PROFILE_TUBE`, density 0.38 after this pass, radius near 0.2 m.
- Spice Bloom (Employee 15): `PROFILE_TUBE`, density 0.54, radius up to about 0.9 m.
- Sand Vortex (Employee 15): `PROFILE_TUBE`, density 0.88, radius near 0.125 m.
- Crystallize and crystals use their own crystal path, no strand params.

No interface changed. Varyings, uniforms, profile ids, `setParams` and `column` signatures all stay as they were. Identity keys off signals every caller already sends: `vRadius` plus `vMilk` (sand load).

- `ribbonGlow = thinTube * spiceLoad`: opens for the ribbon, stays near zero for Bloom (fat tube), Vortex (very high load) and Sweep (tall radius, high load).
- `sandSheet = highLoad * tallRadius`: opens for the sweep, stays near zero for Bloom (mid load), Vortex (thin) and Ribbon (thin, low load).

## What changed

### src/shaders/water.fragment.wgsl

- Identity gates above, computed once per fragment.
- Spice Ribbon emissive: saturated orange core face-on, hot rim at the silhouette, a pulse travelling tailward along `vU`, a slow breathing swell at 3.4 rad/s, extra burn at the head, pale gold heart at pulse crests. Red sits far above blue in the emissive colour, so the bloom prefilter spice gate in `bloomDown.fragment.wgsl` picks it up at modest radiance. Peak emissive lands near 8 in scene radiance before exposure 0.15, in line with lit sand values.
- Sand Sweep face grain: streak noise runs down the sheet face and drifts crestward, fine grain rides on top, base shading darkens where the sheet meets its channel.
- Sand Sweep crest seam: thin flickering spice line along the crest lip (`vQ` near 1 on the sheet profile), matte sand everywhere else. That contrast separates sweep from ribbon at a glance.
- Warm reflection: sky reflection tint shifts warm on ribbon and sweep, cutting blue from the rim. No blue water look remains in either spell path. Absorption, refraction tint and froth were already spice orange from Round 1.

### src/shaders/lib/water.wgsl

- Thin tubes breathe: a small travelling bulge along the spine, radius gated, so the ribbon pulses in geometry while fat Bloom columns keep their shape. Vortex helices get a faint version of the same beat, amplitude 4.5 percent of radius.
- Sheet crest scallops: travelling ripple near the crest lip, frequency inside the lattice Nyquist along the spine.

### src/spells/ribbon.js

- `SPICE_DENSITY` 0.52 to 0.38: more translucency, emissive gate opens fully.
- Head dust 0.55 to 0.75 for brighter spice froth at the tearing tip.
- Tip light pulses on the same 3.4 rad/s swell as the shader, radius 6.5 to 7.0 m, base intensity 7.0 to 8.5, thrown flight burns 1.45x hotter until impact. Light count stays at one, respecting the four slot pool.

### src/spells/sweep.js

- `SAND_DENSITY` 0.80 to 0.86: opaque matte sand, sand-sheet gate opens fully.
- Crest dust gains a shimmer travelling along the arc.
- Crest light: deeper orange, radius 9.5 to 11.0 m, intensity 13 to 15 with a 7 rad/s flicker synced to the shader crest seam.

## Checks

- `node --check src/spells/sweep.js` pass.
- `node --check src/spells/ribbon.js` pass.
- `npm run build` pass, exit 0, built in 31.62 s. Vite imports WGSL as raw text, so the build proves bundling only. No WGSL validator (tint, naga) exists on this VM.
- Em dash grep over the four owned files: clean.
- Cost: two extra `noise2` calls gated behind `sandSheet`, a few sin and pow terms gated behind the identity masks, zero new texture fetches, zero new passes. Medium preset impact should stay negligible, stated as an estimate since the VM has no WebGPU adapter.

## Risks and requests for CEO

- Ride POV screenshot still needs Anthony desktop Chrome. Emissive strength, pulse speed and crest seam brightness are tuned by radiance maths against exposure and the bloom spice gate, sight unseen. First screenshot pass should cast Ribbon held, Ribbon thrown, and Sweep at full height.
- Bloom and Vortex visuals shift only through the shared geometry beat and near-zero identity gates. Employee 15 should confirm both still read as intended in the same screenshot pass.
- If the ribbon core clips to white on screen, first dial is the 3.4 pulse coefficient in the emissive block. If it reads dim, raise `SPICE_DENSITY` back toward 0.45 before touching shader values, since density also drives alpha.
