SA.behaviours.register({
  id: 'ranged',
  name: 'Ranged',
  description: 'Closes to firing range, then stands and shoots.',
  options: { standAt: 0.92 }, // fraction of full range
  think(api, i) {
    if (api.hasTarget(i)) {
      // Front ranks go a little closer, so the ranks behind can shoot too.
      const range = api.range(i);
      const room = Math.min(api.ranksBehind(i), range * 0.4);
      if (api.distToTarget(i) <= range * api.option(i, 'standAt') - room) api.keepRank(i);
      else api.moveToEnemy(i);
    } else if (api.distToEnemyArea(i) <= api.minRange(i)) {
      // Everyone nearby is too close to shoot. Wait rather than walk into them.
      api.stop(i);
    } else {
      api.moveToEnemy(i);
    }
  }
});
