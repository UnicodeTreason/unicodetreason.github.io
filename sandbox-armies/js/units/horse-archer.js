SA.units.register({
  id: 'horse-archer',
  name: 'Horse Archer',
  category: 'Cavalry',
  description: 'Shoots on the move and keeps out of reach.',
  tags: ['cavalry', 'archer'],
  hp: 130, armour: 2, wears: 'leather', speed: 8.5, accel: 6, radius: 0.75, mass: 450, morale: 50,
  behaviour: 'skirmish',
  attack: {
    type: 'projectile', damage: 38, range: 45, cooldown: 2.4, whileMoving: true,
    projectileSpeed: 45, scatter: 2.5, aimSpread: 9, hitRadius: 0.8,
    vital: { chance: 0.36, multiplier: 10 }, bonusVs: { siege: 0.2 },
    ammo: 30, selfServe: true,
    friendlyFire: true, projectileLook: 'arrow'
  },
  look: { shape: 'mounted', weapon: 'bow' }
});
