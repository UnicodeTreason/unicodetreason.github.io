// Turns a formation into a tidy list of slots: centred on (0, 0), front rank
// first, each rank from one side to the other. Distances are in pitches (the
// gap between neighbours), so the same layout serves every unit type.
(function () {
  const cache = new Map();
  const MOST_CACHED = 400000; // places, so about 6 MB
  let cached = 0;

  // Front rank first, then side to side.
  const order = (a, b) => b[0] - a[0] || a[1] - b[1];

  function build(id, count, width) {
    const slots = SA.formations.get(id).layout(count, width);
    if (slots.length !== count) {
      throw new Error(`Formation "${id}": layout gave ${slots.length} places for ${count} soldiers`);
    }
    // Usually in order already. Big squads come here whenever they close ranks,
    // so skip a sort that would only confirm it.
    let sorted = true;
    let low = slots[0][1];
    let high = low;
    for (let n = 1; n < count; n++) {
      if (sorted && order(slots[n - 1], slots[n]) > 0) sorted = false;
      low = Math.min(low, slots[n][1]);
      high = Math.max(high, slots[n][1]);
    }
    if (!sorted) slots.sort(order);
    const front = slots[0][0];
    const back = slots[count - 1][0];
    const midF = (front + back) / 2;
    const midL = (low + high) / 2;
    const forward = new Float64Array(count);
    const lateral = new Float64Array(count);
    for (let n = 0; n < count; n++) {
      forward[n] = slots[n][0] - midF;
      lateral[n] = slots[n][1] - midL;
    }
    return {
      count, forward, lateral,
      front: front - midF, // half the depth
      side: high - midL    // half the breadth
    };
  }

  SA.layout = function (id, count, width) {
    const files = SA.formations.get(id).usesWidth ? Math.min(width, count) : 0;
    const key = `${id}|${count}|${files}`;
    let found = cache.get(key);
    if (!found) {
      found = build(id, count, files);
      cached += count;
      if (cached > MOST_CACHED || cache.size >= 1000) { // only a cache: results never depend on it
        cache.clear();
        cached = count;
      }
      cache.set(key, found);
    }
    return found;
  };
})();
