// Arrows: who has run out, and the carriers who bring more. A squad with carriers
// keeps a box of arrows behind its rear rank. The carriers are the last men in the
// squad: they hold no slot and never shoot, but can be hit and run like the rest.
// Others (attack.selfServe) have no carriers: each man goes back for his own, to a
// box that stays where the squad started.
// Rules: docs/03-simulation.md, "Arrows and carriers".
(function () {
  const cfg = SA.config;
  const BEHIND = 6;            // metres from the rear rank to the box
  const SLACK = 3;             // metres the box may be out of place before it is moved
  const LOAD = 4;              // archers one load will fill
  const PACE = 1.25;           // carriers run a little faster than their squad marches
  const HAND_OVER = 0.4;       // metres between bodies that will do to pass the arrows
  const BOX_REACH = 2.5;       // metres at which a carrier can load up
  const NEXT = 8;              // metres he looks round for his next man
  const DEAL_TICKS = 10;       // how often idle carriers are sent out
  const WARY = 8;              // metres; an idle carrier backs off from an enemy this close,
  const BRAVE = 4;             // or this close if he has somebody to reach
  const CROWD = 0.4;           // share of a packed squad's radius added to that for those who serve themselves
  const REJOIN = 3;            // metres from his place at which a man is back in the ranks
  // What an archer with no arrows fights with.
  const KNIFE = Object.freeze({ damage: 8, range: 0.8, cooldown: 1.2 });

  const selfServe = (attack) => attack.ammo > 0 && attack.selfServe === true;

  // How many carriers a squad of `count` gets, on top of that number.
  const carriersFor = (attack, count) =>
    (attack.ammo > 0 && attack.carrierPer > 0 && !selfServe(attack) ? Math.round(count / attack.carrierPer) : 0);

  const clamp = (value, edge, size) => Math.max(edge, Math.min(size - edge, value));

  // Where the box belongs: behind the rear rank, inside the field.
  function home(sim, squad) {
    const away = squad.back - BEHIND;
    return {
      x: clamp(squad.centreX + squad.fx * away, 1, sim.field.w),
      y: clamp(squad.centreY + squad.fy * away, 1, sim.field.h)
    };
  }

  // Where carrier number n waits: in rows just behind the box, as broad as the squad.
  function post(sim, squad, n) {
    const r = squad.unit.radius;
    const gap = r * 3;
    const cols = Math.min(squad.carriers, Math.floor(squad.side * 2 / gap) + 1);
    const f = -(r + 1.5 + Math.floor(n / cols) * gap);
    const l = ((n % cols + 0.5) / cols - 0.5) * 2 * squad.side;
    return {
      x: clamp(squad.box.x + squad.fx * f - squad.fy * l, r, sim.field.w),
      y: clamp(squad.box.y + squad.fy * f + squad.fx * l, r, sim.field.h)
    };
  }

  // The first carrier's number. Everyone before him in the squad has a slot.
  const firstOf = (squad) => squad.first + squad.size - squad.carriers;

  const onDuty = (sim, i) => sim.carrier[i] === 1 && sim.alive[i] === 1 && sim.routing[i] === 0;

  // Out of arrows and free to take some.
  const needy = (sim, i) => sim.arrows[i] === 0 && sim.alive[i] === 1 && sim.routing[i] === 0 &&
    sim.loose[i] === 0 && sim.carrier[i] === 0;

  function haul(sim, squad) {
    const { box } = squad;
    const { x, y } = home(sim, squad);
    const dx = x - box.x;
    const dy = y - box.y;
    const away = Math.sqrt(dx * dx + dy * dy);
    if (away <= SLACK) return;
    const step = Math.min(away - SLACK, squad.unit.speed * cfg.dt);
    box.x += dx / away * step;
    box.y += dy / away * step;
  }

  // Scratch: only ever used within one call.
  let keys = new Float64Array(1024);
  let jobs = new Int32Array(1024);
  let idle = new Int32Array(1024);
  const SHIFT = 131072;

  // Puts the first n of `list` in order from one side of the squad to the other.
  function sortAcross(sim, squad, list, n) {
    for (let k = 0; k < n; k++) {
      const i = list[k];
      const side = sim.y[i] * squad.fx - sim.x[i] * squad.fy;
      keys[k] = Math.round((side + 4096) * 256) * SHIFT + (i - squad.first);
    }
    keys.subarray(0, n).sort();
    for (let k = 0; k < n; k++) list[k] = squad.first + keys[k] % SHIFT;
  }

  function send(sim, carrier, i) {
    sim.state[carrier] = i + 1; // 0 = nobody to go to
    sim.served[i] = 1;
  }

  // Sends idle carriers to men who have run out, never two to the same man.
  function deal(sim, squad) {
    const { state, served, arrows, x, y } = sim;
    const { ammo } = squad.kind.attack;
    const from = firstOf(squad);
    const end = squad.first + squad.size;
    if (keys.length < squad.size) {
      keys = new Float64Array(squad.size);
      jobs = new Int32Array(squad.size);
      idle = new Int32Array(squad.size);
    }
    // Start afresh, so nobody waits for a carrier who has fallen.
    for (let i = squad.first; i < from; i++) if (served[i] === 1) served[i] = 0;
    let m = 0;
    for (let c = from; c < end; c++) {
      if (!onDuty(sim, c)) continue;
      if (state[c] > 0) served[state[c] - 1] = 1;
      else if (arrows[c] >= ammo) idle[m++] = c;
    }
    if (m === 0) return;
    let n = 0;
    for (let i = squad.first; i < from; i++) if (arrows[i] === 0 && served[i] === 0 && needy(sim, i)) jobs[n++] = i;
    if (n === 0) return;

    if (n > m) {
      // Spread them evenly over the men in need, without crossing paths.
      sortAcross(sim, squad, jobs, n);
      sortAcross(sim, squad, idle, m);
      for (let k = 0; k < m; k++) send(sim, idle[k], jobs[Math.floor((k + 0.5) * n / m)]);
      return;
    }
    for (let k = 0; k < n; k++) {
      const i = jobs[k];
      let best = 0;
      let best2 = Infinity;
      for (let j = 0; j < m; j++) {
        const dx = x[idle[j]] - x[i];
        const dy = y[idle[j]] - y[i];
        const d2 = dx * dx + dy * dy;
        if (d2 < best2) { best = j; best2 = d2; }
      }
      send(sim, idle[best], i);
      idle[best] = idle[--m];
    }
  }

  // The closest man nearby who has run out and has nobody coming.
  function findNext(sim, i) {
    let best = -1;
    let bestAway = Infinity;
    sim.teamGrid[sim.team[i]].within(sim, sim.x[i], sim.y[i], NEXT, (j, away) => {
      if (sim.squad[j] !== sim.squad[i] || sim.served[j] === 1 || !needy(sim, j)) return;
      if (away < bestAway || (away === bestAway && j < best)) { best = j; bestAway = away; }
    });
    return best;
  }

  // Carriers with no archer left alive to serve drop their load and join the fight.
  function disband(sim, squad) {
    for (let i = squad.first; i < firstOf(squad); i++) if (sim.alive[i] === 1) return;
    for (let i = firstOf(squad); i < squad.first + squad.size; i++) {
      if (sim.alive[i] === 0) continue;
      sim.carrier[i] = 0;
      sim.arrows[i] = 0;
      sim.state[i] = 0;
    }
    squad.supplied = false;
    SA.squads.assignSlots(sim, squad);
  }

  function update(sim) {
    const dealing = sim.tick % DEAL_TICKS === 0; // all squads at once: turns would favour a side
    for (const squad of sim.squads) {
      if (squad.carriers === 0 || squad.alive === 0) continue;
      squad.supplied = false;
      for (let i = firstOf(squad); i < squad.first + squad.size && !squad.supplied; i++) squad.supplied = onDuty(sim, i);
      if (!squad.supplied) continue;
      if (squad.ranks === 0) disband(sim, squad);
      if (!squad.supplied || squad.mood === SA.morale.BROKEN) continue;
      haul(sim, squad);
      if (dealing) deal(sim, squad);
    }
  }

  // What a carrier does instead of his squad's behaviour.
  function carry(sim, i) {
    const { api, state, arrows, served, x, y } = sim;
    const squad = sim.squads[sim.squad[i]];
    if (squad.mood === SA.morale.BROKEN) { api.stop(i); return; } // about to run
    const { ammo } = squad.kind.attack;

    let man = state[i] - 1;
    if (man >= 0 && !needy(sim, man)) { served[man] = 0; state[i] = 0; man = -1; }

    const t = sim.target[i];
    if (sim.close[i] === 1 && t >= 0 && sim.alive[t] === 1 && sim.routing[t] === 0 &&
        SA.combat.gap(sim, i, t) < (man >= 0 ? BRAVE : WARY)) {
      if (man >= 0) { served[man] = 0; state[i] = 0; }
      api.moveAway(i, PACE);
      return;
    }

    if (man >= 0 && SA.combat.gap(sim, i, man) <= HAND_OVER) {
      arrows[man] = ammo;
      arrows[i] -= ammo;
      served[man] = 0;
      state[i] = 0;
      man = arrows[i] >= ammo ? findNext(sim, i) : -1;
      if (man >= 0) send(sim, i, man);
    }
    if (man >= 0) { api.moveToward(i, x[man], y[man], PACE); return; }

    let to = squad.box;
    if (arrows[i] < ammo * LOAD) {
      const dx = to.x - x[i];
      const dy = to.y - y[i];
      if (dx * dx + dy * dy > BOX_REACH * BOX_REACH) { api.moveToward(i, to.x, to.y, PACE); return; }
      arrows[i] = ammo * LOAD;
    }
    to = post(sim, squad, i - firstOf(squad));
    const dx = to.x - x[i];
    const dy = to.y - y[i];
    const away = Math.sqrt(dx * dx + dy * dy);
    if (away < 0.5) api.stop(i);
    else api.moveToward(i, to.x, to.y, Math.min(PACE, away / squad.unit.speed)); // ease up
  }

  // What a man does instead of his squad's behaviour while he is away for arrows.
  function fetch(sim, i) {
    const { api, fetching } = sim;
    const squad = sim.squads[sim.squad[i]];
    sim.lastMarchTick = sim.tick; // on the move, so not a stalemate
    if (fetching[i] === 1) {
      const { x, y } = squad.box;
      const dx = x - sim.x[i];
      const dy = y - sim.y[i];
      // A big squad takes them from further off, or it would jam round the box.
      const reach = BOX_REACH + CROWD * squad.unit.radius * Math.sqrt(squad.size);
      if (dx * dx + dy * dy > reach * reach) { api.moveToward(i, x, y, PACE); return; }
      sim.arrows[i] = squad.kind.attack.ammo;
      fetching[i] = 2;
    }
    const { dx, dy, away } = SA.squads.toPlace(sim, i);
    if (away <= REJOIN) {
      fetching[i] = 0;
      sim.loose[i] = 0;
      api.keepRank(i);
    } else if (sim.close[i] === 1 && api.distToTarget(i) < WARY) api.moveAway(i, PACE);
    else api.head(i, dx, dy, PACE, away);
  }

  // An archer with no arrows. While carriers can still come he carries on as
  // ordered, using his knife on anyone in contact. Otherwise he goes for the enemy.
  function fightEmpty(sim, i) {
    const { api } = sim;
    if (sim.squads[sim.squad[i]].supplied) {
      sim.kinds[sim.kind[i]].behaviour.think(api, i);
      if (sim.loose[i] === 0 || sim.wantX[i] !== 0 || sim.wantY[i] !== 0) return;
    }
    if (api.distToTarget(i) <= KNIFE.range * 0.8) api.stop(i);
    else api.moveToEnemy(i);
  }

  // Sets up a new squad's box. Its carriers are then placed with post().
  function prepare(sim, squad) {
    squad.box = squad.selfServe ? { x: squad.x, y: squad.y } : squad.carriers > 0 ? home(sim, squad) : null;
  }

  SA.supply = { KNIFE, LOAD, selfServe, carriersFor, prepare, post, update, carry, fetch, fightEmpty };
})();
