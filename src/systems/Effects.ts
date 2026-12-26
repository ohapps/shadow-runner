import Phaser from 'phaser';
import { DEPTH } from '../config';

/** Small helpers for one-shot visual effects. */
export class Effects {
  private scene: Phaser.Scene;
  private fire: Phaser.GameObjects.Particles.ParticleEmitter;
  private smoke: Phaser.GameObjects.Particles.ParticleEmitter;
  private debris: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.fire = scene.add
      .particles(0, 0, 'spark', {
        lifespan: { min: 250, max: 600 },
        speed: { min: 60, max: 240 },
        scale: { start: 1.6, end: 0 },
        tint: [0xfff2a8, 0xffb13b, 0xff5a1f],
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(DEPTH.fx);
    this.smoke = scene.add
      .particles(0, 0, 'spark', {
        lifespan: { min: 600, max: 1100 },
        speed: { min: 15, max: 70 },
        scale: { start: 1.2, end: 2.6 },
        alpha: { start: 0.55, end: 0 },
        tint: [0x2a2a2a, 0x444444, 0x5a5a5a],
        emitting: false,
      })
      .setDepth(DEPTH.fx - 1);
    this.debris = scene.add
      .particles(0, 0, 'pixel', {
        lifespan: { min: 400, max: 900 },
        speed: { min: 120, max: 320 },
        rotate: { min: 0, max: 360 },
        scale: { start: 1.2, end: 0.4 },
        tint: [0x3a3f4b, 0x2a2e37, 0x3fe0ff, 0x111111],
        gravityY: 0,
        emitting: false,
      })
      .setDepth(DEPTH.fx);
  }

  explosion(x: number, y: number, size = 1): void {
    this.fire.explode(Math.round(28 * size), x, y);
    this.smoke.explode(Math.round(16 * size), x, y);
    this.debris.explode(Math.round(18 * size), x, y);
    this.scene.cameras.main.shake(260 * size, 0.012 * size);
  }

  /** Scroll all live particles down with the world so they stay put on the ground. */
  scroll(dy: number): void {
    for (const em of [this.fire, this.smoke, this.debris]) {
      em.forEachAlive((p) => {
        p.y += dy;
      }, this);
    }
  }
}
