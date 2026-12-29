// Unit artwork, drawn in code. Each function draws in metres, centred on (0, 0)
// and facing right. r is the unit's radius, c its team colours and p the pose:
// { step: -1, 0 or 1; strike, rout, dead, raised: true or false; look }, where the
// look also has shield, and metal if he wears steel or better. Artwork must
// stay within REACH radii of the centre. Shapes and weapons may ignore p.
(function () {
  const REACH = 3.4;
  const COLUMNS = 4; // frames per row of a sheet
  const ROWS = 2;

  const STEEL = '#dfe2dc';
  const WOOD = '#5e452c';
  const SKIN = '#d9ae85';
  const HIDE = '#5a4230';
  const INK = 'rgba(26,20,14,.8)';

  // The frames of a sheet, in order. The renderer refers to them by number.
  const FRAMES = [
    { step: 0 }, { step: 1 }, { step: -1 }, { step: 0, strike: true },
    { step: 1, rout: true }, { step: -1, rout: true }, { step: 0, dead: true },
    { step: 0, raised: true } // his shield overhead
  ];

  const hex = (c) => [1, 3, 5].map((n) => parseInt(c.slice(n, n + 2), 16));
  const mix = (a, b, t) => {
    const B = hex(b);
    return `#${hex(a).map((v, n) => Math.round(v + (B[n] - v) * t).toString(16).padStart(2, '0')).join('')}`;
  };

  SA.teamColours = [
    { main: '#b93a2b', dark: '#6d1c14', light: '#ec9a86' },
    { main: '#2b62ab', dark: '#143460', light: '#93bdec' }
  ];
  const faded = (c, to, t) => ({ main: mix(c.main, to, t), dark: mix(c.dark, to, t), light: mix(c.light, to, t) });

  const oval = (ctx, x, y, rx, ry, fill, turn = 0) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
    ctx.fill();
  };
  const disc = (ctx, x, y, r, fill) => oval(ctx, x, y, r, r, fill);
  const line = (ctx, x0, y0, x1, y1, width, stroke) => {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  };
  // A line with a dark edge, so thin weapons read against any ground.
  const rod = (ctx, x0, y0, x1, y1, width, stroke) => {
    line(ctx, x0, y0, x1, y1, width * 1.9, INK);
    line(ctx, x0, y0, x1, y1, width, stroke);
  };

  SA.art = {
    shapes: {
      round(ctx, r, c, p) {
        if (p.dead) {
          line(ctx, -r * 0.5, r * 0.2, -r * 1.7, r * 0.6, r * 0.42, '#3a3026');
          line(ctx, -r * 0.5, -r * 0.2, -r * 1.6, -r * 0.5, r * 0.42, '#3a3026');
          line(ctx, r * 0.3, r * 0.5, r * 0.2, r * 1.5, r * 0.34, c.dark);
          oval(ctx, 0, 0, r, r * 0.66, c.dark);
          oval(ctx, 0, 0, r * 0.8, r * 0.48, c.main);
          disc(ctx, r * 1.2, r * 0.1, r * 0.4, '#a58a70');
          return;
        }
        const s = p.step * r;
        oval(ctx, s * 0.62, r * 0.42, r * 0.44, r * 0.24, '#2e261d');
        oval(ctx, -s * 0.62, -r * 0.42, r * 0.44, r * 0.24, '#2e261d');
        if (p.rout) { // arms flung out ahead
          line(ctx, 0, r * 0.8, r * 1.15, r * (0.9 + p.step * 0.3), r * 0.3, SKIN);
          line(ctx, 0, -r * 0.8, r * 1.15, -r * (0.9 - p.step * 0.3), r * 0.3, SKIN);
        }
        oval(ctx, 0, 0, r * 0.74, r * 1.06, c.dark);
        oval(ctx, r * 0.04, 0, r * 0.58, r * 0.9, c.main);
        oval(ctx, r * 0.16, 0, r * 0.3, r * 0.66, c.light);
        disc(ctx, r * 0.1, 0, r * 0.5, INK);
        disc(ctx, r * 0.1, 0, r * 0.41, p.rout ? '#7d5b3d' : p.look.metal ? '#c3c8c4' : SKIN);
        if (p.look.metal && !p.rout) line(ctx, -r * 0.2, 0, r * 0.42, 0, r * 0.12, '#f4f5ee');
      },
      mounted(ctx, r, c, p) {
        const s = p.step * r;
        const hide = p.look.metal ? HIDE : '#8a6440';
        for (const [x, y, d] of [[0.75, 0.42, 1], [0.75, -0.42, 0.6], [-0.85, 0.42, -0.6], [-0.85, -0.42, -1]]) {
          if (p.dead) line(ctx, x * r, 0, x * r * 1.2, r * (y > 0 ? 1.15 : 0.95), r * 0.17, '#3a2a1d');
          else oval(ctx, x * r + s * 0.4 * d, y * r, r * 0.34, r * 0.13, '#3a2a1d');
        }
        line(ctx, -r * 1.3, 0, -r * 1.9, r * (0.12 + p.step * 0.14), r * 0.2, '#2c2017');
        oval(ctx, 0, 0, r * 1.42, r * 0.58, INK);
        oval(ctx, 0, 0, r * 1.34, r * 0.5, hide);
        if (p.look.metal) { // a knight's horse wears his colours
          oval(ctx, -r * 0.35, 0, r * 0.95, r * 0.55, c.dark);
          oval(ctx, -r * 0.4, 0, r * 0.8, r * 0.42, c.main);
        } else { // others have a saddle cloth
          oval(ctx, -r * 0.45, 0, r * 0.5, r * 0.6, c.dark);
          oval(ctx, -r * 0.45, 0, r * 0.41, r * 0.5, c.main);
        }
        line(ctx, r * 0.95, 0, r * 1.55, 0, r * 0.42, hide);
        oval(ctx, r * 1.75, 0, r * 0.4, r * 0.2, '#3a2a1d');
        line(ctx, r * 0.7, 0, r * 1.45, 0, r * 0.12, '#2c2017');
        if (p.dead) { disc(ctx, -r * 0.2, -r * 0.95, r * 0.42, c.dark); return; }
        oval(ctx, -r * 0.12, 0, r * 0.46, r * 0.66, c.dark);
        oval(ctx, -r * 0.1, 0, r * 0.37, r * 0.56, c.main);
        disc(ctx, -r * 0.04, 0, r * 0.32, INK);
        disc(ctx, -r * 0.04, 0, r * 0.26, p.rout ? '#7d5b3d' : p.look.metal ? STEEL : c.light);
      },
      machine(ctx, r, c, p) {
        const beam = (x, y, w, h) => {
          ctx.fillStyle = INK;
          ctx.fillRect(x * r - r * 0.05, y * r - r * 0.05, w * r + r * 0.1, h * r + r * 0.1);
          ctx.fillStyle = p.dead ? '#46382a' : '#7b5c3b';
          ctx.fillRect(x * r, y * r, w * r, h * r);
        };
        if (p.dead) ctx.rotate(0.3);
        for (const [x, y] of [[-0.65, -0.74], [0.6, -0.74], [-0.65, 0.74], [0.6, 0.74]]) {
          oval(ctx, x * r, y * r, r * 0.3, r * 0.12, '#33261a');
        }
        beam(-1, -0.62, 2, 0.2);
        beam(-1, 0.42, 2, 0.2);
        beam(-0.75, -0.6, 0.18, 1.2);
        beam(0.45, -0.6, 0.18, 1.2);
        ctx.fillStyle = c.main;
        ctx.fillRect(r * 0.12, -r * 0.4, r * 0.3, r * 0.8);
        ctx.fillStyle = c.light;
        ctx.fillRect(r * 0.22, -r * 0.4, r * 0.08, r * 0.8);
        if (p.dead) { rod(ctx, -r, r * 0.7, r * 0.3, -r * 0.3, r * 0.13, WOOD); return; }
        // The arm lies back loaded, or has just been thrown forward.
        const tip = p.strike ? r * 1.25 : -r * 1.1;
        rod(ctx, r * 0.5, 0, tip, 0, r * 0.13, '#a07d52');
        disc(ctx, tip, 0, r * 0.25, '#4b3a28');
        if (!p.strike) disc(ctx, tip, 0, r * 0.18, '#8d897d');
        if (!p.rout) for (const y of [-1, 1]) { // the crew
          disc(ctx, -r * 0.35, y * r * 1.02, r * 0.21, c.dark);
          disc(ctx, -r * 0.33, y * r * 1.02, r * 0.12, SKIN);
        }
      }
    },
    weapons: {
      none() {},
      sword(ctx, r, c, p) {
        if (p.strike) rod(ctx, r * 0.6, r * 0.35, r * 2.3, -r * 0.1, r * 0.17, STEEL);
        else rod(ctx, r * 0.45, r * 0.85, r * 1.75, r * 0.98, r * 0.17, STEEL);
      },
      spear(ctx, r, c, p) {
        const x = p.strike ? r * 0.5 : 0;
        rod(ctx, x - r * 1.5, r * 0.7, x + r * 2.3, r * 0.62, r * 0.13, '#8a6a44');
        rod(ctx, x + r * 2.3, r * 0.62, x + r * 2.75, r * 0.61, r * 0.22, STEEL);
        disc(ctx, r * 0.1, 0, r * 0.62, INK); // broad straw-coloured hat
        disc(ctx, r * 0.1, 0, r * 0.54, '#cdb27a');
        disc(ctx, r * 0.1, 0, r * 0.22, '#a98d57');
      },
      lance(ctx, r, c, p) {
        const y = p.strike ? 0.32 : 0.55;
        rod(ctx, -r * 0.7, r * 0.55, r * 2.75, r * y, r * 0.1, '#e6dcc0');
        rod(ctx, r * 2.75, r * y, r * 3.05, r * y, r * 0.14, STEEL);
        ctx.fillStyle = c.light;
        ctx.beginPath();
        ctx.moveTo(r * 2.65, r * y);
        ctx.lineTo(r * 2.05, r * (y + 0.36));
        ctx.lineTo(r * 2.05, r * y);
        ctx.fill();
      },
      bow(ctx, r, c, p) {
        rod(ctx, -r * 0.75, -r * 0.55, -r * 0.35, r * 0.35, r * 0.24, '#8a6a44'); // quiver
        const x = r * 0.3;
        const bend = p.strike ? 0.85 : 1.05;
        for (const [width, stroke] of [[0.3, INK], [0.16, '#a87b45']]) {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = r * width;
          ctx.beginPath();
          ctx.arc(x, 0, r * 1.05, -bend, bend);
          ctx.stroke();
        }
        const ex = x + Math.cos(bend) * r * 1.05;
        const ey = Math.sin(bend) * r * 1.05;
        line(ctx, ex, -ey, ex, ey, r * 0.05, '#efe6cc');
        if (p.look.shape === 'round') { // hood
          disc(ctx, r * 0.02, 0, r * 0.5, INK);
          disc(ctx, r * 0.02, 0, r * 0.43, c.light);
          disc(ctx, r * 0.2, 0, r * 0.24, SKIN);
        }
      }
    }
  };

  // A load of arrows lying across the back from (x, -y) to (x, y), feathers at one end.
  function bundle(ctx, x, y, r) {
    line(ctx, x, -y, x, y, r * 0.78, INK);
    for (const k of [-1, 0, 1]) {
      line(ctx, x + k * r * 0.2, -y, x + k * r * 0.2, y * 0.7, r * 0.15, k ? '#c9a56a' : '#dfc08a');
      line(ctx, x + k * r * 0.22, y * 0.62, x + k * r * 0.22, y, r * 0.19, '#f4efdc');
    }
    line(ctx, x - r * 0.28, -y * 0.2, x + r * 0.28, -y * 0.2, r * 0.13, '#4b3320');
  }

  // What an arrow runner has in place of a weapon: a pack, full or empty.
  function drawPack(ctx, r, look, laden) {
    if (look.shape === 'round') { // bareheaded in an undyed tunic, a strap over the shoulder
      oval(ctx, r * 0.04, 0, r * 0.5, r * 0.8, '#d9c89c');
      line(ctx, -r * 0.42, -r * 0.62, r * 0.5, r * 0.5, r * 0.16, '#4b3320');
      disc(ctx, r * 0.08, 0, r * 0.46, INK);
      disc(ctx, r * 0.06, 0, r * 0.39, '#6b4a2d');
      disc(ctx, r * 0.24, 0, r * 0.23, SKIN);
    } else {
      oval(ctx, -r * 0.1, 0, r * 0.34, r * 0.52, '#d9c89c');
      disc(ctx, -r * 0.04, 0, r * 0.32, INK);
      disc(ctx, -r * 0.04, 0, r * 0.26, '#6b4a2d');
    }
    const x = look.shape === 'round' ? -r * 0.72 : -r * 0.85;
    if (laden) { bundle(ctx, x, r * 1.25, r); return; }
    oval(ctx, x, 0, r * 0.32, r * 0.56, INK);
    oval(ctx, x, 0, r * 0.23, r * 0.46, '#8a6a44');
    oval(ctx, x, 0, r * 0.11, r * 0.32, '#3b2b1b');
  }

  // Armour other than the unit's usual shows on the shoulders, and metal on the head.
  const CLOTH = { leather: ['#4a3320', '#8a6038'], steel: ['#4c5250', '#a3aaa6'], plate: ['#565c5a', '#e8ebe5'] };
  function drawArmour(ctx, r, wears, mounted) {
    if (!CLOTH[wears]) return;
    const size = mounted ? 0.62 : 1;
    const [edge, fill] = CLOTH[wears];
    for (const y of [-0.68, 0.68]) {
      oval(ctx, -r * 0.04, r * y * size, r * 0.44 * size, r * 0.36 * size, edge);
      oval(ctx, -r * 0.02, r * y * size, r * 0.34 * size, r * 0.27 * size, fill);
    }
  }

  function drawShield(ctx, r, colours, pose) {
    if (pose.raised) {
      oval(ctx, r * 0.12, 0, r * 0.74, r * 0.92, INK);
      oval(ctx, r * 0.12, 0, r * 0.64, r * 0.82, colours.light);
      oval(ctx, r * 0.12, 0, r * 0.3, r * 0.4, colours.dark);
      return;
    }
    const y = -0.62;
    const x = pose.strike ? 0.35 : 0.55;
    oval(ctx, r * x, r * y, r * 0.36, r * 0.72, INK, 0.25);
    oval(ctx, r * x, r * y, r * 0.28, r * 0.63, colours.light, 0.25);
    oval(ctx, r * x, r * y, r * 0.13, r * 0.28, colours.dark, 0.25);
  }

  // What marks a captain: a broad gilded hat in his colours with a long white plume.
  function drawHat(ctx, r, c, p) {
    const shape = p.look.shape;
    let [x, y, size] = shape === 'mounted' ? [-0.04, 0, 0.62] : shape === 'machine' ? [-0.33, 1.02, 0.42] : [0.06, 0, 0.8];
    if (p.dead) [x, y] = shape === 'machine' ? [-1.3, 1.25] : [1.5, -0.95]; // it has rolled away
    ctx.save();
    ctx.translate(x * r, y * r);
    ctx.rotate(p.dead ? 0.9 : 0);
    ctx.scale(size * r, size * r);
    for (const [grow, fill] of [[0.13, INK], [0, '#fbf8ec']]) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(0.1, -0.28 - grow);
      ctx.quadraticCurveTo(-1.3, -0.95 - grow, -2.1 - grow, -0.1);
      ctx.quadraticCurveTo(-1.5, 0.35 + grow, 0.1, 0.28 + grow);
      ctx.fill();
    }
    disc(ctx, 0, 0, 1.12, INK);
    disc(ctx, 0, 0, 0.98, p.dead ? '#a8893e' : '#eebf3f');
    disc(ctx, 0.04, 0, 0.64, INK);
    disc(ctx, 0.04, 0, 0.55, c.main);
    line(ctx, 0.05, 0, -1.7, -0.12, 0.2, p.dead ? '#cfc7b0' : '#fffdf4');
    ctx.restore();
  }

  // role: 0 a soldier, 1 an arrow runner with nothing to carry, 2 one with arrows, 3 a captain.
  function drawUnit(ctx, unit, colours, pose = FRAMES[0], role = 0, worn = SA.armour.worn(unit, {})) {
    const r = unit.radius;
    const wears = role === 3 ? SA.armour.captains(unit, worn.wears) : worn.wears;
    const metal = wears === 'steel' || wears === 'plate';
    const p = { ...pose, look: { ...unit.look, shield: worn.shield, metal } };
    const unusual = wears !== unit.wears && unit.look.shape !== 'machine';
    const c = pose.rout ? faded(colours, '#ddd6c2', 0.55) : pose.dead ? faded(colours, '#5a5140', 0.6) : colours;
    if (pose.dead) {
      oval(ctx, r * 0.1, r * 0.15, r * 1.5, r * 1.05, 'rgba(78,34,24,.28)', 0.4);
      oval(ctx, -r * 0.5, -r * 0.2, r * 0.9, r * 0.8, 'rgba(78,34,24,.22)');
    }
    SA.art.shapes[unit.look.shape](ctx, r, c, p);
    if (role === 3 && pose.dead) drawHat(ctx, r, c, p);
    if (pose.dead || pose.rout) return; // weapons, shields and hats are thrown away
    if (role === 1 || role === 2) { drawPack(ctx, r, unit.look, role === 2); return; }
    if (unusual) drawArmour(ctx, r, wears, unit.look.shape === 'mounted');
    SA.art.weapons[unit.look.weapon](ctx, r, c, p);
    if (unusual && metal && unit.look.shape === 'round') { // a helmet instead of a hat or hood
      disc(ctx, r * 0.1, 0, r * 0.46, INK);
      disc(ctx, r * 0.1, 0, r * 0.38, wears === 'plate' ? '#e8ebe5' : '#a3aaa6');
      line(ctx, -r * 0.2, 0, r * 0.4, 0, r * 0.1, '#f4f5ee');
    }
    if (worn.shield) drawShield(ctx, r, colours, pose);
    if (role === 3) drawHat(ctx, r, c, p);
  }

  // Small things lying about or flying, drawn in a circle of radius 1.
  const DECOR = {
    puff(ctx) {
      for (const [x, y, r] of [[0, 0, 0.8], [0.3, 0.2, 0.6], [-0.35, 0.1, 0.6], [0, -0.35, 0.6]]) {
        const fade = ctx.createRadialGradient(x, y, 0, x, y, r);
        fade.addColorStop(0, 'rgba(255,255,255,.55)');
        fade.addColorStop(1, 'rgba(255,255,255,0)');
        disc(ctx, x, y, r, fade);
      }
    },
    stone(ctx) {
      disc(ctx, 0, 0, 0.9, '#3a3833');
      disc(ctx, -0.06, -0.08, 0.74, '#77736a');
      disc(ctx, -0.24, -0.28, 0.34, '#a09c90');
    },
    crater(ctx) {
      const fade = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 0.95);
      fade.addColorStop(0, 'rgba(48,38,26,.85)');
      fade.addColorStop(0.45, 'rgba(74,58,38,.6)');
      fade.addColorStop(0.6, 'rgba(150,126,88,.45)');
      fade.addColorStop(1, 'rgba(90,74,48,0)');
      disc(ctx, 0, 0, 0.95, fade);
      for (let n = 0; n < 11; n++) {
        const a = n * 2.4;
        disc(ctx, Math.cos(a) * (0.5 + n % 4 * 0.1), Math.sin(a) * (0.5 + n % 4 * 0.1), 0.05, 'rgba(66,52,34,.8)');
      }
    },
    tuft(ctx) {
      for (let n = -4; n <= 4; n++) line(ctx, n * 0.07, 0.4, n * 0.2, -0.35 + Math.abs(n) * 0.09, 0.09, n % 2 ? '#7f8c52' : '#5f6f3d');
    },
    flowers(ctx) {
      for (let n = 0; n < 7; n++) {
        const a = n * 2.4;
        const d = 0.2 + n * 0.09;
        disc(ctx, Math.cos(a) * d, Math.sin(a) * d, 0.12, '#6d7a45');
        disc(ctx, Math.cos(a) * d, Math.sin(a) * d - 0.05, 0.07, n % 3 ? '#e9e2c0' : '#d9b85c');
      }
    },
    bush(ctx) {
      oval(ctx, 0.12, 0.18, 0.8, 0.7, 'rgba(30,34,18,.35)');
      for (let n = 0; n < 9; n++) {
        const a = n * 2.4;
        disc(ctx, Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.34, n % 2 ? '#5c6c3c' : '#687a45');
      }
      for (let n = 0; n < 5; n++) disc(ctx, Math.cos(n * 2.1) * 0.3 - 0.1, Math.sin(n * 2.1) * 0.3 - 0.12, 0.15, '#86965a');
    },
    pebbles(ctx) {
      for (const [x, y, r] of [[-0.3, 0.1, 0.24], [0.25, -0.15, 0.18], [0.2, 0.35, 0.13]]) {
        disc(ctx, x + 0.05, y + 0.07, r, 'rgba(40,36,24,.4)');
        disc(ctx, x, y, r, '#a9a48f');
        disc(ctx, x - 0.04, y - 0.05, r * 0.55, '#c6c1ab');
      }
    },
    arrowBox(ctx) { // an open crate, arrows standing in it feathers up
      const box = (x, y, w, h, fill) => { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); };
      box(-0.72, -0.44, 1.62, 1.12, 'rgba(0,0,0,.3)');
      box(-0.85, -0.6, 1.7, 1.2, '#2a1e13');
      box(-0.78, -0.53, 1.56, 1.06, '#a87b45');
      box(-0.78, -0.53, 1.56, 0.1, '#c99b60');
      box(-0.62, -0.38, 1.24, 0.76, '#33251a');
      for (let n = 0; n < 15; n++) {
        const x = -0.48 + n % 5 * 0.24;
        const y = -0.24 + Math.floor(n / 5) * 0.24;
        line(ctx, x - 0.055, y, x + 0.055, y, 0.08, '#f4efdc');
        line(ctx, x, y - 0.055, x, y + 0.055, 0.08, n % 3 ? '#f4efdc' : '#c8503c');
      }
      for (const x of [-0.78, 0.68]) for (const y of [-0.53, 0.43]) box(x, y, 0.1, 0.1, '#4b3320');
    }
  };

  // A canvas of frames, each `cell` pixels square and `reach` from centre to edge.
  function frames(cell, reach, painters) {
    const canvas = document.createElement('canvas');
    canvas.width = cell * COLUMNS;
    canvas.height = cell * ROWS;
    const ctx = canvas.getContext('2d');
    const scale = cell / 2 / reach;
    painters.forEach((paint, n) => {
      ctx.save();
      ctx.beginPath(); // keeps oversized artwork out of its neighbours
      ctx.rect(n % COLUMNS * cell, Math.floor(n / COLUMNS) * cell, cell, cell);
      ctx.clip();
      ctx.translate((n % COLUMNS + 0.5) * cell, (Math.floor(n / COLUMNS) + 0.5) * cell);
      ctx.scale(scale, scale);
      paint(ctx);
      ctx.restore();
    });
    return canvas;
  }

  // Reports units whose look names artwork that doesn't exist.
  function checkLooks() {
    for (const unit of SA.units.all()) {
      for (const [field, set] of [['shape', SA.art.shapes], ['weapon', SA.art.weapons]]) {
        if (!Object.hasOwn(set, unit.look[field])) {
          SA.reportError(`Unit "${unit.id}".look.${field}: "${unit.look[field]}" does not exist (known: ${Object.keys(set).join(', ')})`);
          unit.look[field] = field === 'shape' ? 'round' : 'none';
        }
      }
    }
  }

  SA.sprites = {
    REACH, COLUMNS, ROWS, checkLooks, drawUnit,
    decor: Object.fromEntries(Object.keys(DECOR).map((name, n) => [name, n])),
    roles: (unit) => (unit.attack.carrierPer > 0 ? [0, 1, 2, 3] : [0, 3]), // those drawUnit can be asked for
    unitSheet: (unit, team, cell, role, worn) => frames(cell, unit.radius * REACH,
      FRAMES.map((pose) => (ctx) => drawUnit(ctx, unit, SA.teamColours[team], pose, role, worn))),
    decorSheet: (cell) => frames(cell, 1, Object.values(DECOR))
  };
})();
