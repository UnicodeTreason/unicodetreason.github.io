// Stands in for GlView where WebGL2 is missing. Plainer, and slow for big armies.
SA.CanvasView = class {
  constructor(ctx) {
    this.ctx = ctx;
    this.sheets = new Map();
    this.ground = document.createElement('canvas');
    this.groundCtx = this.ground.getContext('2d');
  }

  // A unit's sheet, or the plants and stones if unit is null.
  sheet(unit, team, cell, role = 0, { wears, shield } = unit || {}) {
    const key = unit ? `${unit.id}|${team}|${cell}|${role}|${wears}|${shield}` : 'decor';
    if (!this.sheets.has(key)) {
      this.sheets.set(key, unit ? SA.sprites.unitSheet(unit, team, cell, role, { wears, shield }) : SA.sprites.decorSheet(cell));
    }
    return this.sheets.get(key);
  }

  // One frame of a sheet, turned to (fx, fy) and reaching (hx, hy) pixels.
  stamp(ctx, sheet, frame, x, y, fx, fy, hx, hy) {
    const cell = sheet.width / SA.sprites.COLUMNS;
    ctx.setTransform(fx, fy, -fy, fx, x, y);
    ctx.drawImage(sheet, frame % SA.sprites.COLUMNS * cell, Math.floor(frame / SA.sprites.COLUMNS) * cell, cell, cell, -hx, -hy, hx * 2, hy * 2);
  }

  // The dead are painted onto the ground once, so they cost nothing later.
  updateGround(scene, sim) {
    const { groundCtx: g } = this;
    const { base, scale } = scene.paint;
    if (this.sim !== sim) {
      this.sim = sim;
      this.painted = 0;
      this.ground.width = base.width; // also resets the transform
      this.ground.height = base.height;
      g.drawImage(base, 0, 0);
    }
    for (; this.painted < sim.deathCount; this.painted++) {
      const i = sim.deaths[this.painted];
      const half = sim.radius[i] * SA.sprites.REACH * scale;
      this.stamp(g, this.sheet(sim.kinds[sim.kind[i]].unit, sim.team[i], 32, scene.role[i], sim.kinds[sim.kind[i]]), 6,
        sim.x[i] * scale, sim.y[i] * scale, Math.cos(i * 2.4), Math.sin(i * 2.4), half, half);
    }
  }

  draw(scene, sim, blend) {
    const { ctx } = this;
    const { camera, ratio, field } = scene;
    this.updateGround(scene, sim);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = '#33372b';
    ctx.fillRect(0, 0, camera.viewW, camera.viewH);
    ctx.drawImage(this.ground, camera.screenX(0), camera.screenY(0), field.w * camera.scale, field.h * camera.scale);
    this.drawBatch(scene, scene.under);

    const scale = camera.scale * ratio;
    const originX = camera.viewW * ratio / 2 - camera.x * scale;
    const originY = camera.viewH * ratio / 2 - camera.y * scale;
    const looks = sim.kinds.map((kind) => {
      const half = Math.max(kind.unit.radius * scale, scene.smallest * ratio) * SA.sprites.REACH;
      const cell = Math.max(32, Math.min(256, 2 ** Math.ceil(Math.log2(half * 2))));
      return { half, sheets: half < 7 ? null
        : Object.fromEntries(SA.sprites.roles(kind.unit).map((role) => [role, [0, 1].map((team) => this.sheet(kind.unit, team, cell, role, kind))])) };
    });
    for (let i = 0; i < sim.count; i++) {
      const state = scene.state[i];
      if (state === 2 || state === 3) continue;
      const { half, sheets } = looks[sim.kind[i]];
      const x = (sim.prevX[i] + (sim.x[i] - sim.prevX[i]) * blend) * scale + originX;
      const y = (sim.prevY[i] + (sim.y[i] - sim.prevY[i]) * blend) * scale + originY;
      if (x < -half || y < -half || x > ctx.canvas.width + half || y > ctx.canvas.height + half) continue;
      if (!sheets) {
        const s = half / SA.sprites.REACH * 1.8;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = state === 1 ? '#d9cdbb' : SA.teamColours[sim.team[i]].main;
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
        continue;
      }
      const moving = Math.abs(sim.x[i] - sim.prevX[i]) + Math.abs(sim.y[i] - sim.prevY[i]) > 0.015;
      const stride = (sim.tick + i * 5) >> 3 & 1;
      const frame = state === 1 ? 4 + stride : scene.now - sim.lastAttack[i] < 8 ? 3 : state === 5 ? 7 : moving ? 1 + stride : 0;
      const role = state === 4 ? 2 : scene.role[i];
      this.stamp(ctx, sheets[role][sim.team[i]], frame, x, y, sim.faceX[i], sim.faceY[i], half, half);
    }
    this.drawBatch(scene, scene.over);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  drawBatch({ camera, ratio }, { data, count }) {
    const { ctx } = this;
    const scale = camera.scale * ratio;
    for (let k = 0, o = 0; k < count; k++, o += SA.Batch.STRIDE) {
      const x = camera.screenX(data[o]) * ratio;
      const y = camera.screenY(data[o + 1]) * ratio;
      const c = Math.cos(data[o + 2]);
      const s = Math.sin(data[o + 2]);
      const hl = data[o + 3] * scale;
      const hw = data[o + 4] * scale;
      ctx.globalAlpha = data[o + 9];
      if (data[o + 5] >= 0) { this.stamp(ctx, this.sheet(null, 0, 64), data[o + 5], x, y, c, s, hl, hw); continue; }
      ctx.setTransform(c, s, -s, c, x, y);
      ctx.fillStyle = `rgb(${data[o + 6] * 255},${data[o + 7] * 255},${data[o + 8] * 255})`;
      ctx.fillRect(-hl, -hw, hl * 2, hw * 2);
    }
    ctx.globalAlpha = 1;
  }
};
