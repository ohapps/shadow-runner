import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH, MPH_PER_SPEED, PLAYER, RULES } from '../config';

const FONT = '"Courier New", monospace';

export interface HudData {
  score: number;
  speed: number;
  crashes: number;
  takedowns: number;
  /** Selected special weapon, e.g. "OIL SLICK x10"; '' if none. */
  special: string;
  /** Button hints for the special, e.g. "K USE  L SWITCH". */
  specialHint: string;
  /** Armor left, 0..1. */
  armor: number;
  /** Garage cash. */
  cash: number;
  /** Reserve cars. */
  lives: number;
  /** 1-based stage number and 0..1 progress to its finish line. */
  stage: number;
  stageProgress: number;
  /** Boss health bar, while a boss is on the road. */
  boss: { name: string; health: number; phase: number } | null;
}

export interface StageClearData {
  title: string;
  lines: Array<[string, number]>;
  total: number;
}

/**
 * Runs in parallel on top of the Game scene. Game emits 'hud' events on
 * the global game event bus; the HUD just renders them.
 */
export class HudScene extends Phaser.Scene {
  private scoreText!: Phaser.GameObjects.Text;
  private speedText!: Phaser.GameObjects.Text;
  private speedBar!: Phaser.GameObjects.Rectangle;
  private crashText!: Phaser.GameObjects.Text;
  private cashText!: Phaser.GameObjects.Text;
  private lastCash = -1;
  private specialText!: Phaser.GameObjects.Text;
  private specialHint!: Phaser.GameObjects.Text;
  private specialPanel!: Phaser.GameObjects.Rectangle;
  private message!: Phaser.GameObjects.Text;
  private lastSpecial = '';
  private lastCarText!: Phaser.GameObjects.Text;
  private armorBar!: Phaser.GameObjects.Rectangle;
  private armorLabel!: Phaser.GameObjects.Text;
  private lastArmor = 1;
  private lifeIcons: Phaser.GameObjects.Image[] = [];
  private lastLives = -1;
  private stageText!: Phaser.GameObjects.Text;
  private bossLayer!: Phaser.GameObjects.Container;
  private bossFill!: Phaser.GameObjects.Rectangle;
  private bossLabel!: Phaser.GameObjects.Text;
  private bossShown = false;
  private stageBar!: Phaser.GameObjects.Rectangle;
  private tally!: Phaser.GameObjects.Container;

  constructor() {
    super('Hud');
  }

  create(): void {
    // The scene instance is reused between games: reset per-game state.
    this.lifeIcons = [];
    this.lastLives = -1;
    this.lastArmor = 1;
    this.lastCash = -1;
    this.add.rectangle(0, 0, GAME_WIDTH, 44, 0x05070b, 0.7).setOrigin(0);
    // Stage strip under the top bar: stage number and progress to the finish line.
    this.add.rectangle(0, 44, GAME_WIDTH, 14, 0x05070b, 0.55).setOrigin(0);
    this.stageText = this.add.text(8, 45, 'STAGE 1', { fontFamily: FONT, fontSize: '11px', fontStyle: 'bold', color: COLORS.uiAccent });
    const barX = 76;
    const barW = GAME_WIDTH - barX - 30;
    this.add.rectangle(barX, 49, barW, 4, 0x1b2430).setOrigin(0);
    this.stageBar = this.add.rectangle(barX, 49, 0, 4, 0x3fe0ff).setOrigin(0);
    // Chequered flag marker at the end of the bar.
    const flag = this.add.graphics();
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 3; j++) {
        flag.fillStyle((i + j) % 2 === 0 ? 0xffffff : 0x111111);
        flag.fillRect(barX + barW + 6 + i * 3, 46 + j * 3, 3, 3);
      }
    }
    // Boss health bar (replaces nothing; sits under the stage strip).
    {
      const bx = 40;
      const bw = GAME_WIDTH - 80;
      const bg = this.add.rectangle(bx - 4, 60, bw + 8, 24, 0x05070b, 0.8).setOrigin(0).setStrokeStyle(1, 0xff5a3c);
      this.bossLabel = this.add
        .text(GAME_WIDTH / 2, 62, 'JUGGERNAUT', { fontFamily: FONT, fontSize: '10px', fontStyle: 'bold', color: '#ff5a3c' })
        .setOrigin(0.5, 0);
      const back = this.add.rectangle(bx, 75, bw, 6, 0x3a1010).setOrigin(0);
      this.bossFill = this.add.rectangle(bx, 75, bw, 6, 0xff5a3c).setOrigin(0);
      // Ticks where the phases change (turrets | hangar | core).
      const ticks = this.add.graphics();
      ticks.fillStyle(0x05070b);
      for (const f of [120 / 300, 210 / 300]) ticks.fillRect(bx + bw * (1 - f) - 1, 74, 2, 8);
      this.bossLayer = this.add.container(0, 0, [bg, this.bossLabel, back, this.bossFill, ticks]).setVisible(false);
      this.bossShown = false;
    }
    // Left of centre so the garage pit lane (right side) stays visible after a stage.
    this.tally = this.add.container(178, 240).setVisible(false);

    this.scoreText = this.add.text(12, 8, 'SCORE 000000', {
      fontFamily: FONT,
      fontSize: '18px',
      fontStyle: 'bold',
      color: COLORS.ui,
    });
    this.cashText = this.add.text(12, 27, '$0', { fontFamily: FONT, fontSize: '12px', fontStyle: 'bold', color: '#ffd23f' });
    this.crashText = this.add.text(70, 28, '', { fontFamily: FONT, fontSize: '11px', color: COLORS.uiDim });

    this.speedText = this.add
      .text(GAME_WIDTH - 12, 8, '000 MPH', { fontFamily: FONT, fontSize: '16px', color: COLORS.uiAccent })
      .setOrigin(1, 0);
    this.add.rectangle(GAME_WIDTH - 132, 30, 120, 6, 0x1b2430).setOrigin(0);
    this.speedBar = this.add.rectangle(GAME_WIDTH - 132, 30, 0, 6, 0x3fe0ff).setOrigin(0);

    // Centre of the top bar: armor meter, then reserve cars.
    const cx = GAME_WIDTH / 2 + 4;
    this.armorLabel = this.add
      .text(cx - 56, 12, 'ARMOR', { fontFamily: FONT, fontSize: '10px', fontStyle: 'bold', color: COLORS.uiDim })
      .setOrigin(1, 0.5);
    this.add.rectangle(cx - 52, 6, 104, 12, 0x1b2430).setOrigin(0).setStrokeStyle(1, 0x3a4658);
    this.armorBar = this.add.rectangle(cx - 51, 7, 102, 10, 0x3fff8a).setOrigin(0);
    this.lastCarText = this.add
      .text(cx, 23, 'LAST CAR', { fontFamily: FONT, fontSize: '12px', fontStyle: 'bold', color: '#ff5a3c' })
      .setOrigin(0.5, 0)
      .setVisible(false);
    for (let i = 0; i < RULES.maxLives; i++) {
      this.lifeIcons.push(
        this.add
          .image(cx + (i - (RULES.maxLives - 1) / 2) * 15, 31, 'player-car')
          .setScale(0.42)
          .setVisible(false),
      );
    }

    // Special weapon readout, bottom left.
    this.specialPanel = this.add.rectangle(8, GAME_HEIGHT - 48, 200, 40, 0x05070b, 0.7).setOrigin(0).setVisible(false);
    this.specialText = this.add.text(16, GAME_HEIGHT - 44, '', {
      fontFamily: FONT,
      fontSize: '15px',
      fontStyle: 'bold',
      color: COLORS.uiAccent,
    });
    this.specialHint = this.add.text(16, GAME_HEIGHT - 25, '', { fontFamily: FONT, fontSize: '11px', color: COLORS.uiDim });

    // Centre-screen announcements ("SUPPLY TRUCK AHEAD").
    this.message = this.add
      .text(GAME_WIDTH / 2, 120, '', {
        fontFamily: FONT,
        fontSize: '20px',
        fontStyle: 'bold',
        color: COLORS.ui,
        stroke: '#000000',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setAlpha(0);

    this.game.events.on('hud', this.onHud, this);
    this.game.events.on('hud-message', this.onMessage, this);
    this.game.events.on('stage-clear', this.onStageClear, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off('hud', this.onHud, this);
      this.game.events.off('hud-message', this.onMessage, this);
      this.game.events.off('stage-clear', this.onStageClear, this);
    });
  }

  private onMessage(text: string, color: string = COLORS.ui, hold = 1600): void {
    this.tweens.killTweensOf(this.message);
    this.message.setText(text).setColor(color).setAlpha(1).setScale(1.2);
    this.tweens.add({ targets: this.message, scale: 1, duration: 180, ease: 'Back.Out' });
    this.tweens.add({ targets: this.message, alpha: 0, delay: hold, duration: 500 });
  }

  /** Stage-clear tally: lines count in one by one, then the panel fades. */
  private onStageClear(d: StageClearData): void {
    const t = this.tally;
    this.tweens.killTweensOf(t);
    t.removeAll(true);
    const rowH = 22;
    const height = 74 + d.lines.length * rowH + 34;
    t.add(this.add.rectangle(0, 0, 262, height, 0x05070b, 0.85).setOrigin(0.5, 0).setStrokeStyle(2, 0x3fe0ff, 0.8));
    t.add(
      this.add
        .text(0, 14, d.title, { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: '#3fff8a', stroke: '#000000', strokeThickness: 4 })
        .setOrigin(0.5, 0),
    );
    d.lines.forEach(([label, value], i) => {
      const row = this.add
        .text(0, 60 + i * rowH, `${label.padEnd(18)}${('+' + value.toLocaleString('en-US')).padStart(8)}`, {
          fontFamily: FONT,
          fontSize: '13px',
          color: COLORS.ui,
        })
        .setOrigin(0.5, 0)
        .setAlpha(0);
      t.add(row);
      this.tweens.add({ targets: row, alpha: 1, delay: 300 + i * 280, duration: 150 });
    });
    const total = this.add
      .text(0, 66 + d.lines.length * rowH, `${'TOTAL'.padEnd(18)}${('+' + d.total.toLocaleString('en-US')).padStart(8)}`, {
        fontFamily: FONT,
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#ffd23f',
      })
      .setOrigin(0.5, 0)
      .setAlpha(0);
    t.add(total);
    this.tweens.add({ targets: total, alpha: 1, delay: 300 + d.lines.length * 280 + 150, duration: 200 });
    t.setVisible(true).setAlpha(1);
    this.tweens.add({ targets: t, alpha: 0, delay: 3400, duration: 400, onComplete: () => t.setVisible(false) });
  }

  private onHud(d: HudData): void {
    this.stageText.setText(`STAGE ${d.stage}`);
    if (!!d.boss !== this.bossShown) {
      this.bossShown = !!d.boss;
      this.bossLayer.setVisible(this.bossShown);
    }
    if (d.boss) {
      this.bossFill.width = (GAME_WIDTH - 80) * d.boss.health;
      const parts = ['TURRETS', 'HANGAR', 'CORE'];
      this.bossLabel.setText(`${d.boss.name}  -  ${parts[Math.min(2, d.boss.phase - 1)]}`);
    }
    this.stageBar.width = (GAME_WIDTH - 76 - 30) * Math.min(1, d.stageProgress);
    this.scoreText.setText(`SCORE ${Math.floor(d.score).toString().padStart(6, '0')}`);
    // Display speed: map px/s to a plausible MPH figure (top speed 200).
    const mph = Math.round(d.speed * MPH_PER_SPEED);
    this.speedText.setText(`${mph.toString().padStart(3, '0')} MPH`);
    this.speedBar.width = 120 * Math.min(1, d.speed / PLAYER.maxSpeed);
    this.speedBar.fillColor = d.speed > PLAYER.maxSpeed * 0.85 ? 0xff5a3c : 0x3fe0ff;
    const parts: string[] = [];
    if (d.takedowns > 0) parts.push(`TAKEDOWNS ${d.takedowns}`);
    if (d.crashes > 0) parts.push(`CRASHES ${d.crashes}`);
    const cash = Math.floor(d.cash);
    if (cash !== this.lastCash) {
      this.cashText.setText(`$${cash.toLocaleString('en-US')}`);
      this.lastCash = cash;
    }
    this.crashText.setText(parts.join('  ')).setX(this.cashText.x + this.cashText.width + 10);

    // Armor meter: green, yellow, then flashing red.
    const a = Phaser.Math.Clamp(d.armor, 0, 1);
    this.armorBar.width = 102 * a;
    this.armorBar.fillColor = a > 0.5 ? 0x3fff8a : a > 0.25 ? 0xffd23f : 0xff5a3c;
    const critical = a > 0 && a <= 0.25;
    this.armorBar.setAlpha(critical && Math.floor(this.time.now / 160) % 2 === 0 ? 0.35 : 1);
    this.armorLabel.setColor(critical ? '#ff5a3c' : COLORS.uiDim);
    if (a < this.lastArmor - 0.001) {
      // Took a hit: jolt the meter.
      this.armorBar.setScale(1, 1.6);
      this.tweens.add({ targets: this.armorBar, scaleY: 1, duration: 180 });
    }
    this.lastArmor = a;

    const lastCar = d.lives === 0;
    this.lastCarText.setVisible(lastCar);
    if (d.lives !== this.lastLives) {
      this.lifeIcons.forEach((icon, i) => {
        const visible = i < d.lives;
        if (visible && !icon.visible && this.lastLives >= 0 && i >= this.lastLives) {
          // New car earned: pop it in.
          icon.setScale(0.9);
          this.tweens.add({ targets: icon, scale: 0.42, duration: 300, ease: 'Back.Out' });
        }
        icon.setVisible(visible);
      });
      this.lastLives = d.lives;
    }

    const show = d.special !== '';
    // Sit at the bottom of whatever part of the playfield is showing (see View).
    const bottom = this.scale.height;
    this.specialPanel.y = bottom - 48;
    this.specialText.y = bottom - 44;
    this.specialHint.y = bottom - 25;
    this.specialPanel.setVisible(show);
    this.specialText.setText(d.special);
    this.specialHint.setText(show ? d.specialHint : '');
    if (show) this.specialPanel.width = Math.max(this.specialText.width, this.specialHint.width) + 16;
    if (d.special !== this.lastSpecial && show) {
      // Pulse when the weapon or its ammo changes.
      this.specialText.setScale(1.15);
      this.tweens.add({ targets: this.specialText, scale: 1, duration: 160 });
    }
    this.lastSpecial = d.special;
  }
}
