/**
 * Car upgrades, bought with cash in the garage after each stage. Upgrades
 * stay with the run: losing a car keeps them, and the checkpoint saves them
 * (and the cash) for continues.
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

/** Cash earned per point scored (spending cash never lowers the score). */
export const CASH_PER_POINT = 0.1;

/** Price of the next level of an upgrade (level being bought: 1..3). */
export function upgradePrice(nextLevel: number): number {
  return [0, 500, 1000, 1800][nextLevel] ?? Infinity;
}

/** Garage repair price per point of armor. */
export const REPAIR_PER_POINT = 4;

/** Garage prices for one load of each special. */
export const SPECIAL_PRICES = { oil: 250, smoke: 250, missile: 350 } as const;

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
