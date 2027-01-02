// Draws the generated city, its entities and particles.
window.Render = (function () {
  var CFG = window.CFG;
  var T = CFG.TILE;

  function wh(b, row, col) {
    // deterministic per-window hash
    var n = (b.index * 73856093) ^ (row * 19349663) ^ (col * 83492791);
    n = (n ^ (n >> 13)) * 1274126177;
    return ((n ^ (n >> 16)) & 0x7fffffff) / 0x7fffffff;
  }

  function drawWallWithWindows(ctx, b, x, y, w, h) {
    ctx.fillStyle = CFG.BUILDING;
    ctx.fillRect(x, y, w, h);
    if (h < T) return;
    var rows = Math.floor((h - T) / (2 * T));
    var cols = Math.floor((w - T) / (2 * T));
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var v = wh(b, r, c);
        ctx.fillStyle = v > 0.82 ? CFG.WINDOW_LIT : (v > 0.4 ? CFG.WINDOW_DARK : CFG.BUILDING_DARK);
        ctx.fillRect(x + T + c * 2 * T, y + T + r * 2 * T, T - 6, 2 * T - 6);
      }
    }
  }

  function drawRoofStrip(ctx, b, x, y, w) {
    ctx.fillStyle = CFG.BUILDING;
    ctx.fillRect(x, y, w, T);
    ctx.fillStyle = CFG.ROOF_LINE;
    ctx.fillRect(x, y, w, 2);
    if (b.roofVariant === 2) { ctx.fillStyle = CFG.BUILDING_DARK; for (var i = 0; i < w; i += 8) ctx.fillRect(x + i, y + 4, 4, 2); }
    if (b.roofVariant === 3) { ctx.fillStyle = CFG.BUILDING_DARK; ctx.fillRect(x, y + 6, w, 2); }
    if (b.roofVariant === 4) { ctx.fillStyle = CFG.ROOF_LINE; for (var j = 0; j < w; j += 16) ctx.fillRect(x + j, y + 2, 2, 6); }
  }

  function drawDecoItem(ctx, d) {
    switch (d.kind) {
      case 'ac':
        ctx.fillStyle = CFG.BUILDING_DARK; ctx.fillRect(d.x, d.y - 12, 14, 12);
        ctx.fillStyle = CFG.ROOF_LINE; ctx.fillRect(d.x + 2, d.y - 10, 10, 2); ctx.fillRect(d.x + 2, d.y - 6, 10, 2);
        break;
      case 'pipe':
        ctx.fillStyle = CFG.BUILDING_DARK; ctx.fillRect(d.x + 4, d.y - 20, 4, 20); ctx.fillRect(d.x, d.y - 20, 12, 4);
        break;
      case 'antenna':
        ctx.strokeStyle = CFG.BUILDING_DARK; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(d.x + 2, d.y); ctx.lineTo(d.x + 2, d.y - d.h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(d.x - 3, d.y - d.h + 5); ctx.lineTo(d.x + 7, d.y - d.h + 5); ctx.stroke();
        break;
      case 'skylight':
        ctx.fillStyle = 'rgba(216,212,196,0.5)'; ctx.fillRect(d.x, d.y - 3, 18, 3);
        ctx.fillStyle = CFG.BUILDING_DARK; ctx.fillRect(d.x - 1, d.y - 4, 20, 1);
        break;
      case 'access':
        ctx.fillStyle = CFG.BUILDING_DARK; ctx.fillRect(d.x, d.y - 18, 14, 18);
        ctx.fillStyle = CFG.ROOF_LINE; ctx.fillRect(d.x + 2, d.y - 16, 10, 14);
        break;
      case 'reservoir':
        ctx.fillStyle = CFG.BUILDING_DARK;
        ctx.fillRect(d.x + 2, d.y - 10, 2, 10); ctx.fillRect(d.x + 14, d.y - 10, 2, 10);
        ctx.fillRect(d.x, d.y - 26, 20, 16);
        ctx.fillStyle = CFG.ROOF_LINE; ctx.fillRect(d.x, d.y - 26, 20, 2);
        break;
      case 'fence':
        ctx.strokeStyle = CFG.BUILDING_DARK; ctx.lineWidth = 1;
        ctx.beginPath();
        for (var i = 0; i <= d.w; i += 8) { ctx.moveTo(d.x + i, d.y); ctx.lineTo(d.x + i, d.y - 10); }
        ctx.moveTo(d.x, d.y - 10); ctx.lineTo(d.x + d.w, d.y - 10);
        ctx.stroke();
        break;
    }
  }

  function drawBuilding(ctx, b, camX, camY) {
    var x = Math.round(b.x - camX);
    var y = Math.round(b.y - camY);
    var w = b.width;
    var h = b.height;
    if (x + w + 40 < 0 || x > CFG.VIEW_W + 40) return;

    if (b.type === 'hallway') {
      // Mass above the hallway.
      drawWallWithWindows(ctx, b, x, y - b.hallHeight - 200, w, 200);
      // Interior.
      ctx.fillStyle = '#2e2e36';
      ctx.fillRect(x, y - b.hallHeight, w, b.hallHeight);
      // Doors on the back wall.
      if (b.doors) {
        for (var d = 0; d < b.doors.length; d++) {
          var dx = Math.round(b.doors[d].x - camX);
          ctx.fillStyle = '#232329';
          ctx.fillRect(dx, y - 19, 12, 19);
          ctx.fillStyle = '#4a4a55';
          ctx.fillRect(dx + 9, y - 11, 2, 2);
        }
      }
      // Floor and ceiling strips.
      ctx.fillStyle = '#43434e';
      ctx.fillRect(x, y, w, 3);
      ctx.fillStyle = '#1d1d23';
      ctx.fillRect(x, y - b.hallHeight, w, 3);
      // End windows.
      for (var wi = 0; wi < b.windows.length; wi++) {
        var win = b.windows[wi];
        var wx = Math.round(win.x - camX);
        if (!win.broken) {
          ctx.fillStyle = 'rgba(200,205,215,0.35)';
          ctx.fillRect(wx, y - win.h, 8, win.h);
          ctx.strokeStyle = '#55555f';
          ctx.strokeRect(wx + 0.5, y - win.h + 0.5, 8, win.h - 1);
        } else {
          ctx.strokeStyle = '#55555f';
          ctx.strokeRect(wx + 0.5, y - win.h + 0.5, 8, win.h - 1);
          ctx.fillStyle = '#55555f';
          ctx.fillRect(wx, y - win.h, 8, 2);
        }
      }
      return;
    }

    if (b.type === 'crane') {
      // Arm (walkable surface is its top).
      ctx.fillStyle = CFG.BUILDING;
      ctx.fillRect(x, y, w, 6);
      ctx.strokeStyle = CFG.BUILDING_DARK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y + 6); ctx.lineTo(x + w, y + 6);
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (var i = 0; i < w; i += 16) {
        ctx.moveTo(x + i, y + 6); ctx.lineTo(x + i + 8, y + 20); ctx.lineTo(x + i + 16, y + 6);
      }
      ctx.stroke();
      ctx.fillStyle = CFG.BUILDING;
      ctx.fillRect(x, y + 20, w, 4);
      // Mast.
      var mx = b.craneSide ? x + b.craneCx : x + w - b.craneCx - 16;
      ctx.fillStyle = CFG.BUILDING_DARK;
      ctx.fillRect(mx, y + 24, 16, Math.max(0, h - 24));
      ctx.strokeStyle = CFG.BUILDING;
      ctx.beginPath();
      for (var m = 24; m < h; m += 16) {
        ctx.moveTo(mx, y + m); ctx.lineTo(mx + 16, y + Math.min(h, m + 16));
        ctx.moveTo(mx + 16, y + m); ctx.lineTo(mx, y + Math.min(h, m + 16));
      }
      ctx.stroke();
      // Cabin.
      ctx.fillStyle = '#4a4a55';
      ctx.fillRect(b.craneSide ? mx - 12 : mx + 16, y - 6, 12, 12);
      // Counterweight + hook.
      var hookX = b.craneSide ? x + w * 0.7 : x + w * 0.3;
      ctx.strokeStyle = CFG.BUILDING_DARK;
      ctx.beginPath(); ctx.moveTo(hookX, y + 24); ctx.lineTo(hookX, y + 44); ctx.stroke();
      ctx.fillStyle = CFG.BUILDING_DARK; ctx.fillRect(hookX - 3, y + 44, 6, 5);
      // Antennas.
      ctx.strokeStyle = CFG.BUILDING_DARK;
      ctx.beginPath();
      ctx.moveTo(x + 4, y); ctx.lineTo(x + 4, y - 24);
      ctx.moveTo(mx + 8, y); ctx.lineTo(mx + 8, y - 20);
      ctx.stroke();
      return;
    }

    // Plain / collapse / bomb building.
    drawWallWithWindows(ctx, b, x, y + T, w, h - T);
    drawRoofStrip(ctx, b, x, y, w);

    if (b.roofShape === 'block') {
      var bx = x + b.blockIndent * T;
      var by = y - b.blockRh * T;
      var bw = w - b.blockIndent * 2 * T;
      drawWallWithWindows(ctx, b, bx, by + T, bw, b.blockRh * T);
      drawRoofStrip(ctx, b, bx, by, bw);
    } else if (b.roofShape === 'slope') {
      for (var s = 0; s < b.slopeRh; s++) {
        var sx = x + (1 + s) * T;
        var sy = y - (s + 1) * T;
        var sw = w - 2 * (s + 1) * T;
        if (sw <= 0) break;
        ctx.fillStyle = CFG.BUILDING;
        ctx.fillRect(sx, sy, sw, T);
        ctx.fillStyle = CFG.ROOF_LINE;
        ctx.fillRect(sx, sy, sw, 2);
      }
    }

    if (b.hasCracks) {
      ctx.strokeStyle = 'rgba(20,20,26,0.8)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (var c = 0; c < 5; c++) {
        var cx0 = x + wh(b, c, 9) * w;
        ctx.moveTo(cx0, y + 4);
        ctx.lineTo(cx0 + wh(b, c, 3) * 10 - 5, y + h * 0.3);
        ctx.lineTo(cx0 + wh(b, c, 5) * 16 - 8, y + h * 0.6);
        ctx.lineTo(cx0 + wh(b, c, 7) * 20 - 10, y + h - 4);
      }
      ctx.stroke();
    }

    for (var di = 0; di < b.deco.length; di++) drawDecoItem(ctx, b.deco[di]);

    if (b.fireEscape) {
      var fx = x + w;
      ctx.strokeStyle = CFG.BUILDING_DARK;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (var f = T; f < h - T; f += 24) {
        ctx.moveTo(fx, y + f); ctx.lineTo(fx + 14, y + f);
        ctx.moveTo(fx + 14, y + f); ctx.lineTo(fx + 2, y + f + 24);
        ctx.moveTo(fx + 2, y + f + 24); ctx.lineTo(fx + 14, y + f + 24);
      }
      ctx.stroke();
    }

    if (b.antenna) {
      ctx.strokeStyle = CFG.BUILDING_DARK;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + T, y); ctx.lineTo(x + T, y - 40);
      ctx.moveTo(x + T - 5, y - 34); ctx.lineTo(x + T + 5, y - 34);
      ctx.moveTo(x + T - 3, y - 26); ctx.lineTo(x + T + 3, y - 26);
      ctx.stroke();
    }
  }

  function drawObstacle(ctx, ob, camX, camY) {
    var x = Math.round(ob.x - camX);
    var y = Math.round(ob.y - camY);
    ctx.save();
    ctx.translate(x + 7, y - 7);
    ctx.rotate(ob.angle);
    ctx.fillStyle = '#1e1e24';
    switch (ob.variant) {
      case 0: // crate
        ctx.fillRect(-7, -7, 14, 14);
        ctx.strokeStyle = '#3c3c46';
        ctx.strokeRect(-6.5, -6.5, 13, 13);
        ctx.beginPath(); ctx.moveTo(-7, -7); ctx.lineTo(7, 7); ctx.moveTo(7, -7); ctx.lineTo(-7, 7); ctx.stroke();
        break;
      case 1: // chair
        ctx.fillRect(-5, -10, 3, 10); ctx.fillRect(-5, -2, 10, 3); ctx.fillRect(3, -2, 2, 4);
        break;
      case 2: // barrel
        ctx.fillRect(-5, -12, 10, 12);
        ctx.fillStyle = '#3c3c46'; ctx.fillRect(-5, -9, 10, 2); ctx.fillRect(-5, -4, 10, 2);
        break;
      default: // box pile
        ctx.fillRect(-7, -6, 8, 6); ctx.fillRect(-1, -9, 8, 9);
    }
    ctx.restore();
  }

  function drawBomb(ctx, bomb, camX, camY) {
    var x = Math.round(bomb.cx - camX);
    var y = Math.round(bomb.y - camY);
    ctx.save();
    ctx.translate(x, y + 12);
    ctx.rotate(bomb.angle * Math.PI / 180);
    ctx.fillStyle = '#101014';
    ctx.beginPath();
    ctx.ellipse(0, 0, 8, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-2, -15, 4, 6);
    ctx.fillStyle = '#3c3c46';
    ctx.fillRect(-5, -4, 3, 3);
    ctx.restore();
  }

  function drawDove(ctx, dove, camX, camY) {
    var x = Math.round(dove.x - camX);
    var y = Math.round(dove.y - camY);
    ctx.fillStyle = CFG.DOVE;
    ctx.fillRect(x, y - 3, 6, 3);
    ctx.fillRect(x + 5, y - 5, 2, 2);
    if (dove.state === 'fly') {
      var up = Math.sin(dove.flap) > 0;
      ctx.fillRect(x + 1, y - 3 + (up ? -3 : 1), 4, 2);
    } else {
      ctx.fillRect(x + 1, y - 5, 3, 2);
    }
  }

  function drawParticles(ctx, parts, camX, camY) {
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      var alpha = 1 - p.t / p.life;
      var x = (p.screen ? p.x + camX : p.x) - (p.screen ? 0 : camX);
      var y = p.y - camY;
      if (p.kind === 'dust') {
        ctx.fillStyle = 'rgba(150,150,160,' + (0.5 * alpha) + ')';
        ctx.beginPath();
        ctx.arc(p.x - camX, p.y - camY, p.r * (1 + p.t), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'shard') {
        ctx.save();
        ctx.translate(p.x - camX, p.y - camY);
        ctx.rotate(p.angle);
        ctx.fillStyle = 'rgba(210,215,225,' + alpha + ')';
        ctx.fillRect(-2, -1, 4, 2);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(p.x - camX, p.y - camY);
        ctx.rotate(p.angle);
        ctx.fillStyle = 'rgba(30,30,38,' + alpha + ')';
        ctx.fillRect(-2, -2, 4, 4);
        ctx.restore();
      }
    }
  }

  return {
    building: drawBuilding,
    obstacle: drawObstacle,
    bomb: drawBomb,
    dove: drawDove,
    particles: drawParticles,
  };
})();