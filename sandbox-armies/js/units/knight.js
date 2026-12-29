SA.units.register({
  id: 'knight',
  name: 'Knight',
  category: 'Cavalry',
  description: 'Devastating charge. Avoid spears.',
  tags: ['cavalry'],
  hp: 240, armour: 8, wears: 'plate', shield: true, speed: 9, accel: 5, radius: 0.8, mass: 600, morale: 85,
  behaviour: 'charge',
  attack: {
    type: 'melee', damage: 32, range: 1.3, cooldown: 1.2,
    charge: { minSpeed: 5, multiplier: 3, knockback: 5 }
  },
  look: { shape: 'mounted', weapon: 'lance' }
});
