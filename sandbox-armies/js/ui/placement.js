// Pointer input on the field: preview, place, turn, erase, pan and zoom. Presses on
// squads go to host.command, before a battle as well as during it, so that selecting
// and moving them works the same way in both.
SA.Placement = class {
  static STEP = 15; // degrees that one press of R turns a block

  // host: { canvas, camera, panel, command, editable(), blocks(), field(), squad(id), place(block),
  //         erase(index), refuse(problem), tip(text, x, y, isProblem) }
  constructor(host) {
    this.host = host;
    this.pointer = null; // canvas position while hovering
    this.drag = null;    // { x, y, moved, button, shift, ordering }
    this.lastClick = { time: 0, x: 0, y: 0 };
    this.lookAgain = 0;  // when to check again which squad is under the pointer
    const { canvas, camera } = host;

    const position = (event) => {
      const box = canvas.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };

    canvas.addEventListener('pointerdown', (event) => {
      if (event.button > 2 || this.drag) return;
      // Finish any typing first: the change it makes would cancel the drag.
      if (document.activeElement.matches('input')) document.activeElement.blur();
      this.pointer = position(event);
      const point = this.fieldPoint();
      // Before a battle a block need not be selected first to be dragged.
      const placing = host.editable() && host.panel.tool === 'place';
      if (placing && event.button === 0 && !event.shiftKey) {
        const under = this.blockUnder(point);
        if (under >= 0 && !host.command.ids.includes(under)) host.command.select([under]);
      }
      const ordering = (placing || !host.editable()) && host.command.press(point, event.button, event.shiftKey);
      if (event.button === 2 && !ordering) return;
      canvas.setPointerCapture(event.pointerId);
      this.drag = { ...this.pointer, moved: false, button: event.button, shift: event.shiftKey, ordering };
      this.refresh();
    });
    canvas.addEventListener('pointermove', (event) => {
      const now = position(event);
      const { drag } = this;
      if (drag) {
        if (Math.abs(now.x - drag.x) + Math.abs(now.y - drag.y) > 6) drag.moved = true;
        if (drag.moved && drag.ordering) {
          canvas.style.cursor = drag.shift && drag.button === 0 ? 'crosshair' : 'move';
        } else if (drag.moved) {
          camera.pan(now.x - this.pointer.x, now.y - this.pointer.y);
          canvas.style.cursor = 'grabbing';
        }
      }
      this.pointer = now;
      this.refresh();
    });
    canvas.addEventListener('pointerup', (event) => {
      const { drag } = this;
      this.pointer = position(event);
      if (drag && drag.ordering) host.command.move(this.fieldPoint());
      this.drag = null;
      this.refresh(); // so that a click knows what is under it
      if (drag && drag.ordering && (drag.moved || drag.button === 2)) {
        host.command.release();
      } else if (drag && !drag.moved && drag.button === 0) {
        this.click(drag.shift, event.timeStamp);
      }
      if (event.pointerType === 'touch') this.pointer = null;
      this.refresh();
    });
    canvas.addEventListener('pointercancel', () => this.cancelDrag());
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('pointerleave', () => {
      if (!this.drag) { this.pointer = null; this.refresh(); }
    });
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      if (event.deltaY === 0) return; // a sideways swipe
      const at = position(event);
      camera.zoomAt(at.x, at.y, event.deltaY < 0 ? 1.18 : 1 / 1.18);
      this.refresh();
    }, { passive: false });
  }

  cancelDrag() {
    this.drag = null;
    this.host.command.cancel();
    this.refresh();
  }

  fieldPoint() {
    const { camera } = this.host;
    return { x: camera.fieldX(this.pointer.x), y: camera.fieldY(this.pointer.y) };
  }

  blockUnder(point) {
    return this.host.blocks().findIndex((block) => SA.setup.covers(block, point.x, point.y));
  }

  // A direction turned clockwise by so many degrees. The simulation may not use
  // sines, but it only ever sees the direction that comes out of them here.
  static spin({ fx, fy }, degrees) {
    if (degrees === 0) return { fx, fy };
    // Rounded, so that going all the way round ends exactly where it began.
    const angle = Math.round((Math.atan2(fy, fx) * 180 / Math.PI + degrees) * 1e6) / 1e6;
    const tidy = (v) => (Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) + 0 : v);
    return { fx: tidy(Math.cos(angle * Math.PI / 180)), fy: tidy(Math.sin(angle * Math.PI / 180)) };
  }

  // The same block turned clockwise by so many degrees.
  static turned(block, degrees) {
    const { fx, fy } = SA.Placement.spin(SA.setup.facing(block), degrees);
    const usual = SA.setup.facing({ team: block.team });
    return fx === usual.fx && fy === usual.fy ? { ...block, fx: null, fy: null } : { ...block, fx, fy };
  }

  // Turns what is being dragged, or else the selection, or else the block under the
  // pointer, or else the next one to be placed. way: 1 for clockwise, -1 for the other.
  rotate(way) {
    const { host, drag, pointer } = this;
    if (!host.editable()) return;
    const { command, panel } = host;
    const step = SA.Placement.STEP * way;
    if (drag) {
      if (drag.moved && drag.ordering) command.turnDrag(step);
      this.refresh();
      return;
    }
    const under = pointer ? this.blockUnder(this.fieldPoint()) : -1;
    const ids = command.ids.length ? command.ids : under >= 0 ? [under] : [];
    if (!ids.length) {
      panel.turnBy(step);
      this.refresh();
    } else if (!command.turn(ids, step)) {
      host.refuse('There is no room to turn here.');
    }
  }

  // Works out what a click would do right now.
  refresh() {
    const { host, drag, pointer } = this;
    this.ghost = null;
    this.problem = null;
    this.eraseIndex = -1;
    // Here rather than on pointermove, as the view may move under a still pointer.
    if (drag && drag.ordering && (drag.moved || drag.button === 2)) host.command.move(this.fieldPoint());
    if (!host.editable()) { this.lookAgain = 0; return; } // hover() does the rest
    if (!pointer) { host.tip(''); return; }

    const point = this.fieldPoint();
    const blocks = host.blocks();
    const under = this.blockUnder(point);
    let cursor = 'grab';
    if (drag && (drag.moved || drag.button === 2)) {
      this.problem = host.command.problem; // it draws the ghost itself
    } else if (host.panel.tool === 'erase') {
      this.eraseIndex = under;
      cursor = under >= 0 ? 'pointer' : 'default';
    } else if (under >= 0) {
      cursor = 'move';
    } else if (!host.command.ids.length) { // otherwise a click here only deselects
      this.ghost = host.panel.blockAt(point.x, point.y);
      this.problem = this.ghost && SA.setup.problemWith(this.ghost, blocks, host.field());
      cursor = this.problem ? 'not-allowed' : 'copy';
    }
    let text = this.problem || '';
    if (!text && !this.ghost && under >= 0 && !(drag && drag.moved)) {
      const { team, unit, count, formation } = blocks[under];
      const { carriers } = host.squad(under); // each block is the squad of the same number
      text = `${SA.teams[team].name} ${SA.units.get(unit).name}, ${count.toLocaleString('en')}${
        carriers ? ` + ${SA.Command.runners(carriers)}` : ''}, ${SA.formations.get(formation || 'line').name}, ${SA.armour.describe(host.squad(under).kind).toLowerCase()}`;
    }
    host.tip(text, pointer.x, pointer.y, Boolean(this.problem));
    if (!drag || !drag.moved) host.canvas.style.cursor = cursor;
  }

  // Soldiers move under a still pointer, so during a battle the main loop calls
  // this every frame. It looks a few times a second.
  hover(now) {
    const { host, pointer, drag } = this;
    if (host.editable() || now < this.lookAgain) return;
    this.lookAgain = now + 100;
    if (drag && drag.moved) { host.tip(''); return; }
    const id = pointer && host.command.active() ? host.command.squadAt(this.fieldPoint()) : -1;
    if (id < 0) {
      host.tip('');
      host.canvas.style.cursor = 'grab';
      return;
    }
    const squad = host.squad(id);
    host.canvas.style.cursor = host.command.ids.includes(id) ? 'move' : 'pointer';
    host.tip(`${SA.teams[squad.team].name} ${squad.unit.name}, ${host.command.strength([squad])}. ${SA.Command.describe(squad)}`, pointer.x, pointer.y, false);
  }

  click(shift, time) {
    const { host, lastClick } = this;
    const { command } = host;
    // Before a battle, empty ground is for placing unless something is selected.
    const selecting = !host.editable() ||
      (host.panel.tool === 'place' && (shift || command.ids.length > 0 || this.blockUnder(this.fieldPoint()) >= 0));
    if (selecting) {
      const { x, y } = this.pointer;
      const double = time - lastClick.time < 400 && Math.abs(x - lastClick.x) + Math.abs(y - lastClick.y) < 8;
      this.lastClick = { time: double ? 0 : time, x, y };
      command.click(this.fieldPoint(), shift, double);
    } else if (host.panel.tool === 'erase') {
      if (this.eraseIndex >= 0) host.erase(this.eraseIndex);
    } else if (this.ghost && !this.problem) {
      this.lastClick.time = 0; // a second click here is not a double-click on the new block
      host.place(this.ghost);
    }
  }

  drawOverlay(ctx, camera) {
    const outline = (block, stroke, fill) => {
      const b = SA.setup.bounds(block);
      const corner = (f, l) => ctx.lineTo(
        camera.screenX(b.x + b.fx * f - b.fy * l), camera.screenY(b.y + b.fy * f + b.fx * l));
      ctx.beginPath();
      corner(b.halfF, -b.halfL);
      corner(b.halfF, b.halfL);
      corner(-b.halfF, b.halfL);
      corner(-b.halfF, -b.halfL);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    };
    const { ghost } = this;
    const marked = this.host.blocks()[this.eraseIndex];
    if (marked) outline(marked, '#fff', 'rgba(20,20,16,.45)');
    if (!ghost) return;

    const colours = SA.teamColours[ghost.team];
    outline(ghost, this.problem ? '#2a2a24' : colours.dark, this.problem ? 'rgba(40,40,34,.35)' : 'rgba(255,255,255,.25)');
    SA.Command.drawArrow(ctx, camera, SA.setup.bounds(ghost), colours.dark);
    if (this.problem) return;
    // Small squares pass for soldiers, and in a huge block some stand for all.
    const r = Math.max(1, SA.units.get(ghost.unit).radius * camera.scale * 0.8);
    const every = Math.ceil(ghost.count / 5000);
    let n = 0;
    ctx.fillStyle = colours.main;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    SA.setup.expand(ghost, (x, y) => {
      if (n++ % every) return;
      const sx = camera.screenX(x);
      const sy = camera.screenY(y);
      if (r < 3) {
        ctx.rect(sx - r, sy - r, r * 2, r * 2);
      } else {
        ctx.moveTo(sx + r, sy);
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
      }
    });
    ctx.fill();
    ctx.globalAlpha = 1;
  }
};
