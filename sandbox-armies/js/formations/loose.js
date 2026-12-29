SA.formations.register({
  id: 'loose',
  name: 'Loose',
  description: 'A line with double gaps, so splash damage hits fewer.',
  usesWidth: true,
  spacing: 2,
  layout: (count, width) => SA.formationRows(count, () => width)
});
