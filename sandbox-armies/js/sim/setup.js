// A setup is plain data: { version, seed, blocks: [...] }. This file lays blocks
// out into soldiers and checks that blocks and whole setups are legal.
(function () {
  const cfg = SA.config;

  // Metres between neighbours. The 1.15 leaves room so blocks start untangled.
  function pitch(block) {
    return SA.units.get(block.unit).radius * 2 * 1.15 * block.spacing * SA.formations.get(formationOf(block)).spacing;
  }

  const formationOf = (block) => block.formation || 'line';
  const layoutOf = (block) => SA.layout(formationOf(block), block.count, block.width);

  // The direction a block faces: straight at the other side unless it was turned.
  const facing = (block) => (typeof block.fx === 'number' && typeof block.fy === 'number'
    ? { fx: block.fx, fy: block.fy } : { fx: block.team === 0 ? 1 : -1, fy: 0 });

  // The ground a block covers: half its depth and breadth, the direction it faces,
  // and the smallest upright box round it.
  function bounds(block) {
    const step = pitch(block);
    const layout = layoutOf(block);
    const { fx, fy } = facing(block);
    const halfF = (layout.front * 2 + 1) * step / 2;
    const halfL = (layout.side * 2 + 1) * step / 2;
    const halfW = Math.abs(fx) * halfF + Math.abs(fy) * halfL;
    const halfH = Math.abs(fy) * halfF + Math.abs(fx) * halfL;
    return {
      x: block.x, y: block.y, fx, fy, halfF, halfL,
      x0: block.x - halfW, x1: block.x + halfW,
      y0: block.y - halfH, y1: block.y + halfH, halfW, halfH
    };
  }

  // Whether a point is on the ground a block covers.
  function covers(block, x, y) {
    const b = bounds(block);
    const dx = x - b.x;
    const dy = y - b.y;
    return Math.abs(dx * b.fx + dy * b.fy) <= b.halfF && Math.abs(dy * b.fx - dx * b.fy) <= b.halfL;
  }

  // Whether the ground of two blocks overlaps, given their bounds. If the upright
  // boxes do, turned blocks may still be apart: they are if there is a gap between
  // them seen along the front or the side of either.
  function overlap(a, b, slack) {
    if (a.x0 >= b.x1 - slack || a.x1 <= b.x0 + slack || a.y0 >= b.y1 - slack || a.y1 <= b.y0 + slack) return false;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const reach = (c, nx, ny) =>
      Math.abs(c.fx * nx + c.fy * ny) * c.halfF + Math.abs(c.fx * ny - c.fy * nx) * c.halfL;
    const gapAlong = (nx, ny) => Math.abs(dx * nx + dy * ny) >= reach(a, nx, ny) + reach(b, nx, ny) - slack;
    return !(gapAlong(a.fx, a.fy) || gapAlong(-a.fy, a.fx) || gapAlong(b.fx, b.fy) || gapAlong(-b.fy, b.fx));
  }

  // Calls visit(x, y) once per soldier, front rank first. Blue's ranks run the
  // other way along the front, so that armies facing each other are mirror images.
  function expand(block, visit) {
    const step = pitch(block);
    const layout = layoutOf(block);
    const { fx, fy } = facing(block);
    const hand = block.team === 0 ? 1 : -1;
    for (let n = 0; n < layout.count; n++) {
      const f = layout.forward[n] * step;
      const l = layout.lateral[n] * step * hand;
      visit(block.x + (fx * f - fy * l), block.y + (fy * f + fx * l));
    }
  }

  // The { name, w, h } of the field a setup is fought on.
  const fieldOf = (setup) => cfg.fields[setup.field] || cfg.fields.standard;

  const totalUnits = (blocks) => blocks.reduce((sum, b) => sum + b.count, 0);

  // Why `block` can't join `others` on this field, or null if it can.
  function problemWith(block, others, field = cfg.fields.standard) {
    return conflict(block, bounds(block), totalUnits(others) + block.count, others.map(bounds), field);
  }

  // The same, given its bounds, the total with it, and everyone else's bounds.
  function conflict(block, a, total, others, field) {
    if (total > cfg.maxUnits) {
      return `That makes ${total.toLocaleString('en')} units. The limit is ${cfg.maxUnits.toLocaleString('en')}.`;
    }
    const slack = 1e-6;
    if (a.halfW * 2 > field.w + slack || a.halfH * 2 > field.h + slack) {
      return 'This block is too big for the field. Change its width or spacing.';
    }
    if (a.x0 < -slack || a.y0 < -slack || a.x1 > field.w + slack || a.y1 > field.h + slack) {
      return 'This block is outside the field.';
    }
    for (const b of others) {
      if (overlap(a, b, slack)) return 'This overlaps another block.';
    }
    return null;
  }

  // Slides a block inside the field where it can fit.
  function slideInside(block, field = cfg.fields.standard) {
    const b = bounds(block);
    const fit = (value, half, size) => Math.max(half, Math.min(size - half, value));
    return { ...block, x: fit(block.x, b.halfW, field.w), y: fit(block.y, b.halfH, field.h) };
  }

  // What orders do to the blocks of a battle that has not begun: the squads simply
  // stand where they were told to go. orders: [{ id, change }], as for SA.squads.order;
  // squads are numbered like the blocks. Returns { blocks, ids, problem }: every block
  // as it would be, which ones were ordered, and why that is not allowed, or null.
  function redeploy(sim, setup, orders) {
    const field = fieldOf(setup);
    const blocks = [...setup.blocks];
    // Rounding must not turn "straight ahead" into very nearly that.
    const tidy = (v) => (Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) + 0 : v);
    let slideX = 0;
    let slideY = 0;
    for (const { id, change } of orders) {
      const { formation, width, ...way } = SA.squads.plan(sim, sim.squads[id], change);
      // As asked for: plan() has already slid each squad inside by itself.
      const x = change.x === undefined ? way.x : change.x;
      const y = change.y === undefined ? way.y : change.y;
      const usual = facing({ team: blocks[id].team });
      const fx = tidy(way.fx);
      const fy = tidy(way.fy);
      const turned = fx !== usual.fx || fy !== usual.fy;
      const block = { ...blocks[id], formation, width, x, y, fx: turned ? fx : null, fy: turned ? fy : null };
      const inside = slideInside(block, field);
      if (Math.abs(inside.x - x) > Math.abs(slideX)) slideX = inside.x - x;
      if (Math.abs(inside.y - y) > Math.abs(slideY)) slideY = inside.y - y;
      blocks[id] = block;
    }
    const ids = orders.map(({ id }) => id);
    // Together, so that they keep their places relative to each other.
    for (const id of ids) blocks[id] = { ...blocks[id], x: blocks[id].x + slideX, y: blocks[id].y + slideY };
    const total = totalUnits(blocks);
    const boxes = blocks.map(bounds);
    let problem = null;
    for (const id of ids) problem = problem || conflict(blocks[id], boxes[id], total, [], field);
    // From left to right, so that each block is compared only with those beside it.
    const ordered = new Set(ids);
    const across = boxes.map((_, n) => n).sort((p, q) => boxes[p].x0 - boxes[q].x0 || p - q);
    for (let p = 0; p < across.length && !problem; p++) {
      const a = across[p];
      for (let q = p + 1; q < across.length && boxes[across[q]].x0 < boxes[a].x1; q++) {
        const b = across[q];
        if ((ordered.has(a) || ordered.has(b)) && overlap(boxes[a], boxes[b], 1e-6)) problem = 'This overlaps another block.';
      }
    }
    return { blocks, ids, problem };
  }

  const blockFields = {
    team: { type: 'number', required: true, integer: true, min: 0, max: 1 },
    unit: { type: 'string', required: true },
    orders: { type: 'string' },
    count: { type: 'number', required: true, integer: true, min: 1, max: cfg.maxBlock },
    width: { type: 'number', required: true, integer: true, min: 1, max: cfg.maxBlock },
    spacing: { type: 'number', default: 1.2, min: 1, max: 5 },
    formation: { type: 'string', default: 'line' },
    x: { type: 'number', required: true },
    y: { type: 'number', required: true },
    fx: { type: 'number' }, // the direction it faces; without one, straight at the other side
    fy: { type: 'number' },
    armour: { type: 'string', oneOf: SA.armour.LEVELS.map((level) => level.id) }, // without these two,
    shield: { type: 'boolean' }                                                   // what the unit usually has
  };

  // Makes a block's facing one metre long, or explains what is wrong with it.
  function checkFacing(block, path) {
    if (block.fx === null && block.fy === null) return;
    if (block.fx === null || block.fy === null) throw new Error(`${path}: a facing needs both fx and fy`);
    const len = Math.sqrt(block.fx * block.fx + block.fy * block.fy);
    if (!(len > 0) || !Number.isFinite(len)) throw new Error(`${path}: facing must be a direction`);
    if (Math.abs(len - 1) < 1e-9) return; // left alone, so that saving and loading changes nothing
    block.fx /= len;
    block.fy /= len;
  }

  // Returns a clean copy or throws with a message fit to show the user.
  function validate(raw) {
    const setup = SA.checkFields(raw, {
      version: { type: 'number', required: true },
      seed: { type: 'number', required: true, integer: true, min: 0, max: 4294967295 },
      field: { type: 'string', default: 'standard', oneOf: Object.keys(cfg.fields) },
      morale: { type: 'boolean', default: true },
      blocks: { type: 'any', required: true }
    }, 'Setup');
    if (setup.version !== 1) throw new Error(`Setup: version ${setup.version} is not supported`);
    if (!Array.isArray(setup.blocks)) throw new Error('Setup.blocks: must be a list');

    const blocks = [];
    const boxes = []; // worked out once each: a setup may have thousands of blocks
    let total = 0;
    setup.blocks.forEach((rawBlock, index) => {
      const path = `Block ${index + 1}`;
      const block = SA.checkFields(rawBlock, blockFields, path);
      if (!SA.units.has(block.unit)) throw new Error(`${path}: there is no unit called "${block.unit}"`);
      if (block.orders !== null && !SA.behaviours.has(block.orders)) {
        throw new Error(`${path}: there is no behaviour called "${block.orders}"`);
      }
      if (!SA.formations.has(block.formation)) {
        throw new Error(`${path}: there is no formation called "${block.formation}"`);
      }
      if ((block.armour !== null || block.shield !== null) && !SA.armour.choosable(SA.units.get(block.unit))) {
        throw new Error(`${path}: a ${SA.units.get(block.unit).name.toLowerCase()} can't be given armour or shields`);
      }
      checkFacing(block, path);
      total += block.count;
      const box = bounds(block);
      const problem = conflict(block, box, total, boxes, fieldOf(setup));
      if (problem) throw new Error(`${path}: ${problem}`);
      boxes.push(box);
      blocks.push(block);
    });
    return { version: 1, seed: setup.seed, field: setup.field, morale: setup.morale, blocks };
  }

  SA.setup = { fieldOf, pitch, facing, bounds, covers, expand, totalUnits, problemWith, slideInside, redeploy, validate };
})();
