import { difficultyOf, type DifficultyId } from './Difficulty';
import { emptyUpgrades, sanitizeUpgrades, type UpgradeLevels } from './Upgrades';

/**
 * Checkpoints. Crossing a stage's finish line records where the run can be
 * continued from: the stage to restart and the score at that moment. The
 * latest checkpoint is also kept in localStorage so the title screen can
 * offer "CONTINUE" after the browser is closed. Never throws.
 */

export interface Checkpoint {
  /** Identifies the run, so a continued run updates its high-score entry instead of adding another. */
  runId: string;
  /** Fixed for the whole run. */
  difficulty: DifficultyId;
  /** 0-based stage index to restart at. */
  stage: number;
  /** Score when the stage began. */
  score: number;
  /** Continues used so far in this run. */
  continues: number;
  /** Run totals carried across continues. */
  takedowns: number;
  civilians: number;
  /** Car upgrades installed so far (kept across lost cars and continues). */
  upgrades: UpgradeLevels;
  /** Unspent garage cash. */
  cash: number;
  /** The final boss was beaten (this is an Overtime run). */
  won?: boolean;
}

const KEY = 'shadow-runner.progress.v1';

export function newRunId(): string {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/** Checkpoint for a brand-new run: the start of stage 1 with no score. */
export function freshCheckpoint(difficulty: DifficultyId): Checkpoint {
  return { runId: newRunId(), difficulty, stage: 0, score: 0, continues: 0, takedowns: 0, civilians: 0, upgrades: emptyUpgrades(), cash: 0 };
}

export function loadCheckpoint(): Checkpoint | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as Checkpoint;
    if (!c || typeof c.runId !== 'string' || !Number.isInteger(c.stage) || c.stage < 1 || !Number.isFinite(c.score)) return null;
    return {
      runId: c.runId,
      difficulty: difficultyOf(c.difficulty).id,
      stage: c.stage,
      score: Math.max(0, Math.floor(c.score)),
      continues: Math.max(0, c.continues | 0),
      takedowns: Math.max(0, c.takedowns | 0),
      civilians: Math.max(0, c.civilians | 0),
      upgrades: sanitizeUpgrades(c.upgrades),
      cash: Number.isFinite(c.cash) ? Math.max(0, Math.floor(c.cash)) : 0,
      won: c.won === true,
    };
  } catch {
    return null;
  }
}

export function saveCheckpoint(c: Checkpoint): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* storage unavailable: continuing still works for this session */
  }
}
