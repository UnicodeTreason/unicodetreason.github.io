SA.formations.register({
  id: 'square',
  name: 'Square',
  description: 'Thick walls on every side around an empty middle.',
  layout(count) {
    const wall = (side) => Math.ceil(side / 4);
    const hole = (side) => side - wall(side) * 2;
    const holds = (side) => side * side - Math.max(0, hole(side)) * Math.max(0, hole(side));
    let side = 1;
    while (holds(side) < count) side++;

    const slots = [];
    for (let rank = 0; slots.length < count; rank++) {
      const files = [];
      const hollowRank = rank >= wall(side) && rank < side - wall(side);
      for (let file = 0; file < side; file++) {
        const hollow = hollowRank && file >= wall(side) && file < side - wall(side);
        if (!hollow) files.push(file - (side - 1) / 2);
      }
      // Too few left for the last rank: centre them.
      const left = count - slots.length;
      if (left < files.length) {
        for (let n = 0; n < left; n++) slots.push([-rank, n - (left - 1) / 2]);
      } else {
        for (const file of files) slots.push([-rank, file]);
      }
    }
    return slots;
  }
});
