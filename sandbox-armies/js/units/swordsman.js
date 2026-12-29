SA.units.register({
  id: 'swordsman',
  name: 'Swordsman',
  category: 'Infantry',
  description: 'Armoured line infantry. Stops more arrows than most.',
  tags: ['infantry'],
  hp: 120, armour: 6, wears: 'steel', shield: true, speed: 3, radius: 0.4, mass: 90, morale: 60,
  behaviour: 'advance',
  attack: { type: 'melee', damage: 24, range: 0.9, cooldown: 1.1 },
  look: { shape: 'round', weapon: 'sword' }
});
