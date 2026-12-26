import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { InputManager } from '../input/InputManager';

const FONT = '"Courier New", monospace';

/** Placeholder game-over screen; lives and game-over logic arrive in Phase 5. */
export class GameOverScene extends Phaser.Scene {
  private inputs!: InputManager;
  private readyAt = 0;

  constructor() {
    super('GameOver');
  }

  create(data: { score?: number }): void {
    this.inputs = new InputManager(this);
    this.readyAt = this.time.now + 600; // avoid instantly skipping from a held button

    this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 60, 'MISSION FAILED', {
        fontFamily: FONT,
        fontSize: '40px',
        fontStyle: 'bold',
        color: '#ff5a3c',
      })
      .setOrigin(0.5);
    this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2, `SCORE ${Math.floor(data.score ?? 0)}`, {
        fontFamily: FONT,
        fontSize: '22px',
        color: COLORS.ui,
      })
      .setOrigin(0.5);
    this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 70, '', { fontFamily: FONT, fontSize: '16px', color: COLORS.uiDim })
      .setOrigin(0.5)
      .setName('prompt');
  }

  update(): void {
    const s = this.inputs.update();
    (this.children.getByName('prompt') as Phaser.GameObjects.Text).setText(
      `PRESS ${this.inputs.label('confirm')} TO CONTINUE`,
    );
    if (this.time.now > this.readyAt && s.confirmPressed) this.scene.start('Title');
  }
}
