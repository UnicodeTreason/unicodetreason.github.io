// The runner. Physics follow Player.hx exactly: gravity 1200, terminal fall
// 300, held jumps rise at 300 px/s for min(0.35, speed/2000) seconds, quick
// taps (<0.08s) only rise at 195, crates cut speed 30%, hard landings
// (more than 0.235s at terminal velocity) trigger a stumble.
window.Player = (function () {
  var CFG = window.CFG;

  function P() { this.reset(); }

  P.prototype.reset = function () {
    this.x = CFG.PLAYER_START_X;
    this.y = 5 * CFG.TILE - CFG.SPRITE_H; // feet on the starting hallway floor (y=80)
    this.vx = CFG.RUN_START;
    this.vy = 0;
    this.jump = 0;          // -1 = not jumping; >= 0 = held-jump timer
    this.held = false;
    this.onFloor = true;
    this.fallTime = 0;      // time spent at terminal velocity
    this.stumbleT = 0;
    this.dead = false;
    this.wallDeath = false;
    this.epitaph = 'falling to your death.';
    this.animT = 0;
    this.animFrame = 0;
    this.stepT = 0;
    this.deadSpin = 0;
    this.speed = this.vx;
  };

  P.prototype.hitbox = function () {
    return {
      x: this.x + CFG.HITBOX_OX,
      y: this.y + CFG.HITBOX_OY,
      w: CFG.HITBOX_W,
      h: CFG.HITBOX_H,
    };
  };

  P.prototype.press = function () { this.held = true; };
  P.prototype.release = function () { this.held = false; };

  P.prototype.stumble = function () {
    this.stumbleT = 0.75;
    SFX.tumble();
  };

  P.prototype.kill = function (epitaph) {
    if (this.dead) return;
    this.dead = true;
    this.epitaph = epitaph;
    this.deadSpin = 0;
    SFX.death();
  };

  P.prototype.update = function (dt, solids) {
    if (this.dead) {
      // Tumble: keep falling (faster after a wall hit), spinning.
      var cap = this.wallDeath ? CFG.WALL_FALL_MAX : CFG.FALL_MAX;
      this.vy = Math.min(cap, this.vy + CFG.GRAVITY * dt);
      this.y += this.vy * dt;
      this.x += this.vx * dt * 0.25;
      this.deadSpin += dt * 9;
      return;
    }

    var prevFeet = this.y + CFG.SPRITE_H;

    // Speed & acceleration tiers (the original's <100 tier is dead code,
    // overwritten by the <250 tier — see config.js).
    if (this.vx < CFG.RUN_MAX) {
      var ax;
      if (this.vx < 250) ax = CFG.ACCEL_TIERS[0];
      else if (this.vx < 400) ax = CFG.ACCEL_TIERS[1];
      else if (this.vx < 600) ax = CFG.ACCEL_TIERS[2];
      else ax = CFG.ACCEL_TIERS[3];
      this.vx = Math.min(CFG.RUN_MAX, this.vx + ax * dt);
    }
    this.speed = this.vx;

    // Jump state machine.
    var jumpLimit = Math.min(CFG.JUMP_LIMIT_MAX, this.vx / CFG.JUMP_LIMIT_DIV);
    if (this.onFloor) {
      if (!this.held) this.jump = 0;
      this.fallTime = 0;
    } else {
      if (this.vy > 0) this.jump = -1; // fell off a window or ledge
    }
    if (this.held && this.jump >= 0) {
      this.jump += dt;
      if (this.jump > jumpLimit) this.jump = -1;
    }
    if (!this.held && this.jump > 0) this.jump = -1;

    if (this.jump > 0) {
      this.onFloor = false;
      this.vy = this.jump < CFG.TAP_WINDOW ? -CFG.TAP_VY : -CFG.JUMP_VY;
      if (this.jump <= dt * 1.5) (this.jump < CFG.TAP_WINDOW ? SFX.hop() : SFX.jump());
    }

    // Gravity with terminal velocity.
    if (this.vy < 0 || !this.onFloor) {
      this.vy = Math.min(CFG.FALL_MAX, this.vy + CFG.GRAVITY * dt);
    }
    if (this.vy === CFG.FALL_MAX) this.fallTime += dt;

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Collide with the city.
    var hb = this.hitbox();
    var landed = false;
    var walls = [];
    for (var i = 0; i < solids.length; i++) {
      var r = solids[i];
      var overlapX = hb.x + hb.w > r.x && hb.x < r.x + r.w;
      if (!overlapX) continue;
      var feet = this.y + CFG.SPRITE_H;

      if (r.ceiling) {
        // Hallway ceiling: clamp the head.
        if (hb.y < r.y + r.h && hb.y + hb.h > r.y) {
          this.y = r.y + r.h - CFG.HITBOX_OY;
          if (this.vy < 0) this.vy = 0;
        }
        continue;
      }

      // Landing: feet crossed the roof top this frame, or resting on it.
      var prevFeet2 = prevFeet;
      if (this.vy >= 0 && prevFeet2 <= r.y + 1 && feet >= r.y) {
        this.y = r.y - CFG.SPRITE_H;
        this.vy = 0;
        landed = true;
      } else if (this.vy >= 0 && feet >= r.y && feet <= r.y + 4 &&
                 hb.x + hb.w > r.x && hb.x < r.x + r.w) {
        // Resting / running along the roof (also catches the 8px ledge).
        this.y = r.y - CFG.SPRITE_H;
        this.vy = 0;
        landed = true;
      } else if (feet > r.y + 4 && hb.x + hb.w > r.x && hb.x < r.x + r.w &&
                 hb.y + hb.h > r.y) {
        walls.push(r);
      }
    }

    if (landed) {
      if (!this.onFloor && this.fallTime > CFG.STUMBLE_FALL_TIME) this.stumble();
      this.onFloor = true;
      this.fallTime = 0;
    } else {
      this.onFloor = false;
    }

    if (walls.length > 0 && !this.wallDeath) {
      // Smashed into the side of a taller building.
      this.wallDeath = true;
      this.vx = 0;
      this.kill('hitting a wall and tumbling to your death.');
      SFX.wall();
    }

    if (this.y > CFG.KILL_Y) {
      this.kill(this.epitaph === 'hitting a wall and tumbling to your death.'
        ? 'hitting a wall and tumbling to your death.'
        : 'falling to your death.');
    }

    // Stumble timer, footstep sounds, run animation frames.
    if (this.stumbleT > 0) this.stumbleT -= dt;

    if (this.onFloor && this.stumbleT <= 0) {
      this.stepT += dt;
      var stepInterval = Math.max(0.15, (1 - this.vx / CFG.RUN_MAX) * 0.35);
      if (this.stepT > stepInterval) {
        this.stepT = 0;
        SFX.footstep();
      }
    }

    this.animT += dt;
    var rate;
    if (this.stumbleT > 0) rate = this.vx > 500 ? 35 : this.vx > 300 ? 28 : this.vx > 150 ? 21 : 14;
    else if (this.vx < 150) rate = 15;
    else if (this.vx < 300) rate = 28;
    else if (this.vx < 600) rate = 40;
    else rate = 60;
    this.animFrame = Math.floor(this.animT * rate) % 16;
  };

  // ---- procedural silhouette drawing ----
  P.prototype.draw = function (ctx, camX, camY) {
    var px = Math.round(this.x - camX);
    var py = Math.round(this.y - camY);
    ctx.save();
    ctx.translate(px + 12, py + 12);
    if (this.dead) ctx.rotate(this.deadSpin);
    ctx.translate(-12, -12);

    ctx.fillStyle = CFG.PLAYER;
    var f = this.animFrame;
    var airborne = !this.onFloor && !this.dead;
    var rising = this.vy < -140;

    if (this.dead || (airborne && !rising)) {
      // Falling / dead: flailing.
      ctx.fillRect(9, 2, 6, 6);          // head
      ctx.fillRect(8, 8, 8, 8);          // torso
      ctx.fillRect(4, 9, 4, 3);          // arm out
      ctx.fillRect(16, 7, 4, 3);         // arm up
      ctx.fillRect(8, 16, 3, 6);         // legs splayed
      ctx.fillRect(13, 16, 3, 5);
      ctx.fillRect(7, 21, 4, 2);
      ctx.fillRect(13, 20, 4, 2);
    } else if (airborne && rising) {
      // Jump: tucked.
      ctx.fillRect(9, 1, 6, 6);
      ctx.fillRect(8, 7, 8, 9);
      ctx.fillRect(15, 4, 4, 3);         // arm up back
      ctx.fillRect(5, 10, 4, 3);
      ctx.fillRect(9, 16, 3, 5);
      ctx.fillRect(13, 15, 3, 4);
      ctx.fillRect(8, 20, 5, 2);
    } else if (this.stumbleT > 0) {
      // Stumble: hunched, arms windmilling.
      var sf = f % 4;
      ctx.fillRect(8, 4, 6, 6);
      ctx.fillRect(7, 10, 9, 8);
      ctx.fillRect(3 + sf, 8, 5, 3);
      ctx.fillRect(16 - sf, 12, 5, 3);
      ctx.fillRect(8, 18, 3, 5);
      ctx.fillRect(13, 18, 3, 5);
    } else {
      // Run cycle (4 poses).
      var pose = f % 4;
      ctx.fillRect(9, 1, 6, 6);          // head (leaning forward)
      ctx.fillRect(8, 7, 8, 9);          // torso
      if (pose === 0) {
        ctx.fillRect(14, 8, 5, 3);       // arm forward
        ctx.fillRect(4, 10, 5, 3);       // arm back
        ctx.fillRect(12, 16, 3, 6); ctx.fillRect(14, 21, 4, 2);   // leg forward
        ctx.fillRect(6, 16, 3, 5);  ctx.fillRect(4, 20, 4, 2);    // leg back
      } else if (pose === 1) {
        ctx.fillRect(13, 9, 4, 3);
        ctx.fillRect(6, 9, 4, 3);
        ctx.fillRect(10, 16, 3, 7);
        ctx.fillRect(11, 16, 3, 6);
      } else if (pose === 2) {
        ctx.fillRect(4, 8, 5, 3);
        ctx.fillRect(14, 10, 5, 3);
        ctx.fillRect(7, 16, 3, 6);  ctx.fillRect(5, 21, 4, 2);
        ctx.fillRect(12, 16, 3, 5); ctx.fillRect(13, 20, 4, 2);
      } else {
        ctx.fillRect(13, 10, 4, 3);
        ctx.fillRect(6, 8, 4, 3);
        ctx.fillRect(10, 16, 3, 6);
        ctx.fillRect(11, 16, 3, 7);
      }
    }
    ctx.restore();
  };

  return P;
})();