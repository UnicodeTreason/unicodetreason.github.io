// Game orchestration: states, camera, collisions, HUD, game over.
window.Game = (function () {
  var CFG = window.CFG;

  var G = {
    state: 'title', // title | play | over
    player: null,
    camX: 0,
    camY: 0,
    time: 0,
    deathT: 0,
    best: 0,
    distance: 0,
    newBest: false,

    init: function () {
      this.player = new window.Player();
      this.best = parseInt(localStorage.getItem('canabalt_best') || '0', 10) || 0;
      this.state = 'title';
      this.time = 0;
      Background.reset();
      World.reset();
      this.camX = this.player.x - CFG.PLAYER_SCREEN_X;
      this.camY = 60;
    },

    startRun: function () {
      this.player.reset();
      World.reset();
      Background.reset();
      this.deathT = 0;
      this.distance = 0;
      this.newBest = false;
      this.camX = this.player.x - CFG.PLAYER_SCREEN_X;
      this.camY = 60;
      this.state = 'play';
      SFX.start();
    },

    press: function () {
      SFX.unlock();
      if (this.state === 'title') {
        this.startRun();
        return;
      }
      if (this.state === 'over') {
        if (this.deathT > 0.35) this.startRun();
        return;
      }
      this.player.press();
    },

    release: function () {
      this.player.release();
    },

    update: function (dt) {
      this.time += dt;

      if (this.state === 'title') {
        Background.update(dt, this.camX, this.camY, 60);
        return;
      }

      if (this.state === 'over') {
        this.deathT += dt;
        Background.update(dt, this.camX, this.camY, 0);
        World.update(dt, this.player, this.camX);
        return;
      }

      // --- play ---
      var solids = World.allSolids();
      this.player.update(dt, solids);

      var hb = this.player.hitbox();
      var bs = World.buildings;

      for (var i = 0; i < bs.length; i++) {
        var b = bs[i];

        // Obstacles: 12x2 hitbox at the feet — almost any jump clears them.
        for (var o = 0; o < b.obstacles.length; o++) {
          var ob = b.obstacles[o];
          if (ob.hit) continue;
          if (hb.x + hb.w > ob.x + 1 && hb.x < ob.x + 13 &&
              hb.y + hb.h > ob.y - CFG.OBSTACLE_HIT_H && hb.y < ob.y) {
            ob.hit = true;
            ob.vx = this.player.speed + U.rand(-50, 50);
            ob.vy = -120;
            ob.spin = U.rand(-6, 6);
            this.player.stumble();
            this.player.vx *= CFG.OBSTACLE_SLOW;
            SFX.obstacle();
          }
        }

        // Hallway windows smash on contact.
        if (b.type === 'hallway') {
          for (var wI = 0; wI < b.windows.length; wI++) {
            var win = b.windows[wI];
            if (win.broken) continue;
            if (hb.x + hb.w > win.x && hb.x < win.x + 8 &&
                hb.y + hb.h > win.y - win.h && hb.y < win.y) {
              World.smashWindow(win, b);
            }
          }
        }

        // Landed bombs kill on contact.
        if (b.bomb && b.bomb.state === 'landed') {
          var bomb = b.bomb;
          if (hb.x + hb.w > bomb.cx - 8 && hb.x < bomb.cx + 8 &&
              hb.y + hb.h > bomb.y && hb.y < bomb.y + 24) {
            World.explode(bomb, b);
            this.player.kill('turning into a fine mist.');
          }
        }
      }

      World.update(dt, this.player, this.camX);
      Background.update(dt, this.camX, this.camY, this.player.speed);

      // Camera: runner pinned near the left edge; vertical follow with lag.
      this.camX = this.player.x - CFG.PLAYER_SCREEN_X;
      var focusY = this.player.y + CFG.VIEW_H * 0.18 + (this.player.onFloor ? 0 : 20);
      var targetY = U.clamp(focusY - CFG.VIEW_H / 2, 0, CFG.WORLD_H - CFG.VIEW_H);
      this.camY += (targetY - this.camY) * (1 - Math.pow(0.75, dt * 60));

      this.distance = Math.floor(this.player.x / 10);

      if (this.player.dead) {
        this.deathT += dt;
        if (this.deathT > 0.45 || this.player.y > CFG.KILL_Y + 120) {
          this.state = 'over';
          this.deathT = 0;
          if (this.distance > this.best) {
            this.best = this.distance;
            this.newBest = true;
            localStorage.setItem('canabalt_best', String(this.best));
          }
        }
      }
    },

    draw: function (ctx) {
      var camX = this.camX + World.shakeX;
      var camY = this.camY + World.shakeY;

      Background.draw(ctx, camX, camY, this.time);

      var bs = World.buildings;
      for (var i = 0; i < bs.length; i++) {
        var b = bs[i];
        Render.building(ctx, b, camX, camY);
        for (var o = 0; o < b.obstacles.length; o++) Render.obstacle(ctx, b.obstacles[o], camX, camY);
        for (var d = 0; d < b.doves.length; d++) Render.dove(ctx, b.doves[d], camX, camY);
        if (b.bomb && b.bomb.state !== 'wait') Render.bomb(ctx, b.bomb, camX, camY);
      }

      if (this.state !== 'title') this.player.draw(ctx, camX, camY);

      Render.particles(ctx, World.particles, camX, camY);
      Background.drawGirders(ctx, camX);

      if (World.flash > 0) {
        ctx.fillStyle = 'rgba(255,255,255,' + Math.min(1, World.flash * 2) + ')';
        ctx.fillRect(0, 0, CFG.VIEW_W, CFG.VIEW_H);
      }

      if (this.state === 'title') this.drawTitle(ctx);
      else this.drawHUD(ctx);
      if (this.state === 'over') this.drawGameOver(ctx);
    },

    drawHUD: function (ctx) {
      var hud = this.distance + 'm';
      // Triple-draw for the original's embossed look.
      FONT.draw(ctx, hud, CFG.VIEW_W - 4 - FONT.width(hud) + 1, 2, 'rgba(20,20,26,0.6)');
      FONT.draw(ctx, hud, CFG.VIEW_W - 4 - FONT.width(hud), 1, CFG.TEXT);
      if (this.best > 0) {
        var best = 'BEST ' + this.best + 'M';
        FONT.draw(ctx, best, CFG.VIEW_W - 4 - FONT.width(best), 10, 'rgba(53,53,61,0.6)');
      }
    },

    drawTitle: function (ctx) {
      ctx.fillStyle = 'rgba(20,20,26,0.25)';
      ctx.fillRect(0, 0, CFG.VIEW_W, CFG.VIEW_H);
      FONT.drawCenter(ctx, 'CANABALT', CFG.VIEW_W / 2 + 1, 41, 'rgba(20,20,26,0.8)', 3);
      FONT.drawCenter(ctx, 'CANABALT', CFG.VIEW_W / 2, 40, '#e8e6df', 3);
      FONT.drawCenter(ctx, 'FLEE THE COLLAPSING CITY', CFG.VIEW_W / 2, 66, CFG.TEXT, 1);
      if (Math.sin(this.time * 4) > -0.3) {
        FONT.drawCenter(ctx, 'PRESS SPACE OR TAP TO START', CFG.VIEW_W / 2, 96, '#e8e6df', 1);
      }
      FONT.drawCenter(ctx, 'ONE BUTTON - TAP TO JUMP - HOLD TO LEAP FARTHER', CFG.VIEW_W / 2, 116, 'rgba(232,230,223,0.7)', 1);
      if (this.best > 0) {
        FONT.drawCenter(ctx, 'BEST ' + this.best + 'M', CFG.VIEW_W / 2, 132, '#e8e6df', 1);
      }
    },

    drawGameOver: function (ctx) {
      // Dark bands, as in the original game-over screen.
      ctx.fillStyle = CFG.TEXT;
      ctx.fillRect(0, 77, CFG.VIEW_W, 32);
      ctx.fillRect(0, 109, CFG.VIEW_W, 1);
      ctx.fillRect(0, CFG.VIEW_H - 18, CFG.VIEW_W, 18);

      FONT.drawCenter(ctx, 'GAME OVER', CFG.VIEW_W / 2 + 1, 85, 'rgba(20,20,26,0.9)', 2);
      FONT.drawCenter(ctx, 'GAME OVER', CFG.VIEW_W / 2, 84, '#e8e6df', 2);

      var epitaph = 'You ran ' + this.distance + 'm before ' + this.player.epitaph + '.';
      FONT.drawCenter(ctx, epitaph, CFG.VIEW_W / 2, 100, '#c9c7bf', 1);

      if (this.newBest) {
        FONT.drawCenter(ctx, 'NEW BEST!', CFG.VIEW_W / 2, 118, '#e8e6df', 1);
      } else {
        FONT.drawCenter(ctx, 'BEST ' + this.best + 'M', CFG.VIEW_W / 2, 118, 'rgba(201,199,191,0.8)', 1);
      }

      if (this.deathT > 0.35 && Math.sin(this.time * 5) > -0.3) {
        var retry = 'Jump to retry your daring escape.';
        FONT.draw(ctx, retry, CFG.VIEW_W - FONT.width(retry) - 4, CFG.VIEW_H - 12, '#c9c7bf', 1);
      }
    },
  };

  return G;
})();