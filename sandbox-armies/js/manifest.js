// The one list of script files, used by index.html, tests.html and the site's homepage.
// To add a unit, behaviour, attack or formation: create its file, then add one line here.
(function () {
  const files = {
    core: [
      'js/core/namespace.js',
      'js/core/random.js',
      'js/core/registry.js',
      'js/core/registries.js',
      'js/sim/armour.js' // here, as units name what they wear
    ],
    behaviours: [
      'js/behaviours/advance.js',
      'js/behaviours/charge.js',
      'js/behaviours/ranged.js',
      'js/behaviours/skirmish.js',
      'js/behaviours/hold.js'
    ],
    attacks: [
      'js/attacks/melee.js',
      'js/attacks/projectile.js'
    ],
    formations: [
      'js/formations/line.js',
      'js/formations/column.js',
      'js/formations/wedge.js',
      'js/formations/square.js',
      'js/formations/loose.js'
    ],
    units: [
      'js/units/swordsman.js',
      'js/units/spearman.js',
      'js/units/archer.js',
      'js/units/knight.js',
      'js/units/horse-archer.js',
      'js/units/catapult.js'
    ],
    sim: [
      'js/sim/layout.js',
      'js/sim/setup.js',
      'js/sim/squads.js',
      'js/sim/avoid.js',
      'js/sim/morale.js',
      'js/sim/supply.js',
      'js/sim/world.js',
      'js/sim/grid.js',
      'js/sim/targeting.js',
      'js/sim/movement.js',
      'js/sim/combat.js',
      'js/sim/projectiles.js',
      'js/sim/api.js',
      'js/sim/sim.js',
      'js/scenarios.js'
    ],
    render: [
      'js/render/camera.js',
      'js/render/sprites.js',
      'js/render/ground.js',
      'js/render/glview.js',
      'js/render/canvasview.js',
      'js/render/banners.js',
      'js/render/renderer.js'
    ],
    game: [
      'js/ui/panel.js',
      'js/ui/placement.js',
      'js/ui/command.js',
      'js/ui/feed.js',
      'js/ui/main.js'
    ],
    preview: ['js/preview.js'],
    tests: ['js/tests.js']
  };

  const page = document.currentScript.dataset.page; // 'game', 'preview' or 'tests'
  const root = new URL('..', document.currentScript.src); // so pages in other folders can use this too
  const order = ['core', 'behaviours', 'attacks', 'formations', 'units', 'sim', ...(page === 'tests' ? [] : ['render']), page];

  window.SA_MISSING_FILES = [];
  for (const group of order) {
    for (const src of files[group] || []) {
      const script = document.createElement('script');
      script.src = new URL(src, root);
      script.async = false; // keeps the listed order
      script.onerror = () => window.SA_MISSING_FILES.push(src);
      document.head.appendChild(script);
    }
  }
})();
