import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH, PLAYER } from '../config';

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

  constructor() {
    super('Hud');
  }

  create(): void {
    this.add.rectangle(0, 0, GAME_WIDTH, 44, 0x05070b, 0.7).setOrigin(0);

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
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off('hud', this.onHud, this);
      this.game.events.off('hud-message', this.onMessage, this);
    });
  }

  private onMessage(text: string, color: string = COLORS.ui): void {
    this.tweens.killTweensOf(this.message);
    this.message.setText(text).setColor(color).setAlpha(1).setScale(1.2);
    this.tweens.add({ targets: this.message, scale: 1, duration: 180, ease: 'Back.Out' });
    this.tweens.add({ targets: this.message, alpha: 0, delay: 1600, duration: 500 });
  }

  private onHud(d: HudData): void {
    this.scoreText.setText(`SCORE ${Math.floor(d.score).toString().padStart(6, '0')}`);
    // Display speed: map px/s to a plausible MPH figure (top speed 200).
    const mph = Math.round((d.speed / PLAYER.maxSpeed) * 200);
    this.speedText.setText(`${mph.toString().padStart(3, '0')} MPH`);
    this.speedBar.width = 120 * (d.speed / PLAYER.maxSpeed);
    this.speedBar.fillColor = d.speed > PLAYER.maxSpeed * 0.85 ? 0xff5a3c : 0x3fe0ff;
    const parts: string[] = [];
    if (d.takedowns > 0) parts.push(`TAKEDOWNS ${d.takedowns}`);
    if (d.crashes > 0) parts.push(`CRASHES ${d.crashes}`);
    this.crashText.setText(parts.join('   '));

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
