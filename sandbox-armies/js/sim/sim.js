// One battle. Build it from a setup, then call step() once per tick.
(function () {
  const cfg = SA.config;

  SA.Sim = class {
    constructor(setup) {
      this.seed = setup.seed;
      this.field = SA.setup.fieldOf(setup); // { w, h } in metres
      this.tick = 0;
      this.result = null; // { winner: 0, 1 or -1 for a draw, reason }
      this.lastDamageTick = 0;
      this.lastMarchTick = 0; // last time anyone walked toward an unseen enemy
      this.useMorale = setup.morale !== false;
      SA.fillWorld(this, setup);
      SA.morale.prepare(this);
      SA.avoid.prepare(this);

      this.maxRadius = 0;
      for (let i = 0; i < this.count; i++) this.maxRadius = Math.max(this.maxRadius, this.radius[i]);
      this.fineGrid = new SA.Grid(cfg.fineCell, this.count, this.field);
      this.teamGrid = [0, 1].map(() => new SA.Grid(cfg.targetCell, this.count, this.field, true));
      this.coarse = new SA.CoarseMap(this.field);
      this.goalX = this.goalY = this.goalDist = 0; // filled by coarse.locate
      this.shots = SA.projectiles.create(1024);
      this.impacts = new Array(64).fill(null);
      this.impactCount = 0;
      this.stopped = new Array(256).fill(null); // arrows that armour or a shield stopped, for drawing
      this.stoppedCount = 0;
      this.api = new SA.BehaviourApi(this);
      this.events = []; // { tick, squad, kind: 'broke', 'rallied', 'shattered' or 'fell' (its captain) }, for the UI
      this.orders = []; // every order given, so a battle can be replayed
    }

    step() {
      if (this.result) return;
      // Both sides must exist, or there is nothing to fight.
      if (this.checkVictory()) return;

      this.fineGrid.build(this, -1);
      // The team grids know how far units may have strayed since they were built, so
      // searches stay exact and building one of them per tick is enough.
      const turn = this.tick % 2;
      this.teamGrid[turn].build(this, turn);
      if (this.tick === 0) this.teamGrid[1].build(this, 1);
      if (this.tick % cfg.coarseEvery === 0) this.coarse.build(this);

      SA.updateTargets(this);
      SA.supply.update(this);
      SA.avoid.update(this);
      SA.squads.update(this);
      SA.morale.update(this);
      this.think();
      SA.moveUnits(this);
      SA.combat.attackAll(this);
      SA.projectiles.update(this);
      SA.combat.applyDamage(this);

      this.tick++;
      this.checkVictory();
    }

    // Gives a squad an order between ticks. See SA.squads.order.
    order(squad, change) {
      if (this.result) return;
      SA.squads.order(this, squad, change);
      this.orders.push({ tick: this.tick, squad, change: { ...change } });
    }

    run(ticks) {
      for (let t = 0; t < ticks && !this.result; t++) this.step();
    }

    think() {
      const { alive, phase, kind, kinds, api, tick, carrier, arrows, fetching } = this;
      for (let i = 0; i < this.count; i++) {
        if (alive[i] === 1 && (tick + phase[i]) % cfg.thinkEvery === 0) {
          this.waiting[i] = 0;
          if (this.routing[i] === 1) SA.morale.run(this, i);
          else if (carrier[i] === 1) SA.supply.carry(this, i);
          else if (fetching[i] > 0) SA.supply.fetch(this, i);
          else if (!SA.squads.obey(this, i)) {
            const k = kinds[kind[i]];
            if (arrows[i] === 0 && k.attack.ammo > 0) SA.supply.fightEmpty(this, i);
            else k.behaviour.think(api, i);
          }
        }
      }
    }

    checkVictory() {
      const red = SA.morale.canFight(this, 0);
      const blue = SA.morale.canFight(this, 1);
      const how = (t) => (this.teamRouting[t] + this.teamFled[t] > 0 ? 'routed' : 'wiped out');
      if (!red && !blue) {
        const ran = how(0) === 'routed' || how(1) === 'routed';
        this.result = { winner: -1, reason: ran ? 'Both sides have run.' : 'Nobody is left standing.' };
      } else if (!blue) this.result = { winner: 0, reason: `Blue has been ${how(1)}.` };
      else if (!red) this.result = { winner: 1, reason: `Red has been ${how(0)}.` };
      else if (this.tick - Math.max(this.lastDamageTick, this.lastMarchTick) >= cfg.quietDrawTicks) {
        this.result = { winner: -1, reason: 'Nobody was hurt for 60 seconds.' };
      } else if (this.tick >= cfg.maxTicks) {
        this.result = { winner: -1, reason: 'The 10-minute limit was reached.' };
      }
      return this.result !== null;
    }

    // Fielded and surviving numbers per unit type: [{ team, unit, fielded, alive, fled }]
    tally() {
      const rows = new Map();
      for (let i = 0; i < this.count; i++) {
        const unit = this.kinds[this.kind[i]].unit;
        const key = `${this.team[i]}|${unit.id}`;
        let row = rows.get(key);
        if (!row) rows.set(key, row = { team: this.team[i], unit, fielded: 0, alive: 0, fled: 0 });
        row.fielded++;
        row.alive += this.alive[i];
        row.fled += this.fled[i];
      }
      return [...rows.values()].sort((a, b) => a.team - b.team);
    }

    // 32-bit summary of everything that affects the future of the battle.
    hash() {
      let h = 0x811c9dc5;
      const add = (array, length) => {
        const words = new Uint32Array(array.buffer, array.byteOffset, length * array.BYTES_PER_ELEMENT / 4);
        for (let w = 0; w < words.length; w++) {
          h = Math.imul(h ^ words[w], 0x01000193);
          h ^= h >>> 15;
        }
      };
      const n = this.count;
      for (const a of [this.x, this.y, this.vx, this.vy, this.wantX, this.wantY,
        this.kickX, this.kickY, this.hp, this.target, this.cooldown,
        this.state, this.stateTick, this.goalCell, this.slotF, this.slotL, this.waiting, this.arrows, this.heard]) add(a, n);
      add(this.captain, this.captain.length);
      add(this.ranked, this.ranked.length);
      add(this.stepping, this.stepping.length);
      add(this.routing, this.routing.length);
      add(this.fled, this.fled.length);
      add(this.close, this.close.length);
      add(this.carrier, this.carrier.length);
      add(this.served, this.served.length);
      add(this.fetching, this.fetching.length);
      add(this.armour, this.armour.length);
      add(this.shield, this.shield.length);
      add(this.course, this.course.length);
      for (const squad of this.squads) {
        const numbers = SA.squads.numbers(squad);
        add(numbers, numbers.length);
      }
      const p = this.shots;
      for (const a of [p.fromX, p.fromY, p.toX, p.toY, p.amount, p.lands]) add(a, p.count);
      h = Math.imul(h ^ this.tick, 0x01000193);
      return (h >>> 0).toString(16).padStart(8, '0');
    }
  };
})();
