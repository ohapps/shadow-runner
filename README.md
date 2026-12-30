# Shadow Runner

A top-down combat driving game built with [Phaser 4](https://phaser.io) and TypeScript.
Outrun enemy agents across valleys, deserts, snowy passes and rivers, by day and by night.
All art and audio are generated in code, so there are no asset files.

## Play locally

Requires Node.js 22.12 or newer.

```bash
npm install
npm run dev        # http://localhost:5173 (add --host to reach it from other devices)
```

## Controls

| Action | Keyboard | Controller |
|---|---|---|
| Steer | ← → / A D | Left stick / D-pad |
| Gas / brake | ↑ W / ↓ S | RB / LB (or left stick up/down) |
| Machine gun (hold) | Space / J | RT / A |
| Special weapon | K / Shift | LT / B |
| Switch special | L | Y |
| Pause | Esc / P | Menu |

Every binding except steering and pause can be changed on the in-game **Controls** screen.
Settings, bindings and high scores are saved in the browser (localStorage).

Browsers only allow sound after the first key press or click, so press a key or click once on the title screen.

## Armor

Your car has an armor meter (top centre). Hits wear it down and the car is lost when it runs out:
scraping the road edge bounces you back for a little damage, while barriers, mines, bullets,
bombs, Thresher blades and enemy rams cost more. Only driving off a bridge into the river loses
the car outright. The supply truck fully repairs the car and clearing a stage repairs half.
You start with 3 reserve cars and earn another every 20,000 points.

## Upgrades

Passing score milestones (15,000, 35,000, 60,000, 100,000, then every 60,000) earns an upgrade.
At the next checkpoint you pick 1 of 3: reinforced armor, turbo engine, gun system (twin, rapid,
triple spread), pursuit tires, cargo hold (more special ammo) or ram plating. Each has 3 levels.
Upgrades are kept when you lose a car and are saved with the checkpoint, and the car itself
changes model as you install more (Runner Mk I, Mk II at 4 upgrades, Mk III at 9).

## Stages and continues

The road is split into stages of about 1½ minutes, each ending at a checkpoint finish line.
Crossing it pays a stage bonus (more for losing no cars, hitting no civilians, and a fast time)
and saves a checkpoint: the next stage and your score at that moment.

- Lose your last car and you get a 10-second **CONTINUE?** countdown. Continuing restarts the
  checkpoint stage with the score you had there and a fresh set of cars.
- The title screen offers **CONTINUE – STAGE N** even after the browser is closed.
- The high-score table shows the stage reached and how many continues the run used. A continued
  run updates its own entry instead of adding a new one.
- Stages 1–6 introduce the road features and enemies in turn. From stage 7 the game is endless and
  difficulty keeps climbing until surviving is nearly impossible.

## Build

```bash
npm run build      # type-check, then build into dist/
npm run preview    # serve dist/ at http://localhost:4173
```

The output is a plain static site: `index.html` plus hashed files in `dist/assets/`.
Phaser goes into its own file so returning players keep it cached when the game code changes.
The debug overlay and its cheat keys (F1) are left out of production builds.

## Deploy to Vercel

`vercel.json` already sets the build:

- install `npm ci`, build `npm run build`, output folder `dist`
- long-term caching for the hashed files in `/assets/`, and no caching for `index.html` so updates show up right away

Steps:

1. Push this repository to GitHub.
2. In Vercel, choose **Add New → Project** and import the repository. Vercel reads `vercel.json`, so no settings need changing.
3. Deploy. Each later push to `main` deploys to production, and other branches get preview URLs.

The build uses relative paths (`base: './'`), so the same `dist/` folder also works on any other static host or in a subfolder.

## Project layout

```
src/
  main.ts            Phaser config and scene list
  config.ts          tuning values (speeds, rules, colours)
  scenes/            Boot, Preload, Title, Game, Hud, GameOver, Settings, Controls
  input/             keyboard and controller → one set of actions, remappable
  entities/          player car, AI vehicles
  road/              road pieces, generator, terrain zones, hazards, scenery
  systems/           traffic, weapons, projectiles, effects, day/night, scores, settings
  audio/             synthesised sound effects, engine and music (Web Audio)
  art/               textures drawn in code
  ui/                menu widget
```
