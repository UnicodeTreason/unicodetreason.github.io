SA.units.register({
  id: 'catapult',
  name: 'Catapult',
  category: 'Siege',
  description: 'Huge splash at extreme range. Helpless up close.',
  tags: ['siege'],
  hp: 350, armour: 4, speed: 0.9, accel: 1, radius: 1.7, mass: 1500, morale: 40,
  behaviour: 'ranged',
  attack: {
    type: 'projectile', damage: 110, range: 130, minRange: 30, cooldown: 7,
    projectileSpeed: 32, scatter: 5, splash: 4, knockback: 6,
    friendlyFire: true, projectileLook: 'stone'
  },
  look: { shape: 'machine', weapon: 'none' }
});
