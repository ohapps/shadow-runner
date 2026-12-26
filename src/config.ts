// Global tuning constants for Shadow Runner.

export const GAME_WIDTH = 480;
export const GAME_HEIGHT = 800;

/** Screen Y where the player car sits by default. */
export const PLAYER_ANCHOR_Y = 600;

export const PLAYER = {
  minSpeed: 0,
  cruiseSpeed: 260, // speed the car settles to with no throttle input
  maxSpeed: 640,
  accel: 420, // px/s^2 at full throttle
  brake: 700,
  drag: 180, // decel toward cruise speed when coasting
  lateralSpeed: 330, // max sideways px/s
  lateralAccel: 2400,
  lateralFriction: 2200,
  /** How far the car drifts up/down from its anchor with speed changes. */
  verticalTravel: 90,
  respawnDelay: 1400, // ms
  invulnTime: 2200, // ms
  skidTime: 750, // ms spent spinning after hitting oil
} as const;

export const ROAD = {
  /** Height of each horizontal strip used to draw the road. */
  stripHeight: 8,
  minHalfWidth: 95,
  maxHalfWidth: 175,
  shoulder: 10, // curb width in px
  margin: 40, // keep road this far from screen edges
  /** World distance at the start that stays dead straight. */
  straightStart: 900,
} as const;

export const COLORS = {
  grass: 0x1f4a2a,
  grassDark: 0x1a3f24,
  road: 0x2b2e35,
  roadDark: 0x272a30,
  curbA: 0xd9d9d9,
  curbB: 0xb3262e,
  laneLine: 0xe8e2c8,
  water: 0x1d4f7a,
  waterDark: 0x1a4870,
  waterLight: 0x4b8cc0,
  sand: 0xb39b6b,
  deck: 0x3a3d44,
  rail: 0x9aa1ab,
  railPost: 0x5d636c,
  ui: '#e6f1ff',
  uiAccent: '#3fe0ff',
  uiDim: '#7f8ea3',
} as const;

export const DEPTH = {
  ground: 0,
  scenery: 10,
  cars: 20,
  player: 30,
  fx: 40,
  overlay: 100,
} as const;
