// Small math / helper utilities.
window.U = {
  clamp: function (v, a, b) { return v < a ? a : (v > b ? b : v); },
  lerp: function (a, b, t) { return a + (b - a) * t; },
  rand: function (a, b) { return a + Math.random() * (b - a); },
  randInt: function (a, b) { return Math.floor(a + Math.random() * (b - a + 1)); }, // inclusive
  chance: function (pct) { return Math.random() * 100 < pct; },
  pick: function (arr) { return arr[Math.floor(Math.random() * arr.length)]; },
};

// Tiny pixel-font renderer (5x5 glyphs) so the game needs no font assets.
window.FONT = {
  W: 4, H: 6, // cell size incl. spacing
  glyphs: {
    'A': [0b01110, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001],
    'B': [0b11110, 0b10001, 0b11110, 0b10001, 0b10001, 0b11110],
    'C': [0b01111, 0b10000, 0b10000, 0b10000, 0b10000, 0b01111],
    'D': [0b11110, 0b10001, 0b10001, 0b10001, 0b10001, 0b11110],
    'E': [0b11111, 0b10000, 0b11110, 0b10000, 0b10000, 0b11111],
    'F': [0b11111, 0b10000, 0b11110, 0b10000, 0b10000, 0b10000],
    'G': [0b01110, 0b10001, 0b10000, 0b10111, 0b10001, 0b01111],
    'H': [0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
    'I': [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b11111],
    'J': [0b00111, 0b00010, 0b00010, 0b00010, 0b10010, 0b01100],
    'K': [0b10001, 0b10010, 0b11100, 0b10010, 0b10001, 0b10001],
    'L': [0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b11111],
    'M': [0b10001, 0b11011, 0b10101, 0b10101, 0b10001, 0b10001],
    'N': [0b10001, 0b11001, 0b10101, 0b10011, 0b10001, 0b10001],
    'O': [0b01110, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
    'P': [0b11110, 0b10001, 0b10001, 0b11110, 0b10000, 0b10000],
    'Q': [0b01110, 0b10001, 0b10001, 0b10101, 0b10010, 0b01101],
    'R': [0b11110, 0b10001, 0b10001, 0b11110, 0b10010, 0b10001],
    'S': [0b01111, 0b10000, 0b01110, 0b00001, 0b00001, 0b11110],
    'T': [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
    'U': [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
    'V': [0b10001, 0b10001, 0b10001, 0b10001, 0b01010, 0b00100],
    'W': [0b10001, 0b10001, 0b10101, 0b10101, 0b11011, 0b10001],
    'X': [0b10001, 0b01010, 0b00100, 0b00100, 0b01010, 0b10001],
    'Y': [0b10001, 0b01010, 0b00100, 0b00100, 0b00100, 0b00100],
    'Z': [0b11111, 0b00010, 0b00100, 0b01000, 0b10000, 0b11111],
    '0': [0b01110, 0b10011, 0b10101, 0b11001, 0b10001, 0b01110],
    '1': [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b01110],
    '2': [0b01110, 0b10001, 0b00001, 0b00110, 0b01000, 0b11111],
    '3': [0b11110, 0b00001, 0b01110, 0b00001, 0b00001, 0b11110],
    '4': [0b10001, 0b10001, 0b11111, 0b00001, 0b00001, 0b00001],
    '5': [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b11110],
    '6': [0b01110, 0b10000, 0b11110, 0b10001, 0b10001, 0b01110],
    '7': [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000],
    '8': [0b01110, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
    '9': [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b01110],
    'm': [0b00000, 0b00000, 0b11010, 0b10101, 0b10101, 0b10101],
    '.': [0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b00100],
    ',': [0b00000, 0b00000, 0b00000, 0b00000, 0b00100, 0b01000],
    '-': [0b00000, 0b00000, 0b01110, 0b00000, 0b00000, 0b00000],
    '!': [0b00100, 0b00100, 0b00100, 0b00100, 0b00000, 0b00100],
    '/': [0b00001, 0b00010, 0b00100, 0b01000, 0b10000, 0b00000],
    "'": [0b00100, 0b00100, 0b00000, 0b00000, 0b00000, 0b00000],
    ':': [0b00000, 0b00100, 0b00000, 0b00100, 0b00000, 0b00000],
    ' ': [0, 0, 0, 0, 0, 0],
  },
  draw: function (ctx, text, x, y, color, scale) {
    scale = scale || 1;
    ctx.fillStyle = color;
    text = String(text).toUpperCase();
    var cx = x;
    for (var i = 0; i < text.length; i++) {
      var g = this.glyphs[text[i]];
      if (g) {
        for (var row = 0; row < 6; row++) {
          var bits = g[row];
          for (var col = 0; col < 5; col++) {
            if (bits & (1 << (4 - col))) {
              ctx.fillRect(cx + col * scale, y + row * scale, scale, scale);
            }
          }
        }
      }
      cx += (5 + 1) * scale;
    }
    return cx - x;
  },
  width: function (text, scale) {
    scale = scale || 1;
    return String(text).length * 6 * scale - scale;
  },
  drawCenter: function (ctx, text, cx, y, color, scale) {
    this.draw(ctx, text, Math.round(cx - this.width(text, scale) / 2), y, color, scale);
  },
};