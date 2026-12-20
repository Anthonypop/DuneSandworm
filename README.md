# SANDWORM

A fan-made sandworm riding game for the browser. Ride a giant sandworm
across endless dunes, carve through the sand, breach into the air, and
collect spice blooms with sand and spice abilities.

**Play:** [SANDWORM on Vercel](https://dunesandworm.vercel.app)

Click the game once to lock the mouse and start riding. Press Esc to
release the mouse.

## Objective

Collect 12 spice blooms in 120 seconds. Follow the compass to the next
bloom, ride through it to collect it, and keep your speed up on the
slopes. Press R to restart a run.

## Controls

| Key | Action |
|---|---|
| W or Up arrow | Boost |
| S or Down arrow | Brake |
| A / D or Left / Right arrow | Steer left / right |
| Mouse | Look |
| Mouse wheel | Zoom |
| Shift | Sprint |
| Space | Breach |
| 1 | Sand Sweep |
| 2 | Spice Ribbon (hold) |
| 3 | Spice Bloom |
| 4 | Crystal Shards |
| 5 | Sand Vortex |
| F1 or ` | Settings |
| M | Mute |
| R | Restart |

On touch screens, on-screen buttons steer, boost, brake, and breach.
One ability button casts abilities 1 to 5 in turn. Desktop with a
keyboard and mouse gives the full ride.

## Version 2: max shaders

Version 2 is a shader pass across the whole desert:

- Dunes with sharper crest lines, slip faces, ripple detail, grain
  glints, and spice flecks in the trench
- Warm sand bounce, fresnel rim light, dust haze, and sun glow
- A worm with ring segment shading, dust coating, mouth sheen, and
  teeth translucency
- A rider with stillsuit weave detail and a scarf lit from behind by
  the sun
- Lit sand spray, shaded trench walls, and glowing spice abilities,
  amber crystals, and vortex dust
- A warm filmic grade with spice bloom, vignette, and grain

Costly effects scale with the quality preset. Medium stays the default
and aims to run well on a mid range GPU. High turns the detail up.

## Quality presets

Pick a preset on the title screen. Medium is the default. Your pick is
saved for the next load.

| Preset | Best for |
|---|---|
| Low | Older laptops and integrated graphics. Lower render scale and lighter effects. |
| Medium | Most desktop machines. Balanced detail and frame rate. |
| High | Strong discrete GPUs. Full detail and effects. |

If the game feels slow, drop one preset and reload. The F1 settings
overlay also exposes live sliders for fine tuning.

## Browser needs

- Chrome or Edge on desktop, current version
- WebGPU support, with hardware acceleration turned on
- A discrete GPU or a recent integrated GPU gives the smoothest ride

There is no WebGL fallback. If WebGPU is missing, the boot screen names
the failing stage and gives plain next steps. Check that hardware
acceleration is on in your browser settings, then reload.

## Run locally

```bash
npm install
npm run dev
npm run build
```

`npm run dev` starts the Vite dev server. `npm run build` writes the
production build to `dist/`. You can serve that build with
`npm run preview`.

## Credits

Built by Anthony with Muse agents.

The engine is based on Snow Flow by Noniv, used under the MIT licence:
https://github.com/Noniv/snowflow_demo

The MIT licence text lives in the LICENSE file in this repo.

## Fan-made note

SANDWORM is a fan-made, non-commercial project. It has no affiliation
with the Dune rights holders. All art and code in this game are
original. No Dune logos, film stills, book text, or other copied assets
appear in the game.
