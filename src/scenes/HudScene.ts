import Phaser from 'phaser';
import { COLORS, GAME_WIDTH, PLAYER } from '../config';

const FONT = '"Courier New", monospace';

export interface HudData {
  score: number;
  speed: number;
  crashes: number;
  takedowns: number;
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
      .text(GAME_WIDTH - 12, 8, '000 KM/H', { fontFamily: FONT, fontSize: '16px', color: COLORS.uiAccent })
      .setOrigin(1, 0);
    this.add.rectangle(GAME_WIDTH - 132, 30, 120, 6, 0x1b2430).setOrigin(0);
    this.speedBar = this.add.rectangle(GAME_WIDTH - 132, 30, 0, 6, 0x3fe0ff).setOrigin(0);

    this.game.events.on('hud', this.onHud, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off('hud', this.onHud, this));
  }

  private onHud(d: HudData): void {
    this.scoreText.setText(`SCORE ${Math.floor(d.score).toString().padStart(6, '0')}`);
    // Display speed: map px/s to a plausible km/h figure.
    const kmh = Math.round((d.speed / PLAYER.maxSpeed) * 320);
    this.speedText.setText(`${kmh.toString().padStart(3, '0')} KM/H`);
    this.speedBar.width = 120 * (d.speed / PLAYER.maxSpeed);
    this.speedBar.fillColor = d.speed > PLAYER.maxSpeed * 0.85 ? 0xff5a3c : 0x3fe0ff;
    const parts: string[] = [];
    if (d.takedowns > 0) parts.push(`TAKEDOWNS ${d.takedowns}`);
    if (d.crashes > 0) parts.push(`CRASHES ${d.crashes}`);
    this.crashText.setText(parts.join('   '));
  }
}
