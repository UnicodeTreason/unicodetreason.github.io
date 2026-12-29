// Projectiles in flight. They ignore everything until they land.
(function () {
  const FLOATS = ['fromX', 'fromY', 'toX', 'toY', 'amount'];
  const INTS = ['launched', 'lands', 'kind', 'team'];
  const EDGE_SHARE = 0.4; // splash damage left at the edge of the radius

  function create(capacity) {
    const p = { count: 0, capacity };
    for (const name of FLOATS) p[name] = new Float64Array(capacity);
    for (const name of INTS) p[name] = new Int32Array(capacity);
    return p;
  }

  function grow(p) {
    const bigger = create(p.capacity * 2);
    for (const name of [...FLOATS, ...INTS]) {
      bigger[name].set(p[name]);
      p[name] = bigger[name];
    }
    p.capacity = bigger.capacity;
  }

  function launch(sim, i, toX, toY, ticks, amount) {
    const p = sim.shots;
    if (p.count === p.capacity) grow(p);
    const s = p.count++;
    p.fromX[s] = sim.x[i];
    p.fromY[s] = sim.y[i];
    p.toX[s] = toX;
    p.toY[s] = toY;
    p.amount[s] = amount;
    p.launched[s] = sim.tick;
    p.lands[s] = sim.tick + ticks;
    p.kind[s] = sim.kind[i];
    p.team[s] = sim.team[i];
  }

  function land(sim, s) {
    const p = sim.shots;
    const attack = sim.kinds[p.kind[s]].attack;
    const x = p.toX[s];
    const y = p.toY[s];
    const amount = p.amount[s];
    const kind = p.kind[s];
    const enemies = sim.teamGrid[1 - p.team[s]];

    if (attack.splash > 0) {
      const blast = (t, dist) => {
        const share = 1 - (1 - EDGE_SHARE) * dist / attack.splash;
        const nx = dist > 0 ? (sim.x[t] - x) / dist : 0;
        const ny = dist > 0 ? (sim.y[t] - y) / dist : 0;
        SA.combat.hit(sim, kind, t, amount * share, nx, ny, attack.knockback * share);
      };
      enemies.within(sim, x, y, attack.splash, blast);
      if (attack.friendlyFire) sim.teamGrid[p.team[s]].within(sim, x, y, attack.splash, blast);
      // Remembered only so the renderer can show the impact.
      const slot = sim.impactCount++ % sim.impacts.length;
      sim.impacts[slot] = { x, y, radius: attack.splash, tick: sim.tick };
      return;
    }

    let t = enemies.nearest(sim, x, y, 0, attack.hitRadius);
    if (attack.friendlyFire) {
      // Whoever is closest to where it lands, whichever side he is on.
      const away2 = (j) => (sim.x[j] - x) * (sim.x[j] - x) + (sim.y[j] - y) * (sim.y[j] - y);
      const friend = sim.teamGrid[p.team[s]].nearest(sim, x, y, 0, attack.hitRadius);
      if (friend >= 0 && (t < 0 || away2(friend) < away2(t))) t = friend;
    }
    if (t < 0) return;
    const dx = x - p.fromX[s];
    const dy = y - p.fromY[s];
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    // Nothing anyone wears stops a stone.
    if (attack.projectileLook === 'arrow' && SA.armour.stops(sim, t, dx / len, dy / len, true, s)) {
      sim.stopped[sim.stoppedCount++ % sim.stopped.length] = { x: sim.x[t], y: sim.y[t] };
      return;
    }
    const { vital } = attack;
    const lucky = vital && SA.random(sim.seed, sim.tick, s, SA.roll.vital) < SA.combat.vitalChance(sim, vital, t);
    SA.combat.hit(sim, kind, t, lucky ? amount * vital.multiplier : amount, dx / len, dy / len, attack.knockback);
  }

  // Lands what is due and closes the gaps, keeping launch order.
  function update(sim) {
    const p = sim.shots;
    let kept = 0;
    for (let s = 0; s < p.count; s++) {
      if (p.lands[s] <= sim.tick) { land(sim, s); continue; }
      if (kept !== s) {
        p.fromX[kept] = p.fromX[s];
        p.fromY[kept] = p.fromY[s];
        p.toX[kept] = p.toX[s];
        p.toY[kept] = p.toY[s];
        p.amount[kept] = p.amount[s];
        p.launched[kept] = p.launched[s];
        p.lands[kept] = p.lands[s];
        p.kind[kept] = p.kind[s];
        p.team[kept] = p.team[s];
      }
      kept++;
    }
    p.count = kept;
  }

  SA.projectiles = { create, launch, update };
})();
