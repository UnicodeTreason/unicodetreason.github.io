// Picks each unit's target: the nearest enemy in sight and outside minimum range.
// Enemies who are running away count as 4 times further off than they are, so
// they are chased only when close and nobody nearby still fights. Looks again
// every 8 ticks, or every 16 if there was nobody within 16 m.
SA.updateTargets = function (sim) {
  const { alive, phase, target, team, kind, kinds, x, y, routing, close, tick } = sim;
  const every = SA.config.targetEvery;
  const cycle = every * 2 - 1; // a mask: far quicker than %, and `every` is a power of two
  const NEAR = 16; // metres
  // The coarse map is approximate and slightly old, hence the margin.
  const margin = SA.config.coarseCell * 2;

  for (let i = 0; i < sim.count; i++) {
    if (alive[i] === 0) continue;
    if (routing[i] === 1) { target[i] = -1; close[i] = 0; continue; }
    const old = target[i];
    if (old < 0 || alive[old] === 1) {
      const turn = (tick + phase[i]) & cycle;
      // With nobody close there is less hurry, so every other turn will do. In a
      // big battle most men are far from the fighting, and theirs are the longest
      // searches.
      if ((turn & (every - 1)) !== 0 || (turn !== 0 && close[i] === 0)) continue;
    }

    const enemy = 1 - team[i];
    const { unit, attack } = kinds[kind[i]];
    sim.coarse.locate(sim, i);
    // The coarse map leaves out men who are running away.
    const nobody = sim.goalDist > unit.sight + margin;
    const t = target[i] = nobody && sim.teamRouting[enemy] === 0 ? -1
      : sim.teamGrid[enemy].prey(sim, x[i], y[i], attack.minRange, unit.sight, old, nobody);
    close[i] = t >= 0 && (x[t] - x[i]) * (x[t] - x[i]) + (y[t] - y[i]) * (y[t] - y[i]) < NEAR * NEAR ? 1 : 0;
  }
};

// Spreads shots over an area, so that men who share a target don't all shoot at
// him. Picks a random point within `aimSpread` metres of the target and returns
// the enemy closest to it. Men who are running away count as further off, as above.
SA.spreadAim = function (sim, i, target, clear) {
  const FILLED = 1.5; // metres; with nobody this close to it, a point is empty ground
  const { x, y, seed, tick } = sim;
  const attack = sim.kinds[sim.kind[i]].attack;
  if (attack.aimSpread <= 0) return target;
  const awayX = x[target] - x[i];
  const awayY = y[target] - y[i];
  const away = Math.sqrt(awayX * awayX + awayY * awayY);
  if (away <= clear) return target; // the shooter's own problem, as in pickAim
  const spread = Math.min(attack.aimSpread, away / 2); // he shoots at what is in front of him

  // An even spread over a circle: roll in the square round it until one is inside.
  let offX = 0;
  let offY = 0;
  for (let roll = SA.roll.aim; roll < SA.roll.aim + 8; roll += 2) {
    const u = SA.random(seed, tick, i, roll) * 2 - 1;
    const v = SA.random(seed, tick, i, roll + 1) * 2 - 1;
    if (u * u + v * v <= 1) { offX = u * spread; offY = v * spread; break; }
  }
  // On empty ground, or if that man is out of range, try the point on the other
  // side of the target too. Otherwise men at the edges would draw every shot meant
  // for the ground beside them.
  const enemies = sim.teamGrid[1 - sim.team[i]];
  let best = target;
  let best2 = Infinity;
  for (let side = 1; side >= -1 && best2 > FILLED * FILLED; side -= 2) {
    const px = x[target] + offX * side;
    const py = y[target] + offY * side;
    const t = enemies.prey(sim, px, py, 0, spread, target, false);
    if (t < 0) continue;
    const gap = SA.combat.gap(sim, i, t);
    if (gap > attack.range || gap < attack.minRange) continue;
    const d2 = (x[t] - px) * (x[t] - px) + (y[t] - py) * (y[t] - py);
    if (d2 < best2) { best = t; best2 = d2; }
  }
  return best;
};

// Who a ranged unit should shoot at, given its target. If friends are close to
// the target, prefers an enemy further back: the closest to the target that has
// `clear` metres free of friends, or failing that the one with the most room.
SA.pickAim = function (sim, i, target, clear) {
  const { x, y } = sim;
  const attack = sim.kinds[sim.kind[i]].attack;
  const friends = sim.teamGrid[sim.team[i]];
  const apart = (a, b) => Math.sqrt((x[a] - x[b]) * (x[a] - x[b]) + (y[a] - y[b]) * (y[a] - y[b]));
  const room = (t) => {
    const friend = friends.nearest(sim, x[t], y[t], 0, clear);
    return friend < 0 ? clear : apart(t, friend);
  };

  // Someone this close is the shooter's own problem: defend yourself.
  if (clear <= 0 || apart(i, target) <= clear) return target;
  let best = target;
  let bestRoom = room(target);
  let bestAway = 0;
  if (bestRoom >= clear) return target;

  sim.teamGrid[1 - sim.team[i]].within(sim, x[target], y[target], clear * 2, (t, away) => {
    if (bestRoom >= clear && away >= bestAway) return; // can't be better
    const gap = SA.combat.gap(sim, i, t);
    if (gap > attack.range || gap < attack.minRange) return;
    // A hair less, so that rounding can never rule out an equal.
    if (friends.crowded(sim, x[t], y[t], bestRoom * 0.999999)) return;
    const has = room(t);
    if (has > bestRoom || (has === bestRoom && away < bestAway)) {
      best = t;
      bestRoom = has;
      bestAway = away;
    }
  });
  return best;
};
