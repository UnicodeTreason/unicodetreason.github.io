// Allocates every per-unit array and fills it from a setup.
(function () {
  // A kind is a unit type combined with the behaviour it was ordered to use and
  // what it wears.
  function makeKind(id, unit, behaviour, { wears, shield }) {
    const own = unit.behaviour === behaviour.id ? unit.behaviourOptions : {};
    return {
      id, unit, behaviour, wears, shield,
      options: { ...behaviour.options, ...own },
      attack: unit.attack,
      attackType: SA.attacks.get(unit.attack.type),
      cooldownTicks: unit.attack.cooldown * SA.config.tickRate,
      bonus: null // damage multiplier against each kind, filled below
    };
  }

  function bonusAgainst(attack, unit) {
    let best = null;
    for (const tag of unit.tags) {
      const value = attack.bonusVs[tag];
      if (value !== undefined && (best === null || value > best)) best = value;
    }
    return best === null ? 1 : best;
  }

  SA.fillWorld = function (sim, setup) {

    sim.kinds = [];
    const kindIds = new Map();
    const blockKinds = setup.blocks.map((block) => {
      const unit = SA.units.get(block.unit);
      const behaviour = SA.behaviours.get(block.orders || unit.behaviour);
      const worn = SA.armour.worn(unit, block);
      const key = `${unit.id}|${behaviour.id}|${worn.wears}|${worn.shield}`;
      if (!kindIds.has(key)) {
        kindIds.set(key, sim.kinds.length);
        sim.kinds.push(makeKind(sim.kinds.length, unit, behaviour, worn));
      }
      return kindIds.get(key);
    });
    // Carriers come on top of the soldiers placed.
    const n = setup.blocks.reduce((sum, block, b) =>
      sum + block.count + SA.supply.carriersFor(sim.kinds[blockKinds[b]].attack, block.count), 0);
    sim.count = n;
    for (const kind of sim.kinds) {
      kind.bonus = Float64Array.from(sim.kinds, (other) => bonusAgainst(kind.attack, other.unit));
    }

    const floats = [
      'x', 'y',           // position
      'prevX', 'prevY',   // last tick's position, for smooth drawing
      'vx', 'vy',         // velocity
      'wantX', 'wantY',   // velocity the behaviour asked for
      'pushX', 'pushY',   // overlap correction this tick
      'kickX', 'kickY',   // velocity from impacts and knockback this tick
      'faceX', 'faceY',   // facing, for drawing
      'hp', 'damage',     // damage waits here until the end of the tick
      'radius', 'invMass',
      'slotF', 'slotL'    // place in the squad: metres ahead of and beside its centre
    ];
    // One buffer, each array starting 5 cache lines further into its page than
    // the last. Arrays that all start on a page boundary compete for the same few
    // cache slots, which made the movement loop over 3 times slower.
    const stride = Math.ceil(n * 8 / 4096) * 4096 + 320;
    const memory = new ArrayBuffer(stride * floats.length);
    floats.forEach((name, k) => { sim[name] = new Float64Array(memory, stride * k, n); });
    sim.kind = new Uint16Array(n);
    sim.team = new Uint8Array(n);
    sim.alive = new Uint8Array(n).fill(1);
    sim.target = new Int32Array(n).fill(-1);
    sim.cooldown = new Int32Array(n);
    // When in the stagger cycle each unit re-targets and thinks. Seeded rather
    // than taken from the unit number, which would favour one army's numbers.
    sim.phase = new Int32Array(n);
    sim.squad = new Int32Array(n);                  // index into sim.squads, one per block
    sim.loose = new Uint8Array(n);                  // 1 = busy with an enemy, not keeping formation
    sim.waiting = new Int32Array(n);                // 1 = behind a squadmate who is fighting
    // 1 = an enemy was within 16 m when he last looked (or he has not looked yet).
    sim.close = new Uint8Array(Math.ceil(n / 4) * 4).fill(1);
    // Morale. A routing soldier has thrown away his orders and is running. One who
    // reaches the edge has fled: he is no longer alive, but is not in sim.deaths.
    // Rounded up to whole words, for the state hash.
    sim.routing = new Uint8Array(Math.ceil(n / 4) * 4);
    sim.fled = new Uint8Array(Math.ceil(n / 4) * 4);
    sim.teamRouting = [0, 0];
    sim.teamFled = [0, 0];
    // Arrows left to shoot, or for a carrier (1 in sim.carrier) the arrows he brings.
    sim.arrows = new Int32Array(n);
    sim.carrier = new Uint8Array(Math.ceil(n / 4) * 4);
    // What each man wears: see SA.armour.
    sim.armour = new Uint8Array(Math.ceil(n / 4) * 4); // his level
    sim.shield = new Uint8Array(Math.ceil(n / 4) * 4); // 1 = he has one
    sim.armourPoints = new Float64Array(n);            // taken off each hit
    sim.ranked = new Uint8Array(Math.ceil(n / 4) * 4); // 1 = he has a slot, or fell and left it open
    sim.stepping = new Uint8Array(Math.ceil(n / 4) * 4); // 1 = on his way to a gap he is to fill
    sim.heard = new Int32Array(n); // tick at which his squad's latest order reaches him
    sim.captain = new Uint8Array(Math.ceil(n / 4) * 4); // 1 = he leads his squad: see SA.squads.appoint
    sim.served = new Uint8Array(Math.ceil(n / 4) * 4); // 1 = a carrier is on his way to him
    // A man who fetches his own arrows: 1 = on his way to the box, 2 = on his way back.
    sim.fetching = new Uint8Array(Math.ceil(n / 4) * 4);
    sim.goalCell = new Int32Array(n).fill(-1);      // enemy group being marched on
    sim.state = new Int32Array(n);
    sim.stateTick = new Int32Array(n);
    sim.lastAttack = new Int32Array(n).fill(-1000); // for drawing
    sim.deaths = new Int32Array(n);                 // unit numbers in order of death
    sim.deathCount = 0;
    sim.teamAlive = [0, 0];
    sim.large = [];                                 // units needing the wide collision pass

    let i = 0;
    sim.squads = [];
    setup.blocks.forEach((block, b) => {
      const kind = sim.kinds[blockKinds[b]];
      const unit = kind.unit;
      const squad = SA.squads.create(b, block, kind, i);
      sim.squads.push(squad);
      const ammo = kind.attack.ammo || 0;
      const add = (x, y) => {
        sim.x[i] = sim.prevX[i] = x;
        sim.y[i] = sim.prevY[i] = y;
        sim.squad[i] = b;
        sim.faceX[i] = squad.fx;
        sim.faceY[i] = squad.fy;
        sim.hp[i] = unit.hp;
        sim.radius[i] = unit.radius;
        sim.invMass[i] = 1 / unit.mass;
        sim.kind[i] = kind.id;
        sim.team[i] = block.team;
        sim.phase[i] = Math.floor(SA.random(sim.seed, 0, i, SA.roll.phase) * 1024);
        // Part-charged cooldowns stop whole ranks striking on the same tick.
        sim.cooldown[i] = Math.floor(
          SA.random(sim.seed, 0, i, SA.roll.firstCooldown) * kind.cooldownTicks * 0.5);
        if (unit.radius * 2 > SA.config.fineCell) sim.large.push(i);
        sim.teamAlive[block.team]++;
        i++;
      };
      SA.setup.expand(block, (x, y) => {
        const dx = x - block.x;
        const dy = y - block.y;
        sim.slotF[i] = dx * squad.fx + dy * squad.fy;
        sim.slotL[i] = dy * squad.fx - dx * squad.fy;
        sim.arrows[i] = ammo;
        add(x, y);
      });
      for (let c = i; c < i + squad.carriers; c++) sim.carrier[c] = 1;
      SA.squads.appoint(sim, squad);
      SA.squads.measure(sim, squad);
      SA.supply.prepare(sim, squad);
      for (let c = 0; c < squad.carriers; c++) {
        const { x, y } = SA.supply.post(sim, squad, c);
        sim.arrows[i] = ammo * SA.supply.LOAD;
        add(x, y);
      }
      SA.armour.dress(sim, squad);
    });
  };
})();
