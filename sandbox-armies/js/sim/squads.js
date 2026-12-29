// Squads: one per block. Each soldier owns a slot, a place relative to the
// squad's centre. Marching, standing and ordered soldiers steer toward their
// slot; soldiers busy with an enemy ("loose") fight as their behaviour says.
// Rules: docs/03-simulation.md, "Formations".
(function () {
  const cfg = SA.config;
  const PULL = 1.5;            // m/s of correction per metre out of place
  const MARCH_PULL = 0.6;      // most of the top speed spent correcting on the march
  const FILLED = 0.5;          // metres from his mark at which a man has filled a gap
  const STUCK = 0.5;           // metres off mark; standing still there means somebody is in the way
  const TIDY = 0.25;           // metres off mark, root mean square, that slow nobody
  const SLOWEST = 0.25;        // share of top speed kept while men catch up
  const AGREE = 0.3;           // how alike headings must be to march as one
  const TURN = 0.7;            // cosine; an advancing squad wheels when further off
  const POINT_TURN = 0.98;     // the same for a wedge, whose point must lead
  const WHEEL_SHARE = 0.85;    // most of the outermost man's speed spent wheeling
  const PATIENCE = 12;         // seconds; an about-face that takes longer is done by re-forming
  const FASTEST_WHEEL = 1.2;   // radians per second
  const NUDGE = 5;             // metres; a move this short never turns the squad
  const CONTACT = 0.5;         // metres beyond melee reach that count as fighting
  const RANGED_CONTACT = 2;    // metres at which archers count as fighting
  const STEP_OUT = 5;          // metres soldiers holding a position go to meet an enemy
  const CREEP = 0.5;           // m/s; slow enough that archers can still shoot
  const CLOSE_UP_TICKS = 60;   // how often gaps left by the fallen are closed
  const REDRESS_TICKS = 20 * cfg.tickRate; // longest time spent changing formation
  const ARRIVED = 1.5;         // metres
  const CARRIES = 12;          // m/s; how fast an order spreads outward from the captain,
  const UNLED = 0.5;           // and the share of that without him
  const REGAIN = 0.5;          // share of top speed; how fast the centre settles afterwards

  function create(id, block, kind, first) {
    const formation = block.formation || 'line';
    const carriers = SA.supply.carriersFor(kind.attack, block.count);
    const size = block.count + carriers;
    const { fx, fy } = SA.setup.facing(block);
    return {
      id, first, formation,
      team: block.team, kind, unit: kind.unit, size,
      carriers,                                // how many of them started as carriers; they come last
      selfServe: SA.supply.selfServe(kind.attack), // whether they fetch their own arrows
      away: 0,                                 // how many are doing so now
      supplied: carriers > 0 || SA.supply.selfServe(kind.attack), // whether empty archers can still get more
      box: null,                               // { x, y } of the arrows, if it has any
      pitch: SA.setup.pitch({ ...block, formation: 'line' }), // before the formation's own spacing
      width: block.width,
      x: block.x, y: block.y,                  // the spot held or ordered to
      fx, fy,                                  // facing now
      toX: fx, toY: fy,                        // facing it is wheeling round to
      turn: 0,                                 // radians per second while wheeling
      vx: 0, vy: 0,                            // the formation's own velocity
      reach: 0, side: 0, pointed: false,       // shape; see measure()
      ordered: false, arrived: false,
      redressUntil: 0,                         // changing formation until this tick
      front: 0, back: 0,                       // slots' reach ahead and behind, metres
      slotted: block.count,                    // living soldiers when slots were last given out
      ragged: false,                           // gaps have been filled since, so it is no longer neat
      captain: -1,                             // the soldier who leads it, dead or alive
      fallen: false, grief: 0,                 // whether he was killed, and the morale that still costs
      spreadUntil: 0,                          // an order is on its way through the ranks until this tick
      leading: false,                          // its centre goes ahead of those who heard late
      marching: false,                         // whether anyone marched when last asked
      ranks: block.count,                      // soldiers with a slot: neither running nor carriers
      alive: size, free: size, marchers: 0,    // everyone living, and those not busy with an enemy
      centreX: block.x, centreY: block.y,      // where the formation is right now
      headX: 0, headY: 0,                      // agreed marching direction, or 0, 0
      morale: 100, mood: 0,                    // 0 to 100, and an index into SA.morale.moods
      routing: 0,                              // how many are running
      shattered: false, breaks: 0, moodTick: 0, // broken for good, times broken, last change
      base: size, menThen: size,               // men it formed up with, and at the last check
      shock: 0,                                // frightening blows since the last check, in men
      pace: 1                                  // share of top speed to march at
    };
  }

  // Everything about a squad that affects the future, for the state hash.
  const numbers = (s) => Float64Array.of(s.x, s.y, s.fx, s.fy, s.toX, s.toY, s.turn, s.vx, s.vy, s.reach, s.width,
    s.ordered ? 1 : 0, s.arrived ? 1 : 0, s.redressUntil, s.front, s.back, s.slotted, s.marchers,
    s.centreX, s.centreY, s.headX, s.headY, s.pace, s.ranks, s.box ? s.box.x : 0, s.box ? s.box.y : 0,
    s.morale, s.mood, s.routing, s.shattered ? 1 : 0, s.breaks, s.moodTick, s.base, s.menThen, s.shock,
    s.fallen ? 1 : 0, s.grief, s.spreadUntil, s.leading ? 1 : 0, s.marching ? 1 : 0, s.ragged ? 1 : 0);

  // Living soldiers who are not running away, carriers included.
  const men = (squad) => squad.alive - squad.routing;

  // Makes a new squad's captain of the man nearest its middle, where most can hear him.
  // On a tie, the one further forward: he comes first.
  function appoint(sim, squad) {
    let best2 = Infinity;
    for (let i = squad.first; i < squad.first + squad.size - squad.carriers; i++) {
      const d2 = sim.slotF[i] * sim.slotF[i] + sim.slotL[i] * sim.slotL[i];
      if (d2 < best2 - 1e-9) { squad.captain = i; best2 = d2; }
      sim.ranked[i] = 1;
    }
    sim.captain[squad.captain] = 1;
  }

  // Notes the reach and shape of the slots given out.
  function measure(sim, squad) {
    const { alive, routing, carrier, slotF, slotL } = sim;
    let front = -Infinity;
    let back = Infinity;
    let reach2 = 0;
    for (let i = squad.first, end = i + squad.size; i < end; i++) {
      if (alive[i] === 0 || routing[i] === 1 || carrier[i] === 1) continue;
      const f = slotF[i];
      if (f > front) front = f;
      if (f < back) back = f;
      reach2 = Math.max(reach2, f * f + slotL[i] * slotL[i]);
    }
    // Compare how broad the front and rear halves are.
    let ahead = 0;
    let behind = 0;
    for (let i = squad.first, end = i + squad.size; i < end; i++) {
      if (alive[i] === 0 || routing[i] === 1 || carrier[i] === 1) continue;
      const side = Math.abs(slotL[i]);
      if (slotF[i] > 0) ahead = Math.max(ahead, side);
      else if (slotF[i] < 0) behind = Math.max(behind, side);
    }
    squad.front = front;
    squad.back = back;
    squad.reach = Math.sqrt(reach2);
    squad.side = Math.max(ahead, behind);
    squad.pointed = ahead < behind * 0.9;             // narrower in front
  }

  // Scratch space for sorting: only ever used within one call.
  let keys = new Float64Array(1024);
  const SHIFT = 131072;                               // leaves room for a soldier's number
  const packed = (metres, n) => Math.round((metres + 4096) * 256) * SHIFT + n;

  // Gives every soldier in the ranks a slot. Those already in front get the front
  // rank and each rank fills from one side to the other, so few paths cross.
  function assignSlots(sim, squad) {
    if (keys.length < squad.size) keys = new Float64Array(squad.size);
    const { fx, fy, first } = squad;
    let count = 0;
    for (let i = first; i < first + squad.size; i++) {
      sim.ranked[i] = sim.alive[i] === 1 && sim.routing[i] === 0 && sim.carrier[i] === 0 ? 1 : 0;
      sim.stepping[i] = 0;
      if (sim.ranked[i] === 1) keys[count++] = packed(-(sim.x[i] * fx + sim.y[i] * fy), i - first);
    }
    squad.ranks = count;
    squad.ragged = squad.leading = false;
    if (count === 0) return;
    keys.subarray(0, count).sort();

    const layout = SA.layout(squad.formation, count, squad.width);
    const step = squad.pitch * SA.formations.get(squad.formation).spacing;
    for (let from = 0; from < count;) {
      let to = from + 1;
      while (to < count && layout.forward[to] === layout.forward[from]) to++;
      for (let n = from; n < to; n++) {
        const i = first + keys[n] % SHIFT;
        keys[n] = packed(sim.y[i] * fx - sim.x[i] * fy, i - first);
      }
      const rank = keys.subarray(from, to).sort();
      for (let n = 0; n < rank.length; n++) {
        const i = first + rank[n] % SHIFT;
        sim.slotF[i] = layout.forward[from + n] * step;
        sim.slotL[i] = layout.lateral[from + n] * step;
      }
      from = to;
    }
    squad.slotted = count;
    measure(sim, squad);
  }

  // Where the slots are and who has each, for fillGaps(). Only used within one call.
  let slotAt = new Int32Array(1024);  // whose slot it was, sorted by file and then front to rear
  let owner = new Int32Array(1024);   // who has it now, or -1
  let fileOf = new Int32Array(1024);
  let fromFront = new Int32Array(1024); // all of them again, the front rank first

  // Fills the slots of the fallen from behind: the next man in the file steps up,
  // then the one behind him, so that the gap moves to the rear. Only a gap with
  // nobody behind it is filled from the rear rank. The captain stays where he is.
  function fillGaps(sim, squad) {
    const { alive, routing, ranked, slotF, slotL } = sim;
    const { first, size, captain } = squad;
    if (keys.length < size) keys = new Float64Array(size);
    if (slotAt.length < size) [slotAt, owner, fileOf, fromFront] = [0, 1, 2, 3].map(() => new Int32Array(size));
    const step = squad.pitch * SA.formations.get(squad.formation).spacing;
    // Files are half a step apart, as a short rank may stand in between those ahead.
    const file = (i) => Math.round((slotL[i] + squad.reach) / step * 2);
    const rank = (i) => Math.round((squad.front - slotF[i]) / step);
    let total = 0;
    let files = 0;
    for (let i = first; i < first + size; i++) {
      if (ranked[i] === 0) continue;
      const f = file(i);
      files = Math.max(files, f + 1);
      keys[total++] = (f * SHIFT + rank(i)) * SHIFT + (i - first);
    }
    keys.subarray(0, total).sort();
    const starts = new Int32Array(files + 1);
    for (let n = 0; n < total; n++) {
      const i = first + keys[n] % SHIFT;
      slotAt[n] = i;
      owner[n] = alive[i] === 1 && routing[i] === 0 ? i : -1;
      fileOf[n] = file(i);
      starts[fileOf[n] + 1]++;
    }
    for (let f = 0; f < files; f++) starts[f + 1] += starts[f];

    // The first slot in file f behind rank r whose man can move up, or -1.
    const behind = (f, r) => {
      if (f < 0 || f >= files) return -1;
      for (let n = starts[f]; n < starts[f + 1]; n++) {
        if (owner[n] >= 0 && owner[n] !== captain && rank(slotAt[n]) > r) return n;
      }
      return -1;
    };
    // The gaps nearest the front are filled first, and of those the middle ones.
    for (let n = 0; n < total; n++) {
      const i = slotAt[n];
      keys[n] = (rank(i) * SHIFT + Math.round(Math.abs(slotL[i]) / step * 2)) * SHIFT + n;
    }
    keys.subarray(0, total).sort();
    for (let k = 0; k < total; k++) fromFront[k] = keys[k] % SHIFT;
    for (let k = 0; k < total; k++) {
      const start = fromFront[k];
      for (let gap = start; owner[gap] < 0;) {
        const r = rank(slotAt[gap]);
        let from = -1;
        for (const side of [0, -1, 1]) { // straight behind if there is anybody
          const n = behind(fileOf[gap] + side, r);
          if (n >= 0 && (from < 0 || rank(slotAt[n]) < rank(slotAt[from]))) from = n;
        }
        if (from < 0) break;
        owner[gap] = owner[from];
        owner[from] = -1;
        gap = from;
      }
    }
    let last = total - 1;
    for (let g = 0; g < total; g++) {
      const gap = fromFront[g];
      if (owner[gap] >= 0) continue;
      while (last >= 0 && (owner[fromFront[last]] < 0 || owner[fromFront[last]] === captain)) last--;
      if (last < 0) break;
      const rear = rank(slotAt[fromFront[last]]);
      if (rear <= rank(slotAt[gap])) break; // what gaps are left are in the rear rank
      let best = -1;
      let bestAway = Infinity;
      for (let k = last; k >= 0 && rank(slotAt[fromFront[k]]) === rear; k--) {
        const n = fromFront[k];
        const away = Math.abs(slotL[slotAt[n]] - slotL[slotAt[gap]]);
        if (owner[n] >= 0 && owner[n] !== captain && away < bestAway) { best = n; bestAway = away; }
      }
      owner[gap] = owner[best];
      owner[best] = -1;
    }

    // Everyone's slot is read before any is written over.
    const taken = new Float64Array(total * 2);
    let front = -Infinity;
    let back = Infinity;
    let ranks = 0;
    for (let n = 0; n < total; n++) {
      taken[n * 2] = slotF[slotAt[n]];
      taken[n * 2 + 1] = slotL[slotAt[n]];
      if (owner[n] < 0) continue;
      ranks++;
      front = Math.max(front, taken[n * 2]);
      back = Math.min(back, taken[n * 2]);
    }
    squad.ranks = squad.slotted = ranks;
    if (ranks === 0) return;
    // The last rank left has nobody behind it, so it closes up sideways.
    if (front - back < step / 2 && ranks < total) { assignSlots(sim, squad); return; }
    // With fewer ranks the middle is further forward. The men stay where they are.
    const shift = (front + back) / 2;
    for (let n = 0; n < total; n++) ranked[slotAt[n]] = 0;
    for (let n = 0; n < total; n++) {
      const i = owner[n];
      if (i < 0) continue;
      ranked[i] = 1;
      if (slotAt[n] !== i) sim.stepping[i] = 1;
      slotF[i] = taken[n * 2] - shift;
      slotL[i] = taken[n * 2 + 1];
    }
    squad.centreX += squad.fx * shift;
    squad.centreY += squad.fy * shift;
    squad.ragged = true;
    measure(sim, squad);
  }

  // Sets the direction to wheel round to. A block that looks the same from behind
  // turns about on the spot first, so it never has to wheel more than a quarter turn.
  function turnTo(sim, squad, x, y) {
    squad.toX = x;
    squad.toY = y;
    const dot = squad.fx * x + squad.fy * y;
    if (squad.pointed) {
      // A small wedge swings its point round. A huge one would take all day.
      if (dot > -0.5 || 3 * squad.reach < PATIENCE * WHEEL_SHARE * squad.unit.speed) return;
      squad.fx = x;
      squad.fy = y;
    } else {
      if (dot > -0.1) return;
      squad.fx = -squad.fx;
      squad.fy = -squad.fy;
    }
    assignSlots(sim, squad);
  }
  // Where a squad would end up if given this order. Used for the ghost as well
  // as the order itself, so what is shown is what happens.
  function plan(sim, squad, change = {}) {
    const formation = change.formation === undefined ? squad.formation : change.formation;
    if (!SA.formations.has(formation)) throw new Error(`Order: there is no formation called "${formation}"`);
    const width = change.width === undefined ? squad.width : change.width;
    if (!Number.isInteger(width) || width < 1) throw new Error('Order: width must be a whole number, at least 1');
    let fx = change.fx === undefined ? squad.toX : change.fx;
    let fy = change.fy === undefined ? squad.toY : change.fy;
    const len = Math.sqrt(fx * fx + fy * fy);
    if (!(len > 0) || !Number.isFinite(len)) throw new Error('Order: facing must be a direction');
    fx /= len;
    fy /= len;
    let x = change.x === undefined ? squad.x : change.x;
    let y = change.y === undefined ? squad.y : change.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Order: position must be numbers');

    const layout = SA.layout(formation, Math.max(1, squad.ranks), width);
    const step = squad.pitch * SA.formations.get(formation).spacing;
    // Sent on a real journey with no word on facing, a squad faces the way it goes.
    // A short nudge, for its size, just shifts it.
    if (change.fx === undefined && change.fy === undefined && (change.x !== undefined || change.y !== undefined)) {
      const dx = x - squad.centreX;
      const dy = y - squad.centreY;
      const away = Math.sqrt(dx * dx + dy * dy);
      if (away > Math.max(NUDGE, layout.front * 2 * step, Math.min(30, layout.side * step))) {
        fx = dx / away;
        fy = dy / away;
      }
    }
    // Slide the whole formation inside the field where it can fit.
    const halfF = layout.front * step;
    const halfL = layout.side * step;
    const halfX = Math.abs(fx) * halfF + Math.abs(fy) * halfL + squad.unit.radius;
    const halfY = Math.abs(fy) * halfF + Math.abs(fx) * halfL + squad.unit.radius;
    const fit = (value, half, size) => (half * 2 > size ? size / 2 : Math.max(half, Math.min(size - half, value)));
    x = fit(x, halfX, sim.field.w);
    y = fit(y, halfY, sim.field.h);
    return { formation, width, fx, fy, x, y, layout, step };
  }

  // Calls visit(x, y) for each place in a plan.
  function eachPlace({ x, y, fx, fy, layout, step }, visit) {
    for (let n = 0; n < layout.count; n++) {
      const f = layout.forward[n] * step;
      const l = layout.lateral[n] * step;
      visit(x + fx * f - fy * l, y + fy * f + fx * l);
    }
  }

  // change: any of { formation, width, fx, fy, x, y, release }. Giving x and y
  // sends the squad there to hold; release: true hands it back to its behaviour.
  function order(sim, id, change) {
    const squad = sim.squads[id];
    if (!squad) throw new Error(`Order: there is no squad ${id}`);
    const next = plan(sim, squad, change);
    if (!canObey(squad)) return;
    const reform = squad.formation !== next.formation || squad.width !== next.width || squad.slotted !== squad.ranks || squad.ragged;
    squad.formation = next.formation;
    squad.width = next.width;
    squad.x = next.x;
    squad.y = next.y;
    if (change.x !== undefined || change.y !== undefined) {
      squad.ordered = true;
      squad.arrived = false;
    }
    if (change.release) squad.ordered = false;
    squad.redressUntil = sim.tick + REDRESS_TICKS;
    // Otherwise everyone keeps his place and the squad wheels as one.
    if (reform) assignSlots(sim, squad);
    turnTo(sim, squad, next.fx, next.fy);
    const spreading = squad.spreadUntil;
    squad.spreadUntil = 0; // so that everyone counts toward where the squad is now
    locate(sim, squad);
    callOut(sim, squad, spreading);
  }

  // Sends the order just given outward from the captain like a ripple. If he is
  // dead or running, the man nearest the middle passes it on, more slowly. Someone
  // still waiting for an earlier order (`spreading` until that tick) sets off when
  // that would have come, if it is sooner, so that nobody waits for ever.
  function callOut(sim, squad, spreading) {
    const { x, y, vx, vy, alive, routing, carrier, loose, heard, tick, wantX, wantY } = sim;
    const end = squad.first + squad.size;
    const led = alive[squad.captain] === 1 && routing[squad.captain] === 0;
    let from = squad.captain;
    let best2 = Infinity;
    let free = 0;
    let sumX = 0;
    let sumY = 0;
    for (let i = squad.first; i < end; i++) {
      if (alive[i] === 0 || routing[i] === 1 || carrier[i] === 1) continue;
      if (!led) {
        const dx = x[i] - squad.centreX;
        const dy = y[i] - squad.centreY;
        const d2 = dx * dx + dy * dy;
        if (d2 < best2) { from = i; best2 = d2; }
      }
      if (loose[i] === 1 || heard[i] > tick) continue;
      free++;
      sumX += vx[i];
      sumY += vy[i];
    }
    const perMetre = cfg.tickRate / (led ? CARRIES : CARRIES * UNLED);
    for (let i = squad.first; i < end; i++) {
      if (alive[i] === 0 || routing[i] === 1 || carrier[i] === 1) continue;
      const dx = x[i] - x[from];
      const dy = y[i] - y[from];
      // Until it reaches him he carries on: at the pace of the squad as it was, or,
      // if he has not even heard the order before this one, as he already does.
      if (loose[i] === 0 && heard[i] <= tick) {
        wantX[i] = sumX / free;
        wantY[i] = sumY / free;
      }
      const at = tick + Math.floor(Math.sqrt(dx * dx + dy * dy) * perMetre);
      heard[i] = tick < spreading && heard[i] > tick ? Math.min(heard[i], at) : at;
      squad.spreadUntil = Math.max(squad.spreadUntil, heard[i]);
    }
    if (squad.spreadUntil > tick) squad.leading = true;
  }

  // Whether soldier i has yet to hear his squad's latest order.
  const unaware = (sim, squad, i) => sim.tick < squad.spreadUntil && sim.tick < sim.heard[i];

  // Broken squads don't listen, and rallying ones are still finding their feet.
  const canObey = (squad) => squad.ranks > 0 && squad.mood < SA.morale.BROKEN;

  const isMelee = (kind) => kind.attack.type !== 'projectile';

  // Whether an enemy is close enough that this soldier is actually fighting.
  function fighting(sim, i) {
    const t = sim.target[i];
    if (t < 0 || sim.alive[t] === 0) return false;
    const kind = sim.kinds[sim.kind[i]];
    return SA.combat.gap(sim, i, t) <= (isMelee(kind) ? kind.attack.range + CONTACT : RANGED_CONTACT);
  }

  // The formation's centre is wherever it best fits the soldiers keeping it.
  // Being shoved moves a soldier off his mark, but hardly moves the mark. Someone
  // on his way to fill a gap has no say until he is there: counting him would push
  // the centre the other way, and the whole squad would drift from where men fall.
  function locate(sim, squad) {
    const { fx, fy } = squad;
    const { x, y, slotF, slotL, alive: living, routing, carrier, loose, fetching, stepping } = sim;
    let sumX = 0; // of the settled, and of all who are free
    let sumY = 0;
    let settled = 0;
    let freeX = 0;
    let freeY = 0;
    let allX = 0;
    let allY = 0;
    let free = 0;
    let alive = 0;
    let running = 0;
    let carriers = 0;
    let away = 0;
    const spreading = sim.tick < squad.spreadUntil;
    let deaf = 0; // yet to hear the latest order
    let spread = 0; // sum of squared distances from the last known centre
    const oldX = squad.centreX;
    const oldY = squad.centreY;
    for (let i = squad.first, end = i + squad.size; i < end; i++) {
      if (living[i] === 0) continue;
      if (routing[i] === 1) { running++; continue; }
      if (carrier[i] === 1) { carriers++; continue; }
      const cx = x[i] - (fx * slotF[i] - fy * slotL[i]);
      const cy = y[i] - (fy * slotF[i] + fx * slotL[i]);
      alive++;
      allX += cx;
      allY += cy;
      if (loose[i] === 1) {
        if (fetching[i] > 0) away++;
        continue;
      }
      free++;
      if (spreading && sim.tick < sim.heard[i]) deaf++;
      freeX += cx;
      freeY += cy;
      const off2 = (cx - oldX) * (cx - oldX) + (cy - oldY) * (cy - oldY);
      spread += off2;
      if (stepping[i] === 1) {
        if (off2 > FILLED * FILLED) continue;
        stepping[i] = 0;
      }
      settled++;
      sumX += cx;
      sumY += cy;
    }
    squad.alive = alive + running + carriers;
    squad.routing = running;
    squad.ranks = alive;
    squad.away = away;
    squad.free = free + carriers + away; // none of these is busy with an enemy
    // While an order spreads, those it has not reached would drag the centre back.
    // update() moves it instead, faster as more of them set off. Then the squad
    // goes slowly until the last have caught up and the centre fits again.
    if (squad.leading && free > 0) {
      const off = Math.sqrt(spread / free);
      squad.pace = Math.max(SLOWEST, deaf > 0 ? 1 - deaf / free : off < TIDY ? 1 : 0.9 - 0.3 * (off - TIDY));
      if (sim.tick < squad.spreadUntil || settled === 0) return;
      const mx = sumX / settled - oldX;
      const my = sumY / settled - oldY;
      const len = Math.sqrt(mx * mx + my * my);
      const most = squad.unit.speed * REGAIN * cfg.dt;
      if (len <= most) squad.leading = false;
      const share = len > most ? most / len : 1;
      squad.centreX += mx * share;
      squad.centreY += my * share;
    } else if (free > 0) {
      // If all of them are stepping up, it goes on as it was going.
      squad.centreX = settled > 0 ? sumX / settled : oldX + squad.vx * cfg.dt;
      squad.centreY = settled > 0 ? sumY / settled : oldY + squad.vy * cfg.dt;
      // Root mean square distance off mark. The worse it is, the slower the
      // squad goes: at top speed nobody could ever catch up.
      const mx = squad.centreX - oldX;
      const my = squad.centreY - oldY;
      const off = Math.sqrt(Math.max(0, spread / free + mx * mx + my * my -
        2 * (mx * (freeX / free - oldX) + my * (freeY / free - oldY))));
      squad.pace = off < TIDY ? 1 : Math.max(SLOWEST, 0.9 - 0.3 * (off - TIDY));
    } else if (alive > 0) {
      squad.centreX = allX / alive;
      squad.centreY = allY / alive;
    }
  }

  function markLoose(sim, squad) {
    const kind = squad.kind;
    const melee = isMelee(kind);
    let near = melee ? kind.attack.range + CONTACT : RANGED_CONTACT;
    // A wedge is only worth having if it arrives as one: keep it until the last moment.
    if (melee && !squad.ordered && squad.pointed) near = Math.max(near, 3, kind.unit.speed * 0.35);
    else if (melee && !squad.ordered) near = Math.max(near, 8, kind.unit.speed * 1.5);
    else if (melee && squad.arrived) near = Math.max(near, STEP_OUT);
    // With no more arrows coming, those who have run out go off to fight with knives.
    const knives = kind.attack.ammo > 0 && !squad.supplied && !squad.ordered && squad.mood !== SA.morale.RALLYING;
    const { alive, routing, carrier, arrows, target, loose, close, fetching } = sim;
    const fetch = squad.selfServe && squad.mood < SA.morale.BROKEN;
    for (let i = squad.first, end = i + squad.size; i < end; i++) {
      if (alive[i] === 0 || routing[i] === 1 || carrier[i] === 1) continue; // men running away stay loose
      if (knives && arrows[i] === 0) { loose[i] = 1; continue; }
      if (fetch && arrows[i] === 0) fetching[i] = 1;
      if (fetching[i] > 0) { loose[i] = 1; continue; }
      const t = target[i];
      // Most men have no enemy close by, so they skip looking up a far one.
      loose[i] = close[i] === 1 && t >= 0 && alive[t] === 1 && SA.combat.gap(sim, i, t) <= near ? 1 : 0;
    }
  }

  // The average of the ways its free soldiers want to go. If they disagree,
  // with enemies on several sides, each goes his own way.
  function agreeHeading(sim, squad) {
    const { x, y, alive, carrier, loose, target } = sim;
    let free = 0;
    let sumX = 0;
    let sumY = 0;
    for (let i = squad.first, end = i + squad.size; i < end; i++) {
      if (alive[i] === 0 || loose[i] === 1 || carrier[i] === 1) continue;
      free++;
      const t = target[i];
      let dx;
      let dy;
      if (t >= 0 && alive[t] === 1) {
        dx = x[t] - x[i];
        dy = y[t] - y[i];
      } else {
        sim.coarse.locate(sim, i);
        dx = sim.goalX - x[i];
        dy = sim.goalY - y[i];
      }
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len > 0) { sumX += dx / len; sumY += dy / len; }
    }
    const len = Math.sqrt(sumX * sumX + sumY * sumY);
    const agreed = free > 0 && len / free >= AGREE;
    squad.headX = agreed ? sumX / len : 0;
    squad.headY = agreed ? sumY / len : 0;
  }

  // Turns the squad a little further round, no faster than its outermost man can
  // walk. Exact maths only, so the turn is a short step sideways, then rescaled.
  function wheel(squad) {
    const { fx, fy, toX, toY } = squad;
    const { speed, accel } = squad.unit;
    const reach = Math.max(squad.reach, 0.1);
    const before = Math.abs(squad.turn);
    squad.turn = 0;
    const cross = fx * toY - fy * toX;
    const dot = fx * toX + fy * toY;
    if (dot > 0.99999) { squad.fx = toX; squad.fy = toY; return; }
    // He must also be able to pick up that speed, and to hold the curve.
    const most = Math.min(before + accel * 0.5 * cfg.dt / reach, Math.sqrt(accel * 0.5 / reach),
      FASTEST_WHEEL * squad.pace, WHEEL_SHARE * speed / reach * squad.pace);
    const wanted = dot > 0 ? Math.min(most, Math.abs(cross) * 3 + 0.02) : most;
    const step = Math.min(wanted * cfg.dt, dot > 0 ? Math.abs(cross) : 1);
    const side = cross < 0 ? -step : step;
    const nx = fx - fy * side;
    const ny = fy + fx * side;
    const len = Math.sqrt(nx * nx + ny * ny);
    squad.fx = nx / len;
    squad.fy = ny / len;
    squad.turn = side / cfg.dt;
  }

  // Brings the squad's velocity toward the one given, gently enough for its men.
  function steer(squad, vx, vy) {
    const most = squad.unit.accel * 0.5 * cfg.dt;
    const dx = vx - squad.vx;
    const dy = vy - squad.vy;
    const len = Math.sqrt(dx * dx + dy * dy);
    const s = len > most ? most / len : 1;
    squad.vx += dx * s;
    squad.vy += dy * s;
  }

  function update(sim) {
    for (const squad of sim.squads) {
      if (squad.alive === 0) continue;
      markLoose(sim, squad);
      if (squad.leading && (squad.ordered || squad.marching)) {
        squad.centreX += squad.vx * cfg.dt;
        squad.centreY += squad.vy * cfg.dt;
      }
      locate(sim, squad);
      if (squad.ranks === 0 || squad.mood === SA.morale.BROKEN) continue;
      const rallying = squad.mood === SA.morale.RALLYING;

      if (!squad.ordered && !rallying && sim.tick % cfg.thinkEvery === 0) {
        agreeHeading(sim, squad);
        SA.avoid.bendHeading(sim, squad);
        const { fx, fy, headX, headY } = squad;
        const marching = squad.marchers > 0 && (headX !== 0 || headY !== 0);
        squad.marching = marching;
        squad.marchers = 0;
        const turning = squad.toX !== fx || squad.toY !== fy;
        if (!marching) {
          if (sim.tick >= squad.redressUntil) { squad.toX = fx; squad.toY = fy; }
        } else if (squad.free >= men(squad) * 0.9 &&
            (turning || headX * fx + headY * fy < (squad.pointed ? POINT_TURN : TURN))) {
          turnTo(sim, squad, headX, headY);
        }
      }

      // Staggered, so big armies don't all re-form on the same tick.
      if ((sim.tick + squad.id * 7) % CLOSE_UP_TICKS === CLOSE_UP_TICKS - 1 && squad.ranks !== squad.slotted) {
        const front = squad.front;
        fillGaps(sim, squad);
        // The front rank stays put.
        squad.x += squad.fx * (front - squad.front);
        squad.y += squad.fy * (front - squad.front);
        locate(sim, squad);
      }

      wheel(squad);
      // Whatever speed the outermost man has left over from wheeling.
      const top = squad.unit.speed * squad.pace * (1 - Math.min(1, Math.abs(squad.turn) * squad.reach / squad.unit.speed));
      if (!squad.ordered) steer(squad, squad.headX * top, squad.headY * top);
      else if (squad.arrived) squad.vx = squad.vy = 0;
      else {
        const dx = squad.x - squad.centreX;
        const dy = squad.y - squad.centreY;
        const away = Math.sqrt(dx * dx + dy * dy);
        // Ease up in time to stop.
        const speed = Math.min(top, away * PULL, Math.sqrt(squad.unit.accel * away));
        const s = away > 0 ? speed / away : 0;
        const round = SA.avoid.course(sim, squad, squad.x, squad.y);
        if (round) steer(squad, round.x * top, round.y * top);
        else steer(squad, dx * s, dy * s);
        const free = squad.free - squad.away - (men(squad) - squad.ranks); // carriers don't count
        if (free > 0 && squad.turn === 0 && away <= ARRIVED && sim.tick >= squad.spreadUntil) squad.arrived = true;
        else sim.lastMarchTick = sim.tick; // on the move, so not a stalemate
      }
    }
  }
  // Asks for a velocity, held to a top speed.
  function want(sim, i, vx, vy, top) {
    const v2 = vx * vx + vy * vy;
    const s = v2 > top * top ? top / Math.sqrt(v2) : 1;
    sim.wantX[i] = vx * s;
    sim.wantY[i] = vy * s;
  }

  // How far soldier i is from his place when the squad is centred on (x, y).
  const offX = (sim, squad, i, x) => x + squad.fx * sim.slotF[i] - squad.fy * sim.slotL[i] - sim.x[i];
  const offY = (sim, squad, i, y) => y + squad.fy * sim.slotF[i] + squad.fx * sim.slotL[i] - sim.y[i];

  // Whether soldier i, heading along the unit vector (nx, ny), is stuck behind
  // a squadmate who is fighting or waiting his turn. Without this the rear ranks
  // crush into the front one and there is no formation left. The mate must be
  // nearer the enemy, so two soldiers can never wait for each other.
  function queue(sim, i, nx, ny) {
    const { start, items, cols } = sim.fineGrid;
    const { x, y, waiting, loose, squad } = sim;
    const mine = squad[i];
    const reach = sim.radius[i] * 2.5;
    const t = sim.loose[i] === 1 ? sim.target[i] : -1;
    const own = t < 0 ? 0 : (x[t] - x[i]) * (x[t] - x[i]) + (y[t] - y[i]) * (y[t] - y[i]);
    const c0 = sim.fineGrid.col(x[i] - reach);
    const c1 = sim.fineGrid.col(x[i] + reach);
    const r1 = sim.fineGrid.row(y[i] + reach);
    for (let row = sim.fineGrid.row(y[i] - reach); row <= r1; row++) {
      for (let k = start[row * cols + c0], end = start[row * cols + c1 + 1]; k < end; k++) {
        const j = items[k];
        // Nobody fights without being loose, so most men can be ruled out at once.
        if ((waiting[j] === 0 && loose[j] === 0) || j === i || squad[j] !== mine) continue;
        const dx = x[j] - x[i];
        const dy = y[j] - y[i];
        const ahead = dx * nx + dy * ny;
        if (ahead <= 0) continue;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > reach || ahead <= d * 0.7) continue;
        if (t >= 0 && (x[t] - x[j]) * (x[t] - x[j]) + (y[t] - y[j]) * (y[t] - y[j]) >= own) continue;
        if (sim.waiting[j] === 1 || fighting(sim, j)) {
          sim.waiting[i] = 1;
          want(sim, i, 0, 0, 0);
          return true;
        }
      }
    }
    return false;
  }

  // Close on a target alone, but take turns with squadmates in melee.
  function closeIn(sim, i, pace) {
    const t = sim.target[i];
    const dx = sim.x[t] - sim.x[i];
    const dy = sim.y[t] - sim.y[i];
    const len = Math.sqrt(dx * dx + dy * dy);
    const kind = sim.kinds[sim.kind[i]];
    const byHand = isMelee(kind) || (kind.attack.ammo > 0 && sim.arrows[i] === 0);
    if (len > 0 && byHand && queue(sim, i, dx / len, dy / len)) return;
    sim.api.head(i, dx, dy, pace, len);
  }

  // Moves with the formation: its own velocity, the swing of his place as it
  // wheels, and a pull toward that place of at most `most` m/s.
  function follow(sim, squad, i, share, most) {
    const { fx, fy, turn } = squad;
    let cx = offX(sim, squad, i, squad.centreX) * PULL;
    let cy = offY(sim, squad, i, squad.centreY) * PULL;
    const c2 = cx * cx + cy * cy;
    if (c2 > most * most) {
      const s = most / Math.sqrt(c2);
      cx *= s;
      cy *= s;
    }
    const placeX = fx * sim.slotF[i] - fy * sim.slotL[i];
    const placeY = fy * sim.slotF[i] + fx * sim.slotL[i];
    want(sim, i, squad.vx * share - turn * placeY + cx, squad.vy * share + turn * placeX + cy, squad.unit.speed * share);
  }

  // March with the squad. False if this soldier should make his own way.
  function march(sim, i, pace) {
    const squad = sim.squads[sim.squad[i]];
    if (sim.loose[i] === 1 || (squad.headX === 0 && squad.headY === 0)) return false;
    squad.marchers++;
    if (squad.free < squad.alive && isMelee(squad.kind) && queue(sim, i, squad.headX, squad.headY)) return true;
    follow(sim, squad, i, pace, squad.unit.speed * pace * MARCH_PULL);
    return true;
  }

  // Two men each in the other's way, as when one steps up past the captain, would
  // push for ever. Whoever is stuck off his mark goes round, everyone by his own right.
  function toMark(sim, squad, i, dx, dy, top) {
    const stuck = dx * dx + dy * dy > STUCK * STUCK && sim.vx[i] * sim.vx[i] + sim.vy[i] * sim.vy[i] < 0.01 &&
      squad.free >= men(squad); // nobody dances about behind a fight
    if (stuck) want(sim, i, (dx - dy) * PULL, (dy + dx) * PULL, top);
    else want(sim, i, dx * PULL, dy * PULL, top);
  }

  // Stand in rank. Quick while changing formation, otherwise a slow shuffle.
  function keepRank(sim, i) {
    const squad = sim.squads[sim.squad[i]];
    const dx = offX(sim, squad, i, squad.centreX);
    const dy = offY(sim, squad, i, squad.centreY);
    if (sim.loose[i] === 1 || dx * dx + dy * dy < 0.09) { want(sim, i, 0, 0, 0); return; }
    const quick = sim.tick < squad.redressUntil || squad.kind.attack.whileMoving;
    toMark(sim, squad, i, dx, dy, quick ? squad.unit.speed : Math.min(CREEP, squad.unit.speed));
  }

  function goToMark(sim, squad, i) {
    toMark(sim, squad, i, offX(sim, squad, i, squad.x), offY(sim, squad, i, squad.y), squad.unit.speed);
  }

  // Metres from soldier i to his place, and the way there: for those who have been away.
  function toPlace(sim, i) {
    const squad = sim.squads[sim.squad[i]];
    const held = (squad.ordered && squad.arrived) || squad.mood === SA.morale.RALLYING;
    const dx = offX(sim, squad, i, held ? squad.x : squad.centreX);
    const dy = offY(sim, squad, i, held ? squad.y : squad.centreY);
    return { dx, dy, away: Math.sqrt(dx * dx + dy * dy) };
  }

  function holdMark(sim, i) {
    if (fighting(sim, i)) want(sim, i, 0, 0, 0);
    else goToMark(sim, sim.squads[sim.squad[i]], i);
  }

  // Moves a soldier whose squad has been sent somewhere. False if his behaviour
  // should decide instead: no such order, or he is busy fighting.
  function obey(sim, i) {
    const squad = sim.squads[sim.squad[i]];
    if (sim.loose[i] === 1) return false;
    if (squad.mood === SA.morale.BROKEN) { want(sim, i, 0, 0, 0); return true; } // about to run
    if (squad.mood === SA.morale.RALLYING) { goToMark(sim, squad, i); return true; }
    if (unaware(sim, squad, i)) return true; // he carries on as he was: see callOut()
    if (!squad.ordered) return false;
    if (squad.arrived) goToMark(sim, squad, i);
    else follow(sim, squad, i, 1, squad.unit.speed);
    return true;
  }
  // The squad of the living soldier nearest a point, or -1 if none is within reach.
  function at(sim, x, y, reach) {
    let best = -1;
    let best2 = reach * reach;
    for (let i = 0; i < sim.count; i++) {
      if (sim.alive[i] === 0) continue;
      const dx = sim.x[i] - x;
      const dy = sim.y[i] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= best2) { best = sim.squad[i]; best2 = d2; }
    }
    return best;
  }

  SA.squads = {
    create, appoint, measure, numbers, men, assignSlots, canObey, plan, eachPlace, order, update,
    march, closeIn, keepRank, holdMark, toPlace, obey, fighting, at
  };
})();
