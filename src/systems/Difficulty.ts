/**
 * Difficulty levels. The level is picked for a new run, saved with its
 * checkpoint and fixed until the run ends. Easy is the game's original tuning.
 *
 * Levels never change WHAT appears in a stage (roads and enemy types arrive on
 * the same schedule); they change how many enemies, how hard hits land, and
 * how much help the player gets.
 */

export type DifficultyId = 'easy' | 'normal' | 'hard';

export interface Difficulty {
  id: DifficultyId;
  name: string;
  /** One letter for the high-score table. */
  tag: string;
  color: string;
  blurb: string;
  /** Added to the stage difficulty for enemy numbers, spawn gaps and fire rate. */
  aggression: number;
  /** Multiplies all armor damage the player takes. */
  damage: number;
  /** Reserve cars at the start and after a continue. */
  lives: number;
  /** Points between extra cars. Counts multiplied score. */
  extraLifeEvery: number;
  /** Fraction of armor repaired by clearing a stage. */
  stageRepair: number;
  /** Multiplies the wait between supply trucks. */
  supply: number;
  /** Continues allowed per run. */
  continues: number;
  bossHealth: number;
  /** Speeds up the boss's attack timers. */
  bossRate: number;
  /** Multiplies every point scored (cash is not multiplied). */
  score: number;
}

export const DIFFICULTIES: Record<DifficultyId, Difficulty> = {
  easy: {
    id: 'easy',
    name: 'EASY',
    tag: 'E',
    color: '#3fff8a',
    blurb: 'A FAIR FIGHT WITH PLENTY OF BACKUP.\nUNLIMITED CONTINUES.',
    aggression: 0,
    damage: 1,
    lives: 3,
    extraLifeEvery: 20000,
    stageRepair: 0.5,
    supply: 1,
    continues: Infinity,
    bossHealth: 1,
    bossRate: 1,
    score: 1,
  },
  normal: {
    id: 'normal',
    name: 'NORMAL',
    tag: 'N',
    color: '#ffd23f',
    blurb: 'MORE ENEMIES THAT HIT HARDER, FEWER SUPPLIES.\n3 CONTINUES.  SCORE x1.5',
    aggression: 0.4,
    damage: 1.4,
    lives: 2,
    extraLifeEvery: 45000,
    stageRepair: 0.25,
    supply: 1.3,
    continues: 3,
    bossHealth: 1.4,
    bossRate: 1.15,
    score: 1.5,
  },
  hard: {
    id: 'hard',
    name: 'HARD',
    tag: 'H',
    color: '#ff5a3c',
    blurb: 'SWARMS, THIN ARMOR AND NO REPAIRS BETWEEN STAGES.\n1 CONTINUE.  SCORE x2',
    aggression: 0.8,
    damage: 1.75,
    lives: 1,
    extraLifeEvery: 80000,
    stageRepair: 0,
    supply: 1.7,
    continues: 1,
    bossHealth: 1.7,
    bossRate: 1.3,
    score: 2,
  },
};

export const DIFFICULTY_IDS: DifficultyId[] = ['easy', 'normal', 'hard'];

export function isDifficultyId(v: unknown): v is DifficultyId {
  return typeof v === 'string' && (DIFFICULTY_IDS as string[]).includes(v);
}

/** Runs saved before difficulty levels existed were played on what is now Easy. */
export function difficultyOf(id: unknown): Difficulty {
  return DIFFICULTIES[isDifficultyId(id) ? id : 'easy'];
}

/** Continues left in a run, given how many it has used. */
export function continuesLeft(run: { difficulty?: DifficultyId; continues: number }): number {
  return Math.max(0, difficultyOf(run.difficulty).continues - run.continues);
}
