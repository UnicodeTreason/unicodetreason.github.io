// The single global. Everything else hangs off SA.
window.SA = {
  config: Object.freeze({
    tickRate: 30,
    dt: 1 / 30,
    fields: Object.freeze({  // a setup picks one by name; metres
      standard: Object.freeze({ name: 'Standard', w: 400, h: 240 }),
      large: Object.freeze({ name: 'Large', w: 640, h: 384 }),
      vast: Object.freeze({ name: 'Vast', w: 960, h: 576 })
    }),
    maxUnits: 80000,
    maxBlock: 10000,
    maxSpeed: 14,          // m/s, for every unit, knockback included
    minSight: 25,          // must exceed the diagonal of a coarse cell
    fineCell: 2,           // collision grid
    targetCell: 4,         // target search grid
    coarseCell: 16,        // nearest-enemy map
    coarseEvery: 10,       // ticks
    targetEvery: 8,        // ticks
    thinkEvery: 3,         // ticks
    quietDrawTicks: 60 * 30,
    maxTicks: 600 * 30
  }),
  teams: Object.freeze([{ name: 'Red' }, { name: 'Blue' }]),

  // Problems found while loading. The page shows these in a banner.
  errors: [],
  reportError(message) {
    SA.errors.push(message);
    console.error('[Sandbox Armies] ' + message);
  }
};
