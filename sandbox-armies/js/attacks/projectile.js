SA.attacks.register({
  id: 'projectile',
  whileMoving: false,
  fields: {
    projectileSpeed: { type: 'number', default: 45, min: 1 },
    scatter: { type: 'number', default: 0, min: 0 },
    hitRadius: { type: 'number', default: 0.8, min: 0.1 },
    splash: { type: 'number', default: 0, min: 0, max: 40 },
    clearance: { type: 'number', default: 3.5, min: 0, max: 40 },
    aimSpread: { type: 'number', default: 0, min: 0, max: 40 }, // 0 = everyone aims at the man nearest him
    friendlyFire: { type: 'boolean', default: false },
    // A hit may find a vital spot and do many times the harm. Armour makes it
    // rarer: see SA.combat.vitalChance.
    vital: {
      type: 'object',
      fields: {
        chance: { type: 'number', required: true, min: 0, max: 1 },
        multiplier: { type: 'number', default: 10, min: 1 }
      }
    },
    ammo: { type: 'number', default: 0, integer: true, min: 0, max: 10000 },       // 0 = never runs out
    carrierPer: { type: 'number', default: 0, integer: true, min: 0, max: 10000 }, // shooters to a carrier, 0 = none
    selfServe: { type: 'boolean', default: false }, // those who run out go back to a box where they started
    projectileLook: { type: 'string', default: 'arrow', oneOf: ['arrow', 'stone'] }
  },
  execute(sim, i, nearest, attack) {
    // Shoot over the melee at the rows behind it. Shots that can
    // hurt friends need room for the blast and a bad miss as well.
    const clear = attack.clearance > 0 && attack.friendlyFire
      ? Math.max(attack.clearance, attack.splash + attack.scatter) : attack.clearance;
    const target = SA.pickAim(sim, i, SA.spreadAim(sim, i, nearest, clear), clear);
    const dx = sim.x[target] - sim.x[i];
    const dy = sim.y[target] - sim.y[i];
    const dist = Math.sqrt(dx * dx + dy * dy);
    const ticks = Math.max(1, Math.round(dist / attack.projectileSpeed * SA.config.tickRate));

    // Aim where the target is heading, then miss by a bit.
    const seconds = ticks * SA.config.dt;
    const spread = attack.scatter * Math.min(1, dist / attack.range);
    const offX = (SA.random(sim.seed, sim.tick, i, SA.roll.scatterX) * 2 - 1) * spread;
    const offY = (SA.random(sim.seed, sim.tick, i, SA.roll.scatterY) * 2 - 1) * spread;
    SA.projectiles.launch(sim, i,
      sim.x[target] + sim.vx[target] * seconds + offX,
      sim.y[target] + sim.vy[target] * seconds + offY,
      ticks, attack.damage * SA.combat.damageRoll(sim, i));
  }
});
