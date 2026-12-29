SA.formations.register({
  id: 'line',
  name: 'Line',
  description: 'Close ranks at the chosen width.',
  usesWidth: true,
  layout: (count, width) => SA.formationRows(count, () => width)
});
