/**
 * Car upgrades. Passing a score milestone earns a pick; picks are made on
 * the stage-clear screen (choose 1 of 3). Upgrades stay with the run: losing
 * a car keeps them, and the checkpoint saves them for continues.
 */

export type UpgradeId = 'armor' | 'engine' | 'guns' | 'tires' | 'cargo' | 'ram';

export type UpgradeLevels = Record<UpgradeId, number>;

export const MAX_LEVEL = 3;

export interface UpgradeDef {
  name: string;
  /** What the next level gives, indexed by the level being bought (1..3). */
  levels: [string, string, string];
  color: string;
}

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  armor: {
    name: 'REINFORCED ARMOR',
    levels: ['+25 MAX ARMOR', '+25 MAX ARMOR (150)', '+25 MAX ARMOR (175)'],
    color: '#3fff8a',
  },
  engine: {
    name: 'TURBO ENGINE',
    levels: ['+8% TOP SPEED, +15% ACCEL', '+16% TOP SPEED, +30% ACCEL', '+24% TOP SPEED, +45% ACCEL'],
    color: '#ffb13b',
  },
  guns: {
    name: 'GUN SYSTEM',
    levels: ['TWIN GUNS: BOTH BARRELS FIRE', 'RAPID TWIN: 30% FASTER FIRE', 'TRIPLE SPREAD: THIRD GUN, WIDE FIRE'],
    color: '#ff5a3c',
  },
  tires: {
    name: 'PURSUIT TIRES',
    levels: ['BETTER GRIP ON ICE AND OIL', 'MORE GRIP, SHARPER STEERING', 'MAXIMUM GRIP AND STEERING'],
    color: '#3fe0ff',
  },
  cargo: {
    name: 'CARGO HOLD',
    levels: ['+50% SPECIAL AMMO', '+100% SPECIAL AMMO', '+150% SPECIAL AMMO'],
    color: '#c58aff',
  },
  ram: {
    name: 'RAM PLATING',
    levels: ['SHOVE HARDER, -30% RAM DAMAGE', 'SHOVE HARDER, -60% RAM DAMAGE', 'HEAVY RAMMER, NO RAM DAMAGE'],
    color: '#d8c8a0',
  },
};

export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];

export function emptyUpgrades(): UpgradeLevels {
  return { armor: 0, engine: 0, guns: 0, tires: 0, cargo: 0, ram: 0 };
}

/** Copy of saved levels with anything missing or invalid fixed up. */
export function sanitizeUpgrades(u: Partial<Record<string, unknown>> | undefined): UpgradeLevels {
  const out = emptyUpgrades();
  if (!u) return out;
  for (const id of UPGRADE_IDS) {
    const v = Number(u[id]);
    out[id] = Number.isFinite(v) ? Math.max(0, Math.min(MAX_LEVEL, Math.floor(v))) : 0;
  }
  return out;
}

export function totalLevels(u: UpgradeLevels): number {
  return UPGRADE_IDS.reduce((n, id) => n + u[id], 0);
}

/** Score needed for the nth upgrade (0-based). */
export function milestone(n: number): number {
  const fixed = [15000, 35000, 60000, 100000];
  return n < fixed.length ? fixed[n] : 100000 + (n - fixed.length + 1) * 60000;
}

/** How many upgrade milestones a score has passed. */
export function milestonesReached(score: number): number {
  let n = 0;
  while (score >= milestone(n) && n < 100) n++;
  return n;
}

/** Upgrades earned but not yet chosen (capped by what's left to buy). */
export function pendingPicks(score: number, u: UpgradeLevels): number {
  const left = UPGRADE_IDS.length * MAX_LEVEL - totalLevels(u);
  return Math.max(0, Math.min(left, milestonesReached(score) - totalLevels(u)));
}

/** Up to `n` different upgrades that aren't maxed, in random order. */
export function pickChoices(u: UpgradeLevels, n = 3, rand: () => number = Math.random): UpgradeId[] {
  const open = UPGRADE_IDS.filter((id) => u[id] < MAX_LEVEL);
  for (let i = open.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [open[i], open[j]] = [open[j], open[i]];
  }
  return open.slice(0, n);
}

/** Car model from total upgrades: Mk I, Mk II (4+), Mk III (9+). */
export function carMark(u: UpgradeLevels): 1 | 2 | 3 {
  const t = totalLevels(u);
  return t >= 9 ? 3 : t >= 4 ? 2 : 1;
}

export function carTexture(mark: number): string {
  return mark >= 3 ? 'player-car-mk3' : mark === 2 ? 'player-car-mk2' : 'player-car';
}

export const MARK_NAMES = ['', 'RUNNER MK I', 'RUNNER MK II', 'RUNNER MK III'];

/** The stat changes upgrades make, as multipliers/bonuses. */
export function upgradeStats(u: UpgradeLevels) {
  return {
    maxArmor: 100 + 25 * u.armor,
    speedMul: 1 + 0.08 * u.engine,
    accelMul: 1 + 0.15 * u.engine,
    /** Fraction of lost grip (ice/oil/water) given back. */
    gripRestore: 0.25 * u.tires,
    steerMul: 1 + 0.06 * u.tires,
    skidMul: 1 - 0.2 * u.tires,
    cargoMul: 1 + 0.5 * u.cargo,
    massMul: 1 + 0.25 * u.ram,
    ramDamageMul: [1, 0.7, 0.4, 0][u.ram] ?? 0,
    gunLevel: u.guns,
  };
}

export type UpgradeStats = ReturnType<typeof upgradeStats>;
