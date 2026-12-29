SA.formations.register({
  id: 'wedge',
  name: 'Wedge',
  description: 'A point that widens toward the rear.',
  layout(count) {
    // A full wedge has ranks of 1, 3, 5... Men missing from that are left out
    // of the rear ranks two at a time, so the back edge never looks ragged.
    const ranks = Math.ceil(Math.sqrt(count));
    const missing = ranks * ranks - count;
    const short = (rank) => Math.max(0, Math.min(2, missing - (ranks - 1 - rank) * 2));
    return SA.formationRows(count, (rank) => rank * 2 + 1 - short(rank));
  }
});