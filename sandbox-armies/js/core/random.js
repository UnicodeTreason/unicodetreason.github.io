// Stateless seeded random: the same four inputs always give the same value,
// whatever else has been rolled. `purpose` keeps separate rolls independent.
(function () {
  function mix(h) {
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    return h ^ (h >>> 16);
  }

  SA.random = function (seed, tick, id, purpose) {
    let h = mix((seed | 0) ^ 0x9e3779b9);
    h = mix((h + Math.imul(tick, 0x9e3779b1)) | 0);
    h = mix((h + Math.imul(id, 0x85ebca77)) | 0);
    h = mix((h + Math.imul(purpose, 0xc2b2ae3d)) | 0);
    return (h >>> 0) / 4294967296;
  };

  // Purpose numbers used by the built-in rules. Custom content: use 100 and up.
  SA.roll = Object.freeze({
    firstCooldown: 1, cooldown: 2, damage: 3, scatterX: 4, scatterY: 5, phase: 6, vital: 7,
    aim: 8, // and the next seven: see SA.spreadAim
    stopBlow: 16, stopArrow: 17
  });
})();
