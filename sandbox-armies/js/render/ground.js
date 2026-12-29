// Paints the field: a plain grass picture of the whole of it, and a small
// repeating texture of grass blades for close views.
(function () {
  const BIGGEST = 2048; // pixels across the broad picture
  const TILE = 512;

  SA.paintGround = function (field) {
    let n = 0;
    const roll = () => SA.random(7, field.w, n++, 1);
    const scale = Math.min(4, BIGGEST / field.w);
    const base = document.createElement('canvas');
    base.width = Math.round(field.w * scale);
    base.height = Math.round(field.h * scale);
    const ctx = base.getContext('2d');
    ctx.scale(scale, scale);
    ctx.fillStyle = '#7d9b52'; // plain grass green
    ctx.fillRect(0, 0, field.w, field.h);

    // Blades on mid grey, which the renderer reads as lighter or darker than the picture.
    const tile = document.createElement('canvas');
    tile.width = tile.height = TILE;
    const t = tile.getContext('2d');
    t.fillStyle = 'rgb(128,128,128)';
    t.fillRect(0, 0, TILE, TILE);
    t.lineCap = 'round';
    for (let k = 0; k < 2600; k++) {
      const x = roll() * TILE;
      const y = roll() * TILE;
      const lean = (roll() - 0.5) * 12;
      const tall = 5 + roll() * 13;
      const v = k % 2 ? 172 : 84;
      t.strokeStyle = `rgba(${v},${v},${v},${0.2 + roll() * 0.35})`;
      t.lineWidth = 1 + roll() * 2.2;
      // Drawn at each edge it crosses, so the texture repeats without seams.
      for (const ox of [-TILE, 0, TILE]) {
        for (const oy of [-TILE, 0, TILE]) {
          if (x + ox < -20 || x + ox > TILE + 20 || y + oy < -20 || y + oy > TILE + 20) continue;
          t.beginPath();
          t.moveTo(x + ox, y + oy);
          t.quadraticCurveTo(x + ox + lean * 0.3, y + oy - tall * 0.6, x + ox + lean, y + oy - tall);
          t.stroke();
        }
      }
    }

    return { base, tile, scale, props: [] }; // no scattered plants on a plain field
  };
})();
