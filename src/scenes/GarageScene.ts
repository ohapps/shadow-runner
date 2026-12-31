import Phaser from 'phaser';
import { COLORS, DEPTH, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { InputManager } from '../input/InputManager';
import { audio } from '../audio/Audio';
import { FONT, Menu, type MenuItem } from '../ui/Menu';
import { buildCarTexture } from '../art/carParts';
import { SPECIALS, type SpecialKind } from '../systems/Weapons';
import {
  MAX_LEVEL,
  SPECIAL_PRICES,
  UPGRADE_IDS,
  UPGRADES,
  upgradePrice,
  upgradeStats,
  type UpgradeId,
  type UpgradeLevels,
} from '../systems/Upgrades';

/** What the garage can see and do; implemented by the Game scene. */
export interface GarageShop {
  cash(): number;
  levels(): UpgradeLevels;
  armor(): { now: number; max: number };
  ammo(): Record<SpecialKind, number>;
  cargoMul(): number;
  repairCost(): number;
  buyUpgrade(id: UpgradeId): boolean;
  repair(): boolean;
  buySpecial(kind: SpecialKind): boolean;
  /** Called after the garage closes and the Game scene has resumed. */
  leave(): void;
}

type Row = { kind: 'upgrade'; id: UpgradeId } | { kind: 'repair' } | { kind: 'special'; special: SpecialKind } | { kind: 'exit' };

const SHORT: Record<UpgradeId, string> = {
  armor: 'ARMOR',
  engine: 'ENGINE',
  guns: 'GUNS',
  tires: 'TIRES',
  cargo: 'CARGO HOLD',
  ram: 'RAM PLATING',
};

const TABLE_CX = GAME_WIDTH / 2;
const TABLE_CY = 212;
const PREVIEW_SCALE = 4;
const ROW_W = 34;

const money = (n: number) => `$${Math.floor(n).toLocaleString('en-US')}`;

/**
 * The garage after each stage: buy upgrades, repairs and special ammo with
 * cash. The car sits on a turntable and the preview shows the part you have
 * selected fitted to it, with before/after stats. Pauses the Game scene.
 */
export class GarageScene extends Phaser.Scene {
  private shop!: GarageShop;
  private inputs!: InputManager;
  private menu!: Menu;
  private rows: Row[] = [];
  private readyAt = 0;
  private lastIndex = -1;
  private preview!: Phaser.GameObjects.Image;
  private previewKey = 0;
  private previewLabel!: Phaser.GameObjects.Text;
  private cashText!: Phaser.GameObjects.Text;
  private desc!: Phaser.GameObjects.Text;
  private status!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private statTexts: Phaser.GameObjects.Text[] = [];
  private statBars: Phaser.GameObjects.Rectangle[][] = [];
  private flash = 0;

  constructor() {
    super('Garage');
  }

  create(shop: GarageShop): void {
    this.shop = shop;
    this.lastIndex = -1;
    this.statTexts = [];
    this.statBars = [];
    this.scene.pause('Game');
    this.scene.bringToTop();
    this.inputs = new InputManager(this);
    this.readyAt = this.time.now + 450; // ignore a press still held from driving
    const D = DEPTH.overlay;

    // ---- garage interior ----
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x13161c).setOrigin(0).setDepth(D);
    this.add.rectangle(0, 0, GAME_WIDTH, 52, 0x1d222b).setOrigin(0).setDepth(D);
    const deco = this.add.graphics().setDepth(D);
    for (let x = 0, n = 0; x < GAME_WIDTH; x += 16, n++) {
      deco.fillStyle(n % 2 === 0 ? 0xf2c230 : 0x111111);
      deco.fillRect(x, 52, 16, 5);
    }
    deco.lineStyle(1, 0x1c2029);
    for (let y = 90; y < 440; y += 40) deco.lineBetween(0, y, GAME_WIDTH, y);
    for (let x = 0; x <= GAME_WIDTH; x += 40) deco.lineBetween(x, 57, x, 440);
    // lamp glow and turntable
    deco.fillStyle(0xfff2c0, 0.05);
    deco.fillCircle(TABLE_CX, TABLE_CY, 170);
    deco.fillStyle(0xfff2c0, 0.05);
    deco.fillCircle(TABLE_CX, TABLE_CY, 140);
    deco.fillStyle(0x23272f);
    deco.fillCircle(TABLE_CX, TABLE_CY, 124);
    deco.lineStyle(3, 0x3a404c);
    deco.strokeCircle(TABLE_CX, TABLE_CY, 124);
    deco.lineStyle(1, 0x2e333c);
    deco.strokeCircle(TABLE_CX, TABLE_CY, 90);

    this.add
      .text(16, 26, 'GARAGE', { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: '#ffb13b' })
      .setOrigin(0, 0.5)
      .setDepth(D + 1);
    this.cashText = this.add
      .text(GAME_WIDTH - 16, 26, '', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#ffd23f' })
      .setOrigin(1, 0.5)
      .setDepth(D + 1);

    this.preview = this.add.image(TABLE_CX, TABLE_CY, 'player-car').setScale(PREVIEW_SCALE).setDepth(D + 1);
    this.previewLabel = this.add
      .text(TABLE_CX, 352, '', { fontFamily: FONT, fontSize: '13px', fontStyle: 'bold', color: COLORS.ui })
      .setOrigin(0.5)
      .setDepth(D + 1);

    // ---- stats: two columns of three ----
    UPGRADE_IDS.forEach((_, i) => {
      const x = i % 2 === 0 ? 22 : GAME_WIDTH / 2 + 10;
      const y = 374 + Math.floor(i / 2) * 22;
      this.statTexts.push(
        this.add.text(x, y, '', { fontFamily: FONT, fontSize: '11px', color: COLORS.uiDim }).setOrigin(0, 0.5).setDepth(D + 1),
      );
      const segs: Phaser.GameObjects.Rectangle[] = [];
      for (let s = 0; s < MAX_LEVEL; s++) {
        segs.push(this.add.rectangle(x + 150 + s * 22, y, 18, 8, 0x262b35).setOrigin(0, 0.5).setDepth(D + 1));
      }
      this.statBars.push(segs);
    });

    // ---- items ----
    this.rows = [
      ...UPGRADE_IDS.map((id): Row => ({ kind: 'upgrade', id })),
      { kind: 'repair' },
      { kind: 'special', special: 'oil' },
      { kind: 'special', special: 'smoke' },
      { kind: 'special', special: 'missile' },
      { kind: 'exit' },
    ];
    const items: MenuItem[] = this.rows.map((row) => ({
      label: () => this.rowLabel(row),
      select: () => this.buy(row),
    }));
    this.menu = new Menu(this, GAME_WIDTH / 2, 466, items, 23, 15, true);
    this.menu.container.setDepth(D + 1);

    this.desc = this.add
      .text(GAME_WIDTH / 2, 730, '', { fontFamily: FONT, fontSize: '12px', color: COLORS.uiAccent, align: 'center' })
      .setOrigin(0.5)
      .setDepth(D + 1);
    this.status = this.add
      .text(GAME_WIDTH / 2, 752, '', { fontFamily: FONT, fontSize: '13px', fontStyle: 'bold', color: '#3fff8a' })
      .setOrigin(0.5)
      .setDepth(D + 1);
    this.hint = this.add
      .text(GAME_WIDTH / 2, 780, '', { fontFamily: FONT, fontSize: '12px', color: COLORS.uiDim })
      .setOrigin(0.5)
      .setDepth(D + 1);

    audio.sfx('pickup');
    audio.setEngine(false);
    audio.music('garage');
    this.refresh(true);
  }

  // ------------------------------------------------------------------

  private rowLabel(row: Row): string {
    const line = (left: string, right: string) => left + right.padStart(ROW_W - left.length);
    switch (row.kind) {
      case 'upgrade': {
        const lvl = this.shop.levels()[row.id];
        const pips = '■'.repeat(lvl) + '□'.repeat(MAX_LEVEL - lvl);
        const price = lvl >= MAX_LEVEL ? 'MAX' : money(upgradePrice(lvl + 1));
        return line(`${SHORT[row.id].padEnd(12)}${pips}`, price);
      }
      case 'repair': {
        const a = this.shop.armor();
        const cost = this.shop.repairCost();
        return line(`REPAIR ${Math.ceil(a.now)}/${a.max}`, cost > 0 ? money(cost) : 'FULL');
      }
      case 'special': {
        const n = Math.round(SPECIALS[row.special].ammo * this.shop.cargoMul());
        const have = this.shop.ammo()[row.special];
        return line(`${SPECIALS[row.special].label} +${n} (${have})`, money(SPECIAL_PRICES[row.special]));
      }
      case 'exit':
        return 'EXIT GARAGE';
    }
  }

  private price(row: Row): number {
    switch (row.kind) {
      case 'upgrade': {
        const lvl = this.shop.levels()[row.id];
        return lvl >= MAX_LEVEL ? Infinity : upgradePrice(lvl + 1);
      }
      case 'repair':
        return this.shop.repairCost();
      case 'special':
        return SPECIAL_PRICES[row.special];
      case 'exit':
        return 0;
    }
  }

  private buy(row: Row): void {
    if (this.time.now <= this.readyAt) return;
    if (row.kind === 'exit') {
      this.leave();
      return;
    }
    const price = this.price(row);
    let ok = false;
    let msg = '';
    if (row.kind === 'upgrade') {
      const lvl = this.shop.levels()[row.id];
      if (lvl >= MAX_LEVEL) msg = 'ALREADY MAXED OUT';
      else if ((ok = this.shop.buyUpgrade(row.id))) msg = `${UPGRADES[row.id].name} LEVEL ${lvl + 1} INSTALLED`;
    } else if (row.kind === 'repair') {
      if (price <= 0) msg = 'ARMOR IS ALREADY FULL';
      else if ((ok = this.shop.repair())) msg = 'ARMOR REPAIRED';
    } else if ((ok = this.shop.buySpecial(row.special))) {
      msg = `${SPECIALS[row.special].label} LOADED`;
    }
    if (!ok && !msg) msg = `NOT ENOUGH CASH - NEED ${money(price - this.shop.cash())} MORE`;
    this.status.setText(msg).setColor(ok ? '#3fff8a' : '#ff5a3c').setAlpha(1);
    this.tweens.killTweensOf(this.status);
    this.tweens.add({ targets: this.status, alpha: 0, delay: 1400, duration: 400 });
    audio.sfx(ok ? 'pickup' : 'menuBack');
    if (ok) {
      this.inputs.rumble(140, 0.2, 0.5);
      this.flash = 1;
    }
    this.refresh(true);
  }

  private leave(): void {
    audio.sfx('menuBack');
    audio.music('drive');
    this.scene.stop();
    this.scene.resume('Game');
    this.shop.leave();
  }

  /** Redraw the preview, stats and description for the selected row. */
  private refresh(force = false): void {
    const index = this.menu.index;
    if (!force && index === this.lastIndex) return;
    this.lastIndex = index;
    const row = this.rows[index];
    const now = this.shop.levels();
    const next = { ...now };
    let previewing: UpgradeId | null = null;
    if (row.kind === 'upgrade' && now[row.id] < MAX_LEVEL) {
      next[row.id]++;
      previewing = row.id;
    }

    // Rebuild the preview texture (alternating keys so the shown one isn't removed).
    this.previewKey ^= 1;
    const key = buildCarTexture(this, `garage-preview-${this.previewKey}`, next);
    this.preview.setTexture(key);
    this.previewLabel
      .setText(previewing ? `PREVIEW: ${UPGRADES[previewing].name} LV ${next[previewing]}` : 'YOUR CAR')
      .setColor(previewing ? '#ffd23f' : COLORS.ui);

    const a = upgradeStats(now);
    const b = upgradeStats(next);
    const values: Record<UpgradeId, (s: ReturnType<typeof upgradeStats>, l: UpgradeLevels) => string> = {
      armor: (s) => `${s.maxArmor}`,
      engine: (s) => `${Math.round(200 * s.speedMul)} MPH`,
      guns: (_s, l) => ['STOCK', 'TWIN', 'RAPID', 'TRIPLE'][l.guns],
      tires: (s) => (s.gripRestore > 0 ? `+${Math.round(s.gripRestore * 100)}% GRIP` : 'STOCK'),
      cargo: (s) => `x${s.cargoMul}`,
      ram: (s) => (s.ramDamageMul === 0 ? 'NO DAMAGE' : s.ramDamageMul < 1 ? `-${Math.round((1 - s.ramDamageMul) * 100)}% DMG` : 'STOCK'),
    };
    UPGRADE_IDS.forEach((id, i) => {
      const change = previewing === id;
      const before = values[id](a, now);
      const after = values[id](b, next);
      this.statTexts[i]
        .setText(`${SHORT[id].padEnd(11)} ${change ? `${before}→${after}` : before}`)
        .setColor(change ? '#3fff8a' : COLORS.uiDim);
      this.statBars[i].forEach((seg, s) => {
        seg.setFillStyle(s < now[id] ? 0x3fe0ff : s < next[id] ? 0x3fff8a : 0x262b35);
      });
    });

    const cash = this.shop.cash();
    this.cashText.setText(money(cash));
    const price = this.price(row);
    let text = '';
    if (row.kind === 'upgrade') {
      const lvl = now[row.id];
      text = lvl >= MAX_LEVEL ? `${UPGRADES[row.id].name}: FULLY UPGRADED` : UPGRADES[row.id].levels[lvl];
    } else if (row.kind === 'repair') {
      text = price > 0 ? 'RESTORE THE CAR TO FULL ARMOR' : 'ARMOR IS FULL';
    } else if (row.kind === 'special') {
      text = 'ONE LOAD OF THIS SPECIAL (LOST WITH THE CAR)';
    } else {
      text = 'BACK TO THE ROAD';
    }
    if (row.kind !== 'exit' && Number.isFinite(price) && price > cash) text += `\nNEED ${money(price - cash)} MORE`;
    this.desc.setText(text).setColor(row.kind !== 'exit' && price > cash && Number.isFinite(price) ? '#ff8a5a' : COLORS.uiAccent);
  }

  update(_time: number, delta: number): void {
    const s = this.inputs.update();
    this.hint.setText(`↑ ↓  CHOOSE     ${this.inputs.label('confirm')}  BUY     ${this.inputs.label('back')}  EXIT`);
    // Turntable spin, with a pop when something is installed.
    this.preview.rotation += (delta / 1000) * 0.45;
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - delta / 400);
      this.preview.setScale(PREVIEW_SCALE * (1 + 0.08 * this.flash));
    }
    if (this.time.now <= this.readyAt) return;
    if (s.backPressed) {
      this.leave();
      return;
    }
    this.menu.update(s);
    if (this.scene.isActive()) this.refresh();
  }
}
