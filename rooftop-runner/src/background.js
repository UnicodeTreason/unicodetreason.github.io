// Parallax background: sky, far/mid city silhouettes, mothership, jets,
// smoke plumes and foreground girders. Everything is procedural.
window.Background = (function () {
  var CFG = window.CFG;

  function hash(n) {
    n = (n << 13) ^ n;
    return (((n * (n * n * 15731 + 789221) + 1376312589) & 0x7fffffff) / 0x7fffffff);
  }

  var B = {
    jets: [],
    girders: [],
    plumes: [],
    jetTimer: 4,
    girderTimer: 6,

    reset: function () {
      this.jets = [];
      this.girders = [];
      this.plumes = [];
      this.jetTimer = U.rand(3, 8);
      this.girderTimer = U.rand(4, 9);
      for (var i = 0; i < 3; i++) {
        this.plumes.push({ x: 300 + i * 700 + U.rand(-100, 100), t: U.rand(0, 10) });
      }
    },

    update: function (dt, camX, camY, speed) {
      this.jetTimer -= dt;
      if (this.jetTimer <= 0) {
        this.jetTimer = U.rand(6, 14);
        var dir = Math.random() < 0.5 ? 1 : -1;
        this.jets.push({
          x: dir > 0 ? -40 : CFG.VIEW_W + 40,
          y: U.rand(14, 50),
          vx: dir * U.rand(60, 110),
          trail: 0,
        });
      }
      for (var i = this.jets.length - 1; i >= 0; i--) {
        var j = this.jets[i];
        j.x += j.vx * dt;
        j.trail += dt;
        if (j.x < -80 || j.x > CFG.VIEW_W + 80) this.jets.splice(i, 1);
      }

      this.girderTimer -= dt;
      if (this.girderTimer <= 0) {
        this.girderTimer = U.rand(5, 11);
        var top = Math.random() < 0.5;
        this.girders.push({
          x: camX - 100,
          y: top ? U.rand(-6, 10) : CFG.VIEW_H - U.rand(2, 14),
          v: speed * U.rand(2.2, 3.2),
          h: U.rand(10, 18),
        });
      }
      for (var g = this.girders.length - 1; g >= 0; g--) {
        var gr = this.girders[g];
        gr.x += gr.v * dt;
        if (gr.x - camX > CFG.VIEW_W + 120) this.girders.splice(g, 1);
      }

      for (var p = 0; p < this.plumes.length; p++) this.plumes[p].t += dt;
    },

    drawSky: function (ctx) {
      var grad = ctx.createLinearGradient(0, 0, 0, CFG.VIEW_H);
      grad.addColorStop(0, CFG.SKY_TOP);
      grad.addColorStop(1, CFG.SKY_BOTTOM);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, CFG.VIEW_W, CFG.VIEW_H);
    },

    drawCityLayer: function (ctx, camX, camY, factorX, factorY, colW, baseY, minH, maxH, color, seed) {
      var ox = camX * factorX;
      var oy = camY * factorY;
      var start = Math.floor(ox / colW) - 1;
      var count = Math.ceil(CFG.VIEW_W / colW) + 3;
      ctx.fillStyle = color;
      for (var i = 0; i < count; i++) {
        var idx = start + i;
        var h = minH + hash(idx * 7 + seed) * (maxH - minH);
        var x = Math.floor(idx * colW - ox);
        var y = Math.floor(baseY - oy - h);
        ctx.fillRect(x, y, colW, h + 40);
        // occasional setback tower on top
        if (hash(idx * 13 + seed) > 0.8) {
          ctx.fillRect(x + 3, y - 6, colW - 6, 6);
        }
      }
    },

    drawMothership: function (ctx, camX, camY, t) {
      var x = ((-camX * 0.01 + t * 2) % (CFG.VIEW_W + 260)) - 130;
      var y = 18 - camY * 0.02;
      ctx.fillStyle = 'rgba(60,60,72,0.55)';
      ctx.beginPath();
      ctx.ellipse(x, y, 64, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(x - 18, y + 8, 36, 6);
      // running lights
      ctx.fillStyle = 'rgba(255,240,200,' + (0.4 + 0.3 * Math.sin(t * 3)) + ')';
      ctx.fillRect(x - 60, y - 2, 2, 2);
      ctx.fillRect(x + 58, y - 2, 2, 2);
    },

    drawPlumes: function (ctx, camX, camY) {
      ctx.fillStyle = 'rgba(120,120,132,0.35)';
      for (var p = 0; p < this.plumes.length; p++) {
        var pl = this.plumes[p];
        var sx = pl.x - camX * 0.4;
        if (sx < -40 || sx > CFG.VIEW_W + 40) continue;
        var sy = 150 - camY * 0.2;
        for (var k = 0; k < 5; k++) {
          var tt = (pl.t * 0.35 + k * 0.2) % 1;
          var yy = sy - tt * 46;
          var r = 3 + tt * 7;
          ctx.globalAlpha = 0.35 * (1 - tt);
          ctx.beginPath();
          ctx.arc(sx + Math.sin(tt * 5 + k) * 4, yy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    },

    drawJets: function (ctx) {
      for (var i = 0; i < this.jets.length; i++) {
        var j = this.jets[i];
        ctx.fillStyle = 'rgba(50,50,60,0.8)';
        var d = j.vx > 0 ? 1 : -1;
        ctx.fillRect(j.x - 5 * d, j.y, 10, 2);
        ctx.fillRect(j.x - 1 * d, j.y - 2, 2, 6);
        ctx.strokeStyle = 'rgba(230,230,235,0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(j.x - 6 * d, j.y + 1);
        ctx.lineTo(j.x - 26 * d, j.y + 1);
        ctx.stroke();
      }
    },

    drawGirders: function (ctx, camX) {
      ctx.fillStyle = 'rgba(24,24,30,0.9)';
      for (var i = 0; i < this.girders.length; i++) {
        var g = this.girders[i];
        var x = g.x - camX;
        ctx.fillRect(x - 60, g.y, 60, g.h);
        // rivets
        ctx.fillStyle = 'rgba(70,70,82,0.9)';
        for (var r = 0; r < 4; r++) ctx.fillRect(x - 52 + r * 14, g.y + g.h / 2 - 1, 2, 2);
        ctx.fillStyle = 'rgba(24,24,30,0.9)';
      }
    },

    draw: function (ctx, camX, camY, t) {
      this.drawSky(ctx);
      this.drawMothership(ctx, camX, camY, t);
      this.drawCityLayer(ctx, camX, camY, 0.15, 0.1, 20, 138, 26, 84, CFG.BG_FAR, 11);
      this.drawPlumes(ctx, camX, camY);
      this.drawCityLayer(ctx, camX, camY, 0.4, 0.2, 28, 152, 18, 64, CFG.BG_MID, 97);
      this.drawJets(ctx);
    },
  };

  return B;
})();