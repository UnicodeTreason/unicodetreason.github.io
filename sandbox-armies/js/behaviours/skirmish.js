SA.behaviours.register({
  id: 'skirmish',
  name: 'Skirmish',
  description: 'Stays near maximum range and backs off when approached.',
  options: { retreatInside: 0.6, approachOutside: 0.9 }, // fractions of full range
  think(api, i) {
    const dist = api.distToTarget(i);
    const range = api.range(i);
    if (dist < range * api.option(i, 'retreatInside')) api.moveAway(i);
    else if (dist > range * api.option(i, 'approachOutside')) api.moveToEnemy(i);
    else api.keepRank(i);
  }
});
