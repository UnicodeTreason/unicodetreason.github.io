// A short list of squads breaking and rallying, and captains killed. Events of the same kind close
// together share a line, so a battle of any size stays readable.
(function () {
  const LINES = 4;
  const { tickRate } = SA.config;
  const MERGE_TICKS = 5 * tickRate;
  const SHOW_TICKS = 25 * tickRate;

  SA.Feed = class {
    // pick(ids): called when a line is clicked
    constructor(element, pick) {
      this.element = element;
      this.pick = pick;
      this.reset();
    }

    reset() {
      this.read = 0;    // events already handled
      this.lines = [];  // { team, kind, tick, ids, button }
      this.element.replaceChildren();
    }

    update(sim) {
      const changed = new Set();
      for (; this.read < sim.events.length; this.read++) {
        const { tick, squad, kind } = sim.events[this.read];
        const { team } = sim.squads[squad];
        let line = this.lines.find((l) => l.team === team && l.kind === kind && tick - l.tick < MERGE_TICKS);
        if (!line) {
          line = { team, kind, tick, ids: [], button: document.createElement('button') };
          line.button.type = 'button';
          line.button.dataset.side = team;
          line.button.addEventListener('click', () => this.pick(line.ids));
          this.lines.push(line);
          this.element.append(line.button);
        }
        if (!line.ids.includes(squad)) line.ids.push(squad);
        changed.add(line);
      }
      for (const { ids, team, kind, button } of changed) {
        const side = SA.teams[team].name;
        if (kind === 'fell') button.textContent = ids.length === 1 ? `${side} ${sim.squads[ids[0]].unit.name} captain fell` : `${ids.length} ${side} captains fell`;
        else button.textContent = ids.length === 1 ? `${side} ${sim.squads[ids[0]].unit.name} squad ${kind}` : `${ids.length} ${side} squads ${kind}`;
      }
      while (this.lines.length > LINES || (this.lines.length && sim.tick - this.lines[0].tick > SHOW_TICKS)) {
        this.lines.shift().button.remove();
      }
    }
  };
})();
