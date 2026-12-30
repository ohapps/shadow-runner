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
  /** Seconds of free run left (0 once it's over). */
  freeRun: number;
  /** Reserve cars. */
  lives: number;
  /** 1-based stage number and 0..1 progress to its finish line. */
  stage: number;
  stageProgress: number;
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
  private specialText!: Phaser.GameObjects.Text;
  private specialHint!: Phaser.GameObjects.Text;
  private specialPanel!: Phaser.GameObjects.Rectangle;
  private message!: Phaser.GameObjects.Text;
  private lastSpecial = '';
  private freeRunText!: Phaser.GameObjects.Text;
  private freeRunBar!: Phaser.GameObjects.Rectangle;
  private freeRunTrack!: Phaser.GameObjects.Rectangle;
  private lifeIcons: Phaser.GameObjects.Image[] = [];
  private lastLives = -1;
  private lastFree = true;
  private stageText!: Phaser.GameObjects.Text;
  private stageBar!: Phaser.GameObjects.Rectangle;
  private tally!: Phaser.GameObjects.Container;

  constructor() {
    super('Hud');
  }

  create(): void {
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
    this.tally = this.add.container(GAME_WIDTH / 2, 250).setVisible(false);

    this.scoreText = this.add.text(12, 8, 'SCORE 000000', {
      fontFamily: FONT,
      fontSize: '18px',
      fontStyle: 'bold',
      color: COLORS.ui,
    });
    this.crashText = this.add.text(12, 28, '', { fontFamily: FONT, fontSize: '11px', color: COLORS.uiDim });

    this.speedText = this.add
      .text(GAME_WIDTH - 12, 8, '000 MPH', { fontFamily: FONT, fontSize: '16px', color: COLORS.uiAccent })
      .setOrigin(1, 0);
    this.add.rectangle(GAME_WIDTH - 132, 30, 120, 6, 0x1b2430).setOrigin(0);
    this.speedBar = this.add.rectangle(GAME_WIDTH - 132, 30, 0, 6, 0x3fe0ff).setOrigin(0);

    // Centre of the top bar: free-run countdown, then reserve cars.
    const cx = GAME_WIDTH / 2 + 4;
    this.freeRunText = this.add
      .text(cx, 8, '', { fontFamily: FONT, fontSize: '14px', fontStyle: 'bold', color: '#ffd23f' })
      .setOrigin(0.5, 0);
    this.freeRunTrack = this.add.rectangle(cx - 50, 28, 100, 5, 0x1b2430).setOrigin(0);
    this.freeRunBar = this.add.rectangle(cx - 50, 28, 100, 5, 0xffd23f).setOrigin(0);
    for (let i = 0; i < RULES.maxLives; i++) {
      this.lifeIcons.push(
        this.add
          .image(cx + (i - (RULES.maxLives - 1) / 2) * 15, 22, 'player-car')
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
    t.add(this.add.rectangle(0, 0, 330, height, 0x05070b, 0.85).setOrigin(0.5, 0).setStrokeStyle(2, 0x3fe0ff, 0.8));
    t.add(
      this.add
        .text(0, 14, d.title, { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: '#3fff8a', stroke: '#000000', strokeThickness: 4 })
        .setOrigin(0.5, 0),
    );
    d.lines.forEach(([label, value], i) => {
      const row = this.add
        .text(0, 60 + i * rowH, `${label.padEnd(18)}${('+' + value.toLocaleString('en-US')).padStart(8)}`, {
          fontFamily: FONT,
          fontSize: '15px',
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
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#ffd23f',
      })
      .setOrigin(0.5, 0)
      .setAlpha(0);
    t.add(total);
    this.tweens.add({ targets: total, alpha: 1, delay: 300 + d.lines.length * 280 + 150, duration: 200 });
    t.setVisible(true).setAlpha(1);
    this.tweens.add({ targets: t, alpha: 0, delay: 3800, duration: 400, onComplete: () => t.setVisible(false) });
  }

  private onHud(d: HudData): void {
    this.stageText.setText(`STAGE ${d.stage}`);
    this.stageBar.width = (GAME_WIDTH - 76 - 30) * Math.min(1, d.stageProgress);
    this.scoreText.setText(`SCORE ${Math.floor(d.score).toString().padStart(6, '0')}`);
    // Display speed: map px/s to a plausible MPH figure (top speed 200).
    const mph = Math.round(d.speed * MPH_PER_SPEED);
    this.speedText.setText(`${mph.toString().padStart(3, '0')} MPH`);
    this.speedBar.width = 120 * (d.speed / PLAYER.maxSpeed);
    this.speedBar.fillColor = d.speed > PLAYER.maxSpeed * 0.85 ? 0xff5a3c : 0x3fe0ff;
    const parts: string[] = [];
    if (d.takedowns > 0) parts.push(`TAKEDOWNS ${d.takedowns}`);
    if (d.crashes > 0) parts.push(`CRASHES ${d.crashes}`);
    this.crashText.setText(parts.join('   '));

    const free = d.freeRun > 0;
    const lastCar = !free && d.lives === 0;
    this.freeRunText.setVisible(free || lastCar);
    this.freeRunTrack.setVisible(free);
    this.freeRunBar.setVisible(free);
    if (lastCar) {
      this.freeRunText.setText('LAST CAR').setColor('#ff5a3c').setAlpha(1);
    } else if (free) {
      this.freeRunText.setColor('#ffd23f');
      const secs = Math.ceil(d.freeRun);
      this.freeRunText.setText(`FREE RUN 0:${secs.toString().padStart(2, '0')}`);
      this.freeRunBar.width = 100 * (d.freeRun / RULES.freeRunTime);
      // Flash in the last five seconds.
      this.freeRunText.setAlpha(secs <= 5 && Math.floor(d.freeRun * 4) % 2 === 0 ? 0.35 : 1);
    }
    if (free !== this.lastFree || d.lives !== this.lastLives) {
      this.lifeIcons.forEach((icon, i) => {
        const visible = !free && i < d.lives;
        if (visible && !icon.visible && this.lastLives >= 0 && i >= this.lastLives) {
          // New car earned: pop it in.
          icon.setScale(0.9);
          this.tweens.add({ targets: icon, scale: 0.42, duration: 300, ease: 'Back.Out' });
        }
        icon.setVisible(visible);
      });
      this.lastLives = d.lives;
      this.lastFree = free;
    }

    const show = d.special !== '';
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
