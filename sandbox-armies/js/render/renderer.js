// Draws a Sim. Reads it, never changes it. This file works out what is on the
// field; GlView (or CanvasView without WebGL2) puts it on the screen. Overlays
// and banners go on a 2D canvas of their own on top.
(function () {
  const PUFFS = 6000;           // most puffs of dust at once
  const CRATERS = 200;          // most craters remembered
  const PUFF = ['x', 'y', 'vx', 'vy', 'born', 'life', 'size', 'shade'].length;
  const BOX = 1.6;              // metres from the middle of an arrow box to its edge
  const WEAR_EVERY = 6;         // ticks between new pictures of the trampled ground
  const DANGER = 12;            // metres; soldiers this near a falling arrow lift their shields
  const TAU = Math.PI * 2;

  // A growing list of flat things to draw, ten numbers each.
  SA.Batch = class {
    static STRIDE = 10;

    constructor() {
      this.count = 0;
      this.data = new Float32Array(1024 * SA.Batch.STRIDE);
    }

    // frame is a decor frame, or -1 for a plain bar. Sizes are from centre to edge, in metres.
    add(x, y, angle, halfLength, halfWidth, frame, r, g, b, a) {
      let o = this.count++ * SA.Batch.STRIDE;
      if (o === this.data.length) {
        const bigger = new Float32Array(o * 2);
        bigger.set(this.data);
        this.data = bigger;
      }
      const d = this.data;
      d[o++] = x; d[o++] = y; d[o++] = angle; d[o++] = halfLength; d[o++] = halfWidth;
      d[o++] = frame; d[o++] = r; d[o++] = g; d[o++] = b; d[o] = a;
    }
  };

  SA.Renderer = class {
    constructor(canvas, camera) {
      this.canvas = canvas;
      this.camera = camera;
      this.showBanners = true;
      this.ratio = 1;
      this.smallest = 1.5;       // pixels; the least radius a man is drawn with
      this.sim = this.field = null;
      this.version = 0;          // goes up whenever the men must be read again
      this.wearVersion = 0;
      this.now = 0;              // battle time of this frame, in ticks
      this.lastFrame = 0;
      this.under = new SA.Batch();
      this.over = new SA.Batch();
      this.banners = new SA.Banners();
      this.puffs = new Float32Array(PUFFS * PUFF);
      this.craters = new Float32Array(CRATERS * 3);
      this.state = new Uint8Array(0);

      this.top = document.createElement('canvas');
      this.top.className = 'overlay';
      this.top.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
      canvas.after(this.top);
      this.ctx = this.top.getContext('2d');
      try { this.gl = new SA.GlView(canvas); } catch (error) {
        console.warn(`Drawing without WebGL2: ${error.message}`);
      }
    }

    resize(width, height, ratio) {
      this.ratio = ratio;
      for (const canvas of [this.canvas, this.top]) {
        canvas.width = Math.max(1, Math.round(width * ratio));
        canvas.height = Math.max(1, Math.round(height * ratio));
      }
      this.camera.resize(width, height);
    }

    reset(sim) {
      this.sim = sim;
      this.tick = -1;
      if (this.field !== sim.field) {
        this.field = sim.field;
        this.paint = SA.paintGround(sim.field);
        this.wear = new Uint8Array(sim.field.w * sim.field.h * 2); // trampling, blood
      } else this.wear.fill(0);
      this.wearVersion++;
      if (this.state.length < sim.count) {
        this.state = new Uint8Array(sim.count); // 0 fighting, 1 running away, 2 dead, 3 gone, 4 bringing arrows, 5 shield overhead
        this.hurt = new Int32Array(sim.count);  // tick each was last wounded
        this.hp = new Float64Array(sim.count);
      }
      this.state.fill(0);
      if (this.hurt) {
        this.hurt.fill(-1000);
        this.hp.set(sim.hp);
      }
      // What each is drawn as: see SA.sprites. Arrow runners keep that look even if they turn to fighting.
      this.role = Uint8Array.from(sim.carrier, (carrier, i) => (sim.captain[i] === 1 ? 3 : carrier));
      this.runners = new Float64Array(sim.squads.length * 3); // for each squad: how many, sum of x, sum of y
      this.puffs.fill(0);
      this.nextPuff = 0;
      this.impactsSeen = sim.impactCount;
      this.stoppedSeen = sim.stoppedCount;
      this.underFire = [0, 1].map(() => new Uint8Array((Math.ceil(sim.field.w / DANGER) + 2) * (Math.ceil(sim.field.h / DANGER) + 2)));
      this.craterCount = 0;
    }

    puff(x, y, vx, vy, life, size, shade) {
      const p = this.puffs;
      let o = this.nextPuff * PUFF;
      this.nextPuff = (this.nextPuff + 1) % PUFFS;
      p[o++] = x; p[o++] = y; p[o++] = vx; p[o++] = vy;
      p[o++] = this.tick; p[o++] = life; p[o++] = size; p[o] = shade;
    }

    // Marks where arrows are about to land among each side's men. Returns the
    // number of columns of the map, which has a spare cell all the way round.
    findFire(sim) {
      const { underFire } = this;
      const cols = Math.ceil(sim.field.w / DANGER) + 2;
      const p = sim.shots;
      for (const map of underFire) map.fill(0);
      for (let s = 0; s < p.count; s++) {
        const x = p.toX[s];
        const y = p.toY[s];
        if (x < 0 || y < 0 || x >= sim.field.w || y >= sim.field.h) continue;
        const cell = (Math.floor(y / DANGER) + 1) * cols + Math.floor(x / DANGER) + 1;
        const map = underFire[1 - p.team[s]];
        for (const row of [-cols, 0, cols]) for (let c = -1; c <= 1; c++) map[cell + row + c] = 1;
      }
      return cols;
    }

    // Once per new tick: who is hurt, dead or running, and the marks they leave.
    gather(sim) {
      this.tick = sim.tick;
      this.version++;
      const { state, hurt, hp, wear, runners } = this;
      runners.fill(0);
      const { w, h } = this.field;
      const { x, y, prevX, prevY, tick, shield } = sim;
      const cols = this.findFire(sim);
      for (let i = 0; i < sim.count; i++) {
        if (sim.alive[i] === 0) {
          if ((state[i] & 3) < 2 || tick === 0) {
            state[i] = sim.fled[i] ? 3 : 2;
            if (state[i] === 2) this.stain(x[i], y[i], sim.radius[i] > 0.6 ? 150 : 80);
          }
          continue;
        }
        const running = sim.routing[i];
        state[i] = running || (sim.carrier[i] && sim.arrows[i] > 0 ? 4 : 0);
        if (shield[i] === 1 && state[i] === 0 &&
            this.underFire[sim.team[i]][(Math.floor(y[i] / DANGER) + 1) * cols + Math.floor(x[i] / DANGER) + 1] === 1 &&
            SA.armour.raised(sim, i)) state[i] = 5;
        if (running) {
          const s = sim.squad[i] * 3;
          runners[s]++;
          runners[s + 1] += x[i];
          runners[s + 2] += y[i];
        }
        if (sim.hp[i] < hp[i]) hurt[i] = tick - 1;
        hp[i] = sim.hp[i];

        // A different eighth of the men mark the ground and kick up dust each tick.
        const roll = Math.imul(i ^ Math.imul(tick, 40503), 0x9e3779b1) >>> 0;
        if (roll & 7) continue;
        const dx = x[i] - prevX[i];
        const dy = y[i] - prevY[i];
        const moved = dx * dx + dy * dy;
        const struck = tick - hurt[i] < 6;
        if (!struck && moved < 0.0004) continue;
        // A metre or so to one side, so files of men don't draw lines.
        const wx = x[i] + (roll >>> 19 & 3) - 1.5;
        const wy = y[i] + (roll >>> 21 & 3) - 1.5;
        const cell = (Math.min(h - 1, Math.max(0, wy | 0)) * w + Math.min(w - 1, Math.max(0, wx | 0))) * 2;
        const most = struck ? 255 : 95;
        if (wear[cell] < most) wear[cell] = Math.min(most, wear[cell] + (struck ? 16 : 3));

        const chance = (roll >>> 3 & 255) / 256;
        const horse = sim.radius[i] > 0.6 && moved > 0.018;
        if (chance < (horse ? 0.5 : struck ? 0.22 : running ? 0.14 : 0)) {
          const side = (roll >>> 11 & 255) / 128 - 1;
          this.puff(x[i] - dx * 4, y[i] - dy * 4 + side * 0.4, dx * 0.15 + side * 0.006, dy * 0.15 - 0.012,
            26 + side * 8, (horse ? 1.5 : 0.85) + side * 0.25, 1);
        }
      }
      if (tick % WEAR_EVERY === 0) this.wearVersion++;

      // A fleck where an arrow was turned aside.
      this.stoppedSeen = Math.max(this.stoppedSeen, sim.stoppedCount - sim.stopped.length);
      for (; this.stoppedSeen < sim.stoppedCount; this.stoppedSeen++) {
        const at = sim.stopped[this.stoppedSeen % sim.stopped.length];
        this.puff(at.x, at.y - 0.3, 0, -0.015, 8, 0.45, 1.25);
      }

      this.impactsSeen = Math.max(this.impactsSeen, sim.impactCount - sim.impacts.length);
      for (; this.impactsSeen < sim.impactCount; this.impactsSeen++) {
        const hit = sim.impacts[this.impactsSeen % sim.impacts.length];
        this.craters.set([hit.x, hit.y, hit.radius * 0.55], this.craterCount++ % CRATERS * 3);
        for (let k = 0; k < 16; k++) {
          const angle = k * 2.4;
          const out = 0.03 + (k % 5) * 0.022;
          this.puff(hit.x, hit.y, Math.cos(angle) * out, Math.sin(angle) * out - 0.02, 24 + k % 4 * 8, 1.2 + k % 3 * 0.5, k % 3 ? 0.62 : 0.9);
        }
      }
    }

    // Blood soaks into a few square metres around the fallen.
    stain(x, y, amount) {
      const { w, h } = this.field;
      for (let k = 0; k < 5; k++) {
        const cx = Math.floor(x) + (k === 1) - (k === 2);
        const cy = Math.floor(y) + (k === 3) - (k === 4);
        if (cx < 0 || cy < 0 || cx >= w || cy >= h) continue;
        const cell = (cy * w + cx) * 2;
        const share = k ? 0.35 : 1;
        this.wear[cell] = Math.min(255, this.wear[cell] + amount * share * 0.6);
        this.wear[cell + 1] = Math.min(255, this.wear[cell + 1] + amount * share);
      }
    }

    // blend: 0 = last tick's positions, 1 = this tick's.
    draw(sim, blend, drawOverlay) {
      const time = performance.now() / 1000;
      const seconds = Math.min(0.1, time - this.lastFrame);
      this.lastFrame = time;
      const { ctx, camera, ratio } = this;
      camera.update(seconds);
      if (sim !== this.sim) this.reset(sim);
      if (sim.tick !== this.tick) this.gather(sim);
      this.now = sim.tick - 1 + blend;

      this.under.count = this.over.count = 0;
      this.addGroundThings();
      this.addPuffs();
      this.addShots(sim);

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.top.width, this.top.height);
      if (this.gl && !this.gl.lost) this.gl.draw(this, sim, blend);
      else (this.flat = this.flat || new SA.CanvasView(ctx)).draw(this, sim, blend);

      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      if (drawOverlay) drawOverlay(ctx, camera, blend);
      if (this.showBanners) this.banners.draw(ctx, camera, sim, this.runners, seconds, time);
    }

    // Sets the part of the field in view, with a margin in metres.
    findView(margin) {
      const { camera } = this;
      this.x0 = camera.fieldX(0) - margin;
      this.x1 = camera.fieldX(camera.viewW) + margin;
      this.y0 = camera.fieldY(0) - margin;
      this.y1 = camera.fieldY(camera.viewH) + margin;
    }

    inView(x, y) { return x > this.x0 && x < this.x1 && y > this.y0 && y < this.y1; }

    addGroundThings() {
      const { under, craters, camera } = this;
      this.findView(4);
      for (let k = Math.min(this.craterCount, CRATERS) - 1; k >= 0; k--) {
        const o = k * 3;
        if (this.inView(craters[o], craters[o + 1])) under.add(craters[o], craters[o + 1], k, craters[o + 2], craters[o + 2], SA.sprites.decor.crater, 1, 1, 1, 0.9);
      }
      this.addArrowBoxes();
      const shown = Math.min(1, (camera.scale - 2) / 3); // plants fade in as you come closer
      if (shown <= 0) return;
      const { props } = this.paint;
      for (let k = 0; k < props.length; k += 4) {
        if (this.inView(props[k], props[k + 1])) under.add(props[k], props[k + 1], 0, props[k + 2], props[k + 2], props[k + 3], 1, 1, 1, shown);
      }
    }

    // Never too small to make out, but gone when a squad is only a smudge.
    addArrowBoxes() {
      const { under, camera } = this;
      const shown = Math.min(1, (camera.scale - 1.3) / 0.7);
      if (shown <= 0) return;
      const size = Math.max(BOX, 6 / camera.scale);
      for (const { box, id } of this.sim.squads) {
        if (box && this.inView(box.x, box.y)) under.add(box.x, box.y, (id % 5 - 2) * 0.12, size, size, SA.sprites.decor.arrowBox, 1, 1, 1, shown);
      }
    }

    addPuffs() {
      const { puffs, over, now } = this;
      this.findView(4);
      for (let o = 0; o < puffs.length; o += PUFF) {
        const life = puffs[o + 5];
        const age = now - puffs[o + 4];
        if (age < 0 || age >= life) continue;
        const x = puffs[o] + puffs[o + 2] * age;
        const y = puffs[o + 1] + puffs[o + 3] * age;
        if (!this.inView(x, y)) continue;
        const t = age / life;
        const size = puffs[o + 6] * (0.5 + t);
        const shade = puffs[o + 7];
        over.add(x, y, o, size, size, SA.sprites.decor.puff, 0.86 * shade, 0.79 * shade, 0.62 * shade, 0.6 * (1 - t));
      }
    }

    addShots(sim) {
      const { over, now, camera } = this;
      const p = sim.shots;
      const pixel = 1 / camera.scale;
      const length = Math.max(0.55, 1.9 * pixel);
      const width = Math.max(0.05, 0.5 * pixel);
      // Thousands at once from afar should be a haze, not a black cloud.
      const crowd = Math.max(Math.min(1, camera.scale / 6), Math.min(1, Math.sqrt(3000 / p.count)));
      const strength = Math.min(0.9, 0.2 + camera.scale * 0.12) * crowd;
      this.findView(12);
      for (let s = 0; s < p.count; s++) {
        const t = Math.max(0, Math.min(1, (now - p.launched[s]) / (p.lands[s] - p.launched[s])));
        const dx = p.toX[s] - p.fromX[s];
        const dy = p.toY[s] - p.fromY[s];
        const x = p.fromX[s] + dx * t;
        const groundY = p.fromY[s] + dy * t;
        if (!this.inView(x, groundY)) continue;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const height = dist * 0.64 * t * (1 - t); // the arc is shown as a shift up the screen
        const y = groundY - height;
        if (sim.kinds[p.kind[s]].attack.projectileLook === 'stone') {
          const size = Math.max(0.5, 2 * pixel) * (1 + height * 0.025);
          over.add(x + height * 0.2, groundY, 0, size, size, SA.sprites.decor.puff, 0, 0, 0, 0.75);
          over.add(x, y, now * 0.3 + s, size, size, SA.sprites.decor.stone, 1, 1, 1, 1);
          continue;
        }
        if (camera.scale > 2) over.add(x + height * 0.2, groundY, Math.atan2(dy, dx), length * 0.8, width, -1, 0, 0, 0, 0.16);
        // Points along the arc.
        over.add(x, y, Math.atan2(dy - dist * 0.64 * (1 - 2 * t), dx), length, width, -1, 0.25, 0.18, 0.11, strength);
      }
    }
  };
})();
