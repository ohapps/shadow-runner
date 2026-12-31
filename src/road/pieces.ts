import Phaser from 'phaser';
import { GAME_WIDTH, ROAD } from '../config';

/**
 * Road pieces are defined as data. The generator picks the next piece by
 * weighted random choice (weights shift with difficulty), builds it from the
 * previous piece's end state so the road stays continuous, and emits any
 * roadside objects (signs, barriers, oil) the piece wants.
 */

export type PieceKind = 'straight' | 'curve' | 'narrows' | 'fork' | 'bridge' | 'construction' | 'river';

export const PIECE_KINDS: PieceKind[] = ['straight', 'curve', 'narrows', 'fork', 'bridge', 'construction', 'river'];

export interface RoadState {
  center: number;
  halfWidth: number;
}

export interface Piece {
  kind: PieceKind;
  start: number;
  length: number;
  from: RoadState;
  to: RoadState;
  /** River only: meander shape and whether it has an island. */
  river?: { half: number; amp: number; phase: number; period: number; island: boolean };
}

export type RoadObjectKind =
  | 'sign-narrows'
  | 'sign-fork'
  | 'sign-bridge'
  | 'sign-work'
  | 'sign-river'
  | 'barrier'
  | 'oil'
  | 'mine'
  | 'barrel';

/**
 * Something placed on or beside the road at world coordinate `w`.
 * `frac` positions on-road objects across the road (0 = left edge, 1 = right
 * edge) and is resolved to a screen x when the object spawns, so it follows
 * the road shape.
 */
export interface RoadObjectSpec {
  kind: RoadObjectKind;
  w: number;
  frac?: number;
  side?: 'left' | 'right';
}

interface PieceDef {
  length: [number, number];
  weight: (difficulty: number) => number;
  /** Is this a "feature" piece that shouldn't follow another feature? */
  special: boolean;
  sign?: RoadObjectKind;
  /** Not generated below this difficulty (so stages introduce features in order). */
  minDifficulty?: number;
}

export const PIECE_DEFS: Record<PieceKind, PieceDef> = {
  straight: { length: [500, 1100], weight: (d) => 3 - 1.5 * d, special: false },
  curve: { length: [700, 1400], weight: () => 3, special: false },
  // Stage 2 adds forks and bridges, stage 3 narrows, stage 4 rivers, stage 5 construction.
  narrows: { length: [900, 1400], weight: (d) => 0.6 + 1.4 * d, special: true, sign: 'sign-narrows', minDifficulty: 0.3 },
  fork: { length: [1300, 1900], weight: (d) => 0.8 + 1.0 * d, special: true, sign: 'sign-fork', minDifficulty: 0.14 },
  bridge: { length: [1100, 1600], weight: (d) => 0.5 + 0.7 * d, special: true, sign: 'sign-bridge', minDifficulty: 0.14 },
  construction: {
    length: [1100, 1400],
    weight: (d) => 0.3 + 1.2 * d,
    special: true,
    sign: 'sign-work',
    minDifficulty: 0.64,
  },
  river: { length: [3600, 5200], weight: (d) => 0.35 + 0.6 * d, special: true, sign: 'sign-river', minDifficulty: 0.46 },
};

/** Shape constants for feature pieces. */
export const SHAPE = {
  ramp: 260, // world units to blend into / out of a feature
  narrowHalf: 54,
  bridgeHalf: 88,
  forkHalf: GAME_WIDTH / 2 - ROAD.margin,
  forkMedianHalf: 46,
  workHalf: 148,
  normalHalf: [118, 168] as [number, number],
  /** Water starts this far into a bridge piece and ends this far before its end. */
  bridgeBank: 300,
  shoreWidth: 26,
  /** River: road narrows to the dock, then a concrete launch ramp, then water. */
  dockHalf: 96,
  launch: 110,
  riverHalf: [150, 182] as [number, number],
  /** World length over which the river widens from the dock. */
  riverOpen: 320,
  islandHalf: 40,
} as const;

/** Pick the next piece kind. */
export function chooseKind(
  rng: Phaser.Math.RandomDataGenerator,
  difficulty: number,
  previous: PieceKind | null,
): PieceKind {
  const prevSpecial = previous ? PIECE_DEFS[previous].special : true;
  let total = 0;
  const weights = PIECE_KINDS.map((k) => {
    const def = PIECE_DEFS[k];
    // Never two features in a row (a breather) - until the endless stages get brutal.
    const breather = def.special && prevSpecial && difficulty < 1.5;
    const blocked = breather || difficulty < (def.minDifficulty ?? 0);
    const w = blocked ? 0 : Math.max(0, def.weight(difficulty));
    total += w;
    return w;
  });
  let roll = rng.frac() * total;
  for (let i = 0; i < PIECE_KINDS.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return PIECE_KINDS[i];
  }
  return 'straight';
}

function allowedCenterRange(halfWidth: number): [number, number] {
  const maxOffset = Math.max(0, GAME_WIDTH / 2 - halfWidth - ROAD.margin);
  return [GAME_WIDTH / 2 - maxOffset, GAME_WIDTH / 2 + maxOffset];
}

/** Build a piece starting at `start` from the previous end state. */
export function buildPiece(
  kind: PieceKind,
  start: number,
  from: RoadState,
  rng: Phaser.Math.RandomDataGenerator,
  difficulty: number,
  out: RoadObjectSpec[],
): Piece {
  const def = PIECE_DEFS[kind];
  const length = rng.between(def.length[0], def.length[1]);
  const to: RoadState = { ...from };

  switch (kind) {
    case 'straight': {
      to.halfWidth = rng.between(SHAPE.normalHalf[0], SHAPE.normalHalf[1]);
      to.center = from.center + rng.between(-30, 30);
      break;
    }
    case 'curve': {
      to.halfWidth = rng.between(SHAPE.normalHalf[0], SHAPE.normalHalf[1]);
      const [lo, hi] = allowedCenterRange(Math.max(to.halfWidth, from.halfWidth));
      // Prefer a decent swing rather than a tiny wiggle.
      let c = rng.realInRange(lo, hi);
      if (Math.abs(c - from.center) < 50) c = from.center + (c < from.center ? -1 : 1) * 70;
      to.center = c;
      break;
    }
    default:
      // Feature pieces keep their base state; the shape comes from an envelope.
      break;
  }
  to.center = Phaser.Math.Clamp(to.center, ...allowedCenterRange(to.halfWidth));

  let river: Piece['river'];
  if (kind === 'river') {
    river = {
      half: rng.between(SHAPE.riverHalf[0], SHAPE.riverHalf[1]),
      amp: rng.between(10, 30),
      phase: rng.frac() * Math.PI * 2,
      period: rng.between(500, 800),
      island: length > 4200 && rng.frac() < 0.6,
    };
    // Floating mines out on the water (more as difficulty rises), kept off any island.
    const water0 = start + SHAPE.ramp + SHAPE.launch + SHAPE.riverOpen + 250;
    const water1 = start + length - SHAPE.ramp - SHAPE.launch - SHAPE.riverOpen - 250;
    const n = Math.round(3 + 6 * difficulty);
    for (let i = 0; i < n; i++) {
      const w = water0 + ((i + rng.realInRange(0.2, 0.8)) / n) * (water1 - water0);
      let frac = rng.realInRange(0.12, 0.88);
      if (river.island && frac > 0.36 && frac < 0.64) frac = frac < 0.5 ? 0.25 : 0.75;
      out.push({ kind: 'mine', w, frac });
    }
  }

  // Warning sign ahead of features.
  if (def.sign) {
    out.push({ kind: def.sign, w: start - 140, side: rng.frac() < 0.5 ? 'left' : 'right' });
  }

  // Lane closures: two blocked stretches, first on one side then the other.
  if (kind === 'construction') {
    const first = rng.frac() < 0.5 ? 'left' : 'right';
    const rowsPer = 6;
    const rowGap = 55;
    const blockLen = rowsPer * rowGap;
    const startA = start + SHAPE.ramp + 60;
    const startB = startA + blockLen + 260;
    addClosure(out, startA, rowsPer, rowGap, first);
    addClosure(out, startB, rowsPer, rowGap, first === 'left' ? 'right' : 'left');
  }

  // Random oil patches on ordinary road from stage 2, more likely as difficulty rises.
  if ((kind === 'straight' || kind === 'curve') && difficulty >= 0.14 && rng.frac() < Math.min(0.9, 0.15 + 0.4 * difficulty)) {
    const n = rng.between(1, 2);
    for (let i = 0; i < n; i++) {
      out.push({ kind: 'oil', w: start + rng.realInRange(0.2, 0.85) * length, frac: rng.realInRange(0.15, 0.85) });
    }
  }

  return { kind, start, length, from, to, river };
}

/** Plain straight road of an exact length that keeps the current shape (finish-line run-up). */
export function buildStraight(start: number, from: RoadState, length: number): Piece {
  return { kind: 'straight', start, length, from, to: { ...from } };
}

function addClosure(out: RoadObjectSpec[], w0: number, rows: number, gap: number, side: 'left' | 'right'): void {
  // Barriers fill ~48% of the road on the closed side.
  const fracs = side === 'left' ? [0.06, 0.18, 0.3, 0.42] : [0.58, 0.7, 0.82, 0.94];
  for (let r = 0; r < rows; r++) {
    for (const f of fracs) out.push({ kind: 'barrier', w: w0 + r * gap, frac: f });
  }
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Phaser.Math.Clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
