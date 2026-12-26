import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';

/**
 * Loads external assets (none yet; audio/sprites arrive in later phases)
 * and shows a progress bar while doing so.
 */
export class PreloadScene extends Phaser.Scene {
  constructor() {
    super('Preload');
  }

  preload(): void {
    const barW = 260;
    const x = (GAME_WIDTH - barW) / 2;
    const y = GAME_HEIGHT / 2;
    const frame = this.add.rectangle(x - 2, y - 2, barW + 4, 14, 0x000000).setOrigin(0).setStrokeStyle(1, 0x3fe0ff);
    const bar = this.add.rectangle(x, y, 0, 10, 0x3fe0ff).setOrigin(0);
    this.load.on(Phaser.Loader.Events.PROGRESS, (p: number) => (bar.width = barW * p));
    this.load.once(Phaser.Loader.Events.COMPLETE, () => {
      frame.destroy();
      bar.destroy();
    });

    // Future: this.load.audio(...), this.load.atlas(...)
  }

  create(): void {
    this.scene.start('Title');
  }
}
