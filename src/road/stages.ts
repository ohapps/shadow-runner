/**
 * Stages. The road is split into fixed-length stages that end at a finish
 * line. Each stage sets the terrain (zones cycle with stages), the time of
 * day it starts at, and a difficulty range that it ramps through.
 *
 * Difficulty 0..1 covers the designed stages (1-6). Beyond the last designed
 * stage play is endless and difficulty keeps climbing past 1, so every
 * consumer of difficulty must cope with values above 1 (spawn timers are
 * floored, counts grow) until survival becomes nearly impossible.
 */

/** World length of one stage (~1.5 minutes of typical driving). */
export const STAGE_LENGTH = 30000;
/** Straight road before a finish line and after it, so stages begin and end calmly. */
export const FINISH_RUN_IN = 500;
export const FINISH_RUN_OUT = 2200;

/**
 * The garage after each finish line (distances past the line): a pit lane
 * branches off to the right, runs under the garage roof, and merges back.
 */
export const GARAGE = {
  /** Road starts widening to the right. */
  branch: 250,
  /** Median between the road and the pit lane fully open. */
  open: 650,
  /** Garage roof over the pit lane. */
  roof0: 1150,
  roof1: 1430,
  /** Median closes, then the road narrows back. */
  merge: 1600,
  end: 2050,
  /** Screen x of the layout at full width. */
  mainLeft: 66,
  split: 290,
  median: 26,
  laneRight: 384,
} as const;

/** Distance past the nearest finish line behind w, or -1 before the first one. */
export function pastFinish(w: number): number {
  const k = Math.floor(w / STAGE_LENGTH);
  return k >= 1 ? w - k * STAGE_LENGTH : -1;
}

export type StartTime = 'day' | 'dusk' | 'night';

export interface StageDef {
  /** 1-based stage number. */
  number: number;
  name: string;
  /** Index into ZONES. */
  zone: number;
  time: StartTime;
  /** Difficulty at the start and the end of the stage. */
  difficulty: [number, number];
  /** Supply-truck timer is multiplied by this (higher = fewer trucks). */
  supplyScale: number;
}

const DESIGNED: Omit<StageDef, 'number'>[] = [
  { name: 'VALLEY RUN', zone: 0, time: 'day', difficulty: [0, 0.14], supplyScale: 1 },
  { name: 'MESA CROSSING', zone: 1, time: 'day', difficulty: [0.14, 0.3], supplyScale: 1 },
  { name: 'FROSTLINE PASS', zone: 2, time: 'day', difficulty: [0.3, 0.46], supplyScale: 1 },
  { name: 'VALLEY NIGHTFALL', zone: 0, time: 'dusk', difficulty: [0.46, 0.64], supplyScale: 1.1 },
  { name: 'MESA GAUNTLET', zone: 1, time: 'day', difficulty: [0.64, 0.82], supplyScale: 1.15 },
  { name: 'FROZEN DARK', zone: 2, time: 'night', difficulty: [0.82, 1], supplyScale: 1.25 },
];

export const DESIGNED_STAGES = DESIGNED.length;

/** Difficulty added per endless stage after the designed ones. */
const ENDLESS_STEP = 0.4;
const ENDLESS_NAMES = ['VALLEY', 'MESA', 'FROSTLINE'];

/** Stage index (0-based) containing world position w. */
export function stageIndexAt(w: number): number {
  return Math.max(0, Math.floor(w / STAGE_LENGTH));
}

export function stageStart(index: number): number {
  return index * STAGE_LENGTH;
}

/** World position of the finish line that ends stage `index`. */
export function stageEnd(index: number): number {
  return (index + 1) * STAGE_LENGTH;
}

export function stage(index: number): StageDef {
  if (index < DESIGNED.length) return { number: index + 1, ...DESIGNED[index] };
  // Endless: terrains keep cycling and difficulty keeps rising.
  const n = index - DESIGNED.length; // 0 for stage 7
  const zone = index % 3;
  const lo = 1 + n * ENDLESS_STEP;
  return {
    number: index + 1,
    name: `${ENDLESS_NAMES[zone]} OVERDRIVE`,
    zone,
    time: n % 2 === 0 ? 'day' : 'dusk',
    difficulty: [lo, lo + ENDLESS_STEP],
    supplyScale: 1.3 + n * 0.15,
  };
}

export function stageAt(w: number): StageDef {
  return stage(stageIndexAt(w));
}

/** Difficulty at world position w: ramps through the stage's range. */
export function difficultyAt(w: number): number {
  if (w <= 0) return 0;
  const i = stageIndexAt(w);
  const [lo, hi] = stage(i).difficulty;
  const t = (w - stageStart(i)) / STAGE_LENGTH;
  return lo + (hi - lo) * t;
}

/** 0..1 progress through the current stage. */
export function stageProgress(w: number): number {
  const i = stageIndexAt(w);
  return Math.min(1, Math.max(0, (w - stageStart(i)) / STAGE_LENGTH));
}
