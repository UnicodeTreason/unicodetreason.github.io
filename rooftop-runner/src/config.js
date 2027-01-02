// All tuning numbers come from Adam Saltsman's "Tuning Canabalt" write-up and
// the released source (Flash version, as implemented by the 2024 HaxeFlixel
// port). See docs/ASSUMPTIONS.md.
window.CFG = {
  // View / world
  VIEW_W: 480,          // logical screen width in pixels
  VIEW_H: 160,          // logical screen height in pixels
  WORLD_H: 320,         // world is taller than the view; camera drifts
  TILE: 16,             // building grid tile size
  GROUND_Y: 320,        // world floor (y of the street)
  KILL_Y: 340,          // player dies below this (original: y > 340)

  // Player
  PLAYER_START_X: 0,
  PLAYER_START_Y: 80 - 14,   // original spawn: (0, 66), inside the starting hallway
  PLAYER_SCREEN_X: 88,       // camera keeps the runner this far from the left edge
  SPRITE_W: 24,
  SPRITE_H: 24,
  HITBOX_W: 12,
  HITBOX_H: 14,
  HITBOX_OX: 4,             // hitbox offset inside the 24x24 sprite (feet, toward the back)
  HITBOX_OY: 10,
  RUN_START: 100,           // px/s
  RUN_MAX: 800,             // px/s
  // Acceleration tiers (px/s^2) by current speed. The original's first tier
  // (vx<100 -> 50) is dead code: it is overwritten by the vx<250 -> 30 tier,
  // so the real tiers are <250, <400, <600, else. Reaching 800 takes 82.5s.
  ACCEL_TIERS: [30, 20, 10, 4],
  GRAVITY: 1200,
  FALL_MAX: 300,            // terminal fall speed (maxVelocity.y)
  WALL_FALL_MAX: 1000,      // terminal fall speed after hitting a wall
  JUMP_VY: 300,             // held-jump rise speed
  TAP_VY: 195,              // quick-tap rise speed (300 * 0.65)
  TAP_WINDOW: 0.08,         // presses shorter than this are hops
  JUMP_LIMIT_MAX: 0.35,     // longest hold, seconds
  JUMP_LIMIT_DIV: 2000,     // hold limit = speed / this, capped at 0.35
  STUMBLE_FALL_TIME: 0.235, // time at terminal velocity before a landing stumble
  OBSTACLE_SLOW: 0.7,       // crate/chair cut speed by 30%

  // Generator
  FIRST_SPECIAL_MIN: 3,     // first special building due 3..6 buildings in
  FIRST_SPECIAL_MAX: 6,
  SPECIAL_GAP_MIN: 3,       // 3..8 plain buildings between specials
  SPECIAL_GAP_MAX: 8,
  HALL_GAP_MAX: 12,         // hallway gaps never exceed 12 tiles
  SCREEN_TILES: 32,         // 480/16 + 2
  MIN_W_SLOW: 12,           // min width (tiles) below 80% of top speed
  MIN_W_FAST: 6,
  COLLAPSE_CHECK: 75,       // collapse allowed while width/height <= speed/75
  BOMB_MIN_WIDTH: 1,        // bomb needs roof at least as wide as speed*1 px
  CRANE_MIN_H: 32,
  CRANE_MIN_W: 400,
  LEDGE_FORGIVE: 8,         // solid block reaches 8px past the visible right edge
  OBSTACLE_HIT_H: 2,        // obstacle hitbox is only 2px tall
  DOVE_CHANCE: 35,          // % of non-hallway buildings with doves

  // Colors (Canabalt palette: gray sky, dark silhouettes)
  SKY_TOP: '#a9aab8',
  SKY_BOTTOM: '#c2c2cd',
  BG_FAR: '#8e8f9d',
  BG_MID: '#77788a',
  BUILDING: '#35353d',
  BUILDING_DARK: '#2b2b33',
  ROOF_LINE: '#4a4a55',
  WINDOW_LIT: '#d8d4c4',
  WINDOW_DARK: '#26262e',
  PLAYER: '#141416',
  DOVE: '#e8e6df',
  TEXT: '#35353d',
  HUD_BG: 'rgba(53,53,61,0.85)',
};