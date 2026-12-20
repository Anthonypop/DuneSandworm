# SANDWORM

A fan-made sandworm riding game for the browser. Ride a giant sandworm
across endless dunes, carve through the sand, breach into the air, and
collect spice blooms with sand and spice abilities.

**Play:** [SANDWORM on Vercel](https://dunesandworm.vercel.app)


## Objective

Collect 12 spice blooms before time runs out. Follow the compass to the
next bloom, ride through it to collect it, and keep your speed up on the
slopes. Press R to restart a run.

## Controls

| Key | Action |
|---|---|
| W | Boost |
| S | Brake |
| A / D | Steer left / right |
| Mouse | Look |
| Mouse wheel | Zoom |
| Shift | Sprint |
| Space | Breach |
| 1 | Sand Sweep |
| 2 | Spice Ribbon (hold) |
| 3 | Spice Bloom |
| 4 | Crystal Shards |
| 5 | Sand Vortex |
| F1 | Settings |
| M | Mute |
| R | Restart |

## Quality presets

Pick a preset on the title screen. Medium is the default.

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
