"use strict";

// Theme toggle. The saved theme is applied in the <head> of index.html.
const root = document.documentElement;
const themeButton = document.getElementById("theme");

function labelThemeButton() {
  themeButton.textContent = root.dataset.theme === "dark" ? "Light mode" : "Dark mode";
}

themeButton.addEventListener("click", () => {
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  labelThemeButton();
  try {
    localStorage.setItem("theme", root.dataset.theme);
  } catch { /* Storage is blocked: the choice lasts until the page closes. */ }
});

labelThemeButton();

// Falling Sand preview: the real simulation, playing one short scripted scene
// and then stopping.
const POUR_TICKS = 420;
const TOTAL_TICKS = 1450; // Long enough for the water to settle.
const TICK_MS = 1000 / 60;
const COLOURS = ["#15171c", "#e2be70", "#3a7ec9", "#7a7d85"];

const canvas = document.getElementById("preview");
const ctx = canvas.getContext("2d");
const sim = new SandSim(canvas.width, canvas.height);

sim.paintLine(22, 40, 62, 52, 1, ROCK);
sim.paintLine(140, 34, 108, 46, 1, ROCK);
sim.paintLine(88, 89, 88, 66, 1, ROCK);

function tick() {
  if (sim.tick < POUR_TICKS && sim.tick % 4 === 0) {
    sim.paint(40, 3, 2, SAND);
    sim.paint(124, 3, 2, WATER);
  }
  sim.step();
}

function draw() {
  for (let y = 0; y < sim.height; y++) {
    for (let x = 0; x < sim.width; x++) {
      ctx.fillStyle = COLOURS[sim.get(x, y)];
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

let lastTime = performance.now();
let pending = 0;

function frame(now) {
  pending = Math.min(pending + Math.max(0, now - lastTime), TICK_MS * 5);
  lastTime = now;
  while (pending >= TICK_MS && sim.tick < TOTAL_TICKS) {
    tick();
    pending -= TICK_MS;
  }
  draw();
  if (sim.tick < TOTAL_TICKS) requestAnimationFrame(frame);
}

if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
  // Skip the animation and show how the scene ends.
  while (sim.tick < TOTAL_TICKS) tick();
  draw();
} else {
  requestAnimationFrame(frame);
}
