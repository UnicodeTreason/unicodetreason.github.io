// Morale: squads waver, break, run and sometimes rally. A broken squad has no
// formation: its soldiers turn and run one by one, each his own way.
// Rules: docs/03-simulation.md, "Morale".
(function () {
  const cfg = SA.config;
  const MOODS = ['steady', 'wavering', 'broken', 'rallying'];
  const STEADY = 0;
  const WAVERING = 1;
  const BROKEN = 2;
  const RALLYING = 3;

  const EVERY = 15;            // ticks between checks
  const SECONDS = EVERY * cfg.dt;
  const CELL = 16;             // metres; "nearby" is a man's own cell and the 8 around it

  // Morale is 100 points, less those worn away for good by the share of the squad
  // lost, less strain. Strain comes and goes, but never exceeds a share of what
  // losses have worn away: trouble nearby cannot break a squad that is still whole.
  const BEARS = [0.34, 0.7];   // share of its men that wears a squad down to 0: this, plus this x steadiness
  const STRAIN = 0.4;          // most strain, as a share of the points worn away
  const SCAR = 30;             // points gone for good with every rout
  // Losing its captain costs a squad this much at once, on top of all other strain.
  const GRIEF = 25;
  const KEPT = 10;             // of which this much never comes back
  const CONSOLED = 0.5;        // points per second until then

  // What adds strain, in points,
  const HASTE = 25;            // losing the whole squad; quick losses pile up before they fade
  const FEAR = 60;             // the same in frightening wounds: see frighten()
  const ODDS = 3;              // per second, for each enemy per friend beyond FAIR
  const FAIR = 1.5;
  const PANIC = 9;             // per second, if everyone nearby were running
  // and what takes it away, per second.
  const CHEER = 8;             // if every enemy nearby were running
  const REST = 4;              // with no enemy near
  const CATCH_BREATH = 0.5;    // always

  const WAVERS_AT = 50;
  const BREAKS_AT = [5, 20];   // each squad has its own limit, new each time
  const STAGGER = 2.5;         // seconds until the last man has turned to run
  const RUN_FIRST = 7;         // seconds of running before anyone thinks of rallying
  const GIVE_UP = 40;          // seconds after which a squad still not clear is lost,
  const LAST_HOPE = 15;        // or this, once nobody on its side fights on
  const TOO_FEW = 0.1;         // share of a squad below which it never rallies
  const MOST_BREAKS = 3;
  const RE_FORM = 15;          // longest time spent gathering
  const HOPELESS = 60;         // seconds of running, then straight to the nearest edge

  // Purposes for SA.random.
  const LIMIT = 100;
  const DELAY = 101;
  const SIDE = 102;
  const WOBBLE = 103;
  const PACE = 104;
  const RALLY = 105;
  const STAY = 106;

  const steadiness = (squad) => squad.unit.morale / 100;
  // Points worn away once only `men` are left of those it formed up with.
  const worn = (squad, men) => 100 * (1 - men / squad.base) / (BEARS[0] + BEARS[1] * steadiness(squad));
  const calm = (squad, men) => 100 - SCAR * squad.breaks - squad.grief - worn(squad, men); // morale without strain

  function prepare(sim) {
    const cols = Math.ceil(sim.field.w / CELL);
    const rows = Math.ceil(sim.field.h / CELL);
    const map = () => [new Int32Array(cols * rows), new Int32Array(cols * rows)];
    // Per team and cell: men fighting and men running there, then the same
    // added up over the cells around.
    sim.crowd = { cols, rows, fighters: map(), runners: map(), nearFighters: map(), nearRunners: map(), fighting: [0, 0] };
  }

  const cellOf = (sim, i) => Math.min(sim.crowd.rows - 1, Math.floor(sim.y[i] / CELL)) * sim.crowd.cols +
    Math.min(sim.crowd.cols - 1, Math.floor(sim.x[i] / CELL));

  function survey(sim) {
    const { cols, rows, fighters, runners, nearFighters, nearRunners } = sim.crowd;
    for (let t = 0; t < 2; t++) {
      fighters[t].fill(0);
      runners[t].fill(0);
    }
    for (let i = 0; i < sim.count; i++) {
      if (sim.alive[i] === 1) (sim.routing[i] === 1 ? runners : fighters)[sim.team[i]][cellOf(sim, i)]++;
    }
    const spread = (from, to) => {
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          let sum = 0;
          for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r++) {
            for (let c = Math.max(0, col - 1); c <= Math.min(cols - 1, col + 1); c++) sum += from[r * cols + c];
          }
          to[row * cols + col] = sum;
        }
      }
    };
    for (let t = 0; t < 2; t++) {
      sim.crowd.fighting[t] = sim.teamAlive[t] - sim.teamRouting[t];
      spread(fighters[t], nearFighters[t]);
      spread(runners[t], nearRunners[t]);
    }
  }

  // Called for every blow. One from the side or behind, a charge or a blast
  // frightens the whole squad beyond the harm it does.
  function frighten(sim, i, dealt, dirX, dirY, knockback) {
    const squad = sim.squads[sim.squad[i]];
    const along = dirX * squad.fx + dirY * squad.fy; // -1 = from the front, 1 = from behind
    const flank = along > -0.3 && (dirX !== 0 || dirY !== 0) ? 1 + along : 0;
    const scare = flank + (knockback > 0 ? 1 : 0);
    if (scare > 0) squad.shock += scare * Math.min(1, dealt / squad.unit.hp);
  }

  function log(sim, squad, kind) {
    sim.events.push({ tick: sim.tick, squad: squad.id, kind });
  }

  function setMood(sim, squad, mood) {
    squad.mood = mood;
    squad.moodTick = sim.tick;
  }

  function shatter(sim, squad) {
    squad.shattered = true;
    log(sim, squad, 'shattered');
  }

  function breakUp(sim, squad) {
    squad.breaks++;
    squad.ordered = squad.arrived = false;
    squad.headX = squad.headY = squad.vx = squad.vy = 0;
    squad.morale = 0;
    squad.spreadUntil = 0; // nobody listens any more
    squad.leading = false;
    setMood(sim, squad, BROKEN);
    log(sim, squad, 'broke');
    if (squad.breaks >= MOST_BREAKS || squad.alive < squad.size * TOO_FEW) shatter(sim, squad);
  }

  function startRunning(sim, squad, i) {
    sim.routing[i] = 1;
    sim.teamRouting[squad.team]++;
    squad.routing++;
    sim.loose[i] = 1;
    sim.waiting[i] = 0;
    sim.fetching[i] = 0;
    sim.target[i] = -1;
  }

  function leaveField(sim, squad, i) {
    sim.routing[i] = 0;
    sim.alive[i] = 0;
    sim.fled[i] = 1;
    sim.teamRouting[squad.team]--;
    sim.teamAlive[squad.team]--;
    sim.teamFled[squad.team]++;
    squad.routing--;
    squad.alive--;
  }

  // Everyone whose moment has come turns to run, and those at an edge are gone.
  function rout(sim, squad) {
    const breaking = squad.mood === BROKEN && sim.tick <= squad.moodTick + STAGGER * cfg.tickRate;
    const { w, h } = sim.field;
    for (let i = squad.first; i < squad.first + squad.size; i++) {
      if (sim.alive[i] === 0) continue;
      if (sim.routing[i] === 0) {
        if (breaking && sim.tick - squad.moodTick >=
            Math.floor(SA.random(sim.seed, squad.moodTick, i, DELAY) * STAGGER * cfg.tickRate)) startRunning(sim, squad, i);
        continue;
      }
      const edge = sim.radius[i] + 0.3;
      const x = sim.x[i];
      const y = sim.y[i];
      if (x < edge || y < edge || x > w - edge || y > h - edge) leaveField(sim, squad, i);
    }
  }

  // What a running soldier does instead of thinking: away from the enemy, more
  // or less homeward, on a line and at a pace of his own.
  function run(sim, i) {
    const squad = sim.squads[sim.squad[i]];
    const since = squad.moodTick;
    const px = sim.x[i];
    const py = sim.y[i];
    let dx = 0;
    let dy = 0;
    if (sim.tick - since > HOPELESS * cfg.tickRate) {
      const { w, h } = sim.field;
      const nearest = Math.min(px, py, w - px, h - py);
      if (nearest === px) dx = -1;
      else if (nearest === w - px) dx = 1;
      else dy = nearest === py ? -1 : 1;
    } else {
      dx = squad.team === 0 ? -0.9 : 0.9;
      sim.coarse.locate(sim, i);
      const dist = sim.goalDist;
      if (dist > 0 && dist < Infinity) {
        const fear = Math.min(1, 40 / dist) / dist;
        dx += (px - sim.goalX) * fear;
        dy += (py - sim.goalY) * fear;
      }
    }
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len > 0.01) { dx /= len; dy /= len; }
    // Seldom exactly 0, so even a man caught between two fears gets away sideways.
    const side = (SA.random(sim.seed, since, i, SIDE) * 2 - 1) * 0.6 +
      (SA.random(sim.seed, sim.tick >> 5, i, WOBBLE) * 2 - 1) * 0.4;
    sim.api.head(i, dx - dy * side, dy + dx * side, 0.85 + 0.25 * SA.random(sim.seed, since, i, PACE));
  }

  // Those willing stop, and gather where they are. The rest keep running.
  function rally(sim, squad) {
    const brokeAt = squad.moodTick;
    const willing = 0.5 + 0.45 * steadiness(squad);
    const stays = (i) => sim.alive[i] === 1 && SA.random(sim.seed, brokeAt, i, STAY) < willing;
    let count = 0;
    let sumX = 0;
    let sumY = 0;
    let any = -1;
    for (let i = squad.first; i < squad.first + squad.size; i++) {
      if (!stays(i)) continue;
      count++;
      sumX += sim.x[i];
      sumY += sim.y[i];
      any = i;
    }
    if (count < Math.max(1, squad.size * TOO_FEW)) { shatter(sim, squad); return; }
    for (let i = squad.first; i < squad.first + squad.size; i++) {
      if (sim.routing[i] === 0 || !stays(i)) continue;
      sim.routing[i] = 0;
      sim.loose[i] = 0;
      sim.teamRouting[squad.team]--;
      squad.routing--;
      sim.stateTick[i] = sim.tick;
      sim.state[i] = 0;
    }
    setMood(sim, squad, RALLYING);
    squad.base = squad.menThen = count;
    squad.grief = Math.min(squad.grief, KEPT);
    squad.morale = calm(squad, count);
    squad.shock = 0;
    squad.centreX = sumX / count;
    squad.centreY = sumY / count;
    // Face the enemy, or forward if there is none.
    sim.coarse.locate(sim, any);
    const dx = sim.goalX - squad.centreX;
    const dy = sim.goalY - squad.centreY;
    const len = sim.goalDist < Infinity ? Math.sqrt(dx * dx + dy * dy) : 0;
    squad.fx = squad.toX = len > 0 ? dx / len : squad.team === 0 ? 1 : -1;
    squad.fy = squad.toY = len > 0 ? dy / len : 0;
    SA.squads.assignSlots(sim, squad);
    const place = SA.squads.plan(sim, squad, { x: squad.centreX, y: squad.centreY, fx: squad.fx, fy: squad.fy });
    squad.x = place.x;
    squad.y = place.y;
    log(sim, squad, 'rallied');
  }

  function check(sim, squad) {
    const { nearFighters, nearRunners, fighting } = sim.crowd;
    const us = squad.team;
    const them = 1 - us;
    const now = SA.squads.men(squad);
    const broken = squad.mood === BROKEN;
    let friends = 0;
    let foes = 0;
    let running = 0;
    let fleeing = 0;
    let clear = 0;
    for (let i = squad.first; i < squad.first + squad.size; i++) {
      if (sim.alive[i] === 0 || (!broken && sim.routing[i] === 1)) continue;
      const c = cellOf(sim, i);
      friends += nearFighters[us][c];
      foes += nearFighters[them][c];
      running += nearRunners[us][c];
      fleeing += nearRunners[them][c];
      if (nearFighters[them][c] === 0) clear++;
    }
    const seconds = (sim.tick - squad.moodTick) * cfg.dt;

    if (broken) {
      if (seconds < RUN_FIRST) return;
      const safe = clear > squad.alive * 0.6;
      if (!safe && seconds < (fighting[us] === 0 ? LAST_HOPE : GIVE_UP)) return;
      // One roll settles it, unless the whole enemy army is running too.
      const chance = (0.3 + 0.6 * steadiness(squad)) * Math.min(1, squad.alive / squad.size * 2) / squad.breaks;
      if (fighting[them] === 0 || (safe && SA.random(sim.seed, squad.moodTick, squad.id, RALLY) < chance)) rally(sim, squad);
      else shatter(sim, squad);
      return;
    }

    let strain = calm(squad, squad.menThen) - squad.morale; // as the last check left it
    const lost = squad.menThen - now;
    squad.menThen = now;
    const engaged = lost > 0 || squad.free < now;
    strain += (HASTE * lost + FEAR * squad.shock) / squad.base;
    squad.shock = 0;
    if (engaged && foes > friends * FAIR) strain += ODDS * (Math.min(4, foes / friends) - FAIR) * SECONDS;
    if (running > 0) strain += PANIC * running / (running + friends) * SECONDS;
    if (fleeing > 0) strain -= CHEER * fleeing / (fleeing + foes) * SECONDS;
    strain -= (foes === 0 ? REST : CATCH_BREATH) * SECONDS;
    strain = Math.max(0, Math.min(STRAIN * worn(squad, now), strain));
    if (squad.grief > KEPT) squad.grief = Math.max(KEPT, squad.grief - CONSOLED * SECONDS);
    squad.morale = Math.max(0, calm(squad, now) - strain);

    const limit = BREAKS_AT[0] + (BREAKS_AT[1] - BREAKS_AT[0]) * SA.random(sim.seed, squad.breaks, squad.id, LIMIT);
    if (squad.morale <= limit) { breakUp(sim, squad); return; }
    if (squad.mood === RALLYING) {
      if (squad.pace === 1 || seconds > RE_FORM) setMood(sim, squad, squad.morale < WAVERS_AT ? WAVERING : STEADY);
    } else if (squad.mood === STEADY && squad.morale < WAVERS_AT) setMood(sim, squad, WAVERING);
    else if (squad.mood === WAVERING && squad.morale > WAVERS_AT + 8) setMood(sim, squad, STEADY);
  }

  // Notices captains who have been killed. Those who fled are not mourned.
  function mourn(sim) {
    for (const squad of sim.squads) {
      if (squad.fallen || sim.alive[squad.captain] === 1 || sim.fled[squad.captain] === 1) continue;
      squad.fallen = true;
      if (squad.alive === 0) continue; // nobody left to tell
      log(sim, squad, 'fell');
      if (!sim.useMorale) continue;
      squad.grief = GRIEF;
      squad.morale = Math.max(0, squad.morale - GRIEF);
    }
  }

  function update(sim) {
    mourn(sim);
    if (!sim.useMorale) return;
    // Every squad on the same tick: taking turns would favour one side.
    const checking = sim.tick % EVERY === 0 && sim.tick > 0;
    if (checking) survey(sim);
    for (const squad of sim.squads) {
      if (squad.alive === 0) continue;
      if (squad.mood === BROKEN || squad.routing > 0) rout(sim, squad);
      if (checking && squad.alive > 0 && !squad.shattered) check(sim, squad);
      // Broken squads that may yet return keep the battle going.
      if (squad.mood === RALLYING || (squad.mood === BROKEN && !squad.shattered)) sim.lastMarchTick = sim.tick;
    }
  }

  // Whether a side has anyone fighting, or a squad that might come back.
  function canFight(sim, team) {
    if (sim.teamAlive[team] > sim.teamRouting[team]) return true;
    if (sim.teamAlive[team] === 0) return false;
    for (const squad of sim.squads) {
      if (squad.team === team && squad.alive > 0 && squad.mood === BROKEN && !squad.shattered) return true;
    }
    return false;
  }

  SA.morale = { moods: MOODS, BROKEN, RALLYING, prepare, update, run, frighten, canFight };
})();
