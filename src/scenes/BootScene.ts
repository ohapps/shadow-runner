import Phaser from 'phaser';
import { generateTextures } from '../art/textures';

/** First scene: builds generated textures, then hands off to Preload. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    generateTextures(this);
    this.scene.start('Preload');
  }
}
