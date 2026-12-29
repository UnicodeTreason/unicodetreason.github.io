// Cavalry goes round friendly squads instead of through them, where there is room.
// Only the way they head is changed, never their speed, and there is always an
// answer: if every way round is too long they go straight through.
// Rules: docs/03-simulation.md, "Cavalry and friends".
(function () {
  const cfg = SA.config;
  const EVERY = 15;            // ticks between plans for a squad
  const ROOM = 1.5;            // metres kept from a friendly squad's outermost men
  const THROUGH = 3;           // a metre through friends counts as this many more
  const SWITCH = 0.15;         // how much shorter the way round the other side must be
  const MOST = 10;             // friendly squads considered for one plan, the nearest to its way
  const REACHED = 4;           // metres from a corner at which the squad plans on from there
  const AHEAD = 6;             // seconds of riding a man on his own looks ahead
  const FLEETING = 1.8;        // and one who only wants to get away from an enemy
  const DETOUR = 28;           // metres further a man on his own will go
  const SPACE = 0.8;           // metres of air he leaves between himself and them
  const FIELDS = 8;            // numbers kept for each stretch of ground
  const COURSE = 5;            // and for each squad's course: see update()

  const isCavalry = (unit) => unit.tags.includes('cavalry');

  function prepare(sim) {
    sim.cavalry = sim.kinds.map((kind) => (isCavalry(kind.unit) ? 1 : 0));
    // For each squad: whether it is going round something, the corner it is making
    // for, on which side of the straight way that lies, and the tick of its last plan.
    sim.course = new Float64Array(sim.squads.length * COURSE);
    // The ground each side's squads stand on, worked out afresh every tick:
    // middle, facing, half depth, half breadth, radius all round, squad number.
    sim.ground = [0, 1].map((team) => ({
      count: 0, at: new Float64Array(sim.squads.filter((s) => s.team === team).length * FIELDS)
    }));
    sim.anyCavalry = sim.squads.some((s) => isCavalry(s.unit));
  }

  function survey(sim) {
    for (const ground of sim.ground) ground.count = 0;
    for (const s of sim.squads) {
      if (s.ranks === 0 || s.mood === SA.morale.BROKEN) continue;
      const ground = sim.ground[s.team];
      const o = ground.count++ * FIELDS;
      const { at } = ground;
      const mid = (s.front + s.back) / 2;
      const r = s.unit.radius;
      at[o] = s.centreX + s.fx * mid;
      at[o + 1] = s.centreY + s.fy * mid;
      at[o + 2] = s.fx;
      at[o + 3] = s.fy;
      const f = at[o + 4] = (s.front - s.back) / 2 + r;
      const l = at[o + 5] = s.side + r;
      at[o + 6] = Math.sqrt(f * f + l * l);
      at[o + 7] = s.id;
    }
  }

  // How much of the way from (px, py) to (qx, qy) lies on a box, as [from, to] in
  // shares of it. Returns false if none does. Kept in two variables to save garbage.
  let enter = 0;
  let leave = 0;
  function crosses(b, px, py, qx, qy) {
    const ax = px - b.x;
    const ay = py - b.y;
    const dx = qx - px;
    const dy = qy - py;
    enter = 0;
    leave = 1;
    return slab(ax * b.fx + ay * b.fy, dx * b.fx + dy * b.fy, b.halfF) &&
      slab(ay * b.fx - ax * b.fy, dy * b.fx - dx * b.fy, b.halfL);
  }
  function slab(a, d, half) {
    if (Math.abs(d) < 1e-9) return Math.abs(a) < half;
    const t0 = (-half - a) / d;
    const t1 = (half - a) / d;
    enter = Math.max(enter, Math.min(t0, t1));
    leave = Math.min(leave, Math.max(t0, t1));
    return enter < leave;
  }

  // The ground of a friendly squad, grown so that a body reaching `growF` and `growL`
  // along its facing and across it has room. One who stands closer than that already
  // is let past; null if he is right among them.
  function grown(at, o, growF, growL, px, py) {
    const b = { x: at[o], y: at[o + 1], fx: at[o + 2], fy: at[o + 3], halfF: at[o + 4] + growF, halfL: at[o + 5] + growL };
    const dx = px - b.x;
    const dy = py - b.y;
    const f = Math.abs(dx * b.fx + dy * b.fy);
    const l = Math.abs(dy * b.fx - dx * b.fy);
    if (f >= b.halfF || l >= b.halfL) return b;
    const outF = f > at[o + 4];
    const outL = l > at[o + 5];
    if (!outF && !outL) return null;
    if (outF && (!outL || b.halfF - f < b.halfL - l)) b.halfF = f - 1e-6;
    else b.halfL = l - 1e-6;
    return b;
  }

  const corner = (b, n) => {
    const f = (n < 2 ? 1 : -1) * (b.halfF + 0.1);
    const l = (n % 2 ? 1 : -1) * (b.halfL + 0.1);
    return { x: b.x + b.fx * f - b.fy * l, y: b.y + b.fy * f + b.fx * l };
  };

  function length(px, py, qx, qy) {
    return Math.sqrt((qx - px) * (qx - px) + (qy - py) * (qy - py));
  }

  // The best way for a squad from its centre to (gx, gy): straight, or by way of
  // corners of the ground in between. Notes the first corner in sim.course.
  function plan(sim, squad, gx, gy) {
    const { course } = sim;
    const c = squad.id * COURSE;
    const px = squad.centreX;
    const py = squad.centreY;
    const direct = length(px, py, gx, gy);
    const before = course[c] === 1 ? course[c + 3] : 0;
    course[c] = 0;
    course[c + 4] = sim.tick;
    if (direct < 1) return;
    const dx = (gx - px) / direct;
    const dy = (gy - py) / direct;
    const r = squad.unit.radius;
    // One on the march comes round to face the way it goes, so its breadth counts all round.
    const depth = (squad.front - squad.back) / 2 + r;
    const wide = squad.side + r;
    const { at, count } = sim.ground[squad.team];

    const near = [];
    for (let k = 0; k < count; k++) {
      const o = k * FIELDS;
      const other = sim.squads[at[o + 7]];
      if (other === squad) continue;
      // Those going the same way as fast are never caught up with.
      if (other.vx * dx + other.vy * dy > squad.unit.speed * 0.7) continue;
      const ox = at[o] - px;
      const oy = at[o + 1] - py;
      const along = Math.max(0, Math.min(direct, ox * dx + oy * dy));
      const off = length(ox, oy, dx * along, dy * along) - at[o + 6];
      if (off < direct + wide) near.push({ o, off: Math.max(0, off), id: other.id });
    }
    if (near.length === 0) return;
    near.sort((a, b) => a.off - b.off || a.id - b.id);
    const boxes = [];
    for (let k = 0; k < near.length && k < MOST; k++) {
      const { o } = near[k];
      const along = Math.abs(squad.fx * at[o + 2] + squad.fy * at[o + 3]);
      const across = Math.abs(squad.fx * at[o + 3] - squad.fy * at[o + 2]);
      const growF = squad.ordered ? along * depth + across * wide : wide;
      const growL = squad.ordered ? across * depth + along * wide : wide;
      const box = grown(at, o, growF + ROOM, growL + ROOM, px, py);
      if (box) boxes.push(box);
    }

    const cost = (ax, ay, bx, by) => {
      const len = length(ax, ay, bx, by);
      let sum = len;
      for (const b of boxes) if (crosses(b, ax, ay, bx, by)) sum += (leave - enter) * len * THROUGH;
      return sum;
    };
    const straight = cost(px, py, gx, gy);
    if (straight < direct + 1) return;

    // The shortest way by any corners that leave room to stay on the field.
    const { w, h } = sim.field;
    const edge = Math.min(wide, depth) + 0.5;
    const spots = [{ x: gx, y: gy }];
    for (const b of boxes) {
      for (let n = 0; n < 4; n++) {
        const spot = corner(b, n);
        if (spot.x >= edge && spot.y >= edge && spot.x <= w - edge && spot.y <= h - edge) spots.push(spot);
      }
    }
    const best = new Float64Array(spots.length);
    const first = new Int32Array(spots.length); // the first corner on the way there
    const done = new Uint8Array(spots.length);
    const sideOf = (s) => (dx * (s.y - py) - dy * (s.x - px) < 0 ? -1 : 1);
    for (let n = 0; n < spots.length; n++) {
      best[n] = n === 0 ? straight : cost(px, py, spots[n].x, spots[n].y);
      // Once on its way round one side a squad does not lightly change its mind.
      if (n > 0 && before !== 0 && sideOf(spots[n]) !== before) best[n] += direct * SWITCH + 5;
      if (n === 0 && before !== 0) best[n] += direct * SWITCH;
      first[n] = n;
    }
    for (;;) {
      let from = -1;
      for (let n = 0; n < spots.length; n++) if (!done[n] && (from < 0 || best[n] < best[from])) from = n;
      if (from === 0) break; // the goal: nothing left could be shorter
      done[from] = 1;
      for (let n = 0; n < spots.length; n++) {
        if (done[n]) continue;
        const len = length(spots[from].x, spots[from].y, spots[n].x, spots[n].y);
        if (best[from] + len >= best[n]) continue;
        const total = best[from] + cost(spots[from].x, spots[from].y, spots[n].x, spots[n].y);
        if (total < best[n]) { best[n] = total; first[n] = first[from]; }
      }
    }
    if (first[0] === 0) return;
    const via = spots[first[0]];
    course[c] = 1;
    course[c + 1] = via.x;
    course[c + 2] = via.y;
    course[c + 3] = sideOf(via);
  }

  // Which way a squad bound for (gx, gy) should head now: a unit vector, or null
  // for straight on.
  function course(sim, squad, gx, gy) {
    if (sim.cavalry[squad.kind.id] === 0) return null;
    const { course: all } = sim;
    const c = squad.id * COURSE;
    // One that has not been on the move lately starts afresh.
    const stale = sim.tick - all[c + 4] > EVERY;
    if (stale) all[c] = 0;
    const close = () => all[c] === 1 && length(squad.centreX, squad.centreY, all[c + 1], all[c + 2]) < REACHED;
    // All squads plan on the same ticks: turns would favour a side.
    if (stale || sim.tick % EVERY === 0 || close()) plan(sim, squad, gx, gy);
    if (all[c] === 0) return null;
    const dx = all[c + 1] - squad.centreX;
    const dy = all[c + 2] - squad.centreY;
    const len = Math.sqrt(dx * dx + dy * dy);
    return len > 0.5 ? { x: dx / len, y: dy / len } : null;
  }

  // Bends the heading a squad's men have agreed on. How far off their enemies are
  // is taken from a few of them.
  function bendHeading(sim, squad) {
    if (sim.cavalry[squad.kind.id] === 0 || (squad.headX === 0 && squad.headY === 0)) return;
    let sum = 0;
    let n = 0;
    const step = Math.max(1, Math.floor(squad.size / 12));
    for (let i = squad.first; i < squad.first + squad.size; i += step) {
      if (sim.alive[i] === 0 || sim.loose[i] === 1) continue;
      const t = sim.target[i];
      if (t >= 0 && sim.alive[t] === 1) sum += length(sim.x[i], sim.y[i], sim.x[t], sim.y[t]);
      else {
        sim.coarse.locate(sim, i);
        if (sim.goalDist === Infinity) continue;
        sum += sim.goalDist;
      }
      n++;
    }
    if (n === 0) return;
    const away = sum / n;
    const way = course(sim, squad, squad.centreX + squad.headX * away, squad.centreY + squad.headY * away);
    if (way) { squad.headX = way.x; squad.headY = way.y; }
  }

  // Bends the way (dx, dy) of a rider on his own, who is bound for a spot `away`
  // metres off. Returns the new direction, in a vector used again by the next call.
  const bent = { x: 0, y: 0 };
  function bend(sim, i, dx, dy, away) {
    const px = sim.x[i];
    const py = sim.y[i];
    bent.x = dx;
    bent.y = dy;
    const { at, count } = sim.ground[sim.team[i]];
    const look = Math.min(away, sim.kinds[sim.kind[i]].unit.speed * (away < Infinity ? AHEAD : FLEETING));
    const room = sim.radius[i] + SPACE;
    const mine = sim.squad[i];
    let hit = null;
    let soonest = Infinity;
    for (let o = 0; o < count * FIELDS; o += FIELDS) {
      const ox = at[o] - px;
      const oy = at[o + 1] - py;
      const reach = at[o + 6] + room * 1.5;
      if (ox * ox + oy * oy > (reach + look) * (reach + look) || at[o + 7] === mine) continue;
      const along = ox * dx + oy * dy;
      if (along < -reach || Math.abs(ox * dy - oy * dx) > reach) continue;
      const b = grown(at, o, room, room, px, py);
      if (b === null) return bent; // among them already: straight on is the quickest way out
      if (!crosses(b, px, py, px + dx * look, py + dy * look) || enter >= soonest) continue;
      // Whoever he is after stands among them, or right behind them.
      if (away < Infinity && crosses(b, px, py, px + dx * (away - 2), py + dy * (away - 2)) && leave >= 1) return bent;
      soonest = enter;
      hit = b;
    }
    if (hit === null) return bent;

    // Past the corners on one side or the other, whichever is the shorter.
    const far = Math.min(away, 60);
    const gx = px + dx * far;
    const gy = py + dy * far;
    let shortest = far + DETOUR;
    for (let side = -1; side <= 1; side += 2) {
      let best = null;
      let bx = 0;
      let by = 0;
      let wide = 0;
      for (let n = 0; n < 4; n++) {
        const c = corner(hit, n);
        const cx = c.x - px;
        const cy = c.y - py;
        const len = Math.sqrt(cx * cx + cy * cy) || 1;
        const turn = (dx * cy - dy * cx) / len * side;
        if (turn <= 0) continue;
        // The corner furthest round, by the angle from the way he is going.
        const angle = 1 - (dx * cx + dy * cy) / len;
        if (best === null || angle > wide) { best = c; wide = angle; bx = cx / len; by = cy / len; }
      }
      if (best === null) continue;
      const { x, y } = best;
      if (x < room || y < room || x > sim.field.w - room || y > sim.field.h - room) continue;
      const total = length(px, py, x, y) + length(x, y, gx, gy);
      if (total >= shortest || filled(at, count, mine, x, y, room)) continue;
      shortest = total;
      bent.x = bx;
      bent.y = by;
    }
    return bent;
  }

  // Whether another friendly squad stands on this spot, so that there is no gap there.
  function filled(at, count, mine, x, y, room) {
    for (let o = 0; o < count * FIELDS; o += FIELDS) {
      if (at[o + 7] === mine) continue;
      const dx = x - at[o];
      const dy = y - at[o + 1];
      if (Math.abs(dx * at[o + 2] + dy * at[o + 3]) < at[o + 4] + room &&
          Math.abs(dy * at[o + 2] - dx * at[o + 3]) < at[o + 5] + room) return true;
    }
    return false;
  }

  function update(sim) {
    if (sim.anyCavalry) survey(sim);
  }

  SA.avoid = { prepare, update, course, bendHeading, bend };
})();
