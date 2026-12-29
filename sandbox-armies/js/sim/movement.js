// Steering, collisions and movement. Collisions are worked out from
// start-of-tick positions and applied together, so unit order gives no edge.
(function () {
  const cfg = SA.config;
  const MAX_PUSH = 0.4;      // metres per tick
  const PUSH_SHARE = 0.5;    // fraction of an overlap fixed per tick
  const IMPACT = 0.5;        // closing speed lost when enemies collide

  // Enemies who run into each other lose some of the speed they met at.
  function impact(vx, vy, kickX, kickY, a, b, nx, ny, ia, ib) {
    const closing = (vx[a] - vx[b]) * nx + (vy[a] - vy[b]) * ny;
    if (closing <= 0) return;
    const impulse = closing * IMPACT / (ia + ib);
    kickX[a] -= nx * impulse * ia;
    kickY[a] -= ny * impulse * ia;
    kickX[b] += nx * impulse * ib;
    kickY[b] += ny * impulse * ib;
  }

  // One pair in the wide pass. collide() does the same for everyone else.
  function collidePair(sim, a, b) {
    const { x, y, radius } = sim;
    let dx = x[b] - x[a];
    let dy = y[b] - y[a];
    const reach = radius[a] + radius[b];
    const d2 = dx * dx + dy * dy;
    if (d2 >= reach * reach) return;

    let d = Math.sqrt(d2);
    if (d < 1e-6) { // exactly stacked: separate along x by unit number
      dx = a < b ? 1 : -1;
      dy = 0;
      d = 1;
    }
    const nx = dx / d;
    const ny = dy / d;
    const overlap = d2 < 1e-12 ? reach : reach - d; // d is now 1 if they were stacked
    const ia = sim.invMass[a];
    const ib = sim.invMass[b];
    const push = overlap * PUSH_SHARE / (ia + ib);
    sim.pushX[a] -= nx * push * ia;
    sim.pushY[a] -= ny * push * ia;
    sim.pushX[b] += nx * push * ib;
    sim.pushY[b] += ny * push * ib;

    if (sim.team[a] !== sim.team[b]) {
      impact(sim.vx, sim.vy, sim.kickX, sim.kickY, a, b, nx, ny, ia, ib);
    }
  }

  // What collide() reads and adds up, in grid order, so that neighbours on the
  // field are neighbours in memory. Scratch: nothing is kept between ticks.
  let scratch = [];
  let pairs = new Int32Array(4096); // places in grid order, two for each pair that touches

  // Notes everyone from place m up to `end` who touches the one at place k.
  // Kept this small because it runs a million times a tick at 80,000 units.
  function touching(sx, sy, sr, out, k, m, end, n) {
    const ax = sx[k];
    const ay = sy[k];
    const ra = sr[k];
    for (; m < end; m++) {
      const dx = sx[m] - ax;
      const dy = sy[m] - ay;
      const reach = ra + sr[m];
      if (dx * dx + dy * dy < reach * reach) {
        out[n] = k;
        out[n + 1] = m;
        n += 2;
      }
    }
    return n;
  }

  // Finds the pairs that touch, always in the same order. Returns how many entries of `pairs` are used.
  function findPairs(sim, sx, sy, sr, total) {
    const { start, items, cellOf, cols, rows, cell } = sim.fineGrid;
    const { close } = sim;
    const widest = Math.min(sim.maxRadius, cell / 2);
    let n = 0;
    // Items are sorted by cell, so stepping through them skips empty cells.
    for (let s = 0, e = 0; s < total; s = e) {
      const c = cellOf[items[s]];
      const col = c % cols;
      const row = (c - col) / cols;
      e = start[c + 1];
      // Friends with no enemy about seldom touch, and it matters less when they
      // do: every other tick is enough, half the rows at a time.
      if ((row + sim.tick) % 2 === 1) {
        let calm = true;
        for (let k = s; k < e; k++) if (close[items[k]] === 1) { calm = false; break; }
        if (calm) continue;
      }
      const left = col * cell;
      const right = left + cell;
      const bottom = (row + 1) * cell;
      const inCols = col + 1 < cols;
      // Half the neighbours, so each pair of cells is met once: this cell and the
      // one to the right, which follows directly, then the row below.
      const rightEnd = inCols ? start[c + 2] : e;
      const below = row + 1 < rows;
      const belowS = below ? start[c + cols - (col > 0 ? 1 : 0)] : 0;
      const belowE = below ? start[c + cols + (inCols ? 2 : 1)] : 0;
      const room = n + (e - s) * (rightEnd - s + belowE - belowS) * 2;
      if (room > pairs.length) {
        const bigger = new Int32Array(room * 2);
        bigger.set(pairs);
        pairs = bigger;
      }
      for (let k = s; k < e; k++) {
        // Cells he is too far from to touch anyone in are left out.
        const most = sr[k] + widest;
        const goRight = right - sx[k] < most;
        n = touching(sx, sy, sr, pairs, k, k + 1, goRight ? rightEnd : e, n);
        if (below && bottom - sy[k] < most) {
          n = touching(sx, sy, sr, pairs, k, sx[k] - left < most ? belowS : start[c + cols],
            goRight ? belowE : start[c + cols + 1], n);
        }
      }
    }
    return n;
  }

  function collide(sim) {
    const grid = sim.fineGrid;
    const { start, items, cols, rows } = grid;
    const { x, y, radius, invMass, team, vx, vy, kickX, kickY } = sim;
    const smallMax = grid.cell / 2;
    const total = start[cols * rows];
    if (!scratch.length || scratch[0].length < total) {
      scratch = Array.from({ length: 5 }, () => new Float64Array(sim.count));
    }
    const [sx, sy, sr, px, py] = scratch;
    for (let k = 0; k < total; k++) {
      const i = items[k];
      sx[k] = x[i];
      sy[k] = y[i];
      // Large units are handled below. NaN makes every test here fail for them.
      sr[k] = radius[i] <= smallMax ? radius[i] : NaN;
      px[k] = py[k] = 0;
    }

    const found = findPairs(sim, sx, sy, sr, total);
    const list = pairs;
    for (let p = 0; p < found; p += 2) {
      const k = list[p];
      const m = list[p + 1];
      const a = items[k];
      const b = items[m];
      let dx = sx[m] - sx[k];
      let dy = sy[m] - sy[k];
      const reach = sr[k] + sr[m];
      let d = Math.sqrt(dx * dx + dy * dy);
      let overlap = reach - d;
      if (d < 1e-6) { // exactly stacked: separate along x by unit number
        dx = a < b ? 1 : -1;
        dy = 0;
        d = 1;
        overlap = reach;
      }
      const nx = dx / d;
      const ny = dy / d;
      const ia = invMass[a];
      const ib = invMass[b];
      const push = overlap * PUSH_SHARE / (ia + ib);
      px[k] -= nx * push * ia;
      py[k] -= ny * push * ia;
      px[m] += nx * push * ib;
      py[m] += ny * push * ib;
      if (team[a] !== team[b]) impact(vx, vy, kickX, kickY, a, b, nx, ny, ia, ib);
    }
    for (let k = 0; k < total; k++) {
      if (px[k] !== 0 || py[k] !== 0) {
        sim.pushX[items[k]] = px[k];
        sim.pushY[items[k]] = py[k];
      }
    }
    for (const a of sim.large) {
      if (sim.alive[a] === 0) continue;
      grid.within(sim, x[a], y[a], radius[a] + sim.maxRadius, (b) => {
        // Two large units find each other twice; keep one.
        if (b === a || (radius[b] > smallMax && b < a)) return;
        collidePair(sim, a, b);
      });
    }
  }

  function integrate(sim) {
    const { x, y, vx, vy, wantX, wantY, pushX, pushY, kickX, kickY, radius, kind, alive } = sim;
    const dt = cfg.dt;
    const limits = Float64Array.from(sim.kinds, (k) => k.unit.accel * dt);
    const maxSpeed = cfg.maxSpeed;
    let furthest2 = 0;
    const { w: fieldW, h: fieldH } = sim.field;
    for (let i = 0; i < sim.count; i++) {
      if (alive[i] === 0) continue;

      let dvx = wantX[i] - vx[i];
      let dvy = wantY[i] - vy[i];
      const limit = limits[kind[i]];
      const dv2 = dvx * dvx + dvy * dvy;
      if (dv2 > limit * limit) {
        const s = limit / Math.sqrt(dv2);
        dvx *= s;
        dvy *= s;
      }
      let nvx = vx[i] + dvx + kickX[i];
      let nvy = vy[i] + dvy + kickY[i];
      const v2 = nvx * nvx + nvy * nvy;
      if (v2 > maxSpeed * maxSpeed) {
        const s = maxSpeed / Math.sqrt(v2);
        nvx *= s;
        nvy *= s;
      }

      let px = pushX[i];
      let py = pushY[i];
      const p2 = px * px + py * py;
      if (p2 > MAX_PUSH * MAX_PUSH) {
        const s = MAX_PUSH / Math.sqrt(p2);
        px *= s;
        py *= s;
      }

      const r = radius[i];
      let nx = x[i] + nvx * dt + px;
      let ny = y[i] + nvy * dt + py;
      if (nx < r) { nx = r; nvx = 0; } else if (nx > fieldW - r) { nx = fieldW - r; nvx = 0; }
      if (ny < r) { ny = r; nvy = 0; } else if (ny > fieldH - r) { ny = fieldH - r; nvy = 0; }

      const dx = nx - x[i];
      const dy = ny - y[i];
      if (dx * dx + dy * dy > furthest2) furthest2 = dx * dx + dy * dy;
      x[i] = nx;
      y[i] = ny;
      vx[i] = nvx;
      vy[i] = nvy;
      // Mostly zero already, and at this scale needless writes cost real time.
      if (pushX[i] !== 0 || pushY[i] !== 0) pushX[i] = pushY[i] = 0;
      if (kickX[i] !== 0 || kickY[i] !== 0) kickX[i] = kickY[i] = 0;
    }
    // Units have left the spots where the grids have them; the bit is for rounding.
    const strayed = Math.sqrt(furthest2) + 1e-6;
    for (const grid of [sim.fineGrid, ...sim.teamGrid]) grid.drift += strayed;
  }

  // Look at a target in reach, otherwise where you are going, otherwise the
  // way the squad faces. Only for drawing, so men with no enemy about take turns.
  function face(sim) {
    const { x, y, vx, vy, faceX, faceY, target, lastAttack, alive, close, tick } = sim;
    for (let i = 0; i < sim.count; i++) {
      if (alive[i] === 0 || (close[i] === 0 && (i + tick) % 4 !== 0)) continue;
      const t = target[i];
      const speed2 = vx[i] * vx[i] + vy[i] * vy[i];
      let dx = vx[i];
      let dy = vy[i];
      if (t >= 0 && (speed2 < 1 || tick - lastAttack[i] < 10)) {
        dx = x[t] - x[i];
        dy = y[t] - y[i];
      } else if (speed2 < 0.1) {
        dx = sim.squads[sim.squad[i]].fx;
        dy = sim.squads[sim.squad[i]].fy;
      }
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len > 0) {
        faceX[i] = dx / len;
        faceY[i] = dy / len;
      }
    }
  }

  SA.moveUnits = function (sim) {
    sim.prevX.set(sim.x);
    sim.prevY.set(sim.y);
    collide(sim);
    integrate(sim);
    face(sim);

  };
})();
