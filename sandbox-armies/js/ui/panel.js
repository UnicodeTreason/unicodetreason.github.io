// The side panel: choosing what to place. Every list is built from a registry.
(function () {
  const $ = (id) => document.getElementById(id);

  function option(value, text) {
    const el = document.createElement('option');
    el.value = value;
    el.textContent = text;
    return el;
  }

  function wholeNumber(input, fallback) {
    const value = Math.round(Number(input.value));
    if (!Number.isFinite(value) || input.value.trim() === '') return fallback;
    return Math.max(Number(input.min), Math.min(Number(input.max), value));
  }

  SA.Panel = class {
    // on: { field(), change, tool, undo, clear(team), scenario(id), fieldSize(id), morale(on), seed(n), save, load(file) }
    constructor(on) {
      this.on = on;
      this.team = 0;
      this.tool = 'place';
      this.autoWidth = true; // rows widen with the count until the user picks a width
      $('count').max = $('width').max = SA.config.maxBlock;

      for (const { category, units } of SA.units.byCategory()) {
        const group = document.createElement('optgroup');
        group.label = category;
        for (const unit of units) group.append(option(unit.id, unit.name));
        $('unit').append(group);
      }
      for (const formation of SA.formations.all()) $('formation').append(option(formation.id, formation.name));
      for (const scenario of SA.scenarios) $('scenario').append(option(scenario.id, scenario.name));

      for (const [id, { name, w, h }] of Object.entries(SA.config.fields)) {
        $('field-size').append(option(id, `${name} (${w} × ${h} m)`));
      }

      $('field-size').addEventListener('change', () => on.fieldSize($('field-size').value));
      $('morale').addEventListener('change', () => on.morale($('morale').checked));
      $('unit').addEventListener('change', () => {
        // Back to what this unit usually has.
        $('armour').value = '';
        $('shield').checked = SA.units.get($('unit').value).shield;
        this.showUnit();
        on.change();
      });
      $('orders').addEventListener('change', () => { this.showOrders(); on.change(); });
      $('armour').addEventListener('change', () => { this.showUnit(); on.change(); });
      $('shield').addEventListener('change', () => { this.showUnit(); on.change(); });
      $('formation').addEventListener('change', () => { this.showFormation(); on.change(); });
      $('scenario').addEventListener('change', () => { if ($('scenario').value) on.scenario($('scenario').value); });

      for (const button of document.querySelectorAll('[data-team]')) {
        button.addEventListener('click', () => {
          this.team = Number(button.dataset.team);
          this.showPressed();
          on.change();
        });
      }
      for (const button of document.querySelectorAll('[data-tool]')) {
        button.addEventListener('click', () => this.setTool(button.dataset.tool));
      }

      // Tidy the number once the user leaves the field, not while typing.
      $('count').addEventListener('input', () => { this.suggestWidth(); on.change(); });
      $('width').addEventListener('input', () => { this.autoWidth = false; on.change(); });
      for (const id of ['count', 'width']) {
        $(id).addEventListener('change', () => {
          if (id === 'width' && $(id).value === '') this.autoWidth = true;
          $(id).value = wholeNumber($(id), 100);
          this.suggestWidth();
          on.change();
        });
      }
      $('spacing').addEventListener('input', () => {
        $('spacing-value').textContent = `${Number($('spacing').value).toFixed(1)}×`;
        on.change();
      });

      $('facing').addEventListener('input', () => { this.showFacing(); on.change(); });

      $('undo').addEventListener('click', on.undo);
      $('clear-red').addEventListener('click', () => on.clear(0));
      $('clear-blue').addEventListener('click', () => on.clear(1));
      $('seed').addEventListener('change', () => {
        $('seed').value = wholeNumber($('seed'), 1);
        on.seed(Number($('seed').value));
      });
      $('new-seed').addEventListener('click', () => {
        $('seed').value = Math.floor(Math.random() * 1000000);
        on.seed(Number($('seed').value));
      });
      $('save').addEventListener('click', on.save);
      $('load').addEventListener('click', () => $('load-file').click());
      $('load-file').addEventListener('change', () => {
        const file = $('load-file').files[0];
        $('load-file').value = ''; // lets the same file be chosen again
        if (file) on.load(file);
      });

      $('shield').checked = SA.units.get($('unit').value).shield;
      this.showUnit();
      this.showFormation();
      this.showPressed();
    }

    // Four times as wide as deep, so a big block still fits the field.
    suggestWidth() {
      if (this.autoWidth) $('width').value = Math.ceil(Math.sqrt(wholeNumber($('count'), 100) * 4));
    }

    // How far the next block is turned from facing the other side, in degrees clockwise.
    get turn() { return Number($('facing').value); }

    // Turns the next block further, going round past either end of the slider.
    turnBy(degrees) {
      $('facing').value = (this.turn + degrees + 540) % 360 - 180;
      this.showFacing();
    }

    showFacing() {
      const { turn } = this;
      const text = turn === 0 ? 'Ahead' : Math.abs(turn) === 180 ? 'Behind' : `${Math.abs(turn)}° ${turn > 0 ? 'right' : 'left'}`;
      $('facing-value').textContent = text;
      $('facing').setAttribute('aria-valuetext', text);
    }

    setTool(tool) {
      this.tool = tool;
      this.showPressed();
      this.on.tool();
    }

    showPressed() {
      for (const b of document.querySelectorAll('[data-team]')) b.setAttribute('aria-pressed', Number(b.dataset.team) === this.team);
      for (const b of document.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', b.dataset.tool === this.tool);
      this.drawPortrait();
    }

    // The armour chosen for a unit, as a block has it: null for what it usually wears.
    armourFor(unit) {
      if (!SA.armour.choosable(unit)) return { armour: null, shield: null };
      const shield = $('shield').checked;
      return { armour: $('armour').value || null, shield: shield === unit.shield ? null : shield };
    }

    showUnit() {
      const unit = SA.units.get($('unit').value);
      if (!unit) return;
      const chosen = $('orders').value;
      const usual = SA.behaviours.get(unit.behaviour);
      $('orders').replaceChildren(option('', `Default (${usual.name})`),
        ...SA.behaviours.all().filter((b) => b !== usual).map((b) => option(b.id, b.name)));
      $('orders').value = chosen;
      if ($('orders').selectedIndex < 0) $('orders').value = '';

      const { LEVELS } = SA.armour;
      const level = $('armour').value;
      // The usual one has no value, as in a block.
      $('armour').replaceChildren(...LEVELS.map(({ id, name }) => option(id === unit.wears ? '' : id, name)));
      $('armour').value = level === unit.wears ? '' : level;
      if ($('armour').selectedIndex < 0) $('armour').value = '';
      $('armour').disabled = $('shield').disabled = !SA.armour.choosable(unit);
      const worn = SA.armour.worn(unit, this.armourFor(unit));
      const { blow, arrow, overhead } = SA.armour.chances(worn);
      const percent = (chance) => `${Math.round(chance * 100)}%`;

      const a = unit.attack;
      const bonus = Object.entries(a.bonusVs).map(([tag, by]) => `${tag} ${by}×`);
      const rows = [
        ['Health', unit.hp], ['Armour', SA.armour.pointsOff(unit, SA.armour.levelOf(worn.wears))], ['Speed', `${unit.speed} m/s`],
        ['Damage', a.damage], ['Reach', a.minRange ? `${a.minRange} to ${a.range} m` : `${a.range} m`],
        ['Every', `${a.cooldown} s`], ['Morale', unit.morale]
      ];
      if (blow > 0) rows.push(['Stops blows', percent(blow)]);
      if (arrow > 0) rows.push(['Stops arrows', percent(arrow)]);
      if (overhead > 0) rows.push(['Shield up', percent(overhead)]);
      if (a.vital) rows.push(['Vital hit', `${Math.round(a.vital.chance * 100)}%, ${a.vital.multiplier}×`]);
      if (a.ammo) rows.push(['Arrows', a.ammo]);
      if (a.carrierPer) rows.push(['Runners', `1 per ${a.carrierPer}`]);
      if (a.selfServe) rows.push(['Refill', 'at their start']);
      if (bonus.length) rows.push(['Against', bonus.join(', ')]);
      if (a.charge) rows.push(['Charge', `${a.charge.multiplier}× damage`]);
      if (a.splash) rows.push(['Splash', `${a.splash} m`]);
      $('unit-stats').replaceChildren(...rows.map(([name, value]) => {
        const row = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = name;
        dd.textContent = value;
        row.append(dt, dd);
        return row;
      }));
      $('unit-text').textContent = unit.description;
      this.showOrders();
      this.drawPortrait();
    }

    showOrders() {
      const unit = SA.units.get($('unit').value);
      $('orders-text').textContent = SA.behaviours.get($('orders').value || unit.behaviour).description;
    }

    showFormation() {
      const formation = SA.formations.get($('formation').value);
      if (!formation) return;
      $('formation-text').textContent = formation.description;
      $('width').disabled = !formation.usesWidth;
    }

    drawPortrait() {
      const unit = SA.units.get($('unit').value);
      if (!unit) return;
      const canvas = $('portrait');
      const ctx = canvas.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.translate(canvas.width * 0.4, canvas.height / 2);
      const zoom = canvas.width / (unit.radius * 4.6);
      ctx.scale(zoom, zoom);
      SA.sprites.drawUnit(ctx, unit, SA.teamColours[this.team], undefined, undefined, SA.armour.worn(unit, this.armourFor(unit)));
    }

    // The block these settings would place at a field position, or null.
    blockAt(x, y) {
      if (!SA.units.has($('unit').value)) return null;
      return SA.setup.slideInside(SA.Placement.turned({
        team: this.team,
        unit: $('unit').value,
        orders: $('orders').value || null,
        count: wholeNumber($('count'), 100),
        width: wholeNumber($('width'), 20),
        spacing: Number($('spacing').value),
        formation: $('formation').value || 'line',
        ...this.armourFor(SA.units.get($('unit').value)),
        x, y
      }, this.turn), this.on.field());
    }

    showSetup(setup, scenarioId, canUndo) {
      $('seed').value = setup.seed;
      $('scenario').value = scenarioId || '';
      $('field-size').value = setup.field || 'standard';
      $('morale').checked = setup.morale !== false;
      const [red, blue] = [0, 1].map((team) => SA.setup.totalUnits(setup.blocks.filter((b) => b.team === team)));
      const { maxUnits } = SA.config;
      const text = (n) => n.toLocaleString('en');
      $('capacity').textContent = red + blue < maxUnits
        ? `${text(red + blue)} placed, room for ${text(maxUnits - red - blue)} more`
        : `Full: all ${text(maxUnits)} soldiers are placed`;
      $('capacity-bar').style.setProperty('--red', `${red / maxUnits * 100}%`);
      $('capacity-bar').style.setProperty('--both', `${(red + blue) / maxUnits * 100}%`);
      $('undo').disabled = !canUndo;
      $('clear-red').disabled = !setup.blocks.some((b) => b.team === 0);
      $('clear-blue').disabled = !setup.blocks.some((b) => b.team === 1);
    }

    setLocked(locked) {
      $('builder').disabled = locked;
      $('locked-note').hidden = !locked;
    }
  };
})();
