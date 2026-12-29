// The helpers handed to behaviours. Reference: docs/04-units-and-behaviours.md
SA.BehaviourApi = class {
  constructor(sim) { this.sim = sim; }

  hasTarget(i) {
    const t = this.sim.target[i];
    return t >= 0 && this.sim.alive[t] === 1;
  }
  distToTarget(i) {
    return this.hasTarget(i) ? SA.combat.gap(this.sim, i, this.sim.target[i]) : Infinity;
  }
  distToEnemyArea(i) {
    this.sim.coarse.locate(this.sim, i);
    return this.sim.goalDist;
  }
  range(i) { return this.sim.kinds[this.sim.kind[i]].attack.range; }
  minRange(i) { return this.sim.kinds[this.sim.kind[i]].attack.minRange; }
  option(i, name) { return this.sim.kinds[this.sim.kind[i]].options[name]; }

  state(i) { return this.sim.state[i]; }
  setState(i, value) {
    this.sim.state[i] = value;
    this.sim.stateTick[i] = this.sim.tick;
  }
  secondsInState(i) { return (this.sim.tick - this.sim.stateTick[i]) * SA.config.dt; }
  random(i, purpose) { return SA.random(this.sim.seed, this.sim.tick, i, purpose); }

  stop(i) {
    this.sim.wantX[i] = 0;
    this.sim.wantY[i] = 0;
  }
  moveToward(i, x, y, pace = 1) {
    const dx = x - this.sim.x[i];
    const dy = y - this.sim.y[i];
    this.head(i, dx, dy, pace, Math.sqrt(dx * dx + dy * dy));
  }
  moveToEnemy(i, pace = 1) {
    const sim = this.sim;
    if (this.hasTarget(i)) {
      if (!SA.squads.march(sim, i, pace)) SA.squads.closeIn(sim, i, pace);
    } else {
      sim.lastMarchTick = sim.tick; // still travelling, so not a stalemate
      if (SA.squads.march(sim, i, pace)) return;
      sim.coarse.locate(sim, i);
      this.moveToward(i, sim.goalX, sim.goalY, pace);
    }
  }
  // Stand, but drift back into place in the squad if shoved out of it.
  keepRank(i) { SA.squads.keepRank(this.sim, i); }
  // Go back to the squad's spot on the field unless an enemy is in reach.
  holdMark(i) { SA.squads.holdMark(this.sim, i); }
  // Metres of formation behind this unit.
  ranksBehind(i) { return this.sim.slotF[i] - this.sim.squads[this.sim.squad[i]].back; }

  moveAway(i, pace = 1) {
    if (!this.hasTarget(i)) { this.stop(i); return; }
    const sim = this.sim;
    const t = sim.target[i];
    let dx = sim.x[i] - sim.x[t];
    let dy = sim.y[i] - sim.y[t];
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    dx /= len;
    dy /= len;
    // Near an edge, turn along it toward the roomier side.
    const near = 6;
    const { w: fieldW, h: fieldH } = sim.field;
    if ((sim.x[i] < near && dx < 0) || (sim.x[i] > fieldW - near && dx > 0)) {
      dx = 0;
      dy = sim.y[i] < fieldH / 2 ? 1 : -1;
    } else if ((sim.y[i] < near && dy < 0) || (sim.y[i] > fieldH - near && dy > 0)) {
      dy = 0;
      dx = sim.x[i] < fieldW / 2 ? 1 : -1;
    }
    this.head(i, dx, dy, pace);
  }

  // Internal: full-pace velocity in a direction of any length. Riders bend round
  // friendly squads; `away` is how far off the spot they are bound for is.
  head(i, dx, dy, pace, away = Infinity) {
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.05) { this.stop(i); return; }
    const speed = this.sim.kinds[this.sim.kind[i]].unit.speed * pace / len;
    if (this.sim.cavalry[this.sim.kind[i]] === 1 && this.sim.routing[i] === 0) {
      const way = SA.avoid.bend(this.sim, i, dx / len, dy / len, away);
      dx = way.x * len;
      dy = way.y * len;
    }
    this.sim.wantX[i] = dx * speed;
    this.sim.wantY[i] = dy * speed;
  }
};
