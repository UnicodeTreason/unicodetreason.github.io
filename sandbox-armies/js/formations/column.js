SA.formations.register({
  id: 'column',
  name: 'Column',
  description: 'Narrow and about four times as deep as it is wide.',
  layout(count) {
    const files = Math.max(1, Math.round(Math.sqrt(count / 4)));
    return SA.formationRows(count, () => files);
  }
});
