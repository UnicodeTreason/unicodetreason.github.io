// Endless city generator + world entities. The generation algorithm follows
// Sequence.hx from the released source (Flash version, 2024 HaxeFlixel port):
// every dimension is derived from the runner's speed at the moment the
// building is made.
window.World = (function () {
  var CFG = window.CFG;
  var T = CFG.TILE;

  function Building(index) {
    this.index = index;
    this.type = 'roof';
    this.x = 0; this.y = 0; this.width = 0; this.height = 0;
    // seqY/seqHeight: state used to size the NEXT building (a collapsing
    // building is recorded as already half-sunk, per the original).
    this.seqY = 0; this.seqHeight = 0;
    this.obstacles = [];
    this.doves = [];
    this.hallHeight = 0;
    this.windows = [];      // hallway end windows (breakable)
    this.bomb = null;
    this.sinkVel = 0;
    this.sinking = false;
    this.craneSide = true;
    this.craneCx = 0;
    this.roofShape = 'flat';
    this.blockIndent = 0; this.blockRh = 0;
    this.slopeRh = 0;
    this.deco = [];
    this.fireEscape = false;
    this.wallVariant = U.randInt(1, 4);
    this.windowVariant = U.randInt(1, 4);
    this.roofVariant = U.randInt(1, 5);
    this.hasCracks = false;
    this.antenna = false;
  }

  var W = {
    buildings: [],
    curIndex: 0,
    nextIndex: 0,
    nextType: 0,
    particles: [],   // shards, gibs, dust
    flash: 0,        // white flash timer (bomb aftermath)
    shakeX: 0, shakeY: 0, shakeT: 0, shakeMag: 0,

    reset: function () {
      this.buildings = [];
      this.particles = [];
      this.curIndex = 0;
      this.nextIndex = U.randInt(CFG.FIRST_SPECIAL_MIN, CFG.FIRST_SPECIAL_MAX);
      this.nextType = 1; // first special is a collapsing building, as in the original
      this.flash = 0;
      this.shakeT = 0;
      this.makeNext(null, CFG.RUN_START);
      this.makeNext(this.buildings[0], CFG.RUN_START);
    },

    // ---- generation (faithful to Sequence.resetSeq) ----
    makeNext: function (prev, speed) {
      var jumpLimit = Math.min(CFG.JUMP_LIMIT_MAX, speed / CFG.JUMP_LIMIT_DIV);
      var b = new Building(this.curIndex);
      var types = ['hallway', 'collapse', 'bomb', 'crane'];
      var type = 'roof';

      if (this.curIndex === this.nextIndex) {
        type = types[this.nextType];
        this.nextIndex += U.randInt(CFG.SPECIAL_GAP_MIN, CFG.SPECIAL_GAP_MAX);
        this.nextType = U.randInt(0, 3);
      }

      if (this.curIndex === 0) {
        // Fixed start: the office hallway the runner begins in.
        b.x = -4 * T; b.y = 5 * T; b.width = 60 * T; b.height = CFG.GROUND_Y - b.y;
        type = 'hallway';
      } else if (this.curIndex === 1) {
        b.x = prev.x + prev.width + 8 * T;
        b.y = 15 * T;
        b.height = CFG.GROUND_Y - b.y;
        b.width = 42 * T;
      }

      b.type = type;

      var hallHeight = 0;
      if (type === 'hallway') {
        hallHeight = speed > 640 ? 6 : speed > 480 ? 5 : speed > 320 ? 4 : 3;
        b.hallHeight = hallHeight * T;
      }

      // Gap, sized from speed. One random number (fg) sets both the gap and
      // how far the next roof may rise, so a wide gap never pairs with a climb.
      var maxGap = Math.floor(((speed * 0.75) / T) * 0.75);
      var minGap = Math.floor(maxGap * 0.4);
      var fg = Math.random();
      var gap = Math.floor(minGap + fg * (maxGap - minGap));
      if (type === 'hallway' && gap > CFG.HALL_GAP_MAX) gap = CFG.HALL_GAP_MAX;

      var minW = CFG.SCREEN_TILES - gap;
      if (speed < CFG.RUN_MAX * 0.8 && minW < CFG.MIN_W_SLOW) minW = CFG.MIN_W_SLOW;
      else if (minW < CFG.MIN_W_FAST) minW = CFG.MIN_W_FAST;
      var maxW = minW * 2;

      var maxJ = 0;
      var maxDrop = 0;
      if (prev) {
        maxJ = Math.floor(prev.seqY / T - 2 - hallHeight);
        var mpj = Math.floor(6 * jumpLimit / CFG.JUMP_LIMIT_MAX);
        if (maxJ > mpj) maxJ = mpj;
        if (maxJ > 0) maxJ = Math.ceil(maxJ * (1 - fg));
        maxDrop = Math.floor(prev.seqHeight / T - 1);
        if (maxDrop > 10) maxDrop = 10;
      }

      if (this.curIndex > 1) {
        b.x = prev.x + prev.width + gap * T;
        var lo = Math.min(0, maxDrop - maxJ);
        var hi = Math.max(0, maxDrop - maxJ);
        var drop = U.randInt(lo, hi);
        if (drop === 0) drop = -1; // a zero change becomes a one-tile rise
        b.y = prev.seqY + drop * T;
        b.height = CFG.GROUND_Y - b.y;
        b.width = Math.floor(U.rand(minW, maxW + minW)) * T;
      }

      // Fairness checks: an unfair special becomes a plain roof.
      if ((type === 'collapse' && b.width / b.height > speed / CFG.COLLAPSE_CHECK) ||
          (type === 'bomb' && b.width < speed) ||
          (type === 'crane' && (b.height < CFG.CRANE_MIN_H || b.width < CFG.CRANE_MIN_W))) {
        type = 'roof';
        b.type = 'roof';
        this.nextIndex = this.curIndex + 1;
      }

      if (type === 'crane') {
        b.width = Math.floor(b.width / 32) * 32;
        b.craneSide = Math.random() < 0.5;
        b.craneCx = Math.max(128, Math.floor(b.width * 0.35));
      }

      b.seqY = b.y;
      b.seqHeight = b.height;

      // Roof shape + dressing for plain/collapse/bomb roofs.
      if (type === 'roof' || type === 'collapse' || type === 'bomb') {
        if (prev && b.y > prev.seqY) b.antenna = true;
        var rt = Math.random();
        if (rt < 0.2) {
          b.roofShape = 'flat';
        } else if (rt < 0.6) {
          b.roofShape = 'block';
          b.blockIndent = Math.floor(2 + Math.random() * (b.width / T) / 4);
          b.blockRh = U.randInt(1, 5);
        } else {
          b.roofShape = 'slope';
          b.slopeRh = b.width < 12 * T ? 1 : U.randInt(1, 5);
        }
        b.deco = this.makeDeco(b);
        b.fireEscape = Math.random() < 0.5;
      }

      if (type === 'collapse') b.hasCracks = true;

      // Doves on 35% of non-hallway buildings.
      if (type !== 'hallway' && U.chance(CFG.DOVE_CHANCE)) {
        var n = Math.floor((b.width / 120) * U.rand(2, 14));
        for (var d = 0; d < n; d++) {
          b.doves.push({
            x: b.x + U.randInt(0, Math.max(1, b.width - 8)),
            y: b.y - 8,
            state: 'perch', vx: 0, vy: 0, flap: Math.random() * 10,
          });
        }
      }

      // Bomb: falls when the runner is within a screen's width.
      if (type === 'bomb') {
        b.bomb = { cx: b.x + b.width / 2, roofY: b.y, y: -64, vy: 800, state: 'wait', angle: 0 };
      }

      // Obstacles.
      if (type === 'roof' && this.curIndex > 1) {
        for (var i = 0; i < 3; i++) {
          if (U.chance(15)) {
            b.obstacles.push(this.makeObstacle(b.x + b.width / 8 + Math.random() * (b.width / 2), b.y));
          }
        }
      }
      if (type === 'hallway') {
        if (this.curIndex === 0) {
          b.obstacles.push(this.makeObstacle(32 * T, b.y));
          b.obstacles.push(this.makeObstacle(48 * T, b.y));
        } else {
          for (var h = 0; h < 3; h++) {
            if (U.chance(65)) {
              b.obstacles.push(this.makeObstacle(b.x + b.width / 8 + Math.random() * (b.width / 2), b.y));
            }
          }
        }
        // Breakable windows at each end.
        b.windows.push({ x: b.x + 1, y: b.y, h: b.hallHeight, broken: false });
        b.windows.push({ x: b.x + b.width - 9, y: b.y, h: b.hallHeight, broken: false });
        // Doors along the back wall.
        b.doors = [];
        for (var dI = 1; dI < Math.floor((b.width / T - 3) / 4); dI++) {
          if (U.chance(65)) b.doors.push({ x: b.x + dI * T * 4 - T, variant: U.randInt(0, 3) });
        }
      }

      // A collapsing building is recorded as already sunk by half its width
      // (in tiles), at most its height less a tile, before sizing the next.
      if (type === 'collapse') {
        var cd = Math.floor((b.width / T) * 0.5);
        if (cd > b.height / T - 1) cd = Math.floor(b.height / T - 1);
        b.seqY += cd * T;
        b.seqHeight -= cd * T;
      }

      this.curIndex++;
      this.buildings.push(b);
      return b;
    },

    makeObstacle: function (x, y) {
      return {
        x: x, y: y, variant: U.randInt(0, 3),
        hit: false, vx: 0, vy: 0, angle: 0, spin: 0,
      };
    },

    makeDeco: function (b) {
      var deco = [];
      var topY = b.y;
      var topW = b.width;
      var topX = b.x;
      if (b.roofShape === 'block') {
        topY = b.y - b.blockRh * T;
        topX = b.x + b.blockIndent * T;
        topW = b.width - b.blockIndent * 2 * T;
      } else if (b.roofShape === 'slope') {
        topY = b.y - b.slopeRh * T;
        topX = b.x + (b.slopeRh + 1) * T;
        topW = b.width - 2 * (b.slopeRh + 1) * T;
      }
      if (topW < 32) return deco;
      // AC units
      for (var i = 0; i < Math.floor(topW / 40); i++) {
        if (U.chance(30)) deco.push({ kind: 'ac', x: topX + T + 40 * i, y: topY });
      }
      if (Math.random() < 0.5) {
        // Pipes + antennas
        for (var p = 0; p < Math.floor(topW / 100); p++) {
          if (U.chance(35)) deco.push({ kind: 'pipe', x: topX + T + 100 * p, y: topY });
        }
        if (Math.random() < 0.5) {
          for (var a = 0; a < Math.floor((topW - 32) / 16); a++) {
            if (U.chance(30)) deco.push({ kind: 'antenna', x: topX + T + 16 * a, y: topY, h: U.randInt(20, 44) });
          }
        }
      } else {
        // Skylights, roof access, water reservoirs
        for (var s = 0; s < Math.floor(topW / 140); s++) {
          if (U.chance(50)) deco.push({ kind: 'skylight', x: topX + T + 140 * s, y: topY });
        }
        for (var acc = 0; acc < Math.floor(topW / 200); acc++) {
          if (U.chance(25)) deco.push({ kind: 'access', x: topX + T + 200 * acc, y: topY });
        }
        for (var r = 0; r < Math.floor(topW / 200); r++) {
          if (U.chance(50)) deco.push({ kind: 'reservoir', x: topX + T + 200 * r, y: topY });
        }
      }
      if (U.chance(40)) deco.push({ kind: 'fence', x: topX + 32, y: topY, w: Math.floor((topW / 32 - 1) * 32) });
      return deco;
    },

    // ---- per-frame update ----
    update: function (dt, player, camX) {
      var bs = this.buildings;

      // Generate ahead, recycle behind.
      var last = bs[bs.length - 1];
      if (last.x + last.width < camX + CFG.VIEW_W + 96) {
        this.makeNext(last, player.speed);
      }
      while (bs.length > 1 && bs[0].x + bs[0].width + 64 < camX) {
        bs.shift();
      }

      for (var i = 0; i < bs.length; i++) {
        var b = bs[i];

        // Collapsing building starts sinking when the runner reaches it.
        if (b.type === 'collapse' && !b.sinking && player.x > b.x) {
          b.sinking = true;
          b.sinkVel = 60;
          SFX.crumble();
          this.shake(0.005, 3);
        }
        if (b.sinking) {
          b.sinkVel = Math.min(300, b.sinkVel + 40 * dt);
          b.y += b.sinkVel * dt;
          b.height = CFG.GROUND_Y - b.y;
          if (Math.random() < dt * 20) {
            this.particles.push({
              kind: 'dust', x: b.x + Math.random() * b.width, y: b.y + U.rand(0, 20),
              vx: U.rand(-30, 30), vy: U.rand(-40, -10), life: U.rand(0.5, 1.2), t: 0, r: U.rand(3, 8),
            });
          }
        }

        // Bomb.
        if (b.bomb) {
          var bomb = b.bomb;
          if (bomb.state === 'wait' && player.x > bomb.cx - 480) {
            bomb.state = 'fall';
            SFX.bombLaunch();
          }
          if (bomb.state === 'fall') {
            bomb.y += bomb.vy * dt;
            if (bomb.y >= bomb.roofY - 24) {
              bomb.y = bomb.roofY - 24;
              bomb.state = 'landed';
              bomb.angle = U.rand(-60, 60);
              SFX.bombHit();
              this.shake(0.065, 0.15);
              for (var g = 0; g < 14; g++) {
                this.particles.push({
                  kind: 'gib', x: bomb.cx + U.rand(-32, 32), y: bomb.roofY,
                  vx: U.rand(-240, 240), vy: U.rand(-320, 0), spin: U.rand(-12, 12), angle: 0,
                  life: 3, t: 0,
                });
              }
            }
          }
        }

        // Obstacles knocked away after a hit.
        for (var o = 0; o < b.obstacles.length; o++) {
          var ob = b.obstacles[o];
          if (ob.hit) {
            ob.vy += 320 * dt;
            ob.x += ob.vx * dt;
            ob.y += ob.vy * dt;
            ob.angle += ob.spin * dt;
          }
        }

        // Doves.
        for (var d = 0; d < b.doves.length; d++) {
          var dove = b.doves[d];
          if (dove.state === 'perch') {
            if (Math.abs(player.x - dove.x) < 56) {
              dove.state = 'fly';
              dove.vx = player.speed * 0.55 + U.rand(0, 60);
              dove.vy = -U.rand(70, 130);
              SFX.dove();
            }
          } else {
            dove.flap += dt * 18;
            dove.x += dove.vx * dt;
            dove.y += dove.vy * dt;
            dove.vy -= 30 * dt;
          }
        }
      }

      // Particles.
      var ps = this.particles;
      for (var p = ps.length - 1; p >= 0; p--) {
        var pt = ps[p];
        pt.t += dt;
        if (pt.t > pt.life) { ps.splice(p, 1); continue; }
        if (pt.kind === 'gib' || pt.kind === 'shard') pt.vy += 800 * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        if (pt.spin) pt.angle += pt.spin * dt;
      }

      if (this.flash > 0) this.flash -= dt;
      if (this.shakeT > 0) {
        this.shakeT -= dt;
        this.shakeX = U.rand(-1, 1) * this.shakeMag * CFG.VIEW_W;
        this.shakeY = U.rand(-1, 1) * this.shakeMag * CFG.VIEW_H;
      } else { this.shakeX = 0; this.shakeY = 0; }
    },

    shake: function (mag, dur) {
      this.shakeMag = mag;
      this.shakeT = Math.max(this.shakeT, dur);
    },

    smashWindow: function (win, b) {
      win.broken = true;
      SFX.windowSmash();
      for (var i = 0; i < 10; i++) {
        this.particles.push({
          kind: 'shard', x: win.x + 4, y: win.y - Math.random() * win.h,
          vx: U.rand(20, 160), vy: U.rand(-120, 40), spin: U.rand(-10, 10), angle: 0,
          life: U.rand(0.4, 0.9), t: 0,
        });
      }
    },

    explode: function (bomb, b) {
      SFX.explode();
      this.flash = 0.5;
      this.shake(0.08, 0.3);
      for (var i = 0; i < 40; i++) {
        this.particles.push({
          kind: 'gib', x: bomb.cx + U.rand(-8, 8), y: bomb.y + 12,
          vx: U.rand(-200, 200), vy: U.rand(-360, -40), spin: U.rand(-14, 14), angle: 0,
          life: U.rand(1, 2.4), t: 0,
        });
      }
      // Aftermath: debris rains down over the whole scene.
      for (var j = 0; j < 60; j++) {
        this.particles.push({
          kind: 'gib', x: U.rand(0, CFG.VIEW_W), y: U.rand(-160, -10),
          vx: U.rand(-10, 10), vy: U.rand(60, 200), spin: U.rand(-8, 8), angle: 0,
          life: U.rand(2, 4), t: 0, screen: true,
        });
      }
    },

    // Collision rectangles for a building.
    solids: function (b) {
      var rects = [{ x: b.x, y: b.y, w: b.width + CFG.LEDGE_FORGIVE, h: b.height, b: b }];
      if (b.type === 'hallway') {
        // Ceiling: solid from above the world down to the hallway ceiling.
        rects.push({ x: b.x, y: -128, w: b.width, h: b.y - b.hallHeight + 128, b: b, ceiling: true });
      }
      return rects;
    },

    allSolids: function () {
      var out = [];
      for (var i = 0; i < this.buildings.length; i++) {
        var rects = this.solids(this.buildings[i]);
        for (var j = 0; j < rects.length; j++) out.push(rects[j]);
      }
      return out;
    },
  };

  return W;
})();