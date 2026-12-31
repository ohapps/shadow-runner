/**
 * Player settings, saved in localStorage: volumes, rumble, screen shake and
 * button bindings. `settings` is a live object; call `saveSettings()` after
 * changing it. InputManager reads bindings every frame, so changes apply at once.
 */

import { type DifficultyId, isDifficultyId } from './Difficulty';

export type BindAction = 'fire' | 'special' | 'switch' | 'gas' | 'brake';

export const BIND_ACTIONS: BindAction[] = ['fire', 'special', 'switch', 'gas', 'brake'];

export const BIND_LABELS: Record<BindAction, string> = {
  fire: 'MACHINE GUN',
  special: 'SPECIAL WEAPON',
  switch: 'SWITCH SPECIAL',
  gas: 'GAS',
  brake: 'BRAKE',
};

export interface Settings {
  music: number; // 0..1
  sfx: number; // 0..1
  rumble: boolean;
  shake: boolean;
  /** Last difficulty picked for a new game. */
  difficulty: DifficultyId;
  /** Keyboard key codes per action (first is primary). */
  keys: Record<BindAction, number[]>;
  /** Standard-gamepad button indices per action (first is primary). */
  pad: Record<BindAction, number[]>;
}

const KEY = 'shadow-runner.settings.v1';

function defaults(): Settings {
  return {
    music: 0.6,
    sfx: 0.8,
    rumble: true,
    shake: true,
    difficulty: 'normal',
    keys: {
      fire: [32, 74], // Space, J
      special: [75, 16], // K, Shift
      switch: [76], // L
      gas: [38, 87], // Up, W
      brake: [40, 83], // Down, S
    },
    pad: {
      fire: [7, 0], // RT, A
      special: [6, 1], // LT, B
      switch: [3], // Y
      gas: [5, 12], // RB, D-pad up
      brake: [4, 13], // LB, D-pad down
    },
  };
}

function load(): Settings {
  const d = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const p = JSON.parse(raw) as Partial<Settings>;
    const num = (v: unknown, fb: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : fb);
    const list = (v: unknown, fb: number[]) =>
      Array.isArray(v) && v.every((n) => Number.isInteger(n) && n >= 0) ? (v as number[]).slice(0, 2) : fb;
    const binds = (src: unknown, fb: Record<BindAction, number[]>) => {
      const out = { ...fb };
      for (const a of BIND_ACTIONS) out[a] = list((src as Record<string, unknown> | undefined)?.[a], fb[a]);
      return out;
    };
    return {
      music: num(p.music, d.music),
      sfx: num(p.sfx, d.sfx),
      rumble: typeof p.rumble === 'boolean' ? p.rumble : d.rumble,
      shake: typeof p.shake === 'boolean' ? p.shake : d.shake,
      difficulty: isDifficultyId(p.difficulty) ? p.difficulty : d.difficulty,
      keys: binds(p.keys, d.keys),
      pad: binds(p.pad, d.pad),
    };
  } catch {
    return d;
  }
}

export const settings: Settings = load();

export function saveSettings(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* storage unavailable */
  }
}

export function resetBindings(): void {
  const d = defaults();
  settings.keys = d.keys;
  settings.pad = d.pad;
  saveSettings();
}

/**
 * Make `code` the primary binding for `action` on one device, removing it
 * from any other action so one press never does two things.
 */
export function bind(device: 'keys' | 'pad', action: BindAction, code: number): void {
  const table = settings[device];
  for (const a of BIND_ACTIONS) table[a] = table[a].filter((c) => c !== code);
  const rest = table[action].filter((c) => c !== code);
  table[action] = [code, ...rest].slice(0, 2);
  saveSettings();
}

// ---------------------------------------------------------------- labels

const PAD_NAMES = [
  'A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'VIEW', 'MENU', 'L-STICK', 'R-STICK',
  'D-UP', 'D-DOWN', 'D-LEFT', 'D-RIGHT', 'HOME',
];

export function padName(i: number): string {
  return PAD_NAMES[i] ?? `BTN ${i}`;
}

const KEY_NAMES: Record<number, string> = {
  8: 'BKSP', 9: 'TAB', 13: 'ENTER', 16: 'SHIFT', 17: 'CTRL', 18: 'ALT', 20: 'CAPS', 27: 'ESC',
  32: 'SPACE', 37: '←', 38: '↑', 39: '→', 40: '↓', 186: ';', 187: '=', 188: ',', 189: '-',
  190: '.', 191: '/', 192: '`', 219: '[', 220: '\\', 221: ']', 222: "'",
};

export function keyName(code: number): string {
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  if ((code >= 48 && code <= 57) || (code >= 65 && code <= 90)) return String.fromCharCode(code);
  if (code >= 96 && code <= 105) return `NUM${code - 96}`;
  if (code >= 112 && code <= 123) return `F${code - 111}`;
  return `KEY ${code}`;
}

/** "SPACE / J" style label for an action's bindings. */
export function bindingLabel(device: 'keys' | 'pad', action: BindAction): string {
  const names = settings[device][action].map((c) => (device === 'pad' ? padName(c) : keyName(c)));
  return names.length ? names.join(' / ') : '—';
}
