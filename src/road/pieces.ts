import Phaser from 'phaser';
import { GAME_WIDTH, ROAD } from '../config';

/**
 * Road pieces are defined as data. The generator picks the next piece by
 * weighted random choice (weights shift with difficulty), builds it from the
 * previous piece's end state so the road stays continuous, and emits any
 * roadside objects (signs, barriers, oil) the piece wants.
 */

export type PieceKind = 'straight' | 'curve' | 'narrows' | 'fork' | 'bridge' | 'construction';

export const PIECE_KINDS: PieceKind[] = ['straight', 'curve', 'narrows', 'fork', 'bridge', 'construction'];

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
}

export type RoadObjectKind = 'sign-narrows' | 'sign-fork' | 'sign-bridge' | 'sign-work' | 'barrier' | 'oil';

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
}

export const PIECE_DEFS: Record<PieceKind, PieceDef> = {
  straight: { length: [500, 1100], weight: (d) => 3 - 1.5 * d, special: false },
  curve: { length: [700, 1400], weight: () => 3, special: false },
  narrows: { length: [900, 1400], weight: (d) => 0.6 + 1.4 * d, special: true, sign: 'sign-narrows' },
  fork: { length: [1300, 1900], weight: (d) => 0.8 + 1.0 * d, special: true, sign: 'sign-fork' },
  bridge: { length: [1100, 1600], weight: (d) => 0.5 + 0.7 * d, special: true, sign: 'sign-bridge' },
  construction: { length: [1100, 1400], weight: (d) => 0.3 + 1.2 * d, special: true, sign: 'sign-work' },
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
    // Never two features in a row: give the player a breather.
    const w = def.special && prevSpecial ? 0 : Math.max(0, def.weight(difficulty));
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

  // Random oil patches on ordinary road, more likely as difficulty rises.
  if ((kind === 'straight' || kind === 'curve') && rng.frac() < 0.15 + 0.4 * difficulty) {
    const n = rng.between(1, 2);
    for (let i = 0; i < n; i++) {
      out.push({ kind: 'oil', w: start + rng.realInRange(0.2, 0.85) * length, frac: rng.realInRange(0.15, 0.85) });
    }
  }

  return { kind, start, length, from, to };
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
