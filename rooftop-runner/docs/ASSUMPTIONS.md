# Assumptions & design decisions

Everything ambiguous in the brief was resolved here without asking. Where the
two research sources disagreed (Adam Saltsman's "Tuning Canabalt" article vs.
the released HaxeFlixel port source at `github.com/ninjamuffin99/canabalt-hf`,
commit `a1f44cc`), the **source code won**, and the difference is noted.

## Faithfulness target

1. **Flash (2009) version, not the iOS variant.** The iOS port changed jump
   handling (tap vs. hold became less strict) and added character select. The
   Flash mechanics — hold-to-extend jump, speed-scaled hold limit — are what
   this reproduces.
2. **Published numbers over memory.** All tuning constants come from the
   "Tuning Canabalt" article and the source: gravity 1200, terminal fall 300,
   run 100→800, jump rise 300 (195 for the first 0.08 s of a hold), hold limit
   `min(0.35, speed/2000)`, tile 16 px, view 480×160, world height 320, death
   below y=340, hitbox 12×14 at offset (4,10), sprite 24×24.

## Platform & tech

3. **No build step, runs from `file://`.** Classic `<script>` tags in a fixed
   order (`config → util → audio → background → world → render → player →
   game → main`), no ES modules, no bundler. Open `index.html` and play.
4. **Internal resolution 480×160**, upscaled by integer factors with
   `image-rendering: pixelated`. The canvas is never scaled fractionally on
   the axis when scale ≥ 1, to keep pixels crisp.
5. **Procedural pixel art.** The original's sprite/font/image assets are not
   redistributable here, so everything is drawn with canvas primitives: the
   runner is a silhouette built from rectangles with a 4-pose run cycle,
   buildings/windows/cranes/doves/particles are generated, and the HUD uses a
   built-in 5×5 pixel font.
6. **Synthesized audio.** All SFX (jump, hop, footsteps, obstacle, window
   smash, bomb launch/hit/explode, crumble, wall, tumble, death) are generated
   with WebAudio oscillators and noise buffers; a quiet wind bed loops
   underneath. Audio starts on the first input (browser autoplay policy).
7. **One button.** Space / ↑ / W / click / tap all do the same thing. `M`
   toggles mute (not in the original; needed because the synth is loud-ish).

## Gameplay additions & deviations

8. **Title screen and game-over screen were added.** The Flash original began
   in play immediately and only showed the epitaph band on death. A title is
   needed for a keyboard-free entry point and best-score display; the
   game-over band ("You ran Xm before …") matches the original's layout.
9. **Best score in `localStorage`** (`canabalt_best`). Not in the original
   (it kept no persistent best); a natural fit for a one-button runner.
10. **Score = `floor(player.x / 10)` metres**, shown top-right with the
    original's embossed triple-draw look.
11. **Restart**: any press after 0.35 s on the game-over screen (prevents
    instant restart from the death jump).

## Mechanics recovered from source (and quirks kept)

12. **Acceleration tiers keep the original's dead code.** `Player.hx` sets
    `ax=50` for `vx<100`, but the very next statement is a *second* `if`
    (`vx<250 → 30`) that overwrites it. The effective tiers are
    **<250→30, <400→20, <600→10, else→4**; reaching 800 px/s takes 82.5 s.
    Reproduced exactly (see `src/config.js`).
13. **Gravity applies during a held jump.** The original sets `velocity.y`
    each frame and then calls `super.update()`, which adds `acceleration.y`.
    So a full-speed held jump rises ~121 px, not the naive 142 px. Reproduced.
14. **Quick taps hop.** Presses shorter than 0.08 s only ever get the
    `-195` rise phase (~16 px hop). Holding through a landing keeps bouncing
    (`_jump` is not reset while the button is held).
15. **Stumble** when landing after more than 0.235 s at terminal velocity
    (visual only; the original also only uses it for animation). Obstacle
    hits multiply speed by 0.7 and stumble.
16. **Wall death**: touching the side of a taller building zeroes speed,
    raises the fall cap to 1000, and uses the wall epitaph.
17. **Generator** follows `Sequence.hx`: two buildings kept alive, rebuilt
    when scrolled off the left; fixed start hallway (x=-64, y=80, 60 tiles)
    and second building (gap 8 tiles, y=240, 42 tiles); first special due at
    building 3–6 and is always a **collapse** (`nextType=1`); specials every
    +3..8 buildings; types roof/hallway/collapse/bomb/crane.
18. **One shared random (`fg`) drives both gap and rise**, so a wide gap is
    never paired with a climb (`maxJ` scaled by `1-fg`).
19. **Gap/width rules**: `maxGap = floor(speed*0.75/16*0.75)`, `minGap = 40%`
    of it, hallway gaps ≤ 12 tiles; `minW = 32 - gap` tiles (floor 12 below
    640 px/s, else 6); width `rand(minW..3*minW)`; `maxDrop` ≤ 10 tiles;
    a zero drop becomes a 1-tile rise.
20. **Fairness fallbacks**: an unfair special becomes a plain roof —
    collapse if `width/height > speed/75`, bomb if `width < speed`, crane if
    `height < 32 || width < 400`.
21. **Crane width is rounded down to a multiple of 32** (faithful), which can
    leave it up to 31 px narrower than `minW`; the 8 px ledge forgiveness and
    the 32-tile screen budget absorb this.
22. **Solid blocks extend 8 px past the visible right edge** (the original's
    forgiveness for near-miss landings).
23. **Collapsing buildings** sink at vel 60, accel 40, cap 300 once the
    runner reaches them, and are *recorded as already sunk by half their
    width* (in tiles, capped at height−1) when sizing the next building.
24. **Bombs** sit at the roof centre, start at y=-64, fall at 800 px/s once
    the runner is within 480 px, land with a shake + gibs, and kill on
    contact ("turning into a fine mist." + white flash + debris rain).
25. **Obstacles** (crates/chairs/barrels/box piles) have a 12×2 px hitbox at
    the feet — almost any jump clears them; roofs place up to 3 at 15%,
    hallways up to 3 at 65%; hits knock them away spinning.
26. **Hallways** have height 3/4/5/6 tiles by speed (≤320/≤480/≤640/>640),
    breakable end windows, and doors along the back wall.
27. **Camera**: runner pinned 88 px from the left edge; vertical focus
    `player.y + 28.8` (+20 when airborne), exponential lerp, clamped to
    0..160 in the 320-tall world.
28. **Dressing**: doves on 35% of non-hallway buildings (they flush when the
    runner is near), fire escapes on 50% of right sides, roof shapes
    20% flat / 40% block / 40% slope, plus AC units, pipes, antennas,
    skylights, roof access, reservoirs and fences.
29. **Background**: sky gradient over the original's `0xffb0b0bf` base, two
    silhouette layers scrolling at 0.15/0.1 and 0.4/0.2, mothership at 0.01,
    occasional jets, smoke plumes, and foreground girders at ~3×/4× speed.
30. **Epitaphs** verbatim: "falling to your death.", "hitting a wall and
    tumbling to your death.", "turning into a fine mist."

## Engineering

31. **Fixed timestep** (1/60 s) with an accumulator; frame deltas clamped at
    0.1 s so a backgrounded tab doesn't teleport the runner.
32. **Deterministic window/deco hashing** per building index so windows and
    cracks don't shimmer while the camera moves.
33. **Tests** live in `tests/harness.html` (run with headless Chrome):
    generator invariants over 600 buildings, jump/fall/acceleration physics,
    every special mechanic, and a 150-second bot-played smoke test with full
    rendering. All 17 checks pass.