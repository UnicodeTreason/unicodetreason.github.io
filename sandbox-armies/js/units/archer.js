SA.units.register({
  id: 'archer',
  name: 'Archer',
  category: 'Ranged',
  description: 'Deadly at long range while the arrows last. Weak up close.',
  tags: ['infantry', 'archer'],
  hp: 70, armour: 1, speed: 3, radius: 0.4, mass: 70, morale: 35,
  behaviour: 'ranged',
  attack: {
    type: 'projectile', damage: 44, range: 60, cooldown: 2.6,
    projectileSpeed: 45, scatter: 2.5, aimSpread: 9, hitRadius: 0.8,
    vital: { chance: 0.41, multiplier: 10 }, bonusVs: { siege: 0.2 },
    ammo: 40, carrierPer: 20,
    friendlyFire: true, projectileLook: 'arrow'
  },
  look: { shape: 'round', weapon: 'bow' }
});
