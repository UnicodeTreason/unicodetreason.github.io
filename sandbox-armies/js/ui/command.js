// Giving orders: select squads, drag a ghost of where they should stand, change
// their formation. Placement passes field input here. During a battle the squads
// set off; before it, while deploying, their blocks are simply moved and turned.
(function () {
  const $ = (id) => document.getElementById(id);
  const MAX_MARKS = 5000;   // most soldiers marked one by one per frame
  const GLOW = '#fff6c8';
  const COUNT_EVERY = 10;   // ticks between counts of the arrows left
  const number = (n) => n.toLocaleString('en');

  // Broken squads ignore orders until they rally.
  const canObey = (squad) => squad.alive > 0 && SA.squads.canObey(squad);

  const runners = (n) => `${number(n)} arrow runner${n === 1 ? '' : 's'}`;

  // A drawn line as { x, y } of its middle, the facing across it, and its length.
  function lineAcross(from, to, shortest) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < shortest) return null;
    return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, fx: dy / len, fy: -dx / len, len };
  }

  // The order for a front line drawn from the squad's left end to its right.
  // Null if the line is too short to mean anything. The front of the formation
  // touches the line: for a wedge that is its point, at the line's middle.
  function lineOrder(squad, from, to, shortest = 1) {
    const line = lineAcross(from, to, shortest);
    if (!line) return null;
    const formation = SA.formations.get(squad.formation);
    const step = squad.pitch * formation.spacing;
    const { fx, fy } = line;
    const men = Math.max(1, squad.ranks); // arrow runners have no place in it
    const width = Math.max(1, Math.min(men, Math.floor(line.len / step) + 1));
    const depth = SA.layout(squad.formation, men, width).front * step;
    const order = { x: line.x - fx * depth, y: line.y - fy * depth, fx, fy };
    if (formation.usesWidth) order.width = width; // others keep theirs for later
    return order;
  }

  const middle = (starts) => ({
    x: starts.reduce((sum, s) => sum + s.x, 0) / starts.length,
    y: starts.reduce((sum, s) => sum + s.y, 0) / starts.length
  });

  // The average facing of a group, once any turns under way are done.
  function facingOf(starts) {
    let fx = 0;
    let fy = 0;
    for (const { squad } of starts) { fx += squad.toX; fy += squad.toY; }
    const len = Math.sqrt(fx * fx + fy * fy);
    return len > 0.01 ? { fx: fx / len, fy: fy / len } : { fx: starts[0].squad.toX, fy: starts[0].squad.toY };
  }

  // Moves several squads as one body, so they keep their places relative to
  // each other. starts: [{ squad, x, y, place }]: where each squad is, and the
  // place it is headed for, so a group still on the move keeps its intended
  // shape. Returns [{ id, change }].
  // to: the new middle of the group, or with onFront, of its leading edge.
  function groupOrders(sim, starts, to, facing, onFront) {
    const from = middle(starts.map((s) => s.place));
    const old = facingOf(starts);
    const { fx, fy } = facing;
    // Turns a vector by the angle from the group's old facing to the new one.
    const turn = (x, y) => {
      const f = x * old.fx + y * old.fy;
      const l = y * old.fx - x * old.fy;
      return { f, x: fx * f - fy * l, y: fy * f + fx * l };
    };
    let lead = 0;
    if (onFront) for (const { squad, place } of starts) {
      lead = Math.max(lead, turn(place.x - from.x, place.y - from.y).f + squad.front);
    }

    const orders = starts.map(({ squad, place }) => {
      const at = turn(place.x - from.x, place.y - from.y);
      const face = turn(squad.toX, squad.toY);
      return { id: squad.id, change: { x: to.x + at.x - fx * lead, y: to.y + at.y - fy * lead, fx: face.x, fy: face.y } };
    });
    // Near an edge, slide the whole group rather than squeezing it together.
    let slideX = 0;
    let slideY = 0;
    for (const { id, change } of orders) {
      const plan = SA.squads.plan(sim, sim.squads[id], change);
      if (Math.abs(plan.x - change.x) > Math.abs(slideX)) slideX = plan.x - change.x;
      if (Math.abs(plan.y - change.y) > Math.abs(slideY)) slideY = plan.y - change.y;
    }
    for (const { change } of orders) { change.x += slideX; change.y += slideY; }
    return orders;
  }

  // The way a group faces when sent somewhere. It wheels only for a real
  // journey in a clearly different direction, so small moves stay tidy.
  function travelFacing(starts, dx, dy) {
    const facing = facingOf(starts);
    const centre = middle(starts);
    const dist = Math.sqrt(dx * dx + dy * dy);
    let extent = 20;
    for (const { x, y } of starts) {
      extent = Math.max(extent, Math.sqrt((x - centre.x) * (x - centre.x) + (y - centre.y) * (y - centre.y)));
    }
    if (dist < extent || (dx * facing.fx + dy * facing.fy) / dist > 0.85) return facing;
    return { fx: dx / dist, fy: dy / dist };
  }

  // The outline of a layout, in pitches, as [forward, lateral] corners.
  const outlines = new WeakMap();
  function outline(layout) {
    let found = outlines.get(layout);
    if (found) return found;
    const left = [];
    const right = [];
    const { forward, lateral, count } = layout;
    for (let from = 0; from < count;) {
      let to = from + 1;
      while (to < count && forward[to] === forward[from]) to++;
      const f = forward[from];
      left.push([f + 0.5, lateral[from] - 0.5], [f - 0.5, lateral[from] - 0.5]);
      right.push([f + 0.5, lateral[to - 1] + 0.5], [f - 0.5, lateral[to - 1] + 0.5]);
      from = to;
    }
    outlines.set(layout, found = [...left, ...right.reverse()]);
    return found;
  }

  // An arrow in front of a formation reaching halfF metres ahead of (x, y),
  // showing which way it faces.
  function drawArrow(ctx, camera, { x, y, fx, fy, halfF }, stroke) {
    const ahead = halfF * camera.scale + 6;
    const sx = camera.screenX(x) + fx * ahead;
    const sy = camera.screenY(y) + fy * ahead;
    ctx.beginPath();
    ctx.moveTo(sx + fx * 14, sy + fy * 14);
    ctx.lineTo(sx - fy * 9, sy + fx * 9);
    ctx.lineTo(sx + fy * 9, sy - fx * 9);
    ctx.closePath();
    ctx.fillStyle = GLOW;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  SA.Command = class {
    // host: { camera, sim(), active(), morale(), changed(), deploying(), blockAt(point),
    //         preview(orders): see SA.setup.redeploy, deploy(blocks), refuse(problem) }
    constructor(host) {
      this.host = host;
      this.ids = [];      // selected squads, all of one team
      this.drag = null;   // { kind: 'move', 'line' or 'box', from, to, starts }
      this.pending = [];  // the orders that letting go would give: [{ id, change }]
      this.preview = null; // while deploying, what they would do to the blocks
      this.shown = '';

      $('squad-formations').append(...SA.formations.all().map((formation) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.formation = formation.id;
        button.textContent = formation.name;
        button.title = formation.description;
        button.addEventListener('click', () => this.order({ formation: formation.id }));
        return button;
      }));
      $('squad-release').addEventListener('click', () => this.order({ release: true }));
      $('squad-close').addEventListener('click', () => this.select([]));
    }

    active() { return this.host.active(); }

    get squads() {
      const { squads } = this.host.sim();
      return this.ids.map((id) => squads[id]);
    }

    get able() { return this.squads.filter(canObey); }

    squadAt(point) {
      if (this.host.deploying()) return this.host.blockAt(point);
      // Generous reach, so small soldiers are easy to hit when zoomed out.
      return SA.squads.at(this.host.sim(), point.x, point.y, Math.max(1.5, 10 / this.host.camera.scale));
    }

    // Selects these squads, except dead ones and any not on the first one's side.
    select(ids) {
      const { squads } = this.host.sim();
      const living = [...new Set(ids)].filter((id) => squads[id] && squads[id].alive > 0);
      this.ids = living.filter((id) => squads[id].team === squads[living[0]].team);
      this.cancel();
      this.refresh();
      this.host.changed();
    }

    selectWhere(test) { this.select(this.host.sim().squads.filter(test).map((s) => s.id)); }

    // The whole side of the current selection, or Red.
    selectSide() {
      const team = this.ids.length ? this.squads[0].team : 0;
      this.selectWhere((s) => s.team === team);
    }

    // Forget everything, for a new battle.
    reset() {
      this.ids = [];
      this.cancel();
      this.refresh();
    }

    cancel() {
      this.drag = null;
      this.pending = [];
      this.preview = null;
    }

    // Why letting go now would do nothing, or ''.
    get problem() { return (this.preview && this.preview.problem) || ''; }

    order(change) {
      if (!this.host.active()) return;
      const problem = this.give(this.able.map((squad) => ({ id: squad.id, change })));
      if (problem) this.host.refuse(problem);
    }

    // Returns why it could not be done, or null.
    give(orders) {
      if (this.host.deploying()) {
        if (!orders.length) return null;
        const { blocks, problem } = this.host.preview(orders);
        if (!problem) this.host.deploy(blocks);
        return problem;
      }
      const sim = this.host.sim();
      for (const { id, change } of orders) if (canObey(sim.squads[id])) sim.order(id, change);
      this.refresh();
      return null;
    }

    // Where these squads are, for ordersFor().
    startsOf(squads) {
      return squads.map((squad) => ({
        squad, x: squad.centreX, y: squad.centreY,
        place: squad.ordered ? { x: squad.x, y: squad.y } : { x: squad.centreX, y: squad.centreY }
      }));
    }

    // While deploying: turns these squads about their middle, clockwise by `step`
    // degrees or as many times that as it takes to find room. False if there is none.
    turn(ids, step) {
      const starts = this.startsOf(ids.map((id) => this.host.sim().squads[id]));
      const from = middle(starts);
      for (let turn = step; Math.abs(turn) < 360; turn += step) {
        if (!this.give(this.ordersFor({ kind: 'move', from, to: from, starts, turn }))) return true;
      }
      return false;
    }

    // While deploying: turns the squads being dragged, from the next move().
    turnDrag(step) {
      if (this.drag && this.drag.kind === 'move') this.drag.turn += step;
    }

    // Returns true if this press starts an order rather than a pan or a click.
    press(point, button, shift) {
      if (!this.host.active()) return false;
      if (button === 0 && shift) {
        this.drag = { kind: 'box', from: point, to: point };
        return true;
      }
      if (button !== 2 && (button !== 0 || !this.ids.includes(this.squadAt(point)))) return false;
      const starts = this.startsOf(this.able);
      if (!starts.length) return false;
      this.drag = { kind: button === 2 ? 'line' : 'move', from: point, to: point, starts, turn: 0 };
      if (button === 2) this.move(point);
      return true;
    }

    move(point) {
      const { drag } = this;
      if (!drag) return;
      drag.to = point;
      if (drag.kind === 'box') return;
      // Squads can die or break while being dragged.
      drag.starts = drag.starts.filter(({ squad }) => canObey(squad));
      this.pending = drag.starts.length ? this.ordersFor(drag) : [];
      this.preview = this.host.deploying() && this.pending.length ? this.host.preview(this.pending) : null;
    }

    // turn: degrees the group is turned as well, while deploying.
    ordersFor({ kind, from, to, starts, turn = 0 }) {
      const { squad } = starts[0];
      const single = starts.length === 1;
      const start = middle(starts);
      let target = { x: start.x + to.x - from.x, y: start.y + to.y - from.y };
      if (kind === 'line') {
        // A line of a few pixels is an unsteady click, not a facing.
        const shortest = Math.max(1, 12 / this.host.camera.scale);
        const line = lineAcross(from, to, shortest);
        if (line && single) return [{ id: squad.id, change: lineOrder(squad, from, to, shortest) }];
        if (line) return groupOrders(this.host.sim(), starts, line, line, true);
        target = from;
      }
      // Nobody walks there, so nobody turns to face the way he goes.
      if (this.host.deploying()) return groupOrders(this.host.sim(), starts, target, SA.Placement.spin(facingOf(starts), turn), false);
      if (single) return [{ id: squad.id, change: { x: target.x, y: target.y } }];
      return groupOrders(this.host.sim(), starts, target, travelFacing(starts, target.x - start.x, target.y - start.y), false);
    }

    release() {
      const { drag, pending } = this;
      this.cancel();
      if (!drag) return;
      if (drag.kind === 'box') this.selectBox(drag.from, drag.to);
      else this.give(pending);
    }

    // Adds every squad with a soldier in the box, on the selected side or else
    // on the side with the most of them there.
    selectBox(a, b) {
      const sim = this.host.sim();
      const x0 = Math.min(a.x, b.x);
      const x1 = Math.max(a.x, b.x);
      const y0 = Math.min(a.y, b.y);
      const y1 = Math.max(a.y, b.y);
      const found = new Set();
      const men = [0, 0];
      for (let i = 0; i < sim.count; i++) {
        if (sim.alive[i] === 0 || sim.x[i] < x0 || sim.x[i] > x1 || sim.y[i] < y0 || sim.y[i] > y1) continue;
        found.add(sim.squad[i]);
        men[sim.team[i]]++;
      }
      const team = this.ids.length ? this.squads[0].team : (men[1] > men[0] ? 1 : 0);
      this.select([...this.ids, ...[...found].filter((id) => sim.squads[id].team === team).sort((p, q) => p - q)]);
    }

    click(point, shift, double) {
      if (!this.host.active()) return;
      this.cancel();
      const id = this.squadAt(point);
      const squad = this.host.sim().squads[id];
      if (shift) {
        if (id < 0) return;
        if (this.ids.includes(id)) this.select(this.ids.filter((other) => other !== id));
        else this.select([...this.ids, id]);
      } else if (double && squad) {
        this.selectWhere((s) => s.team === squad.team && s.unit === squad.unit);
      } else {
        this.select(id < 0 ? [] : [id]);
      }
    }

    // What a squad is doing, in a few words.
    static describe(squad) {
      const mood = SA.morale.moods[squad.mood];
      if (mood === 'broken') return 'Running away';
      if (mood === 'rallying') return 'Reforming';
      if (squad.away > squad.alive / 2) return 'Fetching arrows';
      if (squad.free < squad.alive / 2) return 'Fighting';
      if (squad.ordered) return squad.arrived ? 'Holding position' : 'Moving to position';
      return `Orders: ${squad.kind.behaviour.name}`;
    }

    // How many are left, with arrow runners apart: "88 of 100 + 5 arrow runners".
    strength(squads) {
      const { alive } = this.host.sim();
      let left = 0;
      let size = 0;
      let carriers = 0;
      let fielded = 0;
      for (const squad of squads) {
        const end = squad.first + squad.size; // the runners come last
        for (let i = end - squad.carriers; i < end; i++) carriers += alive[i];
        left += squad.alive;
        size += squad.size;
        fielded += squad.carriers;
      }
      return `${number(Math.max(0, left - carriers))} of ${number(size - fielded)}${fielded ? ` + ${runners(carriers)}` : ''}`;
    }

    // How the captains of these squads are: "Captain leads", "2 of 3 captains lead".
    captains(squads) {
      const { alive, routing, fled } = this.host.sim();
      const leading = squads.filter(({ captain }) => alive[captain] === 1 && routing[captain] === 0).length;
      if (squads.length > 1) return `${leading} of ${squads.length} captains lead`;
      return squads.map(({ captain, fallen }) => (leading ? 'Captain leads' : fallen || (!alive[captain] && !fled[captain]) ? 'Captain fell' : 'Captain ran')).join('');
    }

    // The arrows the selected archers have left, or null if they use none. It
    // means asking every man, so the answer is kept for a few ticks.
    ammo() {
      const sim = this.host.sim();
      const key = `${this.ids}|${Math.floor(sim.tick / COUNT_EVERY)}`;
      if (key === this.counted) return this.arrows;
      this.counted = key;
      const users = this.squads.filter((squad) => squad.kind.attack.ammo > 0);
      let men = 0;
      let left = 0;
      let full = 0;
      let out = 0;
      for (const squad of users) {
        const { ammo } = squad.kind.attack;
        for (let i = squad.first, end = i + squad.size - squad.carriers; i < end; i++) {
          if (sim.alive[i] === 0) continue;
          men++;
          left += sim.arrows[i];
          full += ammo;
          if (sim.arrows[i] <= 0) out++;
        }
      }
      return this.arrows = men ? { each: left / men, most: full / men, out } : null;
    }

    // Keeps the card up to date. Cheap enough to call every frame.
    refresh() {
      const all = this.host.sim().squads;
      const left = this.host.active() ? this.ids.filter((id) => all[id].alive > 0) : [];
      if (left.length !== this.ids.length) {
        this.ids = left;
        if (!left.length) this.cancel();
        this.host.changed();
      }
      const { squads } = this;
      const sum = (value) => squads.reduce((total, squad) => total + value(squad), 0);
      const alive = sum((s) => s.alive);
      const morale = alive ? Math.round(sum((s) => s.morale * s.alive) / alive) : 0;
      const running = sum((s) => s.routing);
      const able = squads.filter(canObey).length;
      const states = [...new Set(squads.map(SA.Command.describe))];
      const moods = [...new Set(squads.map((s) => s.mood))];
      const shapes = [...new Set(squads.map((s) => s.formation))];
      const ordered = squads.some((s) => s.ordered && canObey(s));
      const strength = this.strength(squads);
      const deploying = this.host.deploying();
      const armour = [...new Set(squads.map((s) => SA.armour.describe(s.kind)))];
      const ammo = deploying ? null : this.ammo(); // everyone still has all of his
      const captains = deploying ? '' : this.captains(squads);
      const shown = [this.ids, strength, captains, morale, running, able, states, moods, shapes, ordered, deploying, armour, ammo && Object.values(ammo)].join('|');
      if (shown === this.shown) return;
      this.shown = shown;
      $('squad').hidden = !squads.length;
      if (!squads.length) return;

      const [first] = squads;
      const units = [...new Set(squads.map((s) => s.unit.name))];
      const side = SA.teams[first.team].name;
      $('squad').dataset.side = first.team;
      $('squad-name').textContent = squads.length === 1 ? `${side} ${first.unit.name}`
        : `${squads.length} ${side} ${units.length === 1 ? `${units[0]} ` : ''}squads`;
      $('squad-count').textContent = strength;
      $('squad-armour').textContent = armour.length === 1 ? armour[0] : 'Mixed armour';
      $('squad-captain').textContent = captains;
      $('squad-captain').dataset.lost = squads.some((s) => s.fallen);
      $('squad-state').textContent = states.length === 1 ? states[0] : '';

      const mood = moods.length === 1 ? SA.morale.moods[moods[0]] : 'mixed';
      $('squad-morale').hidden = deploying || !this.host.morale();
      $('squad-morale').dataset.mood = mood;
      $('squad-mood').textContent = mood[0].toUpperCase() + mood.slice(1);
      $('squad-running').textContent = running ? `${number(running)} fleeing` : '';
      const meter = $('squad-morale').querySelector('.meter');
      meter.style.setProperty('--level', `${morale}%`);
      meter.setAttribute('aria-valuenow', morale);

      $('squad-ammo').hidden = !ammo;
      if (ammo) {
        const level = Math.round(ammo.each / ammo.most * 100);
        $('squad-ammo').dataset.low = level < 25;
        $('squad-arrows').textContent = `${Math.round(ammo.each)} of ${Math.round(ammo.most)} each`;
        $('squad-out').textContent = ammo.out ? `${number(ammo.out)} out of arrows` : '';
        const arrows = $('squad-ammo').querySelector('.meter');
        arrows.style.setProperty('--level', `${level}%`);
        arrows.setAttribute('aria-valuenow', level);
      }

      $('squad-release').hidden = deploying;
      $('squad-release').disabled = !ordered;
      for (const button of $('squad-formations').children) {
        button.disabled = able === 0;
        button.setAttribute('aria-pressed', shapes.length === 1 && button.dataset.formation === shapes[0]);
      }
      let note = `Drag to move. Right-drag to draw the front line, left end to right end.${deploying ? ' R turns.' : ''}`;
      if (able === 0 && mood === 'rallying') note = 'Reforming: takes orders again once steady.';
      else if (able === 0) note = 'Broken: takes no orders unless it rallies.';
      else if (able < squads.length) note = `${squads.length - able} of these broke and won't obey until they rally.`;
      $('squad-note').textContent = note;
    }

    drawOverlay(ctx, camera, blend) {
      const { drag, squads } = this;
      if (drag && drag.kind === 'box') {
        const x = camera.screenX(drag.from.x);
        const y = camera.screenY(drag.from.y);
        ctx.fillStyle = 'rgba(255,246,200,.15)';
        ctx.strokeStyle = GLOW;
        ctx.lineWidth = 1.5;
        ctx.fillRect(x, y, camera.screenX(drag.to.x) - x, camera.screenY(drag.to.y) - y);
        ctx.strokeRect(x, y, camera.screenX(drag.to.x) - x, camera.screenY(drag.to.y) - y);
      }
      if (!squads.length) return;
      const sim = this.host.sim();
      this.markSoldiers(ctx, camera, blend, sim, squads);

      if (this.pending.length) {
        if (this.preview) for (const id of this.preview.ids) {
          const block = this.preview.blocks[id];
          const { x, y } = block;
          const plan = { x, y, ...SA.setup.facing(block), layout: SA.layout(block.formation, block.count, block.width), step: SA.setup.pitch(block) };
          this.drawPlan(ctx, camera, plan, sim.squads[id], 0.75, Boolean(this.preview.problem));
        } else for (const { id, change } of this.pending) {
          const squad = sim.squads[id];
          if (canObey(squad)) this.drawPlan(ctx, camera, SA.squads.plan(sim, squad, change), squad, 0.75);
        }
        if (drag.kind === 'line') {
          ctx.beginPath();
          ctx.moveTo(camera.screenX(drag.from.x), camera.screenY(drag.from.y));
          ctx.lineTo(camera.screenX(drag.to.x), camera.screenY(drag.to.y));
          ctx.strokeStyle = GLOW;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      } else {
        for (const squad of squads) {
          if (squad.ordered && !squad.arrived && canObey(squad)) this.drawPlan(ctx, camera, SA.squads.plan(sim, squad), squad, 0.35);
        }
      }
    }

    // A ring round each selected soldier. Tiny ones get a pale tint instead,
    // and when there are very many, a sample of them stands for all.
    markSoldiers(ctx, camera, blend, sim, squads) {
      const every = Math.ceil(squads.reduce((total, s) => total + s.size, 0) / MAX_MARKS);
      const tints = new Path2D();
      const rings = new Path2D();
      for (const squad of squads) {
        const r = Math.max(2, squad.unit.radius * camera.scale) * 1.35;
        const end = squad.first + squad.size;
        for (let n = squad.first; n < end; n += every) {
          // Scattered, as every nth soldier would show up as stripes.
          const i = n + (Math.imul(n, 0x9e3779b1) >>> 16) % every;
          if (i >= end || sim.alive[i] === 0) continue;
          const x = camera.screenX(sim.prevX[i] + (sim.x[i] - sim.prevX[i]) * blend);
          const y = camera.screenY(sim.prevY[i] + (sim.y[i] - sim.prevY[i]) * blend);
          if (x < -r || y < -r || x > camera.viewW + r || y > camera.viewH + r) continue;
          if (r < 4) {
            tints.rect(x - r, y - r, r * 2, r * 2);
          } else {
            rings.moveTo(x + r, y);
            rings.arc(x, y, r, 0, Math.PI * 2);
          }
        }
      }
      if (camera.scale > 2) for (const { box } of squads) { // and one round their arrows
        if (!box) continue;
        const x = camera.screenX(box.x);
        const y = camera.screenY(box.y);
        const r = Math.max(9, 1.9 * camera.scale);
        rings.moveTo(x + r, y);
        rings.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.fillStyle = 'rgba(255,246,200,.25)'; // faint: pale soldiers are the ones running
      ctx.fill(tints);
      ctx.strokeStyle = GLOW;
      ctx.lineWidth = Math.max(0.8, Math.min(1.5, squads[0].unit.radius * camera.scale * 0.2));
      ctx.stroke(rings);
    }

    // The ground a formation will cover, its soldiers if they are big enough to
    // tell apart, and an arrow showing which way they will face. Grey if refused.
    drawPlan(ctx, camera, plan, squad, opacity, refused = false) {
      const colours = refused ? { dark: '#2a2a24', light: '#8b8b80' } : SA.teamColours[squad.team];
      const r = Math.max(1.5, squad.unit.radius * camera.scale);
      const { fx, fy, step } = plan;
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.strokeStyle = colours.dark;
      ctx.lineWidth = 1;

      ctx.beginPath();
      for (const [forward, lateral] of outline(plan.layout)) {
        const f = forward * step;
        const l = lateral * step;
        ctx.lineTo(camera.screenX(plan.x + fx * f - fy * l), camera.screenY(plan.y + fy * f + fx * l));
      }
      ctx.closePath();
      const apart = step * camera.scale >= 4;
      ctx.fillStyle = apart ? 'rgba(255,255,255,.25)' : colours.light;
      ctx.fill();
      ctx.stroke();

      if (apart) {
        ctx.beginPath();
        SA.squads.eachPlace(plan, (x, y) => {
          const sx = camera.screenX(x);
          const sy = camera.screenY(y);
          if (sx < -r || sy < -r || sx > camera.viewW + r || sy > camera.viewH + r) return;
          if (r < 4) {
            ctx.rect(sx - r, sy - r, r * 2, r * 2);
          } else {
            ctx.moveTo(sx + r, sy);
            ctx.arc(sx, sy, r, 0, Math.PI * 2);
          }
        });
        ctx.fillStyle = colours.light;
        ctx.fill();
        if (r >= 4) ctx.stroke();
      }

      drawArrow(ctx, camera, { x: plan.x, y: plan.y, fx, fy, halfF: plan.layout.front * step + squad.unit.radius }, colours.dark);
      ctx.restore();
    }
  };

  SA.Command.lineOrder = lineOrder;
  SA.Command.runners = runners;
  SA.Command.drawArrow = drawArrow;
})();
