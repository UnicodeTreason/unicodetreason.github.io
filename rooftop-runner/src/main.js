// Bootstrap: canvas scaling, input, fixed-timestep loop.
(function () {
  var CFG = window.CFG;
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  function resize() {
    var ww = window.innerWidth;
    var wh = window.innerHeight - 30; // leave room for the hint line
    var scale = Math.min(ww / CFG.VIEW_W, wh / CFG.VIEW_H);
    if (scale >= 1) scale = Math.floor(scale);
    canvas.style.width = Math.floor(CFG.VIEW_W * scale) + 'px';
    canvas.style.height = Math.floor(CFG.VIEW_H * scale) + 'px';
  }
  window.addEventListener('resize', resize);
  resize();

  // --- input: one button ---
  function press() { Game.press(); }
  function release() { Game.release(); }

  window.addEventListener('keydown', function (e) {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault();
      if (!e.repeat) press();
    } else if (e.code === 'KeyM') {
      SFX.toggleMute();
    }
  });
  window.addEventListener('keyup', function (e) {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') release();
  });
  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    press();
  });
  window.addEventListener('pointerup', release);
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) release();
  });

  // --- fixed timestep loop ---
  var STEP = 1 / 60;
  var acc = 0;
  var last = performance.now();

  Game.init();

  function frame(now) {
    var dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1; // tab was hidden or hitched
    acc += dt;
    while (acc >= STEP) {
      Game.update(STEP);
      acc -= STEP;
    }
    Game.draw(ctx);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();