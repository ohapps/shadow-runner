/**
 * Stages. The road is split into fixed-length stages that end at a finish
 * line. Each stage sets the terrain (zones cycle with stages), the time of
 * day it starts at, and a difficulty range that it ramps through.
 *
 * Difficulty 0..1 covers stages 1-6; stages 7-10 sit a little above 1. Stage
 * 10 is the finale, won by destroying the boss. After that, Overtime stages
 * keep climbing, so every consumer of difficulty must cope with values well
 * above 1 (spawn timers are floored, counts grow).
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
  // Stages 7-9 mix everything and level off at a hard-but-fair peak.
  { name: 'STORM VALLEY', zone: 0, time: 'day', difficulty: [1, 1.1], supplyScale: 1.25 },
  { name: 'CANYON INFERNO', zone: 1, time: 'night', difficulty: [1.1, 1.2], supplyScale: 1.3 },
  { name: 'WHITEOUT', zone: 2, time: 'day', difficulty: [1.2, 1.3], supplyScale: 1.3 },
  // The finale: the road runs until the Juggernaut is destroyed.
  { name: 'THE LAST ROAD', zone: 3, time: 'night', difficulty: [1.3, 1.35], supplyScale: 1.1 },
];

export const DESIGNED_STAGES = DESIGNED.length;
/** 0-based index of the final (boss) stage. */
export const FINAL_INDEX = DESIGNED.length - 1;
/** Where the final stage starts. Every stage before it is STAGE_LENGTH long. */
export const FINAL_START = FINAL_INDEX * STAGE_LENGTH;
/** Distance into the final stage where the road opens into the boss arena. */
export const ARENA_AT = 17000;
export const ARENA_START = FINAL_START + ARENA_AT;
/**
 * The final stage has no real end: its "finish" is so far away it is never
 * reached, and the stage is won by destroying the boss. Overtime stages
 * (11+) are laid out after it.
 */
export const FINAL_LENGTH = 4_000_000;
export const OVERTIME_START = FINAL_START + FINAL_LENGTH;

/** Difficulty added per overtime stage. */
const OVERTIME_STEP = 0.4;
const OVERTIME_NAMES = ['VALLEY', 'MESA', 'FROSTLINE', 'HARBOR'];

/** Stage index (0-based) containing world position w. */
export function stageIndexAt(w: number): number {
  if (w < FINAL_START) return Math.max(0, Math.floor(w / STAGE_LENGTH));
  if (w < OVERTIME_START) return FINAL_INDEX;
  return FINAL_INDEX + 1 + Math.floor((w - OVERTIME_START) / STAGE_LENGTH);
}

export function stageStart(index: number): number {
  if (index <= FINAL_INDEX) return index * STAGE_LENGTH;
  return OVERTIME_START + (index - FINAL_INDEX - 1) * STAGE_LENGTH;
}

/** World position of the finish line that ends stage `index`. */
export function stageEnd(index: number): number {
  return stageStart(index + 1);
}

export function stageLength(index: number): number {
  return stageEnd(index) - stageStart(index);
}

/** Is stage `index` past the final boss (Overtime)? */
export function isOvertime(index: number): boolean {
  return index > FINAL_INDEX;
}

export function stage(index: number): StageDef {
  if (index < DESIGNED.length) return { number: index + 1, ...DESIGNED[index] };
  // Overtime: terrains keep cycling and difficulty keeps rising.
  const n = index - DESIGNED.length; // 0 for stage 11
  const zone = n % 4;
  const lo = 1.5 + n * OVERTIME_STEP;
  return {
    number: index + 1,
    name: `${OVERTIME_NAMES[zone]} OVERTIME`,
    zone,
    time: n % 2 === 0 ? 'day' : 'dusk',
    difficulty: [lo, lo + OVERTIME_STEP],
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
  const len = i === FINAL_INDEX ? ARENA_AT : stageLength(i);
  const t = Math.min(1, (w - stageStart(i)) / len);
  return lo + (hi - lo) * t;
}

/** 0..1 progress through the current stage (the final stage: progress to the arena). */
export function stageProgress(w: number): number {
  const i = stageIndexAt(w);
  const len = i === FINAL_INDEX ? ARENA_AT : stageLength(i);
  return Math.min(1, Math.max(0, (w - stageStart(i)) / len));
}

/** Distance past the nearest finish line behind w, or -1 before the first one. */
export function pastFinish(w: number): number {
  const i = stageIndexAt(w);
  return i >= 1 ? w - stageStart(i) : -1;
}

/** Finish lines (world positions) between two world positions, inclusive. */
export function finishLinesBetween(w0: number, w1: number): number[] {
  const out: number[] = [];
  for (let i = Math.max(1, stageIndexAt(w0)); ; i++) {
    const w = stageStart(i);
    if (w > w1) break;
    if (w >= w0) out.push(w);
  }
  return out;
}
