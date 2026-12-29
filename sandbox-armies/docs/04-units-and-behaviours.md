# 4. Adding units, behaviours, attacks and formations

## Add a unit

1. Create `js/units/pikeman.js`:

  ```js
  SA.units.register({
    id: 'pikeman',
    name: 'Pikeman',
    category: 'Infantry',
    description: 'Slow, very long reach.',
    tags: ['infantry'],
    hp: 90, armour: 2, speed: 2.4, radius: 0.4, mass: 85, morale: 65,
    behaviour: 'advance',
    attack: { type: 'melee', damage: 20, range: 3.5, cooldown: 1.8,
              bonusVs: { cavalry: 3 } },
    look: { shape: 'round', weapon: 'spear' }
  });
  ```

2. Add `'js/units/pikeman.js'` to the `units` list in `js/manifest.js`.

Reload. It is in the dropdown under Infantry.

### Unit fields

| Field              | Default                       | Meaning                                                |
| ------------------ | ----------------------------- | ------------------------------------------------------ |
| `id`               | required                      | Unique; used in save files, so don't rename it later   |
| `name`             | required                      | Shown in the UI                                        |
| `category`         | `'Other'`                     | Dropdown group; new names create new groups            |
| `description`      | `''`                          | One line under the dropdown                            |
| `tags`             | `[]`                          | What `bonusVs` matches against                         |
| `hp`               | required                      | Health                                                 |
| `armour`           | 0                             | Subtracted from each hit                               |
| `wears`            | `'none'`                      | Its usual armour: `none`, `leather`, `steel` or `plate` |
| `shield`           | false                         | Whether it usually has a shield                        |
| `speed`            | required                      | Top speed, m/s (up to 14)                              |
| `accel`            | 8                             | m/s²                                                   |
| `radius`           | 0.4                           | Metres (0.2 to 3)                                      |
| `mass`             | 80                            | Kilograms                                              |
| `morale`           | 50                            | Steadiness, 1 to 100: how much it takes to make it run |
| `sight`            | larger of 30 and range × 1.15 | Metres, at least 25                                    |
| `behaviour`        | `'advance'`                   | Default movement style                                 |
| `behaviourOptions` | `{}`                          | Overrides for that behaviour's options                 |
| `attack`           | required                      | See below                                              |
| `look`             | round, no weapon              | Appearance only                                        |

Unknown fields are rejected, so typos show up straight away.

### Attack fields

All attacks: `type`, `damage`, `range`, `cooldown` (seconds), `minRange` (0), `bonusVs` (`{ tag: multiplier }`), `whileMoving` (true for melee, false for projectile), `knockback` (0).

| Type         | Extra fields                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `melee`      | `charge: { minSpeed, multiplier, knockback }`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `projectile` | `projectileSpeed`, `scatter` (metres at full range), `aimSpread` (metres around the nearest enemy over which shots are spread, 0 = all at him), `hitRadius`, `splash` (radius, 0 = single target), `friendlyFire`, `clearance` (metres to keep between the aim and friends, 3.5; 0 = always shoot the nearest), `projectileLook` (`'arrow'` or `'stone'`), `vital: { chance, multiplier }` (a lucky hit; no effect with `splash`), `ammo` (shots each man carries, 0 = unlimited), `carrierPer` (one extra man per this many shooters brings more; 0 = none), `selfServe` (true = no carriers: those who run out go back to a box where the squad started) |

### Look

`shape`: `round`, `mounted` or `machine`. `weapon`: `sword`, `spear`, `lance`, `bow` or `none`. Armour and shields are drawn from `wears` and `shield`. New ones go in `SA.art.shapes` and `SA.art.weapons` in `js/render/sprites.js`.

## Add a behaviour

A behaviour only decides movement, and is not asked while the soldier is running away. Attacks fire automatically whenever the target is in range. Create the file, add it to `behaviours` in the manifest, and it appears in the Orders dropdown.

```js
SA.behaviours.register({
  id: 'timid',
  name: 'Timid',
  description: 'Backs away from anyone nearby.',
  options: { comfort: 15 },
  think(api, i) {
    if (api.hasTarget(i) && api.distToTarget(i) < api.option(i, 'comfort')) {
      api.moveAway(i);
    } else {
      api.stop(i);
    }
  }
});
```

### Behaviour API

`i` is the unit number.

| Call                         | Result                                          |
| ---------------------------- | ----------------------------------------------- |
| `hasTarget(i)`               | Whether an enemy is in sight                    |
| `distToTarget(i)`            | Edge-to-edge metres, or Infinity                |
| `distToEnemyArea(i)`         | Metres to the nearest known enemy group         |
| `range(i)`, `minRange(i)`    | From the unit's attack                          |
| `option(i, name)`            | Behaviour option                                |
| `moveToEnemy(i, pace)`       | Toward the target, else the nearest enemy group |
| `moveAway(i, pace)`          | Away from the target, sliding along field edges |
| `moveToward(i, x, y, pace)`  | Toward a point                                  |
| `keepRank(i)`                | Stand, drifting back into place in the squad    |
| `holdMark(i)`                | Return to the squad's spot unless fighting      |
| `ranksBehind(i)`             | Metres of formation behind this soldier         |
| `stop(i)`                    | Stand still                                     |
| `state(i)`, `setState(i, n)` | One whole number of memory, starting at 0       |
| `secondsInState(i)`          | Time since the last `setState`                  |
| `random(i, purpose)`         | Seeded value from 0 to 1                        |

`pace` is a fraction of top speed, 1 by default. Follow the [determinism rules](03-simulation.md#determinism-rules), and keep no variables outside the functions: memory belongs in `state`.

`moveToEnemy` marches in formation until the enemy is close. `moveToward` and `moveAway` always act alone.

## Add a formation

Create `js/formations/staggered.js` and add it to `formations` in the manifest. It appears in the side panel and on the squad card.

```js
SA.formations.register({
  id: 'staggered',
  name: 'Staggered',
  description: 'Every other rank is offset by half a place.',
  usesWidth: true,
  layout: (count, width) => SA.formationRows(count, () => width)
    .map(([forward, side]) => [forward, side + (forward % 2 ? 0.5 : 0)])
});
```

`layout(count, width)` returns one `[forward, side]` pair per soldier, in units of the gap between neighbours. Centring is done for you. Set `usesWidth: true` if it obeys the squad's width, and `spacing` (1 to 4) to widen every gap. The determinism rules apply.

## Add an attack type

```js
SA.attacks.register({
  id: 'drain',
  fields: { heal: { type: 'number', default: 0.5, min: 0, max: 1 } },
  execute(sim, i, target, attack) {
    SA.combat.hit(sim, sim.kind[i], target, attack.damage, 0, 0, 0);
    const max = sim.kinds[sim.kind[i]].unit.hp;
    sim.hp[i] = Math.min(max, sim.hp[i] + attack.damage * attack.heal);
  }
});
```

`execute` runs when the attack is ready and the target is in range. Range and cooldown are already handled. Use `SA.combat.hit` for instant damage or `SA.projectiles.launch` for something that flies.
