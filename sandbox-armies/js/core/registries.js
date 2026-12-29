// SA.behaviours, SA.attacks, SA.formations and SA.units. Field reference:
// docs/04-units-and-behaviours.md
(function () {
  const required = true;

  SA.behaviours = new SA.Registry('Behaviour', (raw, path) => {
    const item = SA.checkFields(raw, {
      id: { type: 'string', required },
      name: { type: 'string', required },
      description: { type: 'string', default: '' },
      options: { type: 'numberMap', default: {} },
      think: { type: 'any', required }
    }, path);
    if (typeof item.think !== 'function') throw new Error(`${path}: think must be a function`);
    return item;
  });

  SA.attacks = new SA.Registry('Attack', (raw, path) => {
    const item = SA.checkFields(raw, {
      id: { type: 'string', required },
      whileMoving: { type: 'boolean', default: true },
      fields: { type: 'any', default: {} },
      execute: { type: 'any', required }
    }, path);
    if (typeof item.execute !== 'function') throw new Error(`${path}: execute must be a function`);
    return item;
  });

  SA.formations = new SA.Registry('Formation', (raw, path) => {
    const item = SA.checkFields(raw, {
      id: { type: 'string', required },
      name: { type: 'string', required },
      description: { type: 'string', default: '' },
      usesWidth: { type: 'boolean', default: false },
      spacing: { type: 'number', default: 1, min: 1, max: 4 },
      layout: { type: 'any', required }
    }, path);
    if (typeof item.layout !== 'function') throw new Error(`${path}: layout must be a function`);
    return item;
  });

  // For formations made of centred ranks: filesIn(rank) says how many fit in each.
  SA.formationRows = function (count, filesIn) {
    const slots = [];
    for (let rank = 0; slots.length < count; rank++) {
      const files = Math.min(filesIn(rank), count - slots.length);
      for (let file = 0; file < files; file++) slots.push([-rank, file - (files - 1) / 2]);
    }
    return slots;
  };

  // Fields every attack has, whatever its type.
  const commonAttackFields = (attackType) => ({
    type: { type: 'string', required },
    damage: { type: 'number', required, min: 0 },
    range: { type: 'number', required, min: 0.1, max: 400 },
    minRange: { type: 'number', default: 0, min: 0 },
    cooldown: { type: 'number', required, min: 0.05 },
    bonusVs: { type: 'numberMap', default: {}, min: 0 },
    knockback: { type: 'number', default: 0, min: 0 },
    whileMoving: { type: 'boolean', default: attackType.whileMoving }
  });

  SA.units = new SA.Registry('Unit', (raw, path) => {
    const unit = SA.checkFields(raw, {
      id: { type: 'string', required },
      name: { type: 'string', required },
      category: { type: 'string', default: 'Other' },
      description: { type: 'string', default: '' },
      tags: { type: 'strings', default: [] },
      hp: { type: 'number', required, min: 1 },
      armour: { type: 'number', default: 0, min: 0 },
      wears: { type: 'string', default: 'none', oneOf: SA.armour.LEVELS.map((level) => level.id) },
      shield: { type: 'boolean', default: false },
      speed: { type: 'number', required, min: 0, max: SA.config.maxSpeed },
      accel: { type: 'number', default: 8, min: 0.1 },
      radius: { type: 'number', default: 0.4, min: 0.2, max: 3 },
      mass: { type: 'number', default: 80, min: 1 },
      morale: { type: 'number', default: 50, min: 1, max: 100 }, // steadiness
      sight: { type: 'number', min: SA.config.minSight },
      behaviour: { type: 'string', default: 'advance' },
      behaviourOptions: { type: 'numberMap', default: {} },
      attack: { type: 'any', required },
      look: {
        type: 'object',
        default: { shape: 'round', weapon: 'none' },
        fields: {
          shape: { type: 'string', default: 'round' },
          weapon: { type: 'string', default: 'none' }
        }
      }
    }, path);

    const behaviour = SA.behaviours.get(unit.behaviour);
    if (!behaviour) {
      throw new Error(`${path}.behaviour: "${unit.behaviour}" is not registered (known: ${SA.behaviours.all().map((b) => b.id).join(', ')})`);
    }
    for (const key of Object.keys(unit.behaviourOptions)) {
      if (!Object.hasOwn(behaviour.options, key)) {
        throw new Error(`${path}.behaviourOptions: "${unit.behaviour}" has no option "${key}"`);
      }
    }

    const attackType = unit.attack && SA.attacks.get(unit.attack.type);
    if (!attackType) {
      throw new Error(`${path}.attack.type: "${unit.attack && unit.attack.type}" is not registered (known: ${SA.attacks.all().map((a) => a.id).join(', ')})`);
    }
    unit.attack = Object.freeze(SA.checkFields(
      unit.attack, { ...commonAttackFields(attackType), ...attackType.fields }, `${path}.attack`));
    if (unit.attack.minRange >= unit.attack.range) {
      throw new Error(`${path}.attack.minRange: must be less than range`);
    }

    if (unit.sight === null) unit.sight = Math.max(30, unit.attack.range * 1.15);
    return unit;
  });

  // Dropdown data: [{ category, units }], in registration order.
  SA.units.byCategory = function () {
    const groups = new Map();
    for (const unit of this.all()) {
      if (!groups.has(unit.category)) groups.set(unit.category, []);
      groups.get(unit.category).push(unit);
    }
    return [...groups].map(([category, units]) => ({ category, units }));
  };
})();
