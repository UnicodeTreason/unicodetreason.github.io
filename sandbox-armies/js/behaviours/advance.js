SA.behaviours.register({
  id: 'advance',
  name: 'Advance',
  description: 'Walks to the nearest enemy and fights.',
  think(api, i) {
    // Stop a little inside reach so small shoves don't break contact.
    if (api.distToTarget(i) <= api.range(i) * 0.8) api.stop(i);
    else api.moveToEnemy(i);
  }
});
