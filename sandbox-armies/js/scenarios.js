// Sample setups for the Scenario dropdown. No DOM: the tests use these too.
(function () {
  // [team, unit, count, width, x, y, options]
  const block = (team, unit, count, width, x, y, more) =>
    ({ team, unit, count, width, x, y, spacing: 1.2, orders: null, ...more });

  // The same army on both sides, mirrored.
  const mirrored = (rows, field = 'standard') => rows.flatMap(([unit, count, width, x, y, more]) => [
    block(0, unit, count, width, x, y, more),
    block(1, unit, count, width, SA.config.fields[field].w - x, y, more)
  ]);

  const make = (id, name, seed, blocks, field = 'standard') =>
    ({ id, name, setup: { version: 1, seed, field, blocks } });

  SA.scenarios = [
    make('line-battle', 'Line battle (740)', 1066, mirrored([
      ['swordsman', 120, 30, 150, 120],
      ['spearman', 60, 15, 150, 88],
      ['spearman', 60, 15, 150, 152],
      ['archer', 90, 30, 138, 120],
      ['knight', 20, 10, 140, 62],
      ['knight', 20, 10, 140, 178]
    ])),
    make('spears-vs-knights', 'Spears against knights (300)', 1314, [
      block(0, 'spearman', 220, 44, 160, 120, { orders: 'hold', spacing: 1 }),
      block(1, 'knight', 80, 20, 260, 120)
    ]),
    make('siege', 'Under the catapults (526)', 1304, [
      block(0, 'catapult', 6, 6, 70, 120, { spacing: 2 }),
      block(0, 'archer', 120, 30, 100, 120),
      block(0, 'spearman', 100, 25, 116, 120),
      block(1, 'swordsman', 300, 50, 300, 120, { spacing: 1.5 })
    ]),
    make('steppe-raid', 'Steppe raid (300)', 1241, [
      block(0, 'horse-archer', 60, 15, 130, 80),
      block(0, 'horse-archer', 60, 15, 130, 160),
      block(1, 'swordsman', 140, 28, 260, 120),
      block(1, 'archer', 40, 20, 275, 120)
    ]),
    make('wedge-charge', 'Wedges break the line (760)', 1346, [
      block(0, 'knight', 60, 10, 130, 75, { formation: 'wedge' }),
      block(0, 'knight', 60, 10, 130, 120, { formation: 'wedge' }),
      block(0, 'knight', 60, 10, 130, 165, { formation: 'wedge' }),
      block(0, 'swordsman', 160, 40, 100, 120),
      block(1, 'swordsman', 100, 25, 260, 75),
      block(1, 'swordsman', 100, 25, 260, 120),
      block(1, 'swordsman', 100, 25, 260, 165),
      block(1, 'archer', 60, 30, 280, 120),
      block(1, 'spearman', 60, 20, 300, 120)
    ]),
    make('ten-thousand', 'Ten thousand (10,000)', 10000, mirrored([
      ['swordsman', 2000, 125, 150, 120],
      ['spearman', 1200, 120, 125, 120],
      ['archer', 1400, 120, 105, 120],
      ['knight', 200, 10, 130, 28],
      ['knight', 200, 10, 130, 212]
    ])),
    // The two biggest: a line, archers behind it, reserves, and cavalry wings.
    make('forty-thousand', 'Forty thousand (40,000)', 40000, mirrored([
      ['spearman', 2500, 80, 262, 101],
      ['swordsman', 2500, 80, 262, 192],
      ['spearman', 2500, 80, 262, 283],
      ['archer', 1500, 80, 230, 101],
      ['archer', 1500, 80, 230, 192],
      ['archer', 1500, 80, 230, 283],
      ['swordsman', 2500, 80, 194, 146],
      ['swordsman', 2500, 80, 194, 238],
      ['knight', 750, 20, 235, 30],
      ['knight', 750, 20, 235, 354],
      ['horse-archer', 750, 20, 145, 30],
      ['horse-archer', 750, 20, 145, 354]
    ], 'large'), 'large'),
    make('eighty-thousand', 'Eighty thousand (80,000)', 80000, mirrored([
      ['spearman', 3500, 94, 419, 129],
      ['swordsman', 3500, 94, 419, 235],
      ['swordsman', 3500, 94, 419, 341],
      ['spearman', 3500, 94, 419, 447],
      ['archer', 2000, 94, 380, 129],
      ['archer', 2000, 94, 380, 235],
      ['archer', 2000, 94, 380, 341],
      ['archer', 2000, 94, 380, 447],
      ['swordsman', 3500, 94, 335, 129],
      ['spearman', 3500, 94, 335, 235],
      ['spearman', 3500, 94, 335, 341],
      ['swordsman', 3500, 94, 335, 447],
      ['knight', 1000, 25, 395, 44],
      ['knight', 1000, 25, 395, 532],
      ['horse-archer', 1000, 25, 300, 44],
      ['horse-archer', 1000, 25, 300, 532]
    ], 'vast'), 'vast')
  ];
})();
