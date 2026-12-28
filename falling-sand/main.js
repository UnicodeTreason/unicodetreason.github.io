"use strict";

// Drawing, input and timing for the simulation in sim.js.

const TICK_MS = 1000 / 60;
const MAX_TICKS_PER_FRAME = 5;

// Two RGB shades per material, indexed by cell value.
const COLOURS = [
  [[21, 23, 28], [21, 23, 28]],
  [[226, 190, 112], [212, 174, 96]],
  [[58, 126, 201], [54, 120, 194]],
  [[122, 125, 133], [108, 111, 119]],
];

const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const image = ctx.createImageData(canvas.width, canvas.height);
const sim = new SandSim(canvas.width, canvas.height);

const brushSize = document.getElementById("brush-size");
const pauseButton = document.getElementById("pause");

let paused = false;
let pointer = null; // Last grid position while pressed, otherwise null.
let strokes = []; // Input waiting for the next tick.

function gridPosition(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: Math.floor(((event.clientX - rect.left) / rect.width) * canvas.width),
    y: Math.floor(((event.clientY - rect.top) / rect.height) * canvas.height),
  };
}

function addStroke(from, to) {
  const material = Number(document.querySelector("[name=material]:checked").value);
  strokes.push({ from, to, material, radius: Number(brushSize.value) });
}

canvas.addEventListener("pointerdown", (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  canvas.setPointerCapture(event.pointerId);
  pointer = gridPosition(event);
  addStroke(pointer, pointer);
});

canvas.addEventListener("pointermove", (event) => {
  if (!event.isPrimary || !pointer) return;
  const next = gridPosition(event);
  addStroke(pointer, next);
  pointer = next;
});

for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
  canvas.addEventListener(type, (event) => {
    if (event.isPrimary) pointer = null;
  });
}

pauseButton.addEventListener("click", () => {
  paused = !paused;
  pauseButton.textContent = paused ? "Play" : "Pause";
});

document.getElementById("clear").addEventListener("click", () => {
  strokes = [];
  sim.clear();
});

function runTick() {
  // Keep pouring while the pointer is held still.
  if (pointer && strokes.length === 0) addStroke(pointer, pointer);
  for (const { from, to, radius, material } of strokes) {
    sim.paintLine(from.x, from.y, to.x, to.y, radius, material);
  }
  strokes = [];
  if (!paused) sim.step();
}

// Speckle: a fixed scramble of the position that picks one of the two shades.
function grain(x, y) {
  const n = Math.imul(x * 374761393 + y * 668265263, 1274126177);
  return ((n ^ (n >>> 15)) >>> 7) & 1;
}

function draw() {
  for (let i = 0; i < sim.cells.length; i++) {
    const x = i % sim.width;
    const y = (i - x) / sim.width;
    const [r, g, b] = COLOURS[sim.cells[i]][grain(x, y)];
    image.data[i * 4] = r;
    image.data[i * 4 + 1] = g;
    image.data[i * 4 + 2] = b;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}

// Fixed timestep: the frame rate affects how often we draw, never the physics.
// A slow device drops time rather than taking bigger steps.
let lastTime = performance.now();
let pending = 0;

function frame(now) {
  pending += Math.max(0, now - lastTime);
  pending = Math.min(pending, TICK_MS * MAX_TICKS_PER_FRAME);
  lastTime = now;
  while (pending >= TICK_MS) {
    runTick();
    pending -= TICK_MS;
  }
  draw();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
