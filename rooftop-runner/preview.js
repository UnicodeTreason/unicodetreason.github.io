"use strict";

// Rooftop Runner preview for the card on the site's homepage: the real game,
// played by a simple bot. It runs only while the card is on screen, and stops
// after a short while. Not part of the game itself.
(function () {
  const STEP = 1 / 60;
  const PLAY_SECONDS = 30;
  const START_X = 840;  // skip most of the opening hallway, just before its window
  const STILL_X = 1150; // the moment shown to those who prefer no motion

  const canvas = document.getElementById("runner-preview");
  const ctx = canvas.getContext("2d");
  let hold = 0; // seconds left on the current jump press

  function steer() {
    const player = Game.player;
    hold -= STEP;
    if (hold > 0) return;
    player.release();
    if (!player.onFloor || player.dead) return;

    const roof = World.buildings.find((b) => player.x >= b.x - 30 && player.x <= b.x + b.width + 30);
    if (!roof) return;
    const ahead = (x) => (x > player.x ? x - player.x : Infinity);
    const crate = Math.min(...roof.obstacles.filter((o) => !o.hit).map((o) => ahead(o.x)));
    const bomb = roof.bomb && roof.bomb.state === "landed" ? ahead(roof.bomb.cx) : Infinity;

    if (roof.x + roof.width - player.x < 26 + player.speed * 0.06) hold = 0.28;
    else if (crate < player.speed * 0.3) hold = 0.14;
    else if (bomb < player.speed * 0.4) hold = 0.2;
    if (hold > 0) player.press();
  }

  function step() {
    steer();
    Game.update(STEP);
    // Start again before the game reaches its game-over screen, which would
    // save the bot's distance as the visitor's best score.
    if (Game.player.dead && Game.deathT > 0.3) startAt(START_X);
  }

  function startAt(x) {
    hold = 0;
    Game.startRun();
    while (Game.player.x < x) step();
  }

  SFX.toggleMute(); // before anything plays, so no audio is ever created
  Game.player = new Player();

  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    startAt(STILL_X);
    Game.draw(ctx);
    return;
  }

  startAt(START_X);
  Game.draw(ctx);

  let request = 0;
  let last = 0;
  let owed = 0;   // seconds of play not yet simulated
  let played = 0;

  // Finish with the runner on a roof, not halfway through a fall.
  const finished = () => played >= PLAY_SECONDS && Game.player.onFloor && !Game.player.dead;

  function frame(now) {
    owed = Math.min(owed + Math.max(0, now - last) / 1000, STEP * 5);
    last = now;
    for (; owed >= STEP && !finished(); owed -= STEP) {
      step();
      played += STEP;
    }
    Game.draw(ctx);
    request = finished() ? 0 : requestAnimationFrame(frame);
  }

  new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(request);
    request = 0;
    if (!entry.isIntersecting || finished()) return;
    last = performance.now();
    request = requestAnimationFrame(frame);
  }).observe(canvas);
})();
