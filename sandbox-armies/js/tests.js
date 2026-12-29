// Runs in tests.html. Each test returns a short note or throws.
(function () {
  const tests = [];
  const test = (name, run) => tests.push({ name, run });
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const scenario = (id) => SA.setup.validate(SA.scenarios.find((s) => s.id === id).setup);
  const pause = () => new Promise((resolve) => setTimeout(resolve));

  function throwsWith(run, text) {
    try { run(); } catch (error) {
      assert(error.message.includes(text), `Expected a message containing "${text}", got: ${error.message}`);
      return error.message;
    }
    throw new Error(`Expected an error containing "${text}"`);
  }

  function duel(a, b, seed, gap = 60) {
    const one = (team, side) => ({ team, spacing: 1.2, orders: null, y: 120, x: 200 + (team ? gap : -gap) / 2, ...side });
    return new SA.Sim(SA.setup.validate({ version: 1, seed, blocks: [one(0, a), one(1, b)] }));
  }

  const goodUnit = (more) => ({
    id: 'test-unit', name: 'Test unit', category: 'Test', hp: 50, speed: 3,
    attack: { type: 'melee', damage: 10, range: 1, cooldown: 1 }, ...more
  });

  test('All content files load without errors', () => {
    assert(SA_MISSING_FILES.length === 0, `Missing: ${SA_MISSING_FILES.join(', ')}`);
    assert(SA.errors.length === 0, SA.errors.join('\n'));
    return `${SA.units.all().length} units, ${SA.behaviours.all().length} behaviours, ${SA.attacks.all().length} attacks`;
  });

  test('Every scenario is a valid setup', () => {
    for (const s of SA.scenarios) SA.setup.validate(s.setup);
    return `${SA.scenarios.length} scenarios`;
  });

  test('Same setup and seed give the same battle', () => {
    const notes = [];
    for (const id of ['line-battle', 'siege', 'steppe-raid']) {
      const a = new SA.Sim(scenario(id));
      const b = new SA.Sim(scenario(id));
      while (!a.result) {
        a.run(50);
        b.run(50);
        assert(a.hash() === b.hash(), `${id}: hashes differ at tick ${a.tick}`);
      }
      notes.push(`${id} ${a.hash()} at tick ${a.tick}`);
    }
    return notes.join('\n');
  });

  test('Batch size does not change the battle', () => {
    const a = new SA.Sim(scenario('line-battle'));
    const b = new SA.Sim(scenario('line-battle'));
    a.run(900);
    for (let size = 1; b.tick < 900; size = size % 7 + 1) b.run(Math.min(size, 900 - b.tick));
    assert(a.hash() === b.hash(), 'hashes differ');
    return a.hash();
  });

  test('A different seed gives a different battle', () => {
    const setup = scenario('line-battle');
    const a = new SA.Sim(setup);
    const b = new SA.Sim({ ...setup, seed: setup.seed + 1 });
    a.run(900);
    b.run(900);
    assert(a.hash() !== b.hash(), 'hashes match');
  });

  // One test per unit, so that parts of the suite can share the work evenly.
  for (const unit of ['swordsman', 'archer', 'knight', 'horse-archer']) {
    test(`Mirrored armies favour neither side: ${unit}`, () => {
      const wins = [0, 0, 0];
      for (let seed = 1; seed <= 60; seed++) {
        const sim = duel({ unit, count: 30, width: 10 }, { unit, count: 30, width: 10 }, seed);
        sim.run(SA.config.maxTicks);
        wins[sim.result.winner < 0 ? 2 : sim.result.winner]++;
      }
      const note = `Red ${wins[0]}, Blue ${wins[1]}, draws ${wins[2]}`;
      // 60 fair battles land outside 18 to 42 about once in 800 runs.
      assert(Math.abs(wins[0] - wins[1]) <= 24, note);
      return note;
    });
  }

  test('Spearmen handle knights better than swordsmen do', () => {
    const fallen = (unit) => {
      let sum = 0;
      for (let seed = 1; seed <= 10; seed++) {
        const sim = duel({ unit, count: 100, width: 25 }, { unit: 'knight', count: 40, width: 20 }, seed, 100);
        sim.run(SA.config.maxTicks);
        sum += (40 - sim.teamAlive[1]) - (100 - sim.teamAlive[0]) * 0.4;
      }
      return sum / 10;
    };
    const spears = fallen('spearman');
    const swords = fallen('swordsman');
    const note = `Net score (40 = perfect, -40 = worst): spearmen ${spears.toFixed(1)}, swordsmen ${swords.toFixed(1)}`;
    assert(spears > swords, note);
    return note;
  });

  test('Catapults never fire inside minimum range', () => {
    const near = duel({ unit: 'catapult', count: 2, width: 2 }, { unit: 'swordsman', count: 5, width: 5, orders: 'hold' }, 1, 24);
    near.run(900);
    assert(near.lastAttack[0] < 0 && near.lastAttack[1] < 0, 'fired at a target that was too close');
    const far = duel({ unit: 'catapult', count: 2, width: 2 }, { unit: 'swordsman', count: 5, width: 5, orders: 'hold' }, 1, 80);
    far.run(900);
    assert(far.lastAttack[0] > 0, 'did not fire at a target in range');
  });

  test('Scattered survivors are always found', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const spot = (n) => 5 + SA.random(seed, 0, n, 200) * 0.9;
      const blocks = [{ team: 0, unit: 'swordsman', count: 3, width: 3, spacing: 1.2, orders: null, x: 200, y: 120 }];
      for (let n = 0; n < 6; n++) {
        blocks.push({ team: 1, unit: 'archer', count: 1, width: 1, spacing: 1.2, orders: 'hold',
          x: spot(n) / 5.9 * 60 * (n + 1), y: 20 + SA.random(seed, 1, n, 200) * 80 });
      }
      const sim = new SA.Sim(SA.setup.validate({ version: 1, seed, blocks }));
      sim.run(SA.config.maxTicks);
      assert(!sim.result.reason.includes('60 seconds'), `seed ${seed} stalled`);
    }
  });

  test('Units stay on the field with sane numbers', () => {
    const sim = new SA.Sim(scenario('siege'));
    while (!sim.result) {
      sim.run(30);
      for (let i = 0; i < sim.count; i++) {
        assert(sim.x[i] >= 0 && sim.x[i] <= sim.field.w && sim.y[i] >= 0 && sim.y[i] <= sim.field.h,
          `unit ${i} at ${sim.x[i]}, ${sim.y[i]} on tick ${sim.tick}`);
      }
    }
  });

  test('Bad unit definitions are explained', () => [
    throwsWith(() => SA.units.validate(goodUnit({ id: 'archer' })), 'already registered'),
    throwsWith(() => SA.units.validate(goodUnit({ sped: 3 })), 'unknown field "sped"'),
    throwsWith(() => SA.units.validate(goodUnit({ hp: 'lots' })), 'must be a number'),
    throwsWith(() => SA.units.validate(goodUnit({ behaviour: 'dance' })), 'not registered'),
    throwsWith(() => SA.units.validate(goodUnit({ attack: { type: 'melee', range: 1, cooldown: 1 } })), '"damage" is required')
  ].join('\n'));

  test('Bad setups are explained', () => {
    const setup = (block) => ({ version: 1, seed: 1, blocks: [{ team: 0, unit: 'archer', count: 10, width: 5, x: 100, y: 100, ...block }] });
    SA.setup.validate(setup({}));
    return [
      throwsWith(() => SA.setup.validate(setup({ unit: 'dragon' })), 'no unit called'),
      throwsWith(() => SA.setup.validate(setup({ x: -50 })), 'outside the field'),
      throwsWith(() => SA.setup.validate(setup({ count: 0 })), 'at least 1'),
      throwsWith(() => SA.setup.validate({ version: 9, seed: 1, blocks: [] }), 'not supported')
    ].join('\n');
  });

  test('A new unit, behaviour and attack plug in without other changes', () => {
    const before = SA.errors.length;
    // These are the examples from docs/04-units-and-behaviours.md.
    SA.behaviours.register({
      id: 'timid', name: 'Timid', options: { comfort: 15 },
      think(api, i) {
        if (api.hasTarget(i) && api.distToTarget(i) < api.option(i, 'comfort')) api.moveAway(i);
        else api.stop(i);
      }
    });
    SA.attacks.register({
      id: 'drain',
      fields: { heal: { type: 'number', default: 0.5, min: 0, max: 1 } },
      execute(sim, i, target, attack) {
        SA.combat.hit(sim, sim.kind[i], target, attack.damage, 0, 0, 0);
        const max = sim.kinds[sim.kind[i]].unit.hp;
        sim.hp[i] = Math.min(max, sim.hp[i] + attack.damage * attack.heal);
      }
    });
    SA.units.register(goodUnit({ speed: 4, attack: { type: 'drain', damage: 30, range: 1, cooldown: 0.5 } }));
    assert(SA.errors.length === before, SA.errors.slice(before).join('\n'));

    const group = SA.units.byCategory().find((g) => g.category === 'Test');
    assert(group && group.units[0].id === 'test-unit', 'not in the dropdown data');
    const sim = duel({ unit: 'test-unit', count: 60, width: 10 }, { unit: 'archer', count: 5, width: 5, orders: 'timid' }, 1);
    sim.run(SA.config.maxTicks);
    assert(sim.result.winner === 0, `unexpected result: ${sim.result.reason}`);
  });

  // ---- Aiming past friends ----

  // Two walls of swordsmen in melee, with Red shooters behind their own wall.
  function wallsWith(unit, count, x, seed = 1, men = 160) {
    const wall = (team) => ({ team, unit: 'swordsman', count: men, width: 32, x: team ? 208 : 192, y: 120 });
    return new SA.Sim(SA.setup.validate({ version: 1, seed, blocks: [
      wall(0), wall(1), { team: 0, unit, count, width: count, x, y: 120, spacing: unit === 'catapult' ? 2 : 1.2 }] }));
  }

  test('Archers aim a few rows behind the front line', () => {
    const sim = wallsWith('archer', 30, 165);
    const friendGap = (t) => {
      let nearest = Infinity;
      for (let j = 0; j < 160; j++) {
        if (!sim.alive[j]) continue;
        const dx = sim.x[j] - sim.x[t];
        const dy = sim.y[j] - sim.y[t];
        nearest = Math.min(nearest, Math.sqrt(dx * dx + dy * dy));
      }
      return nearest;
    };
    // Watch the aim of every shot really taken once the walls have met.
    const pick = SA.pickAim;
    const front = [];
    const aimed = [];
    SA.pickAim = (s, i, target, clear) => {
      const t = pick(s, i, target, clear);
      if (s.teamAlive[0] < 192) { front.push(friendGap(s.target[i])); aimed.push(friendGap(t)); } // of 160 + 30 + 2 carriers
      return t;
    };
    try { sim.run(500); } finally { SA.pickAim = pick; }
    const mean = (list) => list.reduce((sum, v) => sum + v, 0) / list.length;
    const note = `${aimed.length} shots: nearest enemy ${mean(front).toFixed(1)} m from a friend, enemy aimed at ${mean(aimed).toFixed(1)} m`;
    assert(aimed.length > 50, `only ${aimed.length} shots`);
    assert(mean(front) < 2.5 && mean(aimed) > 3, note);
    return note;
  });

  test('Catapults hurt fewer friends by aiming past them', () => {
    // Damage dealt to each side by catapults over 10 battles between walls ten
    // deep. In thin walls even the rear row is inside the blast.
    const harm = () => {
      const sums = [0, 0];
      const hit = SA.combat.hit;
      SA.combat.hit = (sim, kind, t, ...rest) => {
        const before = sim.damage[t];
        hit(sim, kind, t, ...rest);
        if (sim.kinds[kind].unit.id === 'catapult') sums[sim.team[t]] += sim.damage[t] - before;
      };
      try { for (let seed = 1; seed <= 10; seed++) wallsWith('catapult', 6, 110, seed, 320).run(600); } finally { SA.combat.hit = hit; }
      return sums;
    };
    const careful = harm();
    const pick = SA.pickAim;
    SA.pickAim = (sim, i, target) => target;
    let careless;
    try { careless = harm(); } finally { SA.pickAim = pick; }
    const show = ([friends, enemies]) => `${friends.toFixed(0)} to friends, ${enemies.toFixed(0)} to enemies`;
    const note = `Aiming past friends: ${show(careful)}\nAiming at the nearest: ${show(careless)}`;
    assert(careful[0] < careless[0] * 0.7 && careful[1] > careless[1] * 0.8, note);
    return note;
  });

  test('Arrows can hit friends, unless the unit rules it out', () => {
    SA.units.register(goodUnit({ id: 'test-safe-archer', category: 'Other',
      attack: { type: 'projectile', damage: 20, range: 60, cooldown: 60, friendlyFire: false } }));
    const hurt = (unit, enemyX) => {
      // Without armour or shields, which might stop the arrow.
      const one = (team, id, x) => ({ team, unit: id, count: 1, width: 1, x, y: 120, orders: 'hold', armour: 'none', shield: false });
      const sim = new SA.Sim(SA.setup.validate({ version: 1, seed: 1,
        blocks: [one(0, unit, 100), one(0, 'swordsman', 120), one(1, 'swordsman', enemyX)] }));
      sim.cooldown.fill(100);
      SA.projectiles.launch(sim, 0, 120.5, 120, 1, 50); // lands 0.5 m from the friend
      sim.run(3);
      return [1, 2].map((i) => sim.hp[i] < 120);
    };
    for (const unit of ['archer', 'horse-archer']) {
      assert(hurt(unit, 200)[0], `${unit}: a friend where the arrow landed was not hit`);
      const [friend, enemy] = hurt(unit, 121.2); // the enemy is 0.7 m from it
      assert(friend && !enemy, `${unit}: the closest man should be hit`);
    }
    assert(!hurt('test-safe-archer', 200)[0], 'friendlyFire: false still hurt a friend');
  });

  test('Archers hurt fewer friends by aiming past them', () => {
    const harm = () => {
      const sums = [0, 0];
      const hit = SA.combat.hit;
      SA.combat.hit = (sim, kind, t, ...rest) => {
        const before = sim.damage[t];
        hit(sim, kind, t, ...rest);
        if (sim.kinds[kind].unit.id === 'archer') sums[sim.team[t]] += sim.damage[t] - before;
      };
      try { for (let seed = 1; seed <= 10; seed++) wallsWith('archer', 30, 165, seed).run(500); } finally { SA.combat.hit = hit; }
      return sums;
    };
    const careful = harm();
    const pick = SA.pickAim;
    SA.pickAim = (sim, i, target) => target;
    let careless;
    try { careless = harm(); } finally { SA.pickAim = pick; }
    const show = ([friends, enemies]) => `${friends.toFixed(0)} to friends, ${enemies.toFixed(0)} to enemies`;
    const note = `Aiming past friends: ${show(careful)}\nAiming at the nearest: ${show(careless)}`;
    assert(careless[0] > 0 && careful[0] < careless[0] * 0.5 && careful[1] > careless[1] * 0.8, note);
    return note;
  });

  test('Aiming falls back sensibly', () => {
    const place = (blocks) => {
      const sim = new SA.Sim(SA.setup.validate({ version: 1, seed: 1,
        blocks: blocks.map(([team, unit, x]) => ({ team, unit, count: 1, width: 1, x, y: 120, orders: 'hold' })) }));
      sim.step();
      return sim;
    };
    // Unit 0 is the archer, unit 1 his target.
    assert(SA.pickAim(place([[0, 'archer', 100], [1, 'archer', 130], [1, 'archer', 134]]), 0, 1, 3.5) === 1,
      'should shoot the nearest when no friend is near it');
    assert(SA.pickAim(place([[0, 'archer', 100], [1, 'archer', 130], [1, 'archer', 134], [0, 'archer', 128.8]]), 0, 1, 3.5) === 2,
      'should shoot the one behind');
    assert(SA.pickAim(place([[0, 'archer', 100], [1, 'archer', 130], [0, 'archer', 128.8]]), 0, 1, 3.5) === 1,
      'should still shoot when there is nobody else');
    assert(SA.pickAim(place([[0, 'archer', 100], [1, 'archer', 159], [1, 'archer', 163], [0, 'archer', 157.8]]), 0, 1, 3.5) === 1,
      'should not pick someone out of range');
    assert(SA.pickAim(place([[0, 'archer', 100], [1, 'archer', 102], [1, 'archer', 106]]), 0, 1, 3.5) === 1,
      'should defend himself');
  });

  // ---- Spreading shots ----

  // Red shooters and a Blue block that cannot fall, both told to hold.
  function volleys(unit, enemies, gap, side = {}) {
    return new SA.Sim(SA.setup.validate({ version: 1, seed: 1, morale: false, blocks: [
      { team: 0, unit, count: 100, width: 50, x: 100, y: 120, orders: 'hold', ...side },
      { team: 1, unit: 'swordsman', x: 100 + gap, y: 120, orders: 'hold', ...enemies }
    ] }));
  }

  test('Archers spread their shots over the enemy formation', () => {
    const notes = [];
    for (const [unit, gap, width] of [['archer', 55, 50], ['horse-archer', 35, 25]]) {
      // The share of a volley aimed at the man most aimed at, and how many were aimed at.
      const volley = (spreadAim) => {
        const sim = volleys(unit, { count: 400, width: 20 }, gap, { width });
        const aimed = new Map();
        const { spreadAim: spread, pickAim: pick } = SA;
        SA.spreadAim = spreadAim;
        SA.pickAim = (...args) => {
          const t = pick(...args);
          assert(SA.combat.gap(sim, args[1], t) <= sim.kinds[0].attack.range, `${unit}: aimed out of range`);
          aimed.set(t, (aimed.get(t) || 0) + 1);
          return t;
        };
        try { for (let n = 0; n < 90; n++) { sim.hp.fill(1e6); sim.step(); } } finally { SA.spreadAim = spread; SA.pickAim = pick; }
        const counts = [...aimed.values()];
        const shots = counts.reduce((sum, v) => sum + v, 0);
        assert(shots >= 80, `${unit}: only ${shots} shots`);
        return { men: counts.length, top: largest(counts) / shots };
      };
      const before = volley((sim, i, target) => target);
      const now = volley(SA.spreadAim);
      const show = ({ men, top }) => `${men} men, ${(top * 100).toFixed(0)}% at one of them`;
      notes.push(`${unit}: aimed at ${show(now)}; without spreading ${show(before)}`);
      assert(now.men > before.men * 2 && now.top < 0.1 && now.top < before.top / 2, notes.join('\n'));
    }
    return notes.join('\n');
  });

  test('Spreading shots leaves lone targets, close enemies and catapults alone', () => {
    const lone = volleys('archer', { count: 1, width: 1 }, 45, { count: 5, width: 5 });
    lone.run(150);
    const man = lone.count - 1;
    assert(lone.lastAttack.slice(0, 5).every((tick) => tick >= 0), 'a lone man was not shot at');
    for (let tick = 0; tick < 200; tick++, lone.tick++) assert(SA.spreadAim(lone, 0, man, 3.5) === man, 'a lone man was passed over');

    // The nearest enemy to the first shooter, under many different rolls.
    const picks = (unit, gap) => {
      const sim = volleys(unit, { count: 100, width: 20 }, gap, { count: 1, width: 1 });
      sim.run(16); // by now everyone has looked for a target
      const seen = new Set();
      for (let n = 0; n < 200; n++, sim.tick++) seen.add(SA.spreadAim(sim, 0, sim.target[0], 3.5));
      return { seen: seen.size, nearest: seen.has(sim.target[0]) };
    };
    const catapult = picks('catapult', 80);
    assert(catapult.seen === 1 && catapult.nearest, 'a catapult spread its shots');
    const close = picks('archer', 5.5);
    assert(close.seen === 1 && close.nearest, 'an archer ignored the enemy on top of him');
    const far = picks('archer', 45);
    assert(far.seen > 20, `an archer only ever chose from ${far.seen} men`);
    return `An archer at 45 m chose from ${far.seen} men`;
  });

  // ---- Armour and shields ----

  const block = (team, unit, more) => ({ team, unit, count: 20, width: 10, x: team ? 200 : 100, y: 120, orders: 'hold', ...more });
  const armed = (blocks, seed = 1, more) => new SA.Sim(SA.setup.validate({ version: 1, seed, blocks, ...more }));

  test('Armour is chosen per block, and usual armour changes no unit', () => {
    for (const unit of SA.units.all()) {
      assert(SA.armour.pointsOff(unit, SA.armour.levelOf(unit.wears)) === unit.armour, `${unit.id}: its usual armour is not its own figure`);
    }
    const [old] = SA.setup.validate({ version: 1, seed: 1, blocks: [block(0, 'knight')] }).blocks;
    assert(old.armour === null && old.shield === null, 'an old save should get what the unit usually has');
    const own = [block(0, 'archer', { armour: 'steel', shield: true }), block(1, 'knight', { armour: 'none', shield: false }), block(1, 'knight', { y: 60 })];
    const sim = armed(own);
    assert(sim.kinds.length === 3, 'each choice of armour needs its own kind');
    assert(sim.armourPoints[sim.squads[0].first] === 6 && sim.armourPoints[sim.squads[1].first] === 0 && sim.armourPoints[sim.squads[2].first] === 8, 'wrong points');
    assert(sim.shield[sim.squads[0].first] === 1 && sim.shield[sim.squads[1].first] === 0, 'wrong shields');
    const { blocks } = SA.setup.redeploy(sim, SA.setup.validate({ version: 1, seed: 1, blocks: own }), [{ id: 0, change: { x: 110, y: 100 } }]);
    assert(blocks[0].armour === 'steel' && blocks[0].shield === true, 'moving a block lost its armour');
    throwsWith(() => armed([block(0, 'knight', { armour: 'mithril' })]), 'must be one of none, leather, steel, plate');
    throwsWith(() => armed([block(0, 'catapult', { count: 1, width: 1, shield: true })]), "can't be given armour");
  });

  test('A captain wears one level more than his men, up to plate', () => {
    for (const [armour, his] of [['none', 'leather'], ['leather', 'steel'], ['steel', 'plate'], ['plate', 'plate']]) {
      const sim = armed([block(0, 'archer', { armour, shield: true }), block(1, 'swordsman')]);
      const [squad] = sim.squads;
      for (let i = squad.first; i < squad.first + squad.size; i++) {
        const level = SA.armour.levelOf(i === squad.captain ? his : armour);
        assert(sim.armour[i] === level && sim.armourPoints[i] === SA.armour.pointsOff(squad.unit, level), `${armour}: soldier ${i}`);
        assert(sim.shield[i] === (sim.carrier[i] ? 0 : 1), 'all but the arrow carriers should have shields');
      }
    }
  });

  test('Armour and shields stop blows and arrows, shields only from the front', () => {
    const share = (sim, dirX, isArrow) => {
      let n = 0;
      for (let roll = 0; roll < 20000; roll++) if (SA.armour.stops(sim, 0, dirX, 0, isArrow, roll)) n++;
      return n / 20000;
    };
    const one = { count: 1, width: 1 };
    const notes = [];
    const near = (got, want, what) => {
      notes.push(`${what} ${(got * 100).toFixed(0)}%`);
      assert(Math.abs(got - want) < 0.015, `${what}: ${got}, not ${want}`);
    };
    // Red faces +x, so a blow travelling along -x meets his front. The enemy at
    // 101.5 m is in contact; the one at 200 m is not.
    const man = (armour, shield, enemyX) => {
      const sim = armed([block(0, 'spearman', { ...one, armour, shield }), block(1, 'swordsman', { ...one, x: enemyX })]);
      sim.captain.fill(0);
      SA.armour.dress(sim, sim.squads[0]);
      sim.target[0] = 1;
      return sim;
    };
    const { LEVELS, SHIELD } = SA.armour;
    LEVELS.forEach(({ id, blow, arrow }) => {
      near(share(man(id, false, 101.5), -1, false), blow, `${id}: blows`);
      near(share(man(id, false, 101.5), -1, true), arrow, `${id}: arrows`);
    });
    const busy = man('none', true, 101.5);
    near(share(busy, -1, false), SHIELD.blow, 'shield: blows');
    near(share(busy, -1, true), SHIELD.arrow, 'shield while fighting: arrows');
    assert(share(busy, 1, false) === 0 && share(busy, 1, true) === 0, 'his shield covered his back');
    const idle = man('none', true, 200);
    near(share(idle, -1, true), SHIELD.overhead, 'shield overhead: arrows');
    near(share(idle, 1, true), SHIELD.overhead, 'overhead, from behind: arrows');
    assert(share(idle, 1, false) === 0, 'a shield overhead stopped a blow from behind');
    idle.routing[0] = 1;
    assert(share(idle, -1, true) === 0, 'a man running away still used his shield');
    return notes.join(', ');
  });

  test('Rear ranks hold their shields up while the front fights', () => {
    const sim = armed([block(0, 'swordsman', { count: 100, width: 20 }), block(1, 'swordsman', { count: 60, width: 20, x: 112, orders: null })], 1, { morale: false });
    let fighting = 0;
    let raised = 0;
    for (sim.run(200); sim.tick < 500; sim.run(20)) {
      for (let i = 0; i < 100; i++) {
        if (!sim.alive[i]) continue;
        const busy = SA.squads.fighting(sim, i);
        assert(SA.armour.raised(sim, i) !== busy, `soldier ${i} at tick ${sim.tick}`);
        if (busy) fighting++; else raised++;
      }
    }
    assert(fighting > 100 && raised > 100, `${fighting} fighting, ${raised} with shields up`);
    // An archer with a shield needs both hands to shoot.
    const bows = armed([block(0, 'archer', { shield: true }), block(1, 'swordsman', { x: 150 })]);
    bows.run(150);
    assert(bows.lastAttack[0] > 0, 'he never shot');
    assert(!SA.armour.raised(bows, 0), `an archer who shot at tick ${bows.lastAttack[0]} had his shield up at ${bows.tick}`);
  });

  test('Nothing stops a stone', () => {
    const sim = armed([block(0, 'catapult', { count: 1, width: 1 }), block(1, 'knight', { count: 1, width: 1 })]);
    for (let n = 0; n < 200; n++) {
      sim.hp[1] = 240;
      SA.projectiles.launch(sim, 0, sim.x[1], sim.y[1], 0, 50);
      sim.step();
      assert(sim.hp[1] < 240, `stone ${n} did no harm`);
    }
  });

  test('Heavier armour and shields save men, but nobody is invulnerable', () => {
    const CHOICES = [['none', false], ['none', true], ['plate', false], ['plate', true]];
    const seeds = 6;
    const measure = (foe, x, result) => CHOICES.map(([armour, shield]) => {
      let sum = 0;
      for (let seed = 1; seed <= seeds; seed++) {
        sum += result(armed([block(0, 'swordsman', { count: 60, width: 20, armour, shield }),
          block(1, foe, { count: 60, width: 20, x, orders: null })], seed, { morale: false }));
      }
      return sum / seeds;
    });
    const lost = measure('archer', 160, (sim) => { sim.run(450); return 60 - sim.teamAlive[0]; });
    // Deaths at one moment depend on which rank has just met; how long they last does not.
    const last = measure('swordsman', 112, (sim) => {
      while (sim.teamAlive[0] > 30 && sim.tick < 1500) sim.step();
      return sim.tick / SA.config.tickRate;
    });
    const notes = `Nothing, shield, plate, both: ${lost.map((n) => n.toFixed(0)).join(', ')} of 60 shot; half fell to swords in ${
      last.map((n) => n.toFixed(1)).join(', ')} s`;
    for (let n = 1; n < 4; n++) assert(lost[n] < lost[n - 1] && last[n] > last[n - 1], notes);
    assert(lost[2] < lost[0] * 0.85 && last[2] > last[0] * 1.2 && lost[3] > 1 && last[3] < 30, notes);
    return notes;
  });

  // ---- Formations and orders ----

  // Distance of each living soldier from his place, given the squad's centre.
  function offMark(sim, squad, x = squad.centreX, y = squad.centreY) {
    const { fx, fy } = squad;
    const gaps = [];
    for (let i = squad.first; i < squad.first + squad.size; i++) {
      if (!sim.alive[i] || sim.carrier[i]) continue; // carriers have no place
      const dx = x + fx * sim.slotF[i] - fy * sim.slotL[i] - sim.x[i];
      const dy = y + fy * sim.slotF[i] + fx * sim.slotL[i] - sim.y[i];
      gaps.push(Math.sqrt(dx * dx + dy * dy));
    }
    return gaps;
  }
  const average = (list) => list.reduce((sum, v) => sum + v, 0) / list.length;
  const largest = (list) => list.reduce((most, v) => Math.max(most, v), 0);

  // One squad with a lone enemy standing far away in the corner.
  function alone(side, morale = true) {
    return new SA.Sim(SA.setup.validate({ version: 1, seed: 1, morale, blocks: [
      { team: 0, unit: 'swordsman', count: 60, width: 15, x: 60, y: 60, ...side },
      { team: 1, unit: 'swordsman', count: 1, width: 1, x: 390, y: 230, orders: 'hold' }
    ] }));
  }

  test('Formations give every soldier his own place', () => {
    for (const { id } of SA.formations.all()) {
      for (const count of [1, 2, 3, 7, 20, 61, 100, 333, 2000]) {
        const layout = SA.layout(id, count, 20);
        const places = new Set();
        for (let n = 0; n < count; n++) {
          places.add(`${layout.forward[n]}|${layout.lateral[n]}`);
          assert(Math.abs(layout.forward[n]) <= layout.front && Math.abs(layout.lateral[n]) <= layout.side,
            `${id} of ${count}: place ${n} is outside the formation's bounds`);
        }
        assert(places.size === count, `${id} of ${count}: only ${places.size} different places`);
      }
    }
    return SA.formations.all().map((f) => f.name).join(', ');
  });

  test('Squads spawn in the formation chosen for them', () => {
    const setup = (formation) => ({ version: 1, seed: 1, blocks: [0, 1].map((team) => (
      { team, unit: 'spearman', count: 50, width: 10, x: 100 + team * 200, y: 120, formation })) });
    for (const { id } of SA.formations.all()) {
      const checked = SA.setup.validate(setup(id));
      const sim = new SA.Sim(checked);
      sim.squads.forEach((squad, n) => {
        assert(squad.formation === id, `squad has formation ${squad.formation}`);
        assert(largest(offMark(sim, squad)) < 1e-6, `${id}: soldiers spawned off their marks`);
        const box = SA.setup.bounds(checked.blocks[n]);
        for (let i = squad.first; i < squad.first + squad.size; i++) {
          assert(sim.x[i] >= box.x0 && sim.x[i] <= box.x1 && sim.y[i] >= box.y0 && sim.y[i] <= box.y1,
            `${id}: soldier ${i} spawned outside his block`);
        }
      });
    }
    assert(SA.setup.validate(setup(undefined)).blocks[0].formation === 'line', 'old saves should load as lines');
    return throwsWith(() => SA.setup.validate(setup('blob')), 'no formation called');
  });

  test('Every squad has one captain, near its middle', () => {
    for (const { id } of SA.formations.all()) {
      const side = (team, unit, count) => ({ team, unit, count, width: 12, x: 100 + team * 200, y: 120, formation: id });
      const sim = new SA.Sim(SA.setup.validate({ version: 1, seed: 1, blocks: [side(0, 'archer', 95), side(1, 'knight', 1)] }));
      for (const squad of sim.squads) {
        const captains = [];
        for (let i = squad.first; i < squad.first + squad.size; i++) if (sim.captain[i]) captains.push(i);
        assert(captains.length === 1 && captains[0] === squad.captain && !sim.carrier[squad.captain], `${id}: captains ${captains}`);
        const { slotF, slotL } = sim;
        const away = (i) => slotF[i] * slotF[i] + slotL[i] * slotL[i];
        for (let i = squad.first; i < squad.first + squad.size - squad.carriers; i++) {
          assert(away(squad.captain) <= away(i) + 1e-6, `${id}: soldier ${i} is nearer the middle`);
        }
      }
    }
  });

  test('Orders spread through a squad from its captain', () => {
    const { tickRate, thinkEvery } = SA.config;
    const notes = [];
    for (const led of [true, false]) {
      const sim = alone({ count: 400, width: 60, orders: 'hold', x: 100, y: 120 }, false);
      const squad = sim.squads[0];
      sim.run(30);
      if (!led) { sim.damage[squad.captain] = 1e9; sim.run(70); }
      const x0 = sim.x.slice(0, 400);
      const y0 = sim.y.slice(0, 400);
      const { centreX, centreY } = squad;
      let source = squad.captain;
      if (!led) {
        const away = (i) => (sim.alive[i] ? (x0[i] - centreX) ** 2 + (y0[i] - centreY) ** 2 : Infinity);
        source = [...x0.keys()].reduce((best, i) => (away(i) < away(best) ? i : best));
      }
      sim.order(0, { x: 200, y: 120 });
      const start = sim.tick;
      const left = new Array(400).fill(-1);
      while (sim.tick < squad.spreadUntil + thinkEvery + 1) {
        const tick = sim.tick - start;
        sim.step();
        for (let i = 0; i < 400; i++) if (sim.alive[i] && left[i] < 0 && sim.wantX[i] > 0.05) left[i] = tick;
      }
      const speed = led ? 12 : 6;
      let last = 0;
      for (let i = 0; i < 400; i++) {
        if (!sim.alive[i]) continue;
        const due = Math.sqrt((x0[i] - x0[source]) ** 2 + (y0[i] - y0[source]) ** 2) / speed * tickRate;
        assert(left[i] >= Math.floor(due) - 1, `soldier ${i} left after ${left[i]} ticks, before the order came at ${due.toFixed(0)}`);
        assert(left[i] <= due + thinkEvery + 6, `soldier ${i} left after ${left[i]} ticks, though the order came at ${due.toFixed(0)}`);
        last = Math.max(last, left[i]);
      }
      sim.run(1500);
      assert(squad.arrived && largest(offMark(sim, squad, squad.x, squad.y)) < 0.5, 'they did not arrive in formation');
      notes.push(`${led ? 'captain' : 'no captain'}: the last of 400 left after ${(last / tickRate).toFixed(1)} s`);
    }
    const few = alone({ count: 5, width: 5, orders: 'hold' });
    few.order(0, { x: 100, y: 60 });
    assert(few.squads[0].spreadUntil - few.tick < 10, 'a tiny squad should not wait');
    return notes.join('\n');
  });

  test('A new order while the last one is still spreading reaches everyone', () => {
    const sim = alone({ count: 400, width: 60, orders: 'hold', x: 100, y: 120 });
    const squad = sim.squads[0];
    let jump = 0;
    const run = (ticks) => {
      for (let n = 0; n < ticks; n++) {
        const { centreX, centreY } = squad;
        sim.step();
        jump = Math.max(jump, Math.abs(squad.centreX - centreX) + Math.abs(squad.centreY - centreY));
      }
    };
    // Orders keep coming faster than they can spread. Nobody may be left waiting for ever.
    for (let n = 0; n < 12; n++) { sim.order(0, { x: 200 + n, y: 120 }); run(20); }
    for (let i = 0; i < 400; i++) assert(sim.x[i] > 100 + sim.slotF[i] + 1, `soldier ${i} never set off`);
    assert(!squad.arrived, 'arrived too soon');
    sim.order(0, { x: 150, y: 130, fx: 0, fy: 1, width: 40 });
    sim.order(0, { formation: 'column' });
    run(1800);
    assert(squad.arrived && squad.fy === 1 && largest(offMark(sim, squad, 150, 130)) < 0.5, 'they are not where they were last sent');
    assert(jump < 1.5, `the centre jumped ${jump.toFixed(2)} m in a tick`);
    const [a, b] = [sim.hash(), (sim.heard[7]++, sim.hash())];
    assert(a !== b, 'the hash ignores who has heard');
    return `The centre never moved more than ${jump.toFixed(2)} m in a tick`;
  });

  test('Gaps are filled from behind, not from the side', () => {
    const notes = [];
    for (const { id } of SA.formations.all()) {
      const sim = alone({ count: 120, width: 20, orders: 'hold', formation: id }, false);
      const squad = sim.squads[0];
      sim.run(30);
      const { captain } = squad;
      const step = squad.pitch * SA.formations.get(id).spacing;
      const x = squad.x;
      const f = sim.slotF.slice(0, 120);
      const l = sim.slotL.slice(0, 120);
      const front = squad.front;
      // The man in front of the captain, or the middle of the front rank.
      const ahead = [...f.keys()].filter((i) => f[i] > f[captain] + 0.1);
      const dead = ahead.reduce((best, i) => (Math.abs(l[i] - l[captain]) < Math.abs(l[best] - l[captain]) - 1e-3 ? i : best));
      sim.damage[dead] = 1000;
      sim.run(400);
      const shift = squad.x - x; // the middle moves when a rank is gone
      let moved = 0;
      for (let i = 0; i < 120; i++) {
        if (i === dead) continue;
        const aside = Math.abs(sim.slotL[i] - l[i]);
        const up = sim.slotF[i] + shift - f[i];
        assert(aside < step * 0.51, `${id}: soldier ${i} went ${aside.toFixed(1)} m sideways`);
        assert(up > -1e-3, `${id}: soldier ${i} went back`);
        if (up > 0.1) moved++;
        if (i === captain) assert(up < 0.1 && aside < 1e-6, `${id}: the captain left his place`);
      }
      assert(squad.slotted === 119 && moved > 0, `${id}: ${moved} stepped up`);
      assert(Math.abs(squad.x + squad.front - x - front) < 1e-3, `${id}: the front rank moved`);
      assert([...sim.slotF.subarray(0, 120).keys()].some((i) => i !== dead &&
        Math.abs(sim.slotF[i] + shift - f[dead]) + Math.abs(sim.slotL[i] - l[dead]) < 1e-3), `${id}: the gap is still there`);
      notes.push(`${id}: ${moved} stepped up`);

      // Heavy, scattered losses: no two in one place, and no gap with a man behind it.
      for (let i = 0; i < 120; i += 1 + i % 3) if (i !== captain) sim.damage[i] = 1000;
      sim.run(900); // stepping up is a slow shuffle
      const places = new Set();
      for (let i = 0; i < 120; i++) if (sim.alive[i]) places.add(`${sim.slotF[i].toFixed(2)} ${sim.slotL[i].toFixed(2)}`);
      assert(places.size === squad.alive && squad.slotted === squad.alive, `${id}: ${places.size} places for ${squad.alive} men`);
      assert(largest(offMark(sim, squad, squad.x, squad.y)) < 0.5, `${id}: ${largest(offMark(sim, squad, squad.x, squad.y)).toFixed(2)} m off, ${average(offMark(sim, squad, squad.x, squad.y)).toFixed(2)} on average`);
    }
    // Everyone in one file dies but the last: he goes to its front.
    const sim = alone({ count: 60, width: 15, orders: 'hold' }, false);
    const file = [...Array(60).keys()].filter((i) => Math.abs(sim.slotL[i] - sim.slotL[0]) < 0.01);
    const front = sim.slotF[0];
    for (const i of file.slice(0, -1)) sim.damage[i] = 1000;
    sim.run(200);
    assert(Math.abs(sim.slotF[file.at(-1)] - front) < 0.01, 'the last man of a file did not step up');
    return notes.join('\n');
  });

  test('A squad losing men on one side does not drift away from there', () => {
    const notes = [];
    for (const team of [0, 1]) {
      for (const aside of [-20, 0, 20]) { // how far off its line of advance the archers stand
        const at = (x) => (team === 0 ? x : 400 - x);
        let furthest = 0;
        for (let seed = 1; seed <= 3; seed++) {
          const sim = new SA.Sim(SA.setup.validate({ version: 1, seed, blocks: [
            { team, unit: 'swordsman', count: 100, width: 20, spacing: 1.2, x: at(130), y: 120 },
            { team: 1 - team, unit: 'archer', count: 200, width: 25, spacing: 1.2, x: at(205), y: 120 + aside }
          ] }));
          const squad = sim.squads[0];
          while (!sim.result && squad.mood !== SA.morale.BROKEN && squad.free === SA.squads.men(squad)) {
            sim.step();
            // Toward the archers counts as going forward, so only the other way is drifting.
            const off = squad.centreY - 120;
            furthest = Math.max(furthest, aside === 0 ? Math.abs(off) : -off * Math.sign(aside));
          }
          assert(squad.ranks < 75, `only ${100 - squad.ranks} fell, too few to tell`);
        }
        notes.push(`team ${team}, archers ${aside} m aside: ${furthest.toFixed(2)} m`);
        assert(furthest < 1, notes.join('\n'));
      }
    }
    return notes.join('\n');
  });

  test('Blocks can be placed facing any way', () => {
    const block = (team, more) => ({ team, unit: 'spearman', count: 47, width: 12, x: 120 + team * 160, y: 120, orders: 'hold', ...more });
    const check = (blocks) => SA.setup.validate({ version: 1, seed: 1, blocks });
    for (const { id } of SA.formations.all()) {
      for (const [fx, fy] of [[0, 1], [0, -1], [-1, 0], [1, 0], [0.6, 0.8], [-0.8, 0.6]]) {
        const setup = check([0, 1].map((team) => block(team, { formation: id, fx, fy })));
        const sim = new SA.Sim(setup);
        sim.squads.forEach((squad, n) => {
          assert(squad.fx === fx && squad.fy === fy, `${id}: faces ${squad.fx}, ${squad.fy}`);
          assert(largest(offMark(sim, squad)) < 1e-6, `${id}: soldiers spawned off their marks`);
          let ahead = -Infinity;
          for (let i = squad.first; i < squad.first + squad.size; i++) {
            assert(SA.setup.covers(setup.blocks[n], sim.x[i], sim.y[i]), `${id}: soldier ${i} spawned outside his block`);
            assert(sim.faceX[i] === fx && sim.faceY[i] === fy, `${id}: soldier ${i} looks the wrong way`);
            ahead = Math.max(ahead, (sim.x[i] - squad.x) * fx + (sim.y[i] - squad.y) * fy);
          }
          assert(Math.abs(ahead - squad.front) < 1e-6, `${id}: the front rank is not in front`);
        });
        const again = SA.setup.validate(JSON.parse(JSON.stringify(setup)));
        assert(new SA.Sim(again).hash() === sim.hash(), `${id}: saving and loading changed it`);
        sim.run(150);
        assert(sim.squads.every((s) => s.fx === fx && s.fy === fy && largest(offMark(sim, s, s.x, s.y)) < 0.5),
          `${id}: a squad told to hold did not keep its facing`);
      }
    }
    // Turned to face the other side by hand is the same as not turned at all.
    const plain = new SA.Sim(check([block(0), block(1)]));
    const told = new SA.Sim(check([block(0, { fx: 5, fy: 0 }), block(1, { fx: -2, fy: 0 })]));
    plain.run(60);
    told.run(60);
    assert(plain.hash() === told.hash(), 'the usual facing is not the default');
    return [
      throwsWith(() => check([block(0, { fx: 1 })]), 'needs both'),
      throwsWith(() => check([block(0, { fx: 0, fy: 0 })]), 'must be a direction')
    ].join('\n');
  });

  test('Turned blocks collide only where they really stand', () => {
    const line = (x, y, more) => ({ team: 0, unit: 'swordsman', count: 100, width: 50, spacing: 1.2, x, y, ...more });
    const slant = { fx: Math.SQRT1_2, fy: Math.SQRT1_2 };
    const a = line(100, 120, slant);
    // Side by side along their facing: their upright boxes overlap, they do not.
    assert(!SA.setup.problemWith(line(106, 126, slant), [a]), 'blocks that are apart were refused');
    assert(SA.setup.problemWith(line(101, 121, slant), [a]), 'overlapping blocks were allowed');
    assert(SA.setup.problemWith(line(100, 120, { fx: -slant.fy, fy: slant.fx }), [a]), 'crossed blocks were allowed');
    assert(SA.setup.covers(a, 115, 105) && !SA.setup.covers(a, 115, 135), 'the wrong ground is covered');
    // Upright it is too tall for this spot, on its side it fits.
    assert(SA.setup.problemWith(line(100, 20), []) && !SA.setup.problemWith(line(100, 20, { fx: 0, fy: 1 }), []), 'the edge of the field');
    const inside = SA.setup.slideInside(line(2, 2, slant));
    assert(!SA.setup.problemWith(inside, []), 'it did not slide inside');
  });

  test('Orders before a battle put squads where the ghost shows', () => {
    const block = (x, y, more) => ({ team: 0, unit: 'swordsman', count: 40, width: 10, x, y, ...more });
    const setup = SA.setup.validate({ version: 1, seed: 1, blocks: [
      block(100, 60), block(100, 90), block(100, 160, { unit: 'archer', formation: 'wedge' }), block(300, 120, { team: 1 })] });
    const before = JSON.stringify(setup);
    const sim = new SA.Sim(setup);
    const redeploy = (...orders) => SA.setup.redeploy(sim, setup, orders);

    for (const change of [{ x: 150, y: 120, fx: 0, fy: 1 }, { x: 60, y: 200, fx: 0.6, fy: -0.8, width: 20 }, { formation: 'square' }]) {
      const { blocks, problem } = redeploy({ id: 0, change });
      assert(!problem, problem);
      assert(blocks.slice(1).every((b, n) => b === setup.blocks[n + 1]), 'another block was changed');
      const after = new SA.Sim(SA.setup.validate({ ...setup, blocks }));
      const places = [];
      SA.squads.eachPlace(SA.squads.plan(sim, sim.squads[0], change), (x, y) => places.push([x, y]));
      for (let i = 0; i < 40; i++) {
        assert(places.some(([x, y]) => Math.abs(x - after.x[i]) + Math.abs(y - after.y[i]) < 1e-6), `soldier ${i} is not on the ghost`);
      }
    }
    // A pair pushed over the edge stops there without closing up.
    const pair = redeploy({ id: 0, change: { x: 100, y: -20, fx: 1, fy: 0 } }, { id: 1, change: { x: 100, y: 10, fx: 1, fy: 0 } });
    assert(!pair.problem && Math.abs(pair.blocks[1].y - pair.blocks[0].y - 30) < 1e-9, 'the pair closed up at the edge');
    // Two that change places don't get in each other's way, but the rest do.
    assert(!redeploy({ id: 0, change: { x: 100, y: 90, fx: 1, fy: 0 } }, { id: 1, change: { x: 100, y: 60, fx: 1, fy: 0 } }).problem, 'they could not change places');
    assert(redeploy({ id: 0, change: { x: 100, y: 90, fx: 1, fy: 0 } }).problem.includes('overlaps'), 'it was put on top of another');
    assert(redeploy({ id: 0, change: { x: 120, y: 60, fx: 1, fy: 0 } }).blocks[0].fx === null, 'the usual facing should be left out');
    assert(JSON.stringify(setup) === before, 'the setup itself was changed');
  });

  test('Squads keep formation on the march', () => {
    const notes = [];
    for (const { id } of SA.formations.all()) {
      const sim = alone({ formation: id });
      const squad = sim.squads[0];
      const from = squad.centreX;
      sim.run(1200);
      const gaps = offMark(sim, squad);
      notes.push(`${id}: marched ${(squad.centreX - from).toFixed(0)} m, average ${average(gaps).toFixed(2)} m off mark`);
      assert(squad.centreX - from > 60, `${notes.join('\n')}: barely moved`);
      assert(average(gaps) < 0.5, notes.join('\n'));
    }
    return notes.join('\n');
  });

  test('Shoved soldiers leave their mark, then return to it', () => {
    const notes = [];
    for (const orders of ['hold', null]) {
      const sim = alone({ orders });
      const squad = sim.squads[0];
      sim.run(150);
      const pushed = [];
      for (let i = 0; i < 10; i++) { sim.kickX[i * 5] = -9; sim.kickY[i * 5] = 7; pushed.push(i * 5); }
      sim.run(10);
      const hurt = pushed.map((i) => offMark(sim, squad)[i]);
      sim.run(600); // it takes a while to squeeze back through close ranks
      const healed = largest(offMark(sim, squad));
      notes.push(`${orders || 'advance'}: ${average(hurt).toFixed(2)} m off after the shove, worst ${healed.toFixed(2)} m later`);
      assert(average(hurt) > 1, `${notes.join('\n')}: physics should win at first`);
      assert(healed < 0.6, notes.join('\n'));
    }
    return notes.join('\n');
  });

  test('Formation can be changed during battle', () => {
    const notes = [];
    for (const orders of ['hold', null]) {
      for (const { id } of SA.formations.all()) {
        const sim = alone({ orders, formation: id === 'line' ? 'wedge' : 'line' });
        const squad = sim.squads[0];
        sim.run(60);
        sim.order(0, { formation: id });
        assert(squad.formation === id, 'formation did not change');
        const before = average(offMark(sim, squad));
        sim.run(600);
        const after = average(offMark(sim, squad));
        notes.push(`${orders || 'advance'}, ${id}: ${before.toFixed(1)} m to ${after.toFixed(2)} m off mark`);
        assert(before > 1 && after < 0.5, notes.join('\n'));
      }
    }
    return notes.join('\n');
  });

  test('Ranks stay in order behind the fighting', () => {
    const sim = duel({ unit: 'swordsman', count: 120, width: 20 }, { unit: 'swordsman', count: 120, width: 20 }, 3, 30);
    while (sim.teamAlive[0] === 120) sim.step();
    sim.run(60);
    // Bodies are 0.8 m across, so anything much less means they are crushed.
    const gaps = [];
    for (let i = 0; i < 120; i++) {
      if (!sim.alive[i]) continue;
      let nearest = Infinity;
      for (let j = 0; j < 120; j++) {
        if (j === i || !sim.alive[j]) continue;
        const dx = sim.x[i] - sim.x[j];
        const dy = sim.y[i] - sim.y[j];
        nearest = Math.min(nearest, Math.sqrt(dx * dx + dy * dy));
      }
      gaps.push(nearest);
    }
    const note = `${gaps.length} men, ${average(gaps).toFixed(2)} m to the nearest squadmate on average`;
    assert(average(gaps) > 0.75, note);
    return note;
  });

  test('Only soldiers who are not fighting follow orders', () => {
    // Two lines in contact. Red is told to go back.
    const sim = duel({ unit: 'swordsman', count: 120, width: 20 }, { unit: 'swordsman', count: 120, width: 20 }, 3, 30);
    while (sim.teamAlive[0] === 120) sim.step();
    sim.order(0, { x: 100, y: 120 });
    while (sim.tick < sim.squads[0].spreadUntil) sim.step(); // until everyone has heard
    // They need a moment to get going. Judge only those engaged throughout.
    const engaged = new Array(120).fill(true);
    for (let n = 0; n < SA.config.thinkEvery * 4; n++) {
      sim.step();
      for (let i = 0; i < 120; i++) engaged[i] = engaged[i] && sim.loose[i] === 1;
    }
    let busy = 0;
    let leaving = 0;
    for (let i = 0; i < 120; i++) {
      if (!sim.alive[i]) continue;
      if (engaged[i]) {
        const t = sim.target[i];
        const toward = sim.wantX[i] * (sim.x[t] - sim.x[i]) + sim.wantY[i] * (sim.y[t] - sim.y[i]);
        assert(toward >= 0, `soldier ${i} walked out of a fight`);
        busy++;
      } else if (!sim.loose[i] && sim.wantX[i] < -0.5) leaving++;
    }
    assert(busy > 5 && leaving > 40, `${busy} fighting, ${leaving} leaving`);
    return `${busy} kept fighting, ${leaving} set off`;
  });

  test('Squads go where they are sent and hold there', () => {
    const notes = [];
    for (const [unit, formation, fx, fy] of [['swordsman', 'line', 0, 1], ['knight', 'wedge', -1, 0], ['archer', 'square', 3, -4]]) {
      const sim = alone({ unit, count: 40, width: 10 });
      const squad = sim.squads[0];
      const plan = SA.squads.plan(sim, squad, { x: 110, y: 150, fx, fy, width: 8, formation });
      sim.order(0, { x: 110, y: 150, fx, fy, width: 8, formation });
      sim.run(1800);
      assert(squad.arrived, `${unit} did not arrive`);
      // Everyone stands on the ghost shown to the player, one to a place.
      const places = [];
      SA.squads.eachPlace(plan, (x, y) => places.push([x, y]));
      const taken = new Set();
      for (let i = 0; i < 40; i++) {
        const n = places.findIndex(([x, y]) => Math.abs(x - sim.x[i]) + Math.abs(y - sim.y[i]) < 0.3);
        assert(n >= 0, `${unit} ${i} is at ${sim.x[i].toFixed(1)}, ${sim.y[i].toFixed(1)}, not on the ghost`);
        taken.add(n);
      }
      assert(taken.size === 40, `${unit}: ${taken.size} places filled`);
      const { x } = squad;
      sim.run(300);
      assert(squad.x === x && Math.abs(squad.centreX - x) < 0.1, `${unit} wandered off`);
      sim.order(0, { release: true });
      sim.run(300);
      assert(squad.centreX > x + 5, `${unit} did not resume its advance`);
      notes.push(`${unit} ${formation}: all 40 on the ghost`);
    }
    return notes.join('\n');
  });

  test('Shooting archers obey a move order', () => {
    const sim = duel({ unit: 'archer', count: 40, width: 20 }, { unit: 'swordsman', count: 5, width: 5, orders: 'hold' }, 1, 45);
    sim.hp.fill(1e6, sim.squads[1].first); // or it would be over before they get there
    sim.run(90);
    assert(sim.lastAttack.slice(0, 40).some((tick) => tick >= 0), 'archers never fired');
    sim.order(0, { x: 185, y: 170 });
    sim.run(900);
    assert(sim.squads[0].arrived, 'archers did not arrive');
    assert(largest(offMark(sim, sim.squads[0], 185, 170)) < 0.5, 'archers are not on their marks');
  });

  test('Ranks close up after losses', () => {
    const sim = alone({ orders: 'hold' }, false); // such losses would break them
    const squad = sim.squads[0];
    const { front } = squad;
    for (let i = 0; i < 30; i++) sim.damage[i * 2] = 1000;
    sim.run(400);
    assert(squad.alive === 30 && squad.slotted === 30, `${squad.slotted} places for ${squad.alive} soldiers`);
    assert(largest(offMark(sim, squad, squad.x, squad.y)) < 0.3, 'survivors are not on their marks');
    assert(Math.abs(squad.x + squad.front - (60 + front)) < 1e-6, 'the front rank moved');
  });

  test('Orders stay inside the field', () => {
    const sim = alone({ formation: 'column' });
    for (const [x, y, fx, fy] of [[-50, -50, 1, 0], [900, 900, 0, 1], [0, 240, 1, 1]]) {
      SA.squads.eachPlace(SA.squads.plan(sim, sim.squads[0], { x, y, fx, fy }), (px, py) => {
        assert(px > 0 && py > 0 && px < sim.field.w && py < sim.field.h, `place at ${px}, ${py}`);
      });
    }
  });

  test('Bad orders are explained and change nothing', () => {
    const sim = alone({});
    const before = sim.hash();
    const notes = [
      throwsWith(() => sim.order(0, { formation: 'blob' }), 'no formation called'),
      throwsWith(() => sim.order(9, {}), 'no squad'),
      throwsWith(() => sim.order(0, { x: NaN, y: 1 }), 'must be numbers'),
      throwsWith(() => sim.order(0, { fx: 0, fy: 0 }), 'must be a direction'),
      throwsWith(() => sim.order(0, { width: 0 }), 'at least 1')
    ];
    assert(sim.hash() === before && sim.orders.length === 0, 'a refused order had an effect');
    return notes.join('\n');
  });

  test('Same orders at the same ticks give the same battle', () => {
    const a = new SA.Sim(scenario('line-battle'));
    a.run(100);
    a.order(0, { formation: 'wedge' });
    a.run(100);
    a.order(3, { x: 100, y: 60, fx: 1, fy: 1, width: 18 });
    a.order(6, { formation: 'loose' });
    a.run(300);
    a.order(3, { release: true });
    a.run(700);

    const b = new SA.Sim(scenario('line-battle'));
    for (const { tick, squad, change } of a.orders) {
      b.run(tick - b.tick);
      b.order(squad, change);
    }
    b.run(a.tick - b.tick);
    assert(a.hash() === b.hash(), 'hashes differ');

    const c = new SA.Sim(scenario('line-battle'));
    c.run(a.tick);
    assert(a.hash() !== c.hash(), 'orders had no effect');
    return `${a.orders.length} orders, ${a.hash()}`;
  });

  test('Wedges have a point, widen toward the rear and end in a full rank', () => {
    for (let count = 1; count <= 400; count++) {
      const { forward } = SA.layout('wedge', count, 1);
      const ranks = new Map();
      for (const f of forward) ranks.set(f, (ranks.get(f) || 0) + 1);
      const widths = [...ranks.values()];
      assert(widths[0] === 1, `${count}: ${widths[0]} men at the point`);
      widths.forEach((w, n) => assert(n === 0 || w >= widths[n - 1], `${count}: ranks of ${widths}`));
    }
  });

  test('A wedge dragged without a facing turns its point toward travel and stays in shape', () => {
    const notes = [];
    for (const [dx, dy] of [[0, 70], [-70, 0], [-50, -50]]) {
      const sim = alone({ unit: 'knight', formation: 'wedge', x: 120, y: 120 });
      const squad = sim.squads[0];
      const change = { x: 120 + dx, y: 120 + dy };
      const plan = SA.squads.plan(sim, squad, change);
      const len = Math.sqrt(dx * dx + dy * dy);
      assert(plan.fx * dx / len + plan.fy * dy / len > 0.999, 'the ghost does not face the way it goes');
      sim.order(0, change);
      let worst = 0;
      let halfway = null;
      while (!squad.arrived && sim.tick < 900) {
        sim.step();
        worst = Math.max(worst, average(offMark(sim, squad)));
        const gone = (squad.centreX - 120) * dx / len + (squad.centreY - 120) * dy / len;
        if (halfway === null && gone > len / 2) halfway = squad.fx * dx / len + squad.fy * dy / len;
      }
      notes.push(`toward ${dx}, ${dy}: arrived after ${(sim.tick / 30).toFixed(1)} s, never more than ${worst.toFixed(2)} m off mark on average`);
      assert(squad.arrived && worst < 1.4, notes.join('\n'));
      assert(halfway > 0.99, 'the point did not lead');
      sim.run(300);
      assert(squad.fx === plan.fx && squad.fy === plan.fy, 'it does not face as the ghost did');
      assert(largest(offMark(sim, squad, plan.x, plan.y)) < 0.3, 'it is not on the ghost');
    }
    return notes.join('\n');
  });

  test('A short nudge or a given facing overrules the way of travel', () => {
    const sim = alone({ unit: 'knight', formation: 'wedge', x: 120, y: 120 });
    const nudge = SA.squads.plan(sim, sim.squads[0], { x: 120, y: 124 });
    assert(nudge.fx === 1 && nudge.fy === 0, 'a nudge turned the squad');
    const told = SA.squads.plan(sim, sim.squads[0], { x: 120, y: 200, fx: -1, fy: 0 });
    assert(told.fx === -1 && told.fy === 0, 'the given facing was ignored');
  });

  test('A charging wedge is still a wedge when it hits', () => {
    const sim = duel({ unit: 'knight', count: 60, width: 10, formation: 'wedge' },
      { unit: 'swordsman', count: 160, width: 40, orders: 'hold' }, 2, 100);
    const squad = sim.squads[0];
    let off = 0;
    while (sim.lastDamageTick === 0 && sim.tick < 900) {
      off = average(offMark(sim, squad));
      sim.step();
    }
    const note = `${squad.alive - squad.free} of 60 had broken off, average ${off.toFixed(2)} m off mark`;
    assert(sim.lastDamageTick > 0 && off < 0.5 && squad.free > 40, note);
    return note;
  });

  // ---- Arrows and carriers ----

  // Red archers and one far-off Blue swordsman, both told to hold. The swordsman
  // can neither die nor strike, so nothing gets in the way.
  function range(side, enemyX = 390) {
    const sim = new SA.Sim(SA.setup.validate({ version: 1, seed: 1, morale: false, blocks: [
      { team: 0, unit: 'archer', count: 100, width: 25, x: 100, y: 120, orders: 'hold', ...side },
      { team: 1, unit: 'swordsman', count: 1, width: 1, x: enemyX, y: 120, orders: 'hold' }
    ] }));
    const dummy = sim.count - 1;
    const step = sim.step;
    sim.step = () => {
      sim.hp[dummy] = 1e6;
      sim.cooldown[dummy] = 1000;
      sim.lastDamageTick = sim.tick; // no draw for want of action
      step.call(sim);
    };
    return { sim, squad: sim.squads[0], dummy };
  }
  const empty = (sim, squad) => sim.arrows.fill(0, squad.first, squad.first + squad.size - squad.carriers);
  const killCarriers = (sim, squad) => {
    for (let i = squad.first + squad.size - squad.carriers; i < squad.first + squad.size; i++) sim.damage[i] = 1e6;
  };

  test('Arrows kill in a few hits, fewer against light armour', () => {
    const notes = [];
    const tries = 1000;
    // [target, fewest and most hits on average, least and greatest share killed by one]
    const expected = {
      archer: [['archer', 1.4, 2.1, 0.25, 0.42], ['spearman', 1.9, 2.7, 0.1, 0.3],
        ['swordsman', 2.9, 3.7, 0.04, 0.11], ['knight', 5.8, 7.3, 0.004, 0.03]],
      'horse-archer': [['archer', 1.4, 2.3, 0.2, 0.4], ['knight', 6.5, 9, 0.002, 0.03]]
    };
    // Arrows that armour or a shield stops are not hits.
    const { stops } = SA.armour;
    SA.armour.stops = () => false;
    try {
      for (const unit of Object.keys(expected)) {
        for (const [target, low, high, rare, often] of expected[unit]) {
          let hits = 0;
          let single = 0;
          for (let seed = 1; seed <= tries / 100; seed++) {
            const one = (team, id, x) => ({ team, unit: id, count: 1, width: 1, x, y: 120, orders: 'hold' });
            const sim = new SA.Sim(SA.setup.validate({ version: 1, seed, morale: false, blocks: [one(0, unit, 50), one(1, target, 350)] }));
            // Alone, he is his squad's captain. Back to a common soldier's armour.
            sim.captain.fill(0);
            for (const squad of sim.squads) SA.armour.dress(sim, squad);
            for (let n = 0; n < 100; n++) {
              sim.alive[1] = sim.teamAlive[1] = 1;
              sim.hp[1] = sim.kinds[sim.kind[1]].unit.hp;
              sim.result = null;
              sim.deathCount = 0;
              let taken = 0;
              while (sim.alive[1]) {
                SA.projectiles.launch(sim, 0, 350, 120, 0, sim.kinds[0].attack.damage * SA.combat.damageRoll(sim, 0));
                sim.step();
                taken++;
              }
              hits += taken;
              if (taken === 1) single++;
            }
          }
          notes.push(`${unit} against ${target}: ${(hits / tries).toFixed(2)} hits on average, ${(single / tries * 100).toFixed(1)}% die to one`);
          assert(hits / tries >= low && hits / tries <= high && single / tries >= rare && single / tries <= often, notes.join('\n'));
        }
      }
    } finally { SA.armour.stops = stops; }
    return notes.join('\n');
  });

  test('An archer shoots all his arrows, then has only a knife', () => {
    const { sim, dummy } = range({ count: 5, width: 5 }, 130);
    assert(sim.squads[0].carriers === 0 && sim.squads[0].box === null, 'five archers should have no carrier');
    const shots = [0, 0, 0, 0, 0];
    const launch = SA.projectiles.launch;
    SA.projectiles.launch = (s, i, ...rest) => { shots[i]++; launch(s, i, ...rest); };
    let stabs = 0;
    try {
      while (sim.tick < 9000) {
        sim.step();
        if (sim.shots.count === 0 && sim.hp[dummy] < 1e6) stabs++;
      }
    } finally { SA.projectiles.launch = launch; }
    const { ammo } = sim.kinds[0].attack;
    assert(ammo > 0 && shots.every((n) => n === ammo), `shots: ${shots}, not ${ammo} each`);
    assert(stabs > 10, 'nobody drew a knife');
    return `${shots} shots, then ${stabs} ticks with knife wounds`;
  });

  test('One carrier for every 20 archers, on top of those placed', () => {
    for (const [count, carriers] of [[1, 0], [9, 0], [10, 1], [20, 1], [90, 5], [100, 5], [1000, 50]]) {
      const { sim, squad } = range({ count });
      assert(squad.carriers === carriers && squad.size === count + carriers, `${count} archers got ${squad.carriers}`);
      for (let i = 0; i < squad.size; i++) assert(sim.carrier[i] === (i < count ? 0 : 1), `soldier ${i} of ${count}`);
    }
    const { sim } = range({ unit: 'swordsman' });
    assert(sim.count === 101 && sim.squads[0].box === null, 'swordsmen need no arrows');
  });

  test('Carriers run to empty archers, who then shoot again', () => {
    const notes = [];
    for (const [side, gap] of [[{}, 45], [{ width: 10, spacing: 1 }, 45]]) {
      const { sim, squad } = range(side, 100 + gap);
      empty(sim, squad);
      const end = squad.first + squad.size;
      const refilled = new Int32Array(100).fill(-1);
      let done = 0;
      while (done < 100 && sim.tick < 3600) {
        sim.step();
        for (let i = 0; i < 100; i++) {
          if (refilled[i] >= 0 || sim.arrows[i] === 0) continue;
          refilled[i] = sim.tick;
          done++;
          let near = Infinity;
          for (let c = 100; c < end; c++) near = Math.min(near, SA.combat.gap(sim, i, c));
          assert(near < 1.2, `archer ${i} was refilled from ${near.toFixed(1)} m away`);
        }
        for (let c = 100; c < end; c++) {
          const dx = sim.x[c] - sim.prevX[c];
          const dy = sim.y[c] - sim.prevY[c];
          assert(dx * dx + dy * dy < 0.9 * 0.9, `carrier ${c} jumped`);
          assert(sim.lastAttack[c] < 0, 'a carrier attacked');
        }
      }
      assert(done === 100, `only ${done} were refilled`);
      sim.run(200);
      for (let i = 0; i < 100; i++) assert(sim.lastAttack[i] > refilled[i], `archer ${i} did not shoot again`);
      const seconds = [...refilled].map((tick) => tick / 30);
      const front = seconds.slice(0, side.width || 25);
      notes.push(`${front.length} wide: first after ${Math.min(...seconds).toFixed(0)} s, all after ${largest(seconds).toFixed(0)} s, front rank after ${largest(front).toFixed(0)} s`);
    }
    return notes.join('\n');
  });

  test('Carriers do not disturb the formation', () => {
    const { sim, squad } = range({ orders: null }, 390);
    sim.order(0, { x: 180, y: 120 });
    let worst = 0;
    let boxOff = 0;
    while (!squad.arrived && sim.tick < 3000) {
      sim.step();
      // The first to hear the order get ahead of the last, who then catch up.
      if (sim.tick > squad.spreadUntil + 150) worst = Math.max(worst, average(offMark(sim, squad)));
      boxOff = Math.max(boxOff, squad.centreX + squad.back - squad.box.x);
      assert(squad.free === SA.squads.men(squad), 'carriers count as fighting');
    }
    assert(squad.arrived && worst < 0.3, `marching: ${worst.toFixed(2)} m off mark`);
    assert(boxOff < 11, `the box fell ${boxOff.toFixed(1)} m behind`);
    empty(sim, squad);
    let shoved = 0;
    for (let n = 0; n < 1500; n++) {
      sim.step();
      shoved = Math.max(shoved, average(offMark(sim, squad)));
    }
    assert(!sim.arrows.subarray(0, 100).includes(0), 'some are still empty');
    assert(shoved < 0.3, `bringing arrows: ${shoved.toFixed(2)} m off mark`);
    return `Average off mark at worst: ${worst.toFixed(2)} m marching, ${shoved.toFixed(2)} m while carriers push through`;
  });

  test('The box stays on the field, and where it is without carriers', () => {
    const { sim, squad } = range({ x: 8 });
    assert(squad.box.x >= 0 && squad.box.x < 8, `box at ${squad.box.x}`);
    killCarriers(sim, squad);
    sim.run(2);
    const { x, y } = squad.box;
    sim.order(0, { x: 60, y: 120 });
    sim.run(600);
    assert(squad.arrived && !squad.supplied && squad.box.x === x && squad.box.y === y, 'the box moved by itself');
  });

  test('Archers without arrows or carriers fight on with knives', () => {
    const notes = [];
    for (const orders of ['ranged', 'skirmish', 'hold']) {
      const side = { unit: 'archer', count: 40, width: 10, orders };
      const sim = duel(side, side, 1, 50);
      for (const squad of sim.squads) { empty(sim, squad); killCarriers(sim, squad); }
      sim.run(SA.config.maxTicks);
      notes.push(`${orders}: ${(sim.tick / 30).toFixed(0)} s, ${sim.result.reason}`);
      assert(sim.result.winner >= 0, notes.join('\n'));
    }
    return notes.join('\n');
  });

  // ---- Horse archers, who fetch their own arrows ----

  test('A horse archer shoots 30 arrows, then rides back to the box for more', () => {
    const { sim, squad, dummy } = range({ unit: 'horse-archer', count: 40, width: 20, orders: 'skirmish' }, 250);
    assert(squad.carriers === 0 && squad.size === 40 && !sim.carrier.includes(1), 'horse archers have carriers');
    assert(squad.box.x === 100 && squad.box.y === 120, 'the box is not where they started');
    const shots = new Int32Array(40);
    const trips = new Int32Array(40);
    const back = new Int32Array(40).fill(-1);
    const before = new Int32Array(sim.count);
    const launch = SA.projectiles.launch;
    SA.projectiles.launch = (s, i, ...rest) => { shots[i]++; launch(s, i, ...rest); };
    let nearest = Infinity; // of the places they shot from
    try {
      while (back.includes(-1)) {
        assert(sim.tick < 6000, `${trips.filter((n) => n > 0).length} of 40 went, ${back.filter((t) => t >= 0).length} came back`);
        before.set(sim.arrows);
        sim.step();
        for (let i = 0; i < 40; i++) {
          if (before[i] === 0 && sim.arrows[i] > 0) {
            if (trips[i]++ === 0) assert(shots[i] === 30, `man ${i} went after ${shots[i]} shots`);
            const away = Math.hypot(sim.x[i] - 100, sim.y[i] - 120);
            assert(away < 6 && sim.arrows[i] >= 29, `man ${i} got ${sim.arrows[i]} arrows ${away.toFixed(1)} m from the box`);
          } else if (trips[i] > 0 && back[i] < 0 && sim.fetching[i] === 0 && sim.lastAttack[i] === sim.tick - 1) {
            back[i] = sim.tick;
            nearest = Math.min(nearest, Math.hypot(sim.x[i] - 100, sim.y[i] - 120));
          }
        }
      }
    } finally { SA.projectiles.launch = launch; }
    assert(sim.alive[dummy] && nearest > 60, `shot again only ${nearest.toFixed(0)} m from the box`);
    assert(squad.box.x === 100 && squad.box.y === 120, 'the box moved');
    return `All 40 had fetched arrows and shot again after ${(sim.tick / 30).toFixed(0)} s`;
  });

  test('Horse archers under orders fetch arrows and return to their marks', () => {
    const { sim, squad } = range({ unit: 'horse-archer', count: 60, width: 20 });
    sim.order(0, { x: 220, y: 120, fx: 1, fy: 0 });
    while (!squad.arrived && sim.tick < 3000) sim.step();
    sim.run(150);
    assert(squad.arrived && squad.box.x === 100 && squad.box.y === 120, 'the box moved');
    const notes = [];
    const goHome = (who, men) => {
      const start = sim.tick;
      for (let i = 0; i < men; i++) sim.arrows[i] = 0;
      sim.step();
      let drift = 0;
      while ((sim.arrows.subarray(0, 60).includes(0) || sim.fetching.includes(1) || sim.fetching.includes(2)) && sim.tick < start + 3000) {
        sim.step();
        if (men < 60) drift = Math.max(drift, Math.hypot(squad.centreX - 220, squad.centreY - 120));
        assert(squad.free === 60 && squad.arrived, 'men fetching arrows count as fighting');
      }
      const seconds = (sim.tick - start) / 30;
      sim.run(150);
      const off = largest(offMark(sim, squad, 220, 120));
      notes.push(`${who} back after ${seconds.toFixed(0)} s, at most ${off.toFixed(2)} m off mark`);
      assert(seconds < 60 && off < 0.5 && drift < 1, `${notes.join('\n')}, the rest drifted ${drift.toFixed(2)} m`);
    };
    goHome('half', 30);
    goHome('all', 60);
    // A new order while they are away is carried out once they are back.
    empty(sim, squad);
    sim.run(60);
    sim.order(0, { x: 200, y: 160, fx: 1, fy: 0 });
    sim.run(1500);
    const off = largest(offMark(sim, squad, 200, 160));
    assert(squad.arrived && off < 0.5 && !sim.arrows.subarray(0, 60).includes(0), `after a new order: ${off.toFixed(2)} m off mark`);
    return notes.join('\n');
  });

  test('A thousand horse archers do not jam at the box', () => {
    const { sim, squad } = range({ unit: 'horse-archer', count: 1000, width: 40 });
    sim.order(0, { x: 250, y: 120, fx: 1, fy: 0 });
    while (!squad.arrived && sim.tick < 3000) sim.step();
    empty(sim, squad);
    const start = sim.tick;
    let filled = 0;
    while (sim.tick < start + 3600) {
      sim.step();
      if (!filled && !sim.arrows.subarray(0, 1000).includes(0)) filled = sim.tick;
      if (filled && !sim.fetching.includes(2)) break;
    }
    const note = `150 m away: all refilled after ${((filled - start) / 30).toFixed(0)} s, all back after ${((sim.tick - start) / 30).toFixed(0)} s`;
    assert(filled && sim.tick < start + 90 * 30, note);
    return note;
  });

  test('Horse archers with enemies at their box still finish the battle', () => {
    const notes = [];
    for (const orders of ['skirmish', 'ranged', 'hold']) {
      const sim = new SA.Sim(SA.setup.validate({ version: 1, seed: 1, blocks: [
        { team: 0, unit: 'horse-archer', count: 60, width: 15, x: 100, y: 120, orders },
        { team: 1, unit: 'spearman', count: 100, width: 25, x: 200, y: 120, orders: 'hold' }
      ] }));
      sim.order(0, { x: 100, y: 200 });
      sim.order(1, { x: 100, y: 120 }); // onto the box
      sim.run(1500);
      sim.order(0, { release: true });
      empty(sim, sim.squads[0]);
      sim.run(SA.config.maxTicks);
      notes.push(`${orders}: ${(sim.tick / 30).toFixed(0)} s, ${sim.result.reason}`);
      assert(sim.result.winner >= 0, notes.join('\n'));
    }
    return notes.join('\n');
  });

  test('Carriers with no archers left join the fight', () => {
    const sim = duel({ unit: 'archer', count: 60, width: 20 }, { unit: 'archer', count: 60, width: 20 }, 1);
    for (const squad of sim.squads) for (let i = 0; i < 60; i++) sim.damage[squad.first + i] = 1e6;
    sim.useMorale = false;
    sim.run(SA.config.maxTicks);
    assert(sim.result.winner >= 0 || sim.result.reason.includes('Nobody is left'), sim.result.reason);
    return `${(sim.tick / 30).toFixed(0)} s: ${sim.result.reason}`;
  });

  test('Battles that run low on arrows still repeat exactly', () => {
    const start = () => {
      const sim = new SA.Sim({ ...scenario('steppe-raid'), morale: false });
      for (let i = 0; i < sim.count; i++) if (!sim.carrier[i] && sim.arrows[i] > 0) sim.arrows[i] = 3 + i % 5;
      return sim;
    };
    const a = start();
    const b = start();
    const refills = [0, 0]; // by carriers, and at the box
    const before = new Int32Array(a.count);
    while (!a.result) {
      before.set(a.arrows);
      a.step();
      for (let i = 0; i < a.count; i++) if (before[i] === 0 && a.arrows[i] > 0 && !a.carrier[i]) refills[a.squads[a.squad[i]].selfServe ? 1 : 0]++;
      b.step();
      if (a.tick % 50 === 0 || a.result) assert(a.hash() === b.hash(), `hashes differ at tick ${a.tick}`);
    }
    assert(refills[0] > 15 && refills[1] > 50, `only ${refills.join(' and ')} refills`);
    const altered = start();
    altered.arrows[0]++;
    assert(altered.hash() !== start().hash(), 'the hash ignores arrows');
    return `${refills[0]} refills by carriers and ${refills[1]} at the box, ${a.hash()} at tick ${a.tick}: ${a.result.reason}`;
  });

  // ---- Morale ----

  // Runs a battle, calling watch(event, squad) as things happen.
  function follow(sim, watch) {
    let seen = 0;
    while (!sim.result) {
      sim.step();
      for (; seen < sim.events.length; seen++) watch(sim.events[seen], sim.squads[sim.events[seen].squad]);
    }
  }

  test('Squads break after losing a good part of their men', () => {
    const shares = [];
    for (let seed = 1; seed <= 10; seed++) {
      follow(duel({ unit: 'swordsman', count: 120, width: 30 }, { unit: 'swordsman', count: 120, width: 30 }, seed), (event, squad) => {
        if (event.kind === 'broke' && squad.breaks === 1) shares.push(1 - squad.alive / squad.size);
      });
    }
    const note = `${shares.length} squads broke, having lost ${(average(shares) * 100).toFixed(0)}% on average`;
    assert(shares.length >= 10 && average(shares) > 0.4 && average(shares) < 0.62, note); // sooner when the captain falls
    return note;
  });

  test('A squad that is mostly intact holds, whatever happens around it', () => {
    const side = (team, count, width, x, y) => ({ team, unit: 'swordsman', count, width, x, y });
    const sim = new SA.Sim(SA.setup.validate({ version: 1, seed: 1, blocks: [
      { ...side(0, 100, 25, 200, 120), orders: 'hold' },
      side(0, 60, 15, 200, 96), side(0, 60, 15, 200, 144), // these run at once
      side(1, 200, 25, 225, 120), side(1, 200, 25, 175, 120)
    ] }));
    const squad = sim.squads[0];
    const cowards = sim.squads.slice(1, 3);
    for (const other of cowards) other.breaks = 4; // more routs than anyone can bear
    // Surrounded, outnumbered and struck from behind all the time.
    const press = (ticks) => {
      for (let n = 0; n < ticks; n++) {
        sim.hp.fill(1e6); // nobody dies but those who are meant to
        squad.shock += 10;
        sim.step();
        assert(!sim.result, 'the battle ended');
        assert(squad.mood !== SA.morale.BROKEN, `broke with ${squad.alive} of 100 left, morale ${squad.morale.toFixed(0)}`);
      }
    };
    const fell = (count) => { for (let i = 0, n = 0; n < count; i++) if (sim.alive[i]) { sim.damage[i] = 1e9; n++; } };
    press(900);
    assert(squad.alive === 100 && cowards.every((c) => c.shattered), 'the others should have run');
    const notes = [`unhurt ${squad.morale.toFixed(0)}`];
    for (const lost of [10, 20, 30, 35]) {
      fell(squad.alive - 100 + lost);
      press(300);
      notes.push(`${lost}% lost ${squad.morale.toFixed(0)}`);
    }
    assert(squad.morale < 45, `${notes.join(', ')}: the pressure should tell`);
    fell(25);
    throwsWith(() => press(30), 'broke with 40 of 100');
    return `Morale: ${notes.join(', ')}`;
  });

  test('The death of a captain shakes his squad, but does not break it', () => {
    const notes = [];
    for (const unit of ['archer', 'swordsman', 'knight']) {
      const sim = alone({ unit, count: 60, width: 15, orders: 'hold' });
      const squad = sim.squads[0];
      sim.run(31);
      sim.damage[squad.captain] = 1e9;
      const before = squad.morale;
      sim.run(2); // he dies at the end of one tick, and they see it in the next
      const drop = before - squad.morale;
      assert(drop > 20, `${unit}: morale fell by only ${drop.toFixed(0)}`);
      assert(sim.events.length === 1 && sim.events[0].kind === 'fell' && squad.fallen, `${unit}: it was not reported once`);
      sim.run(3000);
      const lasting = before - squad.morale;
      assert(lasting > 5 && lasting < drop * 0.7, `${unit}: still ${lasting.toFixed(0)} down later`);
      assert(squad.mood === 0 && squad.breaks === 0 && sim.events.length === 1, `${unit}: the squad broke`);
      notes.push(`${unit}: ${drop.toFixed(0)} points at once, ${lasting.toFixed(0)} for good`);
    }
    // Without morale it is reported, and that is all.
    const calm = alone({ orders: 'hold' }, false);
    calm.damage[calm.squads[0].captain] = 1e9;
    calm.run(60);
    assert(calm.events.length === 1 && calm.squads[0].grief === 0 && calm.squads[0].morale === 100, 'morale is off');
    return notes.join('\n');
  });

  test('A captain who runs away is not mourned', () => {
    const sim = alone({ orders: 'hold', x: 30 });
    const squad = sim.squads[0];
    for (let i = 0; i < 20; i++) if (i !== squad.captain) sim.damage[i] = 1000;
    squad.breaks = 2; // the third time is for good
    squad.morale = 0;
    const canFight = SA.morale.canFight;
    SA.morale.canFight = () => true;
    try { sim.run(1500); } finally { SA.morale.canFight = canFight; }
    assert(sim.fled[squad.captain] === 1 && !squad.fallen, 'he should have fled');
    assert(!sim.events.some((e) => e.kind === 'fell'), 'his flight was reported as a death');
  });

  test('Big squads hold as long as small ones', () => {
    const shares = [[100, 25, 20], [2000, 112, 4]].map(([count, width, battles]) => {
      const list = [];
      for (let seed = 1; seed <= battles; seed++) {
        const side = { unit: 'swordsman', count, width };
        const sim = duel(side, side, seed);
        // Losses alone: a captain deep inside a big squad lives longer, so his death must not count.
        for (const squad of sim.squads) squad.fallen = true;
        follow(sim, (event, squad) => {
          if (event.kind === 'broke' && squad.breaks === 1) list.push(1 - SA.squads.men(squad) / squad.size);
        });
      }
      return average(list);
    });
    const note = `Lost when they broke: ${shares.map((s) => `${(s * 100).toFixed(0)}%`).join(' of 100 men, ')} of 2,000`;
    assert(Math.abs(shares[0] - shares[1]) < 0.1, note);
    return note;
  });

  test('Steadier units hold longer', () => {
    const units = ['archer', 'swordsman', 'knight'];
    const shares = units.map((unit) => {
      const sim = alone({ unit, count: 100, width: 20, orders: 'hold' });
      const squad = sim.squads[0];
      for (let i = 0; squad.mood !== SA.morale.BROKEN && !sim.result; i++) { // one man falls every half second
        if (i !== squad.captain) sim.damage[i] = 1e9; // his death would count for more
        sim.run(15);
      }
      return 1 - squad.alive / squad.size;
    });
    const note = units.map((unit, n) => `${unit} ${(shares[n] * 100).toFixed(0)}%`).join(', ');
    assert(shares[0] + 0.08 < shares[1] && shares[1] + 0.08 < shares[2] && shares[2] < 0.95, note);
    return `Lost when they broke: ${note}`;
  });

  test('Some broken squads rally and fight again, others never do', () => {
    let broke = 0;
    let rallied = 0;
    let returned = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const sim = new SA.Sim({ ...scenario('line-battle'), seed });
      follow(sim, (event, squad) => {
        if (event.kind === 'broke') broke++;
        if (event.kind !== 'rallied') return;
        rallied++;
        assert(squad.base < squad.size && squad.routing < squad.alive, 'it should come back smaller');
      });
      for (const e of sim.events) {
        if (e.kind !== 'rallied') continue;
        const squad = sim.squads[e.squad];
        for (let i = squad.first; i < squad.first + squad.size; i++) {
          if (sim.lastAttack[i] > e.tick) { returned++; break; }
        }
      }
    }
    const note = `Of ${broke} broken squads ${rallied} rallied, and ${returned} of those fought again`;
    assert(rallied > broke * 0.1 && rallied < broke * 0.8 && returned > rallied * 0.4, note);
    return note;
  });

  test('Broken squads run off the field, and count as fled', () => {
    const sim = alone({ orders: 'hold', x: 40 });
    const squad = sim.squads[0];
    for (let i = 0; i < 20; i++) sim.damage[i] = 1000;
    squad.breaks = 2; // the third time is for good
    squad.morale = 0;
    sim.run(20);
    assert(squad.mood === SA.morale.BROKEN && squad.shattered, 'it did not break');
    sim.run(25);
    assert(squad.routing > 0 && squad.routing < 40, `${squad.routing} running: they should turn one by one`);
    sim.order(0, { x: 200, y: 120 });
    assert(!SA.squads.canObey(squad) && !squad.ordered, 'a broken squad took an order');
    // Keep the battle from ending, to see where they go.
    const canFight = SA.morale.canFight;
    SA.morale.canFight = () => true;
    try { sim.run(1500); } finally { SA.morale.canFight = canFight; }
    assert(sim.teamFled[0] === 40 && sim.teamAlive[0] === 0 && sim.teamRouting[0] === 0,
      `${sim.teamFled[0]} fled, ${sim.teamAlive[0]} left`);
    assert(sim.deathCount === 20, `${sim.deathCount} deaths`);
    assert(sim.tally()[0].fled === 40, 'the tally is wrong');
    return '20 dead, 40 fled';
  });

  test('Every soldier is accounted for', () => {
    const sim = new SA.Sim(scenario('line-battle'));
    while (!sim.result) {
      sim.run(30);
      const count = [0, 0, 0];
      for (let i = 0; i < sim.count; i++) {
        count[0] += sim.alive[i];
        count[1] += sim.fled[i];
        count[2] += sim.routing[i];
        assert(!(sim.fled[i] && sim.alive[i]) && !(sim.routing[i] && !sim.alive[i]), `soldier ${i} is in two states`);
      }
      assert(count[0] === sim.teamAlive[0] + sim.teamAlive[1], 'alive');
      assert(count[1] === sim.teamFled[0] + sim.teamFled[1], 'fled');
      assert(count[2] === sim.teamRouting[0] + sim.teamRouting[1], 'routing');
      assert(count[0] + count[1] + sim.deathCount === sim.count, 'the sum');
    }
  });

  test('A side with nobody left who will fight loses', () => {
    const notes = [];
    for (let seed = 1; seed <= 5; seed++) {
      const sim = new SA.Sim({ ...scenario('line-battle'), seed });
      sim.run(SA.config.maxTicks);
      const { winner, reason } = sim.result;
      notes.push(`${(sim.tick / 30).toFixed(0)} s: ${reason}`);
      assert(winner >= 0 && reason.includes('routed') && sim.teamAlive[winner] > sim.teamRouting[winner], notes.join('\n'));
      assert(sim.tick - sim.lastDamageTick < 45 * 30, `${notes.join('\n')}: too long a wait`);
    }
    return notes.join('\n');
  });

  test('With morale off everyone fights to the death', () => {
    const sim = new SA.Sim({ ...scenario('line-battle'), morale: false });
    sim.run(SA.config.maxTicks);
    assert(sim.events.every((e) => e.kind === 'fell') && sim.teamFled[0] + sim.teamFled[1] === 0, 'someone ran');
    assert(sim.result.reason.includes('wiped out') && Math.min(...sim.teamAlive) === 0, sim.result.reason);
    return sim.result.reason;
  });

  // ---- Cavalry and friends ----

  // How often riders on the move are in contact with, or among, friends from
  // another squad, as a share of all their steps, from now until done(sim).
  function amongFriends(sim, done, most = 3000) {
    let steps = 0;
    let touching = 0;
    for (let n = 0; n < most && !done(sim); n++) {
      sim.step();
      for (let i = 0; i < sim.count; i++) {
        if (sim.alive[i] === 0 || sim.routing[i] === 1 || sim.cavalry[sim.kind[i]] === 0) continue;
        if (sim.vx[i] * sim.vx[i] + sim.vy[i] * sim.vy[i] < 1) continue;
        steps++;
        let near = false;
        sim.fineGrid.within(sim, sim.x[i], sim.y[i], 2, (j, d) => {
          if (sim.team[j] === sim.team[i] && sim.squad[j] !== sim.squad[i] && d < sim.radius[i] + sim.radius[j]) near = true;
        });
        if (near) touching++;
      }
    }
    return steps > 0 ? touching / steps : 0;
  }
  // Red riders, a friendly line in front of them that stays put, and one enemy far away.
  const riders = (rider, line, more = []) => new SA.Sim(SA.setup.validate({ version: 1, seed: 1, morale: false, blocks: [
    { team: 0, unit: 'knight', count: 60, width: 15, spacing: 1.2, x: 100, y: 120, orders: 'hold', ...rider },
    { team: 0, unit: 'swordsman', count: 160, width: 40, spacing: 1.2, x: 150, y: 120, orders: 'hold', ...line },
    { team: 1, unit: 'swordsman', count: 1, width: 1, x: 390, y: 10, orders: 'hold' }, ...more
  ] }));

  test('Cavalry on the march goes round friendly squads', () => {
    const sim = riders();
    sim.order(0, { x: 230, y: 120, fx: 1, fy: 0 });
    const share = amongFriends(sim, () => sim.squads[0].arrived);
    assert(sim.squads[0].arrived, 'they never arrived');
    assert(share < 0.002, `${(share * 100).toFixed(1)}% of their steps were among friends`);
    assert(sim.tick < 800, `the way round took ${sim.tick} ticks`);
  });

  test('Riders fetching arrows go round friendly squads', () => {
    const sim = riders({ unit: 'horse-archer', count: 40, width: 10 });
    sim.order(0, { x: 210, y: 120, fx: 1, fy: 0 });
    amongFriends(sim, () => sim.squads[0].arrived);
    const { size } = sim.squads[0];
    sim.arrows.fill(0, 0, size);
    const share = amongFriends(sim, () => sim.arrows.subarray(0, size).every((n) => n > 0));
    assert(sim.arrows.subarray(0, size).every((n) => n > 0), 'some never got their arrows');
    assert(share < 0.01, `${(share * 100).toFixed(1)}% of their steps were among friends`);
  });

  test('Cavalry with no way round goes through, and still arrives', () => {
    // From one edge of the field to the other.
    const sim = riders({}, { count: 208, width: 104, spacing: 2.2 });
    sim.order(0, { x: 230, y: 120, fx: 1, fy: 0 });
    const share = amongFriends(sim, () => sim.squads[0].arrived);
    assert(sim.squads[0].arrived && !sim.result, 'they never arrived');
    assert(share > 0, 'the line was meant to be in the way');
  });

  test('Knights pulling back bend round friends', () => {
    const sim = riders({ x: 200, count: 10, width: 10, orders: null }, { x: 193, count: 45, width: 15 },
      [{ team: 1, unit: 'swordsman', count: 1, width: 1, x: 208, y: 120, orders: 'hold' }]);
    sim.step();
    for (let i = 0; i < 10; i++) { sim.loose[i] = 1; sim.api.setState(i, 2); }
    const started = sim.tick;
    const share = amongFriends(sim, () => sim.tick - started >= 100);
    const note = `${(share * 100).toFixed(1)}% of their steps were among friends`;
    assert(share < 0.02, note);
    return note;
  });

  test('A charge still lands at speed past friends in the fight', () => {
    const counts = [];
    for (const side of [0, 1]) {
      const at = (x) => (side === 0 ? x : 400 - x);
      const line = { unit: 'swordsman', count: 160, width: 40, spacing: 1.2, y: 120 };
      const sim = new SA.Sim(SA.setup.validate({ version: 1, seed: 3, blocks: [
        { team: side, unit: 'knight', count: 60, width: 15, spacing: 1.2, x: at(165), y: 120 },
        { team: side, ...line, x: at(195) },
        { team: 1 - side, ...line, x: at(215) }
      ] }));
      const landed = new Set();
      while (!sim.result && sim.tick < 1200) {
        const speed = Array.from({ length: sim.count }, (_, i) => Math.sqrt(sim.vx[i] ** 2 + sim.vy[i] ** 2));
        const waiting = Array.from(sim.cooldown);
        sim.step();
        for (let i = 0; i < sim.count; i++) {
          if (sim.cavalry[sim.kind[i]] === 1 && sim.cooldown[i] > waiting[i] && speed[i] >= 5) landed.add(i);
        }
      }
      assert(landed.size >= 30, `only ${landed.size} of 60 knights struck at a charge`);
      counts.push(landed.size);
    }
    return `${counts.join(' and ')} of 60 knights struck at a charge`;
  });

  test('Going round friends favours neither side', () => {
    const wins = [0, 0];
    for (let seed = 1; seed <= 24; seed++) {
      const sim = new SA.Sim(SA.setup.validate({ version: 1, seed, blocks: [0, 1].flatMap((team) => {
        const at = (x) => (team === 0 ? x : 400 - x);
        return [
          { team, unit: 'swordsman', count: 60, width: 20, spacing: 1.2, x: at(170), y: 120 },
          { team, unit: 'knight', count: 20, width: 10, spacing: 1.2, x: at(150), y: 120 }
        ];
      }) }));
      while (!sim.result) sim.step();
      if (sim.result.winner >= 0) wins[sim.result.winner]++;
    }
    const note = `red won ${wins[0]}, blue ${wins[1]}`;
    assert(Math.min(...wins) >= 5, note);
    return note;
  });

  test('10,000 units: average tick within 16 ms', async () => {
    const setup = scenario('ten-thousand');
    const sim = new SA.Sim(setup);
    assert(SA.setup.totalUnits(setup.blocks) === 10000, 'the scenario has changed size'); // arrow carriers come on top
    let total = 0;
    let worst = 0;
    let fighting = 0;
    let fightingTicks = 0;
    let ticks = 0;
    while (!sim.result && ticks < 2700) {
      const t0 = performance.now();
      const damageBefore = sim.lastDamageTick;
      sim.step();
      const ms = performance.now() - t0;
      total += ms;
      ticks++;
      if (ms > worst) worst = ms;
      if (sim.lastDamageTick !== damageBefore) { fighting += ms; fightingTicks++; }
      if (ticks % 60 === 0) await pause();
    }
    const note = `${ticks} ticks: average ${(total / ticks).toFixed(2)} ms, average while fighting ${(fighting / fightingTicks).toFixed(2)} ms, worst ${worst.toFixed(1)} ms
Alive at the end: Red ${sim.teamAlive[0]}, Blue ${sim.teamAlive[1]}. Hash ${sim.hash()}`;
    assert(fighting / fightingTicks <= 16, note);
    return note;
  });

  test('80,000 units: average tick within 25 ms', async () => {
    const setup = scenario('eighty-thousand');
    const start = performance.now();
    const sim = new SA.Sim(setup);
    const built = performance.now() - start;
    assert(SA.setup.totalUnits(setup.blocks) === 80000, 'the scenario has changed size');
    assert(built < 300, `building it took ${built.toFixed(0)} ms`);
    const times = [];
    let worst = 0; // average of the slowest 100 ticks in a row
    let sum = 0;
    // 1,800 ticks take it through the volleys, the melee and the first routs.
    while (!sim.result && sim.tick < 1800) {
      const damageBefore = sim.lastDamageTick;
      const t0 = performance.now();
      sim.step();
      const ms = performance.now() - t0;
      if (sim.lastDamageTick !== damageBefore) {
        times.push(ms);
        sum += ms;
        if (times.length > 100) sum -= times[times.length - 101];
        if (times.length >= 100) worst = Math.max(worst, sum / 100);
      }
      if (sim.tick % 30 === 0) await pause();
    }
    const mean = average(times);
    times.sort((a, b) => a - b);
    const note = `Built in ${built.toFixed(0)} ms. While fighting: average ${mean.toFixed(1)} ms, slowest 100 ticks ${worst.toFixed(1)} ms, 99% under ${times[Math.floor(times.length * 0.99)].toFixed(1)} ms
Alive: Red ${sim.teamAlive[0]}, Blue ${sim.teamAlive[1]}. Hash ${sim.hash()}`;
    // A tick has 33 ms, drawing included.
    assert(mean <= 25, note);
    return note;
  });
  window.addEventListener('load', async () => {
    // tests.html?part=2/3 runs every third test starting from the second, and
    // ?only=text runs tests whose name contains that text; ?skip=text leaves them out.
    const params = new URLSearchParams(location.search);
    const [part, parts] = (params.get('part') || '1/1').split('/').map(Number);
    const only = (params.get('only') || '').toLowerCase();
    const skip = (params.get('skip') || '').toLowerCase();
    const wanted = tests.filter(({ name }) => name.toLowerCase().includes(only) && !(skip && name.toLowerCase().includes(skip)));
    const chosen = wanted.filter((t, n) => n % parts === part - 1);
    const list = document.getElementById('results');
    const summary = document.getElementById('summary');
    let failed = 0;
    for (const { name, run } of chosen) {
      summary.textContent = `Running: ${name}…`;
      await pause();
      const row = document.createElement('li');
      const label = document.createElement('b');
      const note = document.createElement('small');
      const t0 = performance.now();
      try {
        note.textContent = (await run()) || '';
        row.className = 'pass';
        label.textContent = 'Pass';
      } catch (error) {
        failed++;
        note.textContent = error.message;
        row.className = 'fail';
        label.textContent = 'Fail';
      }
      const title = document.createElement('span');
      title.textContent = `${name} (${((performance.now() - t0) / 1000).toFixed(1)} s)`;
      row.append(label, title, note);
      list.append(row);
    }
    summary.textContent = failed ? `${failed} of ${chosen.length} tests failed` : `All ${chosen.length} tests passed`;
  });
})();
