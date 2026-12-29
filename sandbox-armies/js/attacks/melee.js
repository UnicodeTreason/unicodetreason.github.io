SA.attacks.register({
  id: 'melee',
  fields: {
    charge: {
      type: 'object',
      fields: {
        minSpeed: { type: 'number', required: true, min: 0 },
        multiplier: { type: 'number', default: 2, min: 0 },
        knockback: { type: 'number', default: 0, min: 0 }
      }
    }
  },
  execute(sim, i, target, attack) {
    const dx = sim.x[target] - sim.x[i];
    const dy = sim.y[target] - sim.y[i];
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const nx = dx / len;
    const ny = dy / len;

    let damage = attack.damage;
    let knockback = attack.knockback;
    const charge = attack.charge;
    if (charge && sim.vx[i] * nx + sim.vy[i] * ny >= charge.minSpeed) {
      damage *= charge.multiplier;
      knockback += charge.knockback;
    }
    damage *= SA.combat.damageRoll(sim, i);
    // A blow that is stopped does no harm, but a charging horse still knocks him back.
    if (SA.armour.stops(sim, target, nx, ny, false, i)) damage = 0;
    if (damage === 0 && knockback === 0) return;
    SA.combat.hit(sim, sim.kind[i], target, damage, nx, ny, knockback);
  }
});
