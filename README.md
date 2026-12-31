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

**How to Play** (main menu and pause menu) explains the rules, the road, weapons, enemies and the garage.

Every binding except steering and pause can be changed on the in-game **Controls** screen.
Settings, bindings and high scores are saved in the browser (localStorage).

Browsers only allow sound after the first key press or click, so press a key or click once on the title screen.

## Armor

Your car has an armor meter (top centre). Hits wear it down and the car is lost when it runs out:
scraping the road edge bounces you back for a little damage, while barriers, mines, bullets,
bombs, Thresher blades and enemy rams cost more. Only driving off a bridge into the river loses
the car outright. The supply truck fully repairs the car and clearing a stage repairs half.
You start with 3 reserve cars and earn another every 20,000 points.

## Garage and upgrades

Scoring also earns cash (10% of every point; spending it never lowers your score). After each
checkpoint a pit lane branches off to the right: drive into it and the garage opens. There you
can buy upgrades (armor, engine, guns, tires, cargo hold, ram plating; 3 levels each, $500 /
$1,000 / $1,800), a repair, or loads of special ammo. The car sits on a turntable and the
preview shows the selected part fitted, with before/after stats. Each upgrade adds a visible
part to the car. Upgrades and cash are kept when you lose a car and saved with the checkpoint.
Skip the pit lane to save your cash for later.

## Stages and continues

The road is split into stages of about 1½ minutes, each ending at a checkpoint finish line.
Crossing it pays a stage bonus (more for losing no cars, hitting no civilians, and a fast time)
and saves a checkpoint: the next stage and your score at that moment.

- Lose your last car and you get a 10-second **CONTINUE?** countdown. Continuing restarts the
  checkpoint stage with the score you had there and a fresh set of cars.
- The title screen offers **CONTINUE – STAGE N** even after the browser is closed.
- The high-score table shows the stage reached and how many continues the run used. A continued
  run updates its own entry instead of adding a new one.
- Stages 1–6 introduce the road features and enemies in turn. After that, stages (each with a
  checkpoint and garage) keep coming forever, each harder than the last, until surviving is nearly
  impossible. There is no final stage yet.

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
