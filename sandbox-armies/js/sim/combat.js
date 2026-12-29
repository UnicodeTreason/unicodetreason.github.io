// Attacks and damage. Hits wait in sim.damage until the end of the tick.
(function () {
  const MIN_SHARE = 0.2;       // armour never stops more than 80%
  const VITAL_PROOF = 10;      // armour that leaves no vital spot open
  const STANDING_SPEED = 0.6;  // m/s; slower counts as standing still

  // Range between unit edges.
  function gap(sim, i, t) {
    const dx = sim.x[t] - sim.x[i];
    const dy = sim.y[t] - sim.y[i];
    return Math.sqrt(dx * dx + dy * dy) - sim.radius[i] - sim.radius[t];
  }

  const damageRoll = (sim, i) => 0.85 + 0.3 * SA.random(sim.seed, sim.tick, i, SA.roll.damage);

  // (dirX, dirY) is the unit direction of the blow. knockback is the speed it
  // would give an 80 kg target. bonus: from bonusVs unless given.
  function hit(sim, attackerKind, target, amount, dirX, dirY, knockback, bonus = -1) {
    const kind = sim.kind[target];
    const raw = amount * (bonus < 0 ? sim.kinds[attackerKind].bonus[kind] : bonus);
    const armour = sim.armourPoints[target];
    const dealt = Math.max(raw - armour, raw * MIN_SHARE);
    sim.damage[target] += dealt;
    if (sim.useMorale) SA.morale.frighten(sim, target, dealt, dirX, dirY, knockback);
    if (knockback > 0) {
      const kick = knockback * 80 * sim.invMass[target];
      sim.kickX[target] += dirX * kick;
      sim.kickY[target] += dirY * kick;
    }
  }

  // The chance that a hit on this target finds a vital spot: the full chance with
  // no armour, falling ever closer to none.
  function vitalChance(sim, vital, target) {
    const open = Math.max(0, 1 - sim.armourPoints[target] / VITAL_PROOF);
    return vital.chance * open * open;
  }

  // Puts the weapon away until the next blow, give or take a little.
  function rest(sim, i, ticks) {
    sim.lastAttack[i] = sim.tick;
    const vary = 0.9 + 0.2 * SA.random(sim.seed, sim.tick, i, SA.roll.cooldown);
    sim.cooldown[i] = Math.max(1, Math.round(ticks * vary)) - 1;
  }

  // An archer without arrows, or a carrier, defends himself with a knife.
  function stab(sim, i, t, dist) {
    const { KNIFE } = SA.supply;
    if (dist > KNIFE.range) return;
    const dx = sim.x[t] - sim.x[i];
    const dy = sim.y[t] - sim.y[i];
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    if (!SA.armour.stops(sim, t, dx / len, dy / len, false, i)) {
      hit(sim, sim.kind[i], t, KNIFE.damage * damageRoll(sim, i), dx / len, dy / len, 0, 1);
    }
    rest(sim, i, KNIFE.cooldown * SA.config.tickRate);
  }

  function attackAll(sim) {
    const { alive, cooldown, target, arrows, carrier } = sim;
    for (let i = 0; i < sim.count; i++) {
      if (alive[i] === 0 || sim.routing[i] === 1) continue;
      if (cooldown[i] > 0) { cooldown[i]--; continue; }
      const t = target[i];
      if (t < 0) continue;
      const k = sim.kinds[sim.kind[i]];
      const attack = k.attack;
      const dist = gap(sim, i, t);
      if (attack.ammo > 0 && (arrows[i] === 0 || carrier[i] === 1)) { stab(sim, i, t, dist); continue; }
      if (dist > attack.range || (attack.minRange > 0 && dist < attack.minRange)) continue;
      if (!attack.whileMoving &&
          sim.vx[i] * sim.vx[i] + sim.vy[i] * sim.vy[i] > STANDING_SPEED * STANDING_SPEED) continue;

      k.attackType.execute(sim, i, t, attack);
      if (attack.ammo > 0) arrows[i]--;
      rest(sim, i, k.cooldownTicks);
    }
  }

  function applyDamage(sim) {
    const { alive, hp, damage } = sim;
    for (let i = 0; i < sim.count; i++) {
      if (alive[i] === 0 || damage[i] === 0) continue;
      hp[i] -= damage[i];
      damage[i] = 0;
      sim.lastDamageTick = sim.tick;
      if (hp[i] <= 0) {
        hp[i] = 0;
        alive[i] = 0;
        sim.teamAlive[sim.team[i]]--;
        if (sim.routing[i] === 1) {
          sim.routing[i] = 0;
          sim.teamRouting[sim.team[i]]--;
        }
        sim.deaths[sim.deathCount++] = i;
      }
    }
  }

  SA.combat = { gap, damageRoll, vitalChance, hit, attackAll, applyDamage };
})();
