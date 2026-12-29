// Ties everything together: owns the setup, the current battle and the main loop.
window.addEventListener('load', () => {
  const $ = (id) => document.getElementById(id);

  // Loading problems come first: they explain anything else that looks wrong.
  function showErrors() {
    const messages = [
      ...SA_MISSING_FILES.map((src) => `Could not load ${src}. Check its name in js/manifest.js.`),
      ...(window.SA ? SA.errors : [])
    ];
    $('errors').hidden = messages.length === 0;
    $('error-list').replaceChildren(...messages.map((text) => {
      const li = document.createElement('li');
      li.textContent = text;
      return li;
    }));
  }
  SA.sprites.checkLooks();
  showErrors();

  const TICK = SA.config.dt;
  const FRAME_BUDGET_MS = 24; // most time per frame spent simulating
  const canvas = $('field');
  const camera = new SA.Camera();
  const renderer = new SA.Renderer(canvas, camera);

  let setup = SA.setup.validate({ version: 1, seed: 1, blocks: [] });
  let scenarioId = '';
  let history = [];
  let sim = new SA.Sim(setup);
  let mode = 'setup';       // setup, running, paused, ended
  let speed = 1;
  let owed = 0;             // battle seconds not yet simulated
  let tickMs = 0;           // smoothed cost of a tick
  let drawMs = 0;           // and of drawing a frame
  let learned = new Set();  // tips the user has shown they no longer need
  let lastRun = null;       // to confirm that rematches repeat exactly
  let rate = { from: 0, ticks: 0 }; // to measure the real speed

  // ---- Setup editing ----

  function changeSetup(next, { remember = true, scenario = '' } = {}) {
    if (remember) {
      history.push({ setup, scenarioId });
      if (history.length > 100) history.shift();
    }
    // The selection stays if these are still the same squads, perhaps elsewhere.
    const old = setup.blocks;
    const same = next.blocks.length === old.length &&
      next.blocks.every((b, n) => b.team === old[n].team && b.unit === old[n].unit && b.count === old[n].count);
    setup = next;
    scenarioId = scenario;
    notify('');
    rebuild(same && mode === 'setup' ? command.ids : []);
  }

  function rebuild(selected = []) {
    sim = new SA.Sim(setup);
    camera.setField(sim.field);
    owed = 0;
    tickMs = 0;
    command.reset();
    feed.reset();
    setMode('setup');
    if (selected.length) command.select(selected);
    panel.showSetup(setup, scenarioId, history.length > 0);
    placement.refresh();
  }

  function undo() {
    if (mode !== 'setup' || !history.length) return;
    const previous = history.pop();
    changeSetup(previous.setup, { remember: false, scenario: previous.scenarioId });
  }

  function loadScenario(id) {
    const scenario = SA.scenarios.find((s) => s.id === id);
    try {
      // Scenarios say nothing about morale, so the switch stays where it is.
      changeSetup(SA.setup.validate({ morale: setup.morale, ...scenario.setup }), { scenario: id });
    } catch (error) {
      panel.showSetup(setup, scenarioId, history.length > 0);
      notify(`Can't load this scenario. ${error.message}`);
    }
  }

  // Moves the armies to another field, keeping them centred. Refuses, with the
  // reason, if some blocks can't fit.
  function changeField(id) {
    const from = SA.setup.fieldOf(setup);
    const to = SA.config.fields[id];
    let blocks = setup.blocks.map((b) => ({ ...b, x: b.x + (to.w - from.w) / 2, y: b.y + (to.h - from.h) / 2 }));
    // If the armies stick out on one side, slide them all together first.
    const boxes = blocks.map(SA.setup.bounds);
    const slide = (low, high, size) => {
      const a = Math.min(...boxes.map((b) => b[low]));
      const z = Math.max(...boxes.map((b) => b[high]));
      return a < 0 ? -a : z > size ? Math.max(size - z, -a) : 0;
    };
    if (blocks.length) {
      const dx = slide('x0', 'x1', to.w);
      const dy = slide('y0', 'y1', to.h);
      blocks = blocks.map((b) => ({ ...b, x: b.x + dx, y: b.y + dy }));
    }
    const placed = [];
    let stuck = 0;
    for (const block of blocks) {
      const inside = SA.setup.slideInside(block, to);
      if (SA.setup.problemWith(inside, placed, to)) stuck++;
      placed.push(inside);
    }
    if (stuck) {
      panel.showSetup(setup, scenarioId, history.length > 0);
      notify(`The ${to.name} field is too small: ${stuck} of ${blocks.length} blocks would not fit, so the field was not changed. Move, erase or shrink some blocks first.`);
      return;
    }
    changeSetup({ ...setup, field: id, blocks: placed });
  }

  function save() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(setup, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'army-setup.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function load(file) {
    try {
      let data;
      try { data = JSON.parse(await file.text()); } catch { throw new Error('It is not a valid setup file.'); }
      changeSetup(SA.setup.validate(data));
    } catch (error) {
      notify(`Can't load ${file.name}. ${error.message}`);
    }
  }

  // ---- Messages ----

  let refused = false; // whether the notice is about something that was refused

  function notify(text) {
    refused = false;
    $('notice').textContent = text;
    $('notice').hidden = !text;
  }

  // Why a change to the selected blocks was not made.
  function refuse(problem) {
    notify(`Nothing was changed. ${problem}`);
    refused = true;
  }

  // A quiet tip in the corner, shown only until the user has got the idea.
  function hint() {
    let text = '';
    if (mode === 'setup') {
      const empty = SA.teams.filter((_, team) => !setup.blocks.some((b) => b.team === team)).map((t) => t.name);
      if (empty.length) text = `Add ${empty.join(' and ')} units to start a battle.`;
      else if (panel.tool === 'erase') text = 'Click a block to remove it.';
      else if (command.ids.length) text = ''; // the card says what can be done
      else if (!learned.has('place')) text = 'Click to place a block. Click one to select it, or drag it to move it. Drag the ground to pan, scroll to zoom.';
    } else if (command.active() && !command.ids.length && !learned.has('select')) {
      text = 'Click a squad to give it orders. Press ? for all controls.';
    }
    $('hint').textContent = text;
    $('hint').hidden = !text;
  }

  // A label beside the pointer.
  function tip(text, x, y, isProblem) {
    const el = $('tip');
    el.hidden = !text;
    if (!text) return;
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle('problem', isProblem);
    const right = x + 18 + el.offsetWidth > camera.viewW - 4;
    const below = y + 22 + el.offsetHeight > camera.viewH - 4;
    el.style.left = `${Math.max(4, right ? x - 12 - el.offsetWidth : x + 18)}px`;
    el.style.top = `${Math.max(4, below ? y - 12 - el.offsetHeight : y + 22)}px`;
  }

  // ---- Battle control ----

  function setMode(next) {
    if (refused) notify('');
    mode = next;
    const canFight = [0, 1].every((team) => setup.blocks.some((b) => b.team === team));
    $('start').textContent = { setup: 'Start battle', running: 'Pause', paused: 'Resume', ended: 'Rematch' }[mode];
    $('start').disabled = !canFight;
    $('step').disabled = !canFight || mode === 'running' || mode === 'ended';
    $('reset').disabled = mode === 'setup';
    panel.setLocked(mode !== 'setup');
    $('result').hidden = mode !== 'ended';
    $('slow').hidden = true;
    rate = { from: 0, ticks: 0 };
    showStats(true);
    hint();
  }

  function startOrPause() {
    if ($('start').disabled) return;
    if (mode === 'setup' && placement.drag) placement.cancelDrag();
    if (mode === 'running') setMode('paused');
    else if (mode === 'ended') { rebuild(); setMode('running'); } else setMode('running');
    placement.refresh();
  }

  function singleStep() {
    if (mode === 'setup' && placement.drag) placement.cancelDrag();
    if (mode === 'setup') setMode('paused');
    runTick();
    owed = 0;
    if (!sim.result) showStats(true);
  }

  function runTick() {
    const t0 = performance.now();
    sim.step();
    const ms = performance.now() - t0;
    tickMs = tickMs ? tickMs + (ms - tickMs) * 0.1 : ms;
    if (sim.result) finish();
    // At fixed ticks, so that two runs can be compared by eye. In a big battle
    // the sum itself would cause a hitch, so it waits for a pause.
    else if (mode === 'running' && sim.tick % 30 === 0 && sim.count <= 10000) $('hash').textContent = sim.hash();
  }

  const clock = (ticks) => {
    const seconds = Math.floor(ticks / SA.config.tickRate);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  };

  function finish() {
    const { winner, reason } = sim.result;
    const hash = sim.hash();
    const key = JSON.stringify([setup, sim.orders]); // orders change the battle too
    const rows = sim.tally();
    let title = 'Draw';
    if (winner >= 0) {
      const loser = 1 - winner;
      const fielded = rows.reduce((sum, row) => sum + (row.team === loser ? row.fielded : 0), 0);
      const ran = sim.teamFled[loser] + sim.teamRouting[loser];
      title = ran > fielded * 0.25 ? `${SA.teams[winner].name} routs ${SA.teams[loser].name}` : `${SA.teams[winner].name} wins`;
    }
    $('result-title').textContent = title;
    $('result').dataset.winner = winner;
    $('result-text').textContent = `${reason} Battle time ${clock(sim.tick)}.`;
    let check = `Final state ${hash}.`;
    if (lastRun && lastRun.key === key) {
      check += lastRun.hash === hash ? ' Identical to the previous run.' : ' DIFFERENT from the previous run: a determinism bug.';
    }
    $('result-hash').textContent = check;
    lastRun = { key, hash };

    // Arrow runners are counted with their archers, so say how many there were.
    const runners = (row) => sim.squads.reduce((sum, s) => sum + (s.team === row.team && s.unit === row.unit ? s.carriers : 0), 0);
    $('result-rows').replaceChildren(...rows.map((row) => {
      const tr = document.createElement('tr');
      tr.dataset.side = row.team;
      for (const value of [`${SA.teams[row.team].name} ${row.unit.name}`, row.fielded, row.fielded - row.alive - row.fled, row.fled, row.alive]) {
        const td = document.createElement('td');
        td.textContent = value.toLocaleString('en');
        tr.append(td);
      }
      if (runners(row)) {
        const note = document.createElement('small');
        note.textContent = `with ${SA.Command.runners(runners(row))}`;
        tr.firstChild.append(note);
      }
      return tr;
    }));
    setMode('ended');
  }

  function showStats(withHash) {
    const alive = sim.teamAlive;
    const running = sim.teamRouting;
    const total = alive[0] + alive[1];
    ['red', 'blue'].forEach((side, team) => {
      $(`${side}-count`).textContent = (alive[team] - running[team]).toLocaleString('en');
      $(`${side}-fleeing`).textContent = running[team] ? `${running[team].toLocaleString('en')} fleeing` : '';
    });
    // Red fighting, red fleeing, blue fleeing, blue fighting, as shares of the bar.
    const share = (n) => `${total ? n / total * 100 : 50}%`;
    $('balance').style.setProperty('--red', share(alive[0] - running[0]));
    $('balance').style.setProperty('--middle', share(alive[0]));
    $('balance').style.setProperty('--blue', share(alive[0] + running[1]));
    $('time').textContent = clock(sim.tick);
    $('tick').textContent = sim.tick.toLocaleString('en');
    $('cost').textContent = sim.tick ? `${tickMs.toFixed(1)} ms` : '–';
    if (withHash) $('hash').textContent = sim.hash();
    else if (sim.count > 10000) $('hash').textContent = 'on pause';
  }

  // Tells the user when the computer can't keep the chosen speed, or when the
  // battle is about to end because nobody is fighting.
  function watchSpeed(now, ticks) {
    if (!rate.from) { rate.from = now; return; }
    rate.ticks += ticks;
    if (now - rate.from < 1000) return;
    const actual = rate.ticks * TICK / ((now - rate.from) / 1000);
    rate = { from: now, ticks: 0 };
    const { quietDrawTicks } = SA.config;
    const quiet = sim.tick - Math.max(sim.lastDamageTick, sim.lastMarchTick);
    let text = '';
    if (quiet > quietDrawTicks / 2) text = `Nobody is fighting. The battle ends in a draw in ${Math.ceil((quietDrawTicks - quiet) * TICK)} s.`;
    else if (actual < speed * 0.85) text = `Running at ${actual.toFixed(actual < 1 ? 2 : 1)}×, as fast as this computer can`;
    $('slow').textContent = text;
    $('slow').hidden = !text;
  }

  // The fastest speed this computer can keep up while leaving time to draw.
  // Spending battle time at this rate, rather than running late and dropping
  // the debt, keeps the motion even when a tick takes longer than a frame.
  function affordableSpeed() {
    if (!tickMs) return Infinity;
    const perFrame = Math.max(1, Math.floor(FRAME_BUDGET_MS / tickMs));
    return TICK * 1000 / Math.max(tickMs / 0.8, tickMs + drawMs / perFrame);
  }

  function setSpeed(value) {
    speed = value;
    rate = { from: 0, ticks: 0 };
    for (const button of document.querySelectorAll('[data-speed]')) {
      button.setAttribute('aria-pressed', Number(button.dataset.speed) === speed);
    }
  }

  function toggleBanners() {
    renderer.showBanners = renderer.showBanners === false;
    $('banners').setAttribute('aria-pressed', renderer.showBanners);
  }

  // Shows squads named in the battle feed.
  function lookAt(ids) {
    const at = ids.map((id) => sim.squads[id]);
    const living = at.filter((s) => s.alive > 0);
    const list = living.length ? living : at;
    const x = list.reduce((sum, s) => sum + s.centreX, 0) / list.length;
    const y = list.reduce((sum, s) => sum + s.centreY, 0) / list.length;
    camera.pan((camera.x - x) * camera.scale, (camera.y - y) * camera.scale);
    const close = camera.fitScale() * 2;
    if (list.length === 1 && camera.scale < close) camera.zoomAt(camera.viewW / 2, camera.viewH / 2, close / camera.scale);
    command.select(ids);
  }

  // ---- Wiring ----

  const panel = new SA.Panel({
    field: () => sim.field,
    // Whoever picks what to place next is done with the selection.
    change: () => { command.select([]); placement.refresh(); },
    tool: () => { command.select([]); placement.refresh(); },
    undo,
    clear: (team) => changeSetup({ ...setup, blocks: setup.blocks.filter((b) => b.team !== team) }),
    scenario: loadScenario,
    fieldSize: changeField,
    morale: (morale) => changeSetup({ ...setup, morale }, { scenario: scenarioId }),
    seed: (seed) => changeSetup({ ...setup, seed }, { scenario: scenarioId }),
    save,
    load
  });

  const command = new SA.Command({
    camera,
    sim: () => sim,
    active: () => mode !== 'ended',
    deploying: () => mode === 'setup',
    blockAt: (point) => placement.blockUnder(point),
    preview: (orders) => SA.setup.redeploy(sim, setup, orders),
    deploy: (blocks) => {
      // An order that changes nothing is not worth an undo.
      const differs = (b, n) => Object.keys(b).some((key) => b[key] !== setup.blocks[n][key]);
      if (blocks.some(differs)) changeSetup({ ...setup, blocks });
    },
    refuse,
    morale: () => setup.morale !== false,
    changed: () => {
      if (command.ids.length) learned.add('select');
      if (refused) notify('');
      hint();
      placement.refresh();
    }
  });
  const feed = new SA.Feed($('feed'), lookAt);

  const placement = new SA.Placement({
    canvas, camera, panel, tip, command, refuse,
    editable: () => mode === 'setup',
    blocks: () => setup.blocks,
    field: () => sim.field,
    squad: (id) => sim.squads[id],
    place: (block) => { learned.add('place'); changeSetup({ ...setup, blocks: [...setup.blocks, block] }); },
    erase: (index) => changeSetup({ ...setup, blocks: setup.blocks.filter((_, n) => n !== index) })
  });

  $('start').addEventListener('click', startOrPause);
  $('step').addEventListener('click', singleStep);
  $('reset').addEventListener('click', () => rebuild());
  $('result-reset').addEventListener('click', () => rebuild());
  $('result-rematch').addEventListener('click', startOrPause);
  $('result-close').addEventListener('click', () => { $('result').hidden = true; });
  for (const button of document.querySelectorAll('[data-speed]')) {
    button.addEventListener('click', () => setSpeed(Number(button.dataset.speed)));
  }
  $('banners').addEventListener('click', toggleBanners);
  $('help-open').addEventListener('click', () => $('help').showModal());
  const zoom = (factor) => camera.zoomAt(camera.viewW / 2, camera.viewH / 2, factor);
  $('zoom-in').addEventListener('click', () => zoom(1.4));
  $('zoom-out').addEventListener('click', () => zoom(1 / 1.4));
  $('zoom-fit').addEventListener('click', () => camera.fit());

  // Clicking a control with the mouse must not leave it holding the keyboard,
  // or Space would press it again instead of pausing. Tab still works as usual.
  let byMouse = false;
  document.addEventListener('pointerdown', () => { byMouse = true; }, true);
  document.addEventListener('keydown', () => { byMouse = false; }, true);
  const letGo = (event) => {
    if (byMouse && event.target.matches('button, select, [type="checkbox"], [type="range"]')) event.target.blur();
  };
  document.addEventListener('click', (event) => { if (!event.target.matches('select')) letGo(event); });
  document.addEventListener('change', letGo);

  const PAN = {
    KeyW: [0, 1], KeyA: [1, 0], KeyS: [0, -1], KeyD: [-1, 0],
    ArrowUp: [0, 1], ArrowLeft: [1, 0], ArrowDown: [0, -1], ArrowRight: [-1, 0]
  };
  const held = new Set();
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());

  function escape() {
    if (placement.drag) placement.cancelDrag();
    else if (command.ids.length) command.select([]);
    else $('result').hidden = true;
  }

  const keys = {
    Escape: escape,
    Space: startOrPause,
    Equal: () => zoom(1.4),
    NumpadAdd: () => zoom(1.4),
    Minus: () => zoom(1 / 1.4),
    NumpadSubtract: () => zoom(1 / 1.4),
    Digit1: () => setSpeed(0.5),
    Digit2: () => setSpeed(1),
    Digit3: () => setSpeed(2),
    Digit4: () => setSpeed(4),
    KeyF: () => { camera.fit(); placement.refresh(); },
    KeyB: toggleBanners,
    KeyR: (event) => placement.rotate(event.shiftKey ? -1 : 1)
  };

  window.addEventListener('keydown', (event) => {
    if ($('help').open) return; // the dialog handles Escape itself
    const typing = event.target.closest('select, textarea, input:not([type="checkbox"])');
    if (typing) {
      if (event.code === 'Enter' && typing.matches('input')) typing.blur();
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      const letter = event.key.toLowerCase();
      if (letter === 'z') { event.preventDefault(); undo(); }
      if (letter === 'a' && command.active()) {
        event.preventDefault();
        if (mode === 'setup' && panel.tool === 'erase') panel.setTool('place'); // to be able to move them
        command.selectSide();
      }
      return;
    }
    if (event.altKey) return;
    if (event.key === '?') { event.preventDefault(); held.clear(); $('help').showModal(); return; }
    if (PAN[event.code]) { event.preventDefault(); held.add(event.code); return; }
    if (event.code === 'Space' && event.target.closest('button, input')) return; // presses that control
    if (keys[event.code]) {
      event.preventDefault();
      if (!event.repeat) keys[event.code](event);
    }
  });
  new ResizeObserver(() => {
    renderer.resize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio || 1);
  }).observe(canvas);

  // ---- Main loop ----

  let lastFrame = performance.now();
  function frame(now) {
    // A long gap means the tab was hidden, not that the battle should race on.
    const elapsed = Math.max(0, Math.min(0.25, (now - lastFrame) / 1000));
    lastFrame = now;
    if (mode === 'running') {
      owed += elapsed * Math.min(speed, affordableSpeed());
      const t0 = performance.now();
      let ticks = 0;
      while (owed >= TICK && mode === 'running') {
        runTick();
        owed -= TICK;
        ticks++;
        // Out of time: drop the debt, so the battle slows down but skips nothing.
        if (performance.now() - t0 > FRAME_BUDGET_MS) { owed = Math.min(owed, TICK); break; }
      }
      if (mode === 'running') {
        watchSpeed(now, ticks);
        if (ticks) showStats(false);
      }
    }
    if (held.size) {
      let dx = 0;
      let dy = 0;
      for (const code of held) { dx += PAN[code][0]; dy += PAN[code][1]; }
      camera.pan(dx * elapsed * 700, dy * elapsed * 700);
    }
    if (held.size || camera.moving) placement.refresh();
    placement.hover(now);
    command.refresh();
    feed.update(sim);
    const blend = mode === 'running' ? Math.min(1, owed / TICK) : 1;
    const t0 = performance.now();
    renderer.draw(sim, blend, (ctx, cam, at) => {
      if (mode === 'setup') placement.drawOverlay(ctx, cam);
      command.drawOverlay(ctx, cam, at);
    });
    drawMs += (performance.now() - t0 - drawMs) * 0.1;
    requestAnimationFrame(frame);
  }
  loadScenario(SA.scenarios[0].id);
  history = [];
  setSpeed(1);
  panel.showSetup(setup, scenarioId, false);
  requestAnimationFrame(frame);

  // For the browser console: SA.debug.sim is the battle on screen.
  SA.debug = { camera, renderer, command, get sim() { return sim; }, get setup() { return setup; }, get mode() { return mode; } };
});
