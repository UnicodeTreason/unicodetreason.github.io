// What soldiers wear and carry to stop blows. Body armour comes in levels; a shield
// goes with any of them. Both can stop a blow or an arrow outright, on top of what
// armour takes off every hit. Rules: docs/03-simulation.md, "Armour and shields".
// Loaded early, because unit files name their level.
(function () {
  // From light to heavy. points: taken off each hit, compared with the other levels.
  // blow, arrow: the chance to stop one altogether, from any side.
  const LEVELS = [
    { id: 'none', name: 'None', points: 0, blow: 0, arrow: 0 },
    { id: 'leather', name: 'Leather', points: 2, blow: 0.03, arrow: 0.05 },
    { id: 'steel', name: 'Steel', points: 5, blow: 0.06, arrow: 0.1 },
    { id: 'plate', name: 'Full plate', points: 8, blow: 0.1, arrow: 0.2 }
  ];
  // A shield stops what comes from the front. Held overhead it stops arrows only,
  // but from every side.
  const SHIELD = { blow: 0.08, arrow: 0.15, overhead: 0.5 };
  const FRONT = 0.25; // cosine of the widest angle off his front that it covers

  const levelOf = (id) => LEVELS.findIndex((level) => level.id === id);

  // Engines have no say in what they wear.
  const choosable = (unit) => !unit.tags.includes('siege');

  // What the men of a block wear: { wears, shield }, its own choice or the unit's usual.
  const worn = (unit, block) => ({
    wears: typeof block.armour === 'string' ? block.armour : unit.wears,
    shield: typeof block.shield === 'boolean' ? block.shield : unit.shield
  });

  // What armour of this level takes off each hit. The unit's own figure is for its usual one.
  const pointsOff = (unit, level) => Math.max(0, unit.armour + LEVELS[level].points - LEVELS[levelOf(unit.wears)].points);

  const either = (a, b) => 1 - (1 - a) * (1 - b);

  // For the interface: the chances of stopping a blow and an arrow, from the front.
  const chances = ({ wears, shield }) => {
    const level = LEVELS[levelOf(wears)];
    return {
      blow: either(level.blow, shield ? SHIELD.blow : 0),
      arrow: either(level.arrow, shield ? SHIELD.arrow : 0),
      overhead: shield ? either(level.arrow, SHIELD.overhead) : 0
    };
  };

  const describe = ({ wears, shield }) => {
    if (wears === 'none') return shield ? 'Shield' : 'No armour';
    return LEVELS[levelOf(wears)].name + (shield ? ' and shield' : '');
  };

  // What a captain wears among men who wear this: one level better, up to the best.
  const captains = (unit, wears) =>
    (choosable(unit) ? LEVELS[Math.min(LEVELS.length - 1, levelOf(wears) + 1)].id : wears);

  // Hands a new squad its armour. The captain's is one level better, and arrow
  // carriers have no hand free for a shield.
  function dress(sim, squad) {
    const { unit, wears, shield } = squad.kind;
    const level = levelOf(wears);
    const his = levelOf(captains(unit, wears));
    for (let i = squad.first; i < squad.first + squad.size; i++) {
      const own = sim.captain[i] === 1 ? his : level;
      sim.armour[i] = own;
      sim.armourPoints[i] = pointsOff(unit, own);
      sim.shield[i] = shield && sim.carrier[i] === 0 ? 1 : 0;
    }
  }

  // Whether he holds his shield overhead: he has one, and neither fights nor shoots.
  function raised(sim, i) {
    if (sim.shield[i] === 0 || sim.routing[i] === 1) return false;
    const { attack, cooldownTicks } = sim.kinds[sim.kind[i]];
    if (attack.type === 'projectile' && sim.tick - sim.lastAttack[i] < cooldownTicks * 1.5) return false;
    return !SA.squads.fighting(sim, i);
  }

  // Whether something travelling along (dirX, dirY) meets his front: the way to the
  // enemy he is watching, or the way his squad faces.
  function fromFront(sim, i, dirX, dirY) {
    const t = sim.target[i];
    let { fx, fy } = sim.squads[sim.squad[i]];
    if (t >= 0 && sim.alive[t] === 1) {
      const dx = sim.x[t] - sim.x[i];
      const dy = sim.y[t] - sim.y[i];
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      fx = dx / len;
      fy = dy / len;
    }
    return -(dirX * fx + dirY * fy) >= FRONT;
  }

  // Whether soldier i stops a blow, or an arrow. `roll` tells apart the ones landing
  // in the same tick: the number of the striker, or of the shot.
  function stops(sim, i, dirX, dirY, isArrow, roll) {
    const level = LEVELS[sim.armour[i]];
    let chance = isArrow ? level.arrow : level.blow;
    // A man running away has thrown his shield down.
    if (sim.shield[i] === 1 && sim.routing[i] === 0) {
      if (isArrow && raised(sim, i)) chance = either(chance, SHIELD.overhead);
      else if (fromFront(sim, i, dirX, dirY)) chance = either(chance, isArrow ? SHIELD.arrow : SHIELD.blow);
    }
    return chance > 0 && SA.random(sim.seed, sim.tick, roll, isArrow ? SA.roll.stopArrow : SA.roll.stopBlow) < chance;
  }

  SA.armour = { LEVELS, SHIELD, levelOf, choosable, worn, pointsOff, chances, describe, captains, dress, raised, stops };
})();
