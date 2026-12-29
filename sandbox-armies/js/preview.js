// A small battle for the card on the site's homepage. It is fought once, only
// while the card is on screen, and then stops.
(function () {
  const TICK_MS = 1000 / SA.config.tickRate;
  const VIEW_WIDTH = 88;   // metres of field across the card
  const STILL_TICKS = 240; // the moment shown to those who prefer no motion

  const canvas = document.getElementById('battle-preview');
  const middle = SA.config.fields.standard;

  // The same army on both sides, `back` metres from the middle of the field.
  const both = (unit, count, width, back, y) => [0, 1].map((team) => ({
    team, unit, count, width, spacing: 1.2, orders: null,
    x: middle.w / 2 + (team === 0 ? -back : back), y: middle.h / 2 + y
  }));

  const sim = new SA.Sim(SA.setup.validate({
    version: 1,
    seed: 1066,
    blocks: [
      ...both('swordsman', 60, 20, 20, 0),
      ...both('spearman', 30, 10, 20, -17.5),
      ...both('spearman', 30, 10, 20, 17.5),
      ...both('archer', 40, 20, 31, 0)
    ]
  }));
  const camera = new SA.Camera();
  const renderer = new SA.Renderer(canvas, camera);
  renderer.showBanners = false;

  function draw(blend) { renderer.draw(sim, blend); }

  // Resizing blanks the canvas, so draw again even if the battle is over.
  new ResizeObserver(() => {
    camera.fitted = false; // keep our own close view, not the whole field
    camera.scale = canvas.clientWidth / VIEW_WIDTH;
    renderer.resize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio || 1);
    draw(1);
  }).observe(canvas);

  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    sim.run(STILL_TICKS);
    return;
  }

  let request = 0;
  let last = 0;
  let owed = 0; // milliseconds of battle not yet simulated

  function frame(now) {
    // At most a few ticks at once: a slow device fights slower, never differently.
    owed = Math.min(owed + Math.max(0, now - last), TICK_MS * 3);
    last = now;
    for (; owed >= TICK_MS && !sim.result; owed -= TICK_MS) sim.step();
    draw(sim.result ? 1 : owed / TICK_MS);
    request = sim.result ? 0 : requestAnimationFrame(frame);
  }

  new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(request);
    request = 0;
    if (!entry.isIntersecting || sim.result) return;
    last = performance.now();
    request = requestAnimationFrame(frame);
  }).observe(canvas);
})();
