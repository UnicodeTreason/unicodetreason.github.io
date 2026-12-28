"use strict";

// Falling sand simulation. No DOM, clock or random numbers in here: the grid
// after a tick depends only on the grid before it, the tick count and whatever
// was painted. The same inputs on the same ticks always give the same result.

const EMPTY = 0;
const SAND = 1;
const WATER = 2;
const ROCK = 3;

// Most cells water can slide sideways in one tick.
const WATER_SPEED = 4;

class SandSim {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.cells = new Uint8Array(width * height);
    this.moved = new Uint8Array(width * height);
    this.tick = 0;
  }

  // Anything outside the grid acts as rock, which gives us walls and a floor.
  get(x, y) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return ROCK;
    return this.cells[y * this.width + x];
  }

  clear() {
    this.cells.fill(EMPTY);
    this.tick = 0;
  }

  // Paint a filled circle. Sand and water only fill empty cells, while rock
  // and the eraser (EMPTY) replace whatever is there.
  paint(cx, cy, radius, material) {
    const overwrite = material === ROCK || material === EMPTY;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (dx * dx + dy * dy > radius * radius + radius) continue;
        if (x < 0 || y < 0 || x >= this.width || y >= this.height) continue;
        const i = y * this.width + x;
        if (overwrite || this.cells[i] === EMPTY) this.cells[i] = material;
      }
    }
  }

  // Paint along a line so fast strokes have no gaps.
  paintLine(x0, y0, x1, y1, radius, material) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= steps; i++) {
      const x = Math.round(x0 + ((x1 - x0) * i) / steps);
      const y = Math.round(y0 + ((y1 - y0) * i) / steps);
      this.paint(x, y, radius, material);
    }
  }

  step() {
    this.moved.fill(0);
    // Bottom up, so a falling cell moves only one row per tick. The sweep
    // direction alternates to avoid a left or right bias.
    const leftToRight = this.tick % 2 === 0;
    for (let y = this.height - 1; y >= 0; y--) {
      for (let n = 0; n < this.width; n++) {
        const x = leftToRight ? n : this.width - 1 - n;
        const i = y * this.width + x;
        if (this.moved[i]) continue;
        const cell = this.cells[i];
        if (cell !== SAND && cell !== WATER) continue;
        // Which side to try first: a fixed pattern in place of a coin flip.
        const side = (x + y + this.tick) % 2 === 0 ? 1 : -1;
        if (!this.fall(x, y, cell, side) && cell === WATER) {
          this.flow(x, y, side);
        }
      }
    }
    this.tick++;
  }

  // Move straight down, or else diagonally down. Returns true if it moved.
  fall(x, y, cell, side) {
    for (const dx of [0, side, -side]) {
      const target = this.get(x + dx, y + 1);
      const open = target === EMPTY || (cell === SAND && target === WATER);
      // Don't squeeze diagonally past rock, so thin sloped walls hold.
      if (!open || (dx !== 0 && this.get(x + dx, y) === ROCK)) continue;
      this.swap(x, y, x + dx, y + 1);
      return true;
    }
    return false;
  }

  // Slide water toward the nearest drop it can reach. With no drop in reach it
  // stays put, so pools settle instead of shuffling forever.
  flow(x, y, side) {
    let canGoFirst = true;
    let canGoSecond = true;
    for (let d = 1; canGoFirst || canGoSecond; d++) {
      canGoFirst = canGoFirst && this.get(x + side * d, y) === EMPTY;
      canGoSecond = canGoSecond && this.get(x - side * d, y) === EMPTY;
      let dir = 0;
      if (canGoFirst && this.get(x + side * d, y + 1) === EMPTY) dir = side;
      else if (canGoSecond && this.get(x - side * d, y + 1) === EMPTY) dir = -side;
      if (dir !== 0) {
        this.swap(x, y, x + dir * Math.min(d, WATER_SPEED), y);
        return;
      }
    }
  }

  swap(x0, y0, x1, y1) {
    const a = y0 * this.width + x0;
    const b = y1 * this.width + x1;
    const cell = this.cells[a];
    this.cells[a] = this.cells[b];
    this.cells[b] = cell;
    this.moved[a] = 1;
    this.moved[b] = 1;
  }
}
