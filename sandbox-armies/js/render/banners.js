// Each squad's standard, which shows its mood, and short notes when one breaks
// or rallies. Drawn on the 2D canvas above the field, sized in pixels.
(function () {
  const WHITE = '#f3efe2';
  const RAISED = { steady: 1, wavering: 0.45, broken: 0, rallying: 0.8 };
  const NOTES = { broke: ['Broken!', '#fff3d6'], rallied: ['Rallied', '#dff0c0'], shattered: ['Shattered', '#e6ddd0'], fell: ['Captain fell!', '#ffd98a'] };
  const NOTE_SECONDS = 2;

  // A few strokes that hint at the unit, in a box from -1 to 1.
  function emblem(ctx, look) {
    ctx.beginPath();
    if (look.shape === 'machine') {
      ctx.arc(0, 0, 0.75, 0, 7);
      ctx.moveTo(-0.75, 0); ctx.lineTo(0.75, 0);
      ctx.moveTo(0, -0.75); ctx.lineTo(0, 0.75);
    } else if (look.weapon === 'bow') {
      ctx.arc(-0.35, 0, 0.9, -1.1, 1.1);
      ctx.moveTo(-0.7, 0); ctx.lineTo(0.95, 0);
    } else if (look.weapon === 'sword') {
      for (const s of [-1, 1]) { // crossed
        ctx.moveTo(-0.8 * s, 0.8); ctx.lineTo(0.8 * s, -0.8);
        ctx.moveTo(-0.85 * s, 0.25); ctx.lineTo(-0.25 * s, 0.85);
      }
    } else {
      ctx.moveTo(0, 0.95); ctx.lineTo(0, -0.95);
      ctx.moveTo(-0.4, -0.4); ctx.lineTo(0, -0.95); ctx.lineTo(0.4, -0.4);
    }
    if (look.shape === 'mounted') { ctx.moveTo(-0.8, 1.15); ctx.lineTo(0, 0.8); ctx.lineTo(0.8, 1.15); }
    ctx.stroke();
  }

  SA.Banners = class {
    reset(sim) {
      this.sim = sim;
      this.seen = sim.events.length;
      this.notes = [];
      // Smoothed place and state of each banner. raised: 1 flying, 0 down.
      this.flags = sim.squads.map((s) => ({ x: s.centreX, y: s.centreY, raised: 1, white: 0 }));
    }

    draw(ctx, camera, sim, runners, seconds, time) {
      if (sim !== this.sim) this.reset(sim);
      const ease = 1 - Math.exp(-seconds * 10);
      for (const squad of sim.squads) {
        if (squad.alive <= 0) continue;
        const flag = this.flags[squad.id];
        const mood = SA.morale.moods[squad.mood];
        // A broken squad's banner runs with its men, not with the formation they left.
        const n = mood === 'broken' ? runners[squad.id * 3] : 0;
        flag.x += ((n ? runners[squad.id * 3 + 1] / n : squad.centreX) - flag.x) * ease;
        flag.y += ((n ? runners[squad.id * 3 + 2] / n : squad.centreY) - flag.y) * ease;
        flag.raised += (RAISED[mood] - flag.raised) * ease * 0.5;
        flag.white += ((mood === 'broken' ? 1 : 0) - flag.white) * ease;

        // Squads that are specks on the screen get no banner.
        const across = Math.sqrt(squad.alive) * squad.pitch * camera.scale;
        const shown = Math.min(1, (across - 9) / 9);
        if (shown <= 0) continue;
        const size = Math.min(15, 6 + across * 0.05) * (0.85 + 0.15 * shown);
        const x = camera.screenX(flag.x);
        const y = camera.screenY(flag.y);
        if (x < -40 || y < -10 || x > camera.viewW + 40 || y > camera.viewH + 80) continue;
        ctx.globalAlpha = shown * 0.95;
        this.standard(ctx, x, y, size, flag, squad, time + squad.id * 1.7);
      }
      ctx.globalAlpha = 1;
      this.drawNotes(ctx, camera, sim, time);
    }

    standard(ctx, x, y, size, { raised, white }, squad, time) {
      const colours = SA.teamColours[squad.team];
      const tall = size * 2.9;
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = 'rgba(0,0,0,.28)';
      ctx.beginPath();
      ctx.ellipse(size * 0.25, 0, size * 0.55, size * 0.2, 0, 0, 7);
      ctx.fill();
      ctx.rotate((1 - raised) * 0.42 + white * Math.sin(time * 9) * 0.05);
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -tall);
      ctx.lineWidth = size * 0.3;
      ctx.strokeStyle = '#1d1a14';
      ctx.stroke();
      ctx.lineWidth = size * 0.15;
      ctx.strokeStyle = '#c9a56a';
      ctx.stroke();

      // The cloth hangs lower and narrower as spirits fall.
      const wide = size * (1.1 + raised * 0.75);
      const drop = (1 - raised) * size * 0.95;
      const wave = Math.sin(time * 3.2) * size * 0.12 * (0.3 + raised);
      const deep = size * 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -tall);
      ctx.quadraticCurveTo(wide * 0.5, -tall - wave * 2 + drop * 0.3, wide, -tall + drop + wave);
      ctx.lineTo(wide * 0.82, -tall + drop + deep * 0.5);
      ctx.lineTo(wide, -tall + drop + deep + wave);
      ctx.quadraticCurveTo(wide * 0.5, -tall + deep - wave * 2 + drop * 0.3, 0, -tall + deep);
      ctx.closePath();
      ctx.fillStyle = white > 0.5 ? WHITE : colours.main;
      ctx.fill();
      ctx.lineWidth = Math.max(1, size * 0.13);
      ctx.strokeStyle = white > 0.5 ? colours.main : '#1d1a14';
      ctx.stroke();

      ctx.translate(wide * 0.42, -tall + deep / 2 + drop * 0.35);
      ctx.scale(size * 0.42, size * 0.42);
      ctx.lineWidth = 0.34;
      ctx.strokeStyle = white > 0.5 ? colours.dark : WHITE;
      emblem(ctx, squad.unit.look);
      ctx.restore();
    }

    drawNotes(ctx, camera, sim, time) {
      for (; this.seen < sim.events.length; this.seen++) {
        const { squad, kind, tick } = sim.events[this.seen];
        if (sim.tick - tick > 60) continue; // happened while the banners were off
        this.notes = this.notes.filter((note) => note.squad !== squad); // only its latest news
        this.notes.push({ squad, kind, from: time });
      }
      if (!this.notes.length) return;
      this.notes = this.notes.filter((note) => time - note.from < NOTE_SECONDS).slice(-30);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = '700 14px "Palatino Linotype", Palatino, Georgia, serif';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(28,24,16,.85)';
      const placed = [];
      for (const { squad, kind, from } of this.notes) {
        const age = (time - from) / NOTE_SECONDS;
        const flag = this.flags[squad];
        const x = camera.screenX(flag.x);
        let y = camera.screenY(flag.y) - 50 - 16 * Math.min(1, age * 3);
        for (const [px, py] of placed) if (Math.abs(px - x) < 70 && Math.abs(py - y) < 16) y = py - 16;
        placed.push([x, y]);
        ctx.globalAlpha = Math.min(1, (1 - age) * 3);
        ctx.strokeText(NOTES[kind][0], x, y);
        ctx.fillStyle = NOTES[kind][1];
        ctx.fillText(NOTES[kind][0], x, y);
      }
      ctx.restore();
    }
  };
})();
