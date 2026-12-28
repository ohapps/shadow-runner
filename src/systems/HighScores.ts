/** Top-10 table kept in localStorage. Never throws (private mode, quota). */

export interface ScoreEntry {
  name: string;
  score: number;
  miles: number;
  takedowns: number;
  date: string; // ISO date
}

const KEY = 'shadow-runner.highscores.v1';
export const MAX_ENTRIES = 10;

const DEFAULTS: ScoreEntry[] = [
  { name: 'ACE', score: 25000, miles: 4.0, takedowns: 12, date: '' },
  { name: 'VEX', score: 18000, miles: 3.1, takedowns: 8, date: '' },
  { name: 'JIN', score: 12000, miles: 2.2, takedowns: 5, date: '' },
  { name: 'KIT', score: 8000, miles: 1.6, takedowns: 3, date: '' },
  { name: 'ROO', score: 4000, miles: 0.9, takedowns: 1, date: '' },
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

/** Would this score make the table? */
export function qualifies(score: number): boolean {
  if (score <= 0) return false;
  const list = loadScores();
  return list.length < MAX_ENTRIES || score > list[list.length - 1].score;
}

/** Insert and persist; returns the new table and the entry's index (-1 if it didn't place). */
export function addScore(entry: ScoreEntry): { list: ScoreEntry[]; rank: number } {
  const list = loadScores();
  // Ties go below existing entries.
  let i = list.findIndex((e) => entry.score > e.score);
  if (i === -1) i = list.length;
  if (i >= MAX_ENTRIES) return { list, rank: -1 };
  list.splice(i, 0, entry);
  list.length = Math.min(list.length, MAX_ENTRIES);
  save(list);
  return { list, rank: i };
}
