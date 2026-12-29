# 1. Overview

Sandbox Armies is a browser toy: place blocks of medieval soldiers on a field, press Start, and watch one battle play out.

## Goals

- **Zero setup.** Double-click `index.html`. No server, build step or dependencies.
- **Deterministic.** The same setup, seed and orders always produce the same battle, tick for tick.
- **Modular units.** A unit is one small data file. The dropdown, stat summary and results table pick it up automatically.
- **Modular behaviours and attacks.** New movement styles and attack types plug in without changing the simulation core.
- **Scale.** Up to 80,000 individual soldiers in total, on a field of up to 960 × 576 m.

## Not in this version

Terrain, sound, multiplayer, and sprite art files.

## Battle flow

```
Setup  --Start-->  Running  <-->  Paused
  ^                   |
  |                   v
  +---- Reset ----  Ended  --Rematch--> Running
```

- **Setup:** choose a field and whether morale counts; place, move, erase, undo, load a scenario or a saved file.
- **Running / Paused:** the setup is locked, but squads of either side can be given orders. Squads that lose heart break and run, and some rally and fight again. Pausing also allows single ticks.
- **Ended:** the winner is shown, with the killed, fled and surviving. The original setup is always kept.

A battle ends when one side has nobody left, or nobody left who will fight. It is a draw if both sides fall on the same tick, if 60 seconds pass with nobody hurt and nobody still marching toward an unseen enemy, or after 10 minutes of battle time.

## Starting roster

| Unit         | Role                                                               | Default behaviour |
| ------------ | ------------------------------------------------------------------ | ----------------- |
| Swordsman    | Armoured line infantry                                             | Advance           |
| Spearman     | Longer reach, large bonus against cavalry                          | Advance           |
| Archer       | Massed long-range fire, weak against armour; carries 40 arrows     | Ranged            |
| Knight       | Heavy cavalry; hits hard at speed, then pulls back to charge again | Charge            |
| Horse Archer | Shoots on the move and keeps its distance; carries 30 arrows       | Skirmish          |
| Catapult     | Splash damage at very long range, helpless up close                | Ranged            |

Every 20 archers on foot bring an extra man, an arrow runner, who fetches arrows from a box behind the squad for those who have run out. Horse archers have none: they ride back for more to a box that stays where they started.
