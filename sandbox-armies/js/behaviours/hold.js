SA.behaviours.register({
  id: 'hold',
  name: 'Hold position',
  description: 'Stands in formation and attacks whatever comes within range.',
  think(api, i) {
    api.holdMark(i);
  }
});
