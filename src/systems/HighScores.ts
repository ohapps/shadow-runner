import type { DifficultyId } from './Difficulty';

/** Top-10 table kept in localStorage. Never throws (private mode, quota). */

export interface ScoreEntry {
  name: string;
  score: number;
  miles: number;
  takedowns: number;
  date: string; // ISO date
  /** Highest stage reached (1-based); missing on older entries. */
  stage?: number;
  /** Continues used in the run. */
  continues?: number;
  /** Run id: a continued run replaces its own entry instead of adding another. */
  runId?: string;
  /** The run beat the final boss (shown as a star). */
  won?: boolean;
  /** Missing on entries from before difficulty levels (now Easy). */
  difficulty?: DifficultyId;
}

const KEY = 'shadow-runner.highscores.v1';
const WINS_KEY = 'shadow-runner.wins.v1';

/** How many times the final boss has been beaten on this machine. */
export function loadWins(): number {
  try {
    const n = Number(localStorage.getItem(WINS_KEY));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

export function recordWin(): void {
  try {
    localStorage.setItem(WINS_KEY, String(loadWins() + 1));
  } catch {
    /* ignore */
  }
}
export const MAX_ENTRIES = 10;

const DEFAULTS: ScoreEntry[] = [
  { name: 'ACE', score: 25000, miles: 4.0, takedowns: 12, date: '', stage: 5, continues: 0 },
  { name: 'VEX', score: 18000, miles: 3.1, takedowns: 8, date: '', stage: 4, continues: 0 },
  { name: 'JIN', score: 12000, miles: 2.2, takedowns: 5, date: '', stage: 3, continues: 0 },
  { name: 'KIT', score: 8000, miles: 1.6, takedowns: 3, date: '', stage: 2, continues: 0 },
  { name: 'ROO', score: 4000, miles: 0.9, takedowns: 1, date: '', stage: 1, continues: 0 },
];

function valid(e: unknown): e is ScoreEntry {
  const o = e as ScoreEntry;
  return !!o && typeof o.name === 'string' && Number.isFinite(o.score) && Number.isFinite(o.miles);
}

export function loadScores(): ScoreEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS.map((e) => ({ ...e }));
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULTS.map((e) => ({ ...e }));
    return parsed
      .filter(valid)
      .map((e) => ({ ...e, name: e.name.slice(0, 3).toUpperCase(), takedowns: e.takedowns ?? 0 }))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_ENTRIES);
  } catch {
    return DEFAULTS.map((e) => ({ ...e }));
  }
}

function save(list: ScoreEntry[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable: scores just won't persist */
  }
}

/** Would this score make the table (or beat this run's own earlier entry)? */
export function qualifies(score: number, runId?: string): boolean {
  if (score <= 0) return false;
  const list = loadScores();
  const own = runId ? list.find((e) => e.runId === runId) : undefined;
  if (own) return score > own.score;
  return list.length < MAX_ENTRIES || score > list[list.length - 1].score;
}

/** The table entry already recorded for a run, if any. */
export function entryForRun(runId: string): ScoreEntry | undefined {
  return loadScores().find((e) => e.runId === runId);
}

/** Insert and persist; returns the new table and the entry's index (-1 if it didn't place). */
export function addScore(entry: ScoreEntry): { list: ScoreEntry[]; rank: number } {
  const list = loadScores();
  // A continued run replaces its earlier entry (only ever with a higher score).
  if (entry.runId) {
    const own = list.findIndex((e) => e.runId === entry.runId);
    if (own >= 0) {
      if (list[own].score >= entry.score) {
        // Not a higher score, but a win still earns its star.
        if (entry.won && !list[own].won) {
          list[own].won = true;
          save(list);
        }
        return { list, rank: own };
      }
      list.splice(own, 1);
    }
  }
  // Ties go below existing entries.
  let i = list.findIndex((e) => entry.score > e.score);
  if (i === -1) i = list.length;
  if (i >= MAX_ENTRIES) return { list, rank: -1 };
  list.splice(i, 0, entry);
  list.length = Math.min(list.length, MAX_ENTRIES);
  save(list);
  return { list, rank: i };
}
