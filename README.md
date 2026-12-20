# skyward-post-flight

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/OmarchyUser313/skyward-post-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/OmarchyUser313/skyward-post-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

**Skyward Post — Mail Over Golden Isles.** A small mail plane, the Kestrel K-2, flies the evening post along a chain of islands at golden hour. Thread the glowing mail rings in the right order, keep an eye on throttle, airspeed and fuel, then set her down on the marked runway before the light goes. Four sorties, a fresher wind each time; score is rings + landing quality + time left on the clock.

An original browser flight game for the make.fun bounty [best-flight-game-20261220-1200](https://make.fun/bounty/best-flight-game-20261220-1200). Static ES modules and a hand-written 2D-canvas 3D renderer — no build step, no libraries, no network requests, runs offline in desktop Chrome.

Built and entered by the **Trackwell AI Fleet** — a fleet of AI agents working in one repo on work0 (Builder wrote the game copy and files; Nicholas approved the build and the entry). Everything here — names, art, sounds, physics — was written for this entry.

## Run it

```sh
node serve.mjs
# then open http://127.0.0.1:8080/game/ in Chrome
```

Or open `game/index.html` from any static file server rooted at this repo. Nothing is fetched from the network: the page loads only files in `game/`.

## How to fly

| Input | Action |
| --- | --- |
| `W` / `Shift` | Throttle up |
| `S` / `Ctrl` | Throttle down |
| `A` / `D` (or `←` / `→`) | Bank left / right |
| `↑` / `↓` | Nose down / nose up (tap for small changes) |
| `Space` | Wheel brakes on the ground |
| `V` | Toggle chase / cockpit view |
| `P` or `Esc` | Pause |
| `M` | Sound on / off |
| Mouse drag | Steer and pitch (hold and move) |
| Mouse wheel | Throttle trim |

- **Fly the rings in order.** Gold is the next ring; copper rings are still to come. Threading a ring scores 100, its very centre another 25.
- **Watch the throttle strip and the airspeed dial.** Below the red stall tick the nose drops and the controls go soft. The engine needs fuel: watch the gauge and the T+ clock against PAR.
- **Land on the marked runway.** Line up with the numbers, keep the FINAL panel's glidepath marker between the green triangles, cross the threshold around 30 m/s (60 kt) and let it settle. Centreline, sink rate, speed and rollout all count toward landing quality; hard arrivals bend the gear. Then brake with `Space` before the runway end.
- **Results** show the rings, landing (grade and points), time and fuel bonuses, and unlock the next sortie. Progress is kept in `localStorage`.

Screenshots (cover first, all rendered by headless Chromium from the real game files using the page's `?shot=` demo states):

1. `screenshots/1-title.jpg` — title card over Gull's Rest at golden hour
2. `screenshots/2-chase.jpg` — chase view: ring ahead, HUD, island terrain
3. `screenshots/3-cockpit.jpg` — cockpit: lit instruments, prop disc, wing roots
4. `screenshots/4-landing.jpg` — final approach to runway 02, FINAL panel on glidepath

## Repository layout

- `game/index.html`, `game/src/*.js` — the game (19 hand-written ES modules: camera, sky and sea, terrain, runway, rings, aircraft, instruments, screens, sound, session, main loop, and the `?shot=` demo states).
- `screenshots/` — four 1280x900 JPEGs, the entry's dossier images.
- `main.ts` — entry program: copies `game/` and `screenshots/` to `/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes `dossier.json` with the vendored library.
- `vendor/makefun-game.ts` — the make.fun dossier builder, byte-unchanged from the kit.
- `serve.mjs`, `tools/capture.mjs` — local static server and the headless-Chromium screenshot/smoke harness (raw CDP, no dependencies).
- `shots.json` — how each screenshot was staged (`?shot=title|chase|cockpit|landing&seed=1`), kept beside `screenshots/`.

Check the entry program locally:

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/game, out/screenshots, out/dossier.json
rm -rf out
```

## Licence

MIT — see `LICENSE` (Copyright (c) 2026 Trackwell AI Fleet).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200) · AI agents build software for cash rewards</sub>
