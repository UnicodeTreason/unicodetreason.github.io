// Grid: units bucketed by cell with a counting sort, so contents are always in
// unit order. CoarseMap: for each big cell, where the closest enemy group is.
(function () {
  const cfg = SA.config;


  const CHASE = 4; // men who are running away count as this many times further off

  class Grid {
    // With `split`, men who are running away are kept in cells of their own after
    // the ordinary ones. Searches for those who still fight can then pass over a
    // fleeing crowd at no cost.
    constructor(cell, capacity, field, split = false) {
      this.cell = cell;
      this.scale = 1 / cell; // cells are powers of two, so this is exact
      this.cols = Math.ceil(field.w / cell);
      this.rows = Math.ceil(field.h / cell);
      this.split = split;
      this.cells = this.cols * this.rows;
      this.start = new Int32Array(this.cells * (split ? 2 : 1) + 2);
      this.items = new Int32Array(capacity);
      this.cellOf = new Int32Array(capacity);
      this.halves = 1; // 2 while anyone is in the second set of cells
      // How far units may be from where they stood when the grid was built. Searches
      // look this much wider, so they miss nobody. The move adds to it.
      this.drift = 0;
    }

    col(x) { return Math.max(0, Math.min(this.cols - 1, Math.floor(x * this.scale))); }
    row(y) { return Math.max(0, Math.min(this.rows - 1, Math.floor(y * this.scale))); }

    // team: 0, 1, or -1 for everyone.
    build(sim, team) {
      const { start, items, cellOf, scale, cols, rows, cells, split } = this;
      const { x, y, alive, routing, team: teams } = sim;
      const n = sim.count;
      const lastCol = cols - 1;
      const lastRow = rows - 1;
      // Counting two places along leaves start[c + 1] free to serve as the
      // "next free place" of cell c while filling, ending up as its end.
      start.fill(0);
      this.drift = 0;
      for (let i = 0; i < n; i++) {
        if (alive[i] === 0 || (team >= 0 && teams[i] !== team)) { cellOf[i] = -1; continue; }
        let cx = (x[i] * scale) | 0;
        let cy = (y[i] * scale) | 0;
        if (cx > lastCol) cx = lastCol;
        if (cy > lastRow) cy = lastRow;
        let c = cy * cols + cx;
        if (split && routing[i] === 1) c += cells;
        cellOf[i] = c;
        start[c + 2]++;
      }
      for (let c = 2; c < start.length; c++) start[c] += start[c - 1];
      for (let i = 0; i < n; i++) {
        const c = cellOf[i];
        if (c >= 0) items[start[c + 1]++] = i;
      }
      this.halves = split && start[cells * 2] > start[cells] ? 2 : 1;
    }

    // Nearest living unit to (px, py) between minR and maxR, or -1; of equals, the
    // lowest number.
    nearest(sim, px, py, minR, maxR) {
      let best = -1;
      for (let half = 0; half < this.halves; half++) best = this.look(sim, px, py, minR, maxR, best, half, 1);
      return best;
    }

    // The same for choosing whom to fight: men who are running away count as
    // further off than they are. `hint` is a unit likely to be the answer, which
    // saves looking further than him. `runnersOnly` if nobody else can be in reach.
    prey(sim, px, py, minR, maxR, hint, runnersOnly) {
      const split = this.halves === 2;
      let best = runnersOnly && this.split ? -1 : this.look(sim, px, py, minR, maxR, hint, 0, CHASE);
      if (split) best = this.look(sim, px, py, minR, maxR, best, 1, CHASE);
      return best;
    }

    // One set of cells. Betters `best`, if he is a legal answer himself.
    look(sim, px, py, minR, maxR, best, half, chase) {
      const min2 = minR * minR;
      if (best >= 0 && sim.alive[best] === 1) {
        const dx = sim.x[best] - px;
        const dy = sim.y[best] - py;
        const d2 = dx * dx + dy * dy;
        const cost = sim.routing[best] === 1 ? d2 * chase * chase : d2;
        if (d2 >= min2 && cost <= maxR * maxR) return this.search(sim, px, py, min2, cost, best, half, chase);
      }
      // Try close by first: in a melee that is a few cells instead of hundreds.
      for (let r = Math.max(minR, this.cell) * 1.5; r < maxR; r *= 3) {
        const found = this.search(sim, px, py, min2, r * r, -1, half, chase);
        if (found >= 0) return found;
      }
      return this.search(sim, px, py, min2, maxR * maxR, -1, half, chase);
    }

    // The search behind look(): betters `best`, whose squared distance (or the
    // limit, if there is none) is best2. Works outward row by row. Cells in a row
    // lie next to each other in `items`, so empty ground costs nothing.
    search(sim, px, py, min2, best2, best, half, chase) {
      const { start, items, cell, scale, cols, rows } = this;
      const { x, y, alive, routing } = sim;
      const slack = this.drift + 1e-6; // the last bit is for rounding
      const shrink = half === 1 ? 1 / chase : 1; // runners have to be this much closer
      const base = half * this.cells;
      const cy = this.row(py);
      let reach = Math.sqrt(best2) * shrink + slack;
      for (let step = 0; ; step++) {
        let open = false;
        for (let side = 0; side < (step === 0 ? 1 : 2); side++) {
          const r = side === 0 ? cy + step : cy - step;
          if (r < 0 || r >= rows) continue;
          const gap = step === 0 ? 0 : side === 0 ? r * cell - py : py - (r + 1) * cell;
          if (gap > reach) continue;
          open = true;
          const wide = gap > 0 ? Math.sqrt(reach * reach - gap * gap) : reach;
          const c0 = px > wide ? Math.min(cols - 1, ((px - wide) * scale) | 0) : 0;
          const c1 = px + wide > 0 ? Math.min(cols - 1, ((px + wide) * scale) | 0) : 0;
          const from = base + r * cols;
          const before = best;
          for (let k = start[from + c0], end = start[from + c1 + 1]; k < end; k++) {
            const j = items[k];
            const dx = x[j] - px;
            const dy = y[j] - py;
            let d2 = dx * dx + dy * dy;
            if (d2 > best2 || d2 < min2 || alive[j] === 0) continue;
            if (routing[j] === 1) d2 *= chase * chase;
            if (d2 < best2 || (d2 === best2 && (best < 0 || j < best))) { best = j; best2 = d2; }
          }
          if (best !== before) reach = Math.sqrt(best2) * shrink + slack;
        }
        if (!open) return best;
      }
    }

    // Whether anyone alive is closer to (px, py) than r. Quicker than nearest().
    crowded(sim, px, py, r) {
      const { start, items, cols } = this;
      const { x, y, alive } = sim;
      const reach = r + this.drift;
      const c0 = this.col(px - reach);
      const c1 = this.col(px + reach);
      const r0 = this.row(py - reach);
      const r1 = this.row(py + reach);
      for (let half = 0; half < this.halves; half++) {
        for (let from = half * this.cells + r0 * cols, last = from + (r1 - r0) * cols; from <= last; from += cols) {
          for (let k = start[from + c0], end = start[from + c1 + 1]; k < end; k++) {
            const j = items[k];
            const dx = x[j] - px;
            const dy = y[j] - py;
            if (dx * dx + dy * dy < r * r && alive[j] === 1) return true;
          }
        }
      }
      return false;
    }

    // Calls visit(unit, distance) for every living unit within r.
    within(sim, px, py, r, visit) {
      const { start, items, cols } = this;
      const { x, y, alive } = sim;
      const reach = r + this.drift;
      const c0 = this.col(px - reach);
      const c1 = this.col(px + reach);
      const r0 = this.row(py - reach);
      const r1 = this.row(py + reach);
      for (let half = 0; half < this.halves; half++) {
        for (let from = half * this.cells + r0 * cols, last = from + (r1 - r0) * cols; from <= last; from += cols) {
          for (let k = start[from + c0], end = start[from + c1 + 1]; k < end; k++) {
            const j = items[k];
            const dx = x[j] - px;
            const dy = y[j] - py;
            const d2 = dx * dx + dy * dy;
            if (d2 <= r * r && alive[j] === 1) visit(j, Math.sqrt(d2));
          }
        }
      }
    }
  }
  class CoarseMap {
    constructor(field) {
      this.cell = cfg.coarseCell;
      this.cols = Math.ceil(field.w / this.cell);
      this.rows = Math.ceil(field.h / this.cell);
      const cells = this.cols * this.rows;
      // Bounds of the units each team has in each cell.
      this.box = [0, 1].map(() => new Float64Array(cells * 4));
      // near[team][cell]: the cell holding that team's closest enemy group.
      this.near = [new Int32Array(cells), new Int32Array(cells)];
      this.next = new Int32Array(cells); // scratch
    }

    cellAt(x, y) {
      return Math.min(this.rows - 1, Math.floor(y / this.cell)) * this.cols +
             Math.min(this.cols - 1, Math.floor(x / this.cell));
    }

    // Men who are running away are left out: armies march on those who still fight.
    build(sim) {
      const { x, y, alive, routing, team } = sim;
      const cells = this.cols * this.rows;
      for (const box of this.box) {
        for (let c = 0; c < cells; c++) {
          box[c * 4] = box[c * 4 + 1] = Infinity;
          box[c * 4 + 2] = box[c * 4 + 3] = -Infinity;
        }
      }
      for (let i = 0; i < sim.count; i++) {
        if (alive[i] === 0 || routing[i] === 1) continue;
        const box = this.box[team[i]];
        const b = this.cellAt(x[i], y[i]) * 4;
        if (x[i] < box[b]) box[b] = x[i];
        if (y[i] < box[b + 1]) box[b + 1] = y[i];
        if (x[i] > box[b + 2]) box[b + 2] = x[i];
        if (y[i] > box[b + 3]) box[b + 3] = y[i];
      }
      for (let t = 0; t < 2; t++) this.findNear(this.near[t], this.box[1 - t]);
    }

    // For every cell, the used cell whose box is closest to its middle, or -1; of
    // equals, the lowest number.
    findNear(near, box) {
      const { cell, cols, rows, next } = this;
      // The used cell at or after each one in its row, so empty ground is skipped.
      for (let r = 0; r < rows; r++) {
        let e = -1;
        for (let c = (r + 1) * cols - 1; c >= r * cols; c--) next[c] = e = box[c * 4] === Infinity ? e : c;
      }
      for (let c = 0; c < near.length; c++) {
        const row = Math.floor(c / cols);
        const mx = (c % cols + 0.5) * cell;
        const my = (row + 0.5) * cell;
        // The cell before usually has the same answer, so start from that.
        let best = c > 0 ? near[c - 1] : -1;
        let best2 = this.boxDist2(box, best, mx, my);
        for (let step = 0; step < rows; step++) {
          const gap = (step - 0.5) * cell;
          if (step > 0 && gap * gap > best2) break;
          for (let r = row - step; r <= row + step; r += step * 2 || 1) {
            if (r < 0 || r >= rows) continue;
            const from = r * cols;
            const reach = Math.sqrt(best2);
            const first = Math.max(0, Math.floor((mx - reach) / cell));
            for (let e = first < cols ? next[from + first] : -1; e >= 0;) {
              if ((e - from) * cell - mx > reach) break;
              const d2 = this.boxDist2(box, e, mx, my);
              if (d2 < best2 || (d2 === best2 && e < best)) { best = e; best2 = d2; }
              e = e + 1 < from + cols ? next[e + 1] : -1;
            }
          }
        }
        near[c] = best;
      }
    }
    // Squared distance from a point to the units in a cell; Infinity if empty.
    boxDist2(box, e, px, py) {
      if (e < 0 || box[e * 4] === Infinity) return Infinity;
      const dx = Math.max(box[e * 4] - px, 0, px - box[e * 4 + 2]);
      const dy = Math.max(box[e * 4 + 1] - py, 0, py - box[e * 4 + 3]);
      return dx * dx + dy * dy;
    }

    // Sets sim.goalX, sim.goalY and sim.goalDist to the nearest point of the
    // closest enemy group for unit i. A unit sticks with its group unless another
    // is clearly closer; otherwise it can dither between two forever.
    locate(sim, i) {
      const px = sim.x[i];
      const py = sim.y[i];
      const t = sim.team[i];
      const box = this.box[1 - t];
      let e = this.near[t][this.cellAt(px, py)];
      if (e < 0) { sim.goalX = px; sim.goalY = py; sim.goalDist = Infinity; return; }
      const kept = sim.goalCell[i];
      if (kept !== e && this.boxDist2(box, e, px, py) >= 0.6 * this.boxDist2(box, kept, px, py)) e = kept;
      sim.goalCell[i] = e;
      sim.goalX = Math.max(box[e * 4], Math.min(box[e * 4 + 2], px));
      sim.goalY = Math.max(box[e * 4 + 1], Math.min(box[e * 4 + 3], py));
      const dx = sim.goalX - px;
      const dy = sim.goalY - py;
      sim.goalDist = Math.sqrt(dx * dx + dy * dy);
    }
  }


  SA.Grid = Grid;
  SA.CoarseMap = CoarseMap;
})();
