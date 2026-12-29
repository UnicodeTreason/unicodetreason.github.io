# 2. Architecture

## Constraint: plain scripts

Browsers refuse to load ES modules from `file://`, so every file is a classic script that adds to one global, `SA`. `js/manifest.js` lists the files and loads them in order. Both `index.html` and `tests.html` use it, so each file is listed once.

## Layers

```
core        registries, validation, seeded random
  ^
behaviours, attacks, formations, units   content: what armies are made of
  ^
sim         world, grids, targeting, squads, movement, combat, projectiles
  ^
render      camera, sprites, drawing        reads the sim, never writes it
  ^
ui          panel, placement, command, feed, battle loop   owns the current setup and sim
```

**The hard boundary:** `core`, `behaviours`, `attacks`, `formations`, `units`, `sim` and `scenarios.js` never touch the DOM, the clock or the renderer. That is what lets `tests.html` run battles without a canvas, and what keeps results repeatable.

## Files

| Path                                                                | Job                                              |
| ------------------------------------------------------------------- | ------------------------------------------------ |
| `js/manifest.js`                                                    | Ordered file list and loader                     |
| `js/preview.js`                                                     | The small battle on the site's homepage          |
| `js/core/namespace.js`                                              | `SA`, configuration, error collection            |
| `js/core/random.js`                                                 | Stateless seeded random                          |
| `js/core/registry.js`                                               | Generic registry and field validation            |
| `js/core/registries.js`                                             | The behaviour, attack and unit registries        |
| `js/behaviours/*.js`                                                | One movement style each                          |
| `js/attacks/*.js`                                                   | One attack type each                             |
| `js/formations/*.js`                                                | One formation shape each                         |
| `js/units/*.js`                                                     | One unit each                                    |
| `js/sim/setup.js`                                                   | Block layout, placement checks, setup validation |
| `js/sim/layout.js`                                                  | Turns a formation into centred slots             |
| `js/sim/squads.js`                                                  | Formation keeping and orders                     |
| `js/sim/avoid.js`                                                   | Cavalry going round friendly squads              |
| `js/sim/morale.js`                                                  | Morale: breaking, running and rallying           |
| `js/sim/supply.js`                                                  | Boxes of arrows, carriers, and empty archers     |
| `js/sim/world.js`                                                   | Allocates and fills the unit arrays              |
| `js/sim/grid.js`                                                    | Fine grid and coarse nearest-enemy map           |
| `js/sim/targeting.js`, `movement.js`, `combat.js`, `projectiles.js` | One simulation stage each                        |
| `js/sim/api.js`                                                     | The helpers handed to behaviours                 |
| `js/sim/sim.js`                                                     | Tick order, victory check, state hash            |
| `js/scenarios.js`                                                   | Sample setups                                    |
| `js/tests.js`                                                       | The tests behind `tests.html`                    |
| `js/render/*.js`                                                    | Camera, sprite drawing, renderer                 |
| `js/ui/panel.js`                                                    | Side panel: what to place, field, morale, seed   |
| `js/ui/placement.js`                                                | Pointer input: place, move, erase, pan, hover    |
| `js/ui/command.js`                                                  | Selecting squads and giving orders               |
| `js/ui/feed.js`                                                     | The list of squads breaking and rallying         |
| `js/ui/main.js`                                                     | Owns the setup and sim; main loop and keyboard   |

## Data flow

1. The UI edits a **setup**: a plain JSON object holding a seed, a field size, the morale switch and a list of blocks. Edits always make a new object, which is what undo keeps.
2. `new SA.Sim(setup)` expands the blocks into individual units. The setup screen shows this same object at tick 0.
3. The main loop calls `sim.step()` once per tick.
   When ticks cost too much for the chosen speed, the loop spends battle time at the rate the computer can keep up, so motion stays even and nothing is skipped.
4. The renderer reads the current and previous positions and blends between them.
5. Reset builds a new `Sim` from the untouched setup. There is no rewinding or cleanup.

Orders given during a battle go through `sim.order(squad, change)`, which also logs them in `sim.orders` with their tick. Giving a new `Sim` the same orders at the same ticks repeats the battle.

## Unit storage

Units are not objects. Each property is a typed array indexed by unit number (`sim.x[i]`, `sim.hp[i]`). Stats shared by a unit type live once in a **kind**: a unit definition combined with the behaviour it was ordered to use.

## Errors

A bad unit file must not break the page. `register()` catches the problem, adds it to `SA.errors` and skips that unit. The UI shows every collected error in a banner, and missing files are reported the same way.
