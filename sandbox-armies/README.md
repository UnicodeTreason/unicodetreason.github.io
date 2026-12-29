# Sandbox Armies

Place medieval armies on a field and watch them fight one battle. The same setup, seed and orders always give exactly the same result.

**To play:** double-click `index.html`. There is nothing to install.

## Controls

- Start with the Scenario dropdown for ready-made battles, up to 80,000 soldiers. Big ones want a fast computer; a slow one plays them slower but never differently.
- To build your own, pick a team, unit and size in the side panel, then click the field to place the block. Large and Vast fields give more room.
- Drag to pan, scroll to zoom, Space to start or pause, 1 to 4 for speed, Ctrl+Z to undo. Press `?` for the full list.
- Before or during a battle, click a squad to select it, or Shift+drag a box around several. Drag them to place a ghost of where they should stand, or right-drag to draw their front line from left end to right end. Pick a formation on the card. Before the battle they are simply put there, and R or Shift+R turns them (or, with nothing selected, the block under the pointer or the next one you place). During it they march there. **Resume orders** lets them go back to fighting on their own.
- Each squad has a captain, in a gold hat with a white plume. Your orders spread outward from him, so a big squad sets off like a ripple. If he is killed, morale drops sharply and orders spread half as fast.
- Archers carry 40 arrows each. Arrow runners, one for every 20, bring more from the box behind the squad. Horse archers carry 30 and have no runners: a rider who runs out goes back to a box left where the squad started. The card shows how many arrows are left.
- Choose armour and shields for each block. Both can stop blows and arrows, and men who aren't fighting hold their shields overhead against arrows. A captain is armoured one level better than his men.
- Cavalry rides round friendly squads when there is room, and through them when there is not.
- Squads that lose heart break and run, and take no orders. Some rally and fight again. Switch **Morale** off for a fight to the last man.

## Add a unit in two steps

1. Copy a file in `js/units/`, for example `spearman.js`, and change its `id`, `name` and stats.
2. Add the new file to the `units` list in `js/manifest.js`.

Reload the page and it is in the dropdown. If something is wrong, a banner says which unit and which field. Behaviours, attacks and formations work the same way: see [Adding units, behaviours, attacks and formations](docs/04-units-and-behaviours.md).

## Tests

Open `tests.html`. The full run takes around a minute.

- `tests.html?only=10,000` runs only tests whose name contains that text.
- `tests.html?part=1/3` runs a third of them, so three tabs can share the work.

## Design documents

1. [Overview](docs/01-overview.md)
2. [Architecture](docs/02-architecture.md)
3. [Simulation](docs/03-simulation.md)
4. [Adding units, behaviours, attacks and formations](docs/04-units-and-behaviours.md)
5. [User interface](docs/05-ui.md)
