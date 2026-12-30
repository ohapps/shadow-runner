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

/** Traffic & enemy tuning (Phase 3). */
export const TRAFFIC = {
  /** No traffic at all before this world distance. */
  civilianStart: 600,
  enemyStart: 2600,
  civilianInterval: [1.6, 3.2], // seconds between civilian spawns
  enemyInterval: [7, 11], // seconds between enemy spawns at difficulty 0
  enemyIntervalHard: [3, 6], // ...and at difficulty 1
  maxCivilians: 5,
  /** Quiet period after a respawn before enemies may spawn again. */
  respawnGrace: 3.5,
  civilianPenalty: 500,
  /** A wreck within this many ms of touching the player counts as the player's doing. */
  blameWindow: 2500,
  /** Seconds of driving until the first supply truck, then between trucks. */
  supplyFirst: 16,
  supplyInterval: [38, 52],
} as const;

/** Player weapons (Phase 4). */
export const WEAPONS = {
  gunInterval: 0.09, // seconds between shots (alternating barrels)
  bulletSpeed: 950, // world px/s on top of the car's own speed
  bulletRange: 640, // world px before a bullet fizzles
  missileSpeed: 560, // screen px/s
  missileTurn: 5, // rad/s
  missileLife: 2.4,
  smokeDuration: 2.2, // seconds of smoke per use
  smokeLife: 2.8, // seconds each cloud lingers
  smokeRadius: 34,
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

/** Game loop rules (Phase 5). */
export const RULES = {
  /** Reserve cars at the start of a game (and after a continue). */
  startLives: 3,
  maxLives: 6,
  /** An extra car at every multiple of this score (armor makes cars last longer). */
  extraLifeEvery: 20000,
  /** ms between the final crash and the game-over screen. */
  gameOverDelay: 2600,
} as const;

/**
 * Armor: hits wear it down and the car is lost when it reaches 0.
 * "Collision" hits (walls, barriers, rams, blades) share a short cooldown so
 * one scrape can't drain the bar; shots, bombs and mines always land.
 */
export const DAMAGE = {
  maxArmor: 100,
  /** Brushing the road edge or a guardrail (the car bounces back). */
  edge: 12,
  /** Nosing into a narrowing road or a fork's median. */
  headOn: 20,
  barrier: 25,
  mine: 45,
  bullet: 12,
  bomb: 40,
  blades: 35,
  /** An enemy shoving into your side; a lunging ram hits harder. */
  ram: 4,
  ramHard: 9,
  /** ms after a collision hit before another collision can do damage. */
  hitCooldown: 500,
  /** Fraction of max armor restored on clearing a stage (the supply truck restores all). */
  stageRepair: 0.5,
  /** Below these fractions the car smokes / burns. */
  smokeAt: 0.5,
  fireAt: 0.25,
} as const;

/** HUD speed: top speed (PLAYER.maxSpeed px/s) reads 200 MPH. */
export const MPH_PER_SPEED = 200 / 640;
/** World px → miles, consistent with the MPH readout. */
export const MILES_PER_PX = MPH_PER_SPEED / 3600;
