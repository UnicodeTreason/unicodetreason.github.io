SA.units.register({
  id: 'spearman',
  name: 'Spearman',
  category: 'Infantry',
  description: 'Long reach lets two ranks fight. Deadly to cavalry.',
  tags: ['infantry'],
  hp: 100, armour: 3, wears: 'leather', speed: 2.8, radius: 0.4, mass: 80, morale: 60,
  behaviour: 'advance',
  attack: {
    type: 'melee', damage: 18, range: 2.2, cooldown: 1.4,
    bonusVs: { cavalry: 3 }
  },
  look: { shape: 'round', weapon: 'spear' }
});
