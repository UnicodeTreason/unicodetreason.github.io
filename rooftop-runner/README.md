# Rooftop Runner

A one-button Canabalt-style endless runner in the browser. Flee the
collapsing city across rooftops, crane arms and office hallways — the whole
run is generated from your speed, and the city falls in behind you.

## Play

Open `index.html` in any browser (double-click works; no server, no build
step, runs from `file://`).

| Input | Action |
| --- | --- |
| Space / ↑ / W / click / tap | jump — tap for a hop, hold to leap farther |
| M | mute / unmute |

Hold the button *through* a landing to keep bouncing. Hitting a crate costs
30% of your speed. Falling, wall-smashing, or touching a landed bomb ends the
run; your best distance is kept.

## Structure

```
index.html          shell, fixed script order, 480x160 canvas
style.css           dark page, pixelated upscale
src/config.js       every tuning constant (from the original's published numbers)
src/util.js         math helpers + 5x5 pixel font
src/audio.js        WebAudio-synthesized SFX + wind bed
src/background.js   parallax sky, city layers, mothership, jets, girders
src/world.js        building generator (per Sequence.hx), obstacles, bombs,
                    collapse, doves, particles
src/render.js       draws the city and its entities
src/player.js       runner physics (per Player.hx) + procedural sprite
src/game.js         states, camera, collisions, HUD, game over
src/main.js         input, scaling, fixed-timestep loop
tests/harness.html  headless test suite (17 checks, all passing)
docs/ASSUMPTIONS.md every decision made without asking
```

## Tests

```
chrome --headless=new --virtual-time-budget=25000 --dump-dom tests/harness.html
```

Covers generator invariants over 600 buildings, jump/terminal-fall/
acceleration physics, each special mechanic (crates, windows, bombs,
collapse, cranes), and a 150-second bot-played smoke test with rendering.