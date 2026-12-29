(function () {
  const CHARGING = 0;
  const FIGHTING = 1;
  const PULLING_BACK = 2;

  SA.behaviours.register({
    id: 'charge',
    name: 'Charge',
    description: 'Hits at full speed, fights briefly, then pulls back to charge again.',
    options: { fightSeconds: 2.5, pullBackSeconds: 3.5, pullBackDistance: 22 },
    think(api, i) {
      const state = api.state(i);

      if (state === CHARGING) {
        api.moveToEnemy(i);
        if (api.distToTarget(i) <= api.range(i)) api.setState(i, FIGHTING);
      } else if (state === FIGHTING) {
        // Keep pressing forward so the charge carries into the line.
        api.moveToEnemy(i);
        if (api.secondsInState(i) > api.option(i, 'fightSeconds')) api.setState(i, PULLING_BACK);
      } else {
        const clear = !api.hasTarget(i) || api.distToTarget(i) > api.option(i, 'pullBackDistance');
        if (clear || api.secondsInState(i) > api.option(i, 'pullBackSeconds')) {
          api.setState(i, CHARGING);
          api.moveToEnemy(i);
        } else {
          api.moveAway(i);
        }
      }
    }
  });
})();
