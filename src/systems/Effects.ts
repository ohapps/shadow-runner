import Phaser from 'phaser';
import { DEPTH } from '../config';
import { audio } from '../audio/Audio';
import { settings } from './Settings';

/** Small helpers for one-shot visual effects. */
export class Effects {
  private scene: Phaser.Scene;
  private fire: Phaser.GameObjects.Particles.ParticleEmitter;
  private smoke: Phaser.GameObjects.Particles.ParticleEmitter;
  private debris: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparks: Phaser.GameObjects.Particles.ParticleEmitter;
  private screen: Phaser.GameObjects.Particles.ParticleEmitter;
  private trail: Phaser.GameObjects.Particles.ParticleEmitter;
  private water: Phaser.GameObjects.Particles.ParticleEmitter;
  private wakes: Phaser.GameObjects.Particles.ParticleEmitter;
  private puffs: Phaser.GameObjects.Particles.ParticleEmitter;
  private popups: Array<{ text: Phaser.GameObjects.Text; life: number }> = [];
  private scorches: Phaser.GameObjects.Image[] = [];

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
    this.sparks = scene.add
      .particles(0, 0, 'pixel', {
        lifespan: { min: 120, max: 260 },
        speed: { min: 60, max: 200 },
        scale: { start: 0.8, end: 0 },
        tint: [0xfff2a8, 0xffffff, 0x3fe0ff],
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(DEPTH.fx);
    // Smoke-screen clouds: big, slow and long-lived.
    this.screen = scene.add
      .particles(0, 0, 'spark', {
        lifespan: { min: 2200, max: 3000 },
        speed: { min: 8, max: 40 },
        scale: { start: 2.2, end: 4.4 },
        alpha: { start: 0.7, end: 0 },
        tint: [0xb9c0c9, 0xd7dde4, 0x9aa1ab],
        emitting: false,
      })
      .setDepth(DEPTH.fx - 4);
    this.trail = scene.add
      .particles(0, 0, 'spark', {
        lifespan: { min: 250, max: 420 },
        speed: { min: 5, max: 25 },
        scale: { start: 0.6, end: 1.2 },
        alpha: { start: 0.5, end: 0 },
        tint: [0xd7dde4, 0xffb13b],
        emitting: false,
      })
      .setDepth(DEPTH.fx - 1);
    this.water = scene.add
      .particles(0, 0, 'spark', {
        lifespan: { min: 300, max: 650 },
        speed: { min: 60, max: 200 },
        scale: { start: 0.9, end: 0.2 },
        alpha: { start: 0.9, end: 0 },
        tint: [0xffffff, 0xcfe8ff, 0x7fb6e0],
        emitting: false,
      })
      .setDepth(DEPTH.fx);
    // Boat wakes sit on the water, under the boats.
    this.wakes = scene.add
      .particles(0, 0, 'spark', {
        lifespan: { min: 500, max: 900 },
        speed: { min: 4, max: 18 },
        scale: { start: 0.5, end: 1.4 },
        alpha: { start: 0.45, end: 0 },
        tint: [0xffffff, 0xcfe8ff],
        emitting: false,
      })
      .setDepth(DEPTH.ground + 3);
    this.puffs = scene.add
      .particles(0, 0, 'spark', {
        lifespan: { min: 250, max: 450 },
        speed: { min: 10, max: 40 },
        scale: { start: 0.35, end: 0.9 },
        alpha: { start: 0.35, end: 0 },
        emitting: false,
      })
      .setDepth(DEPTH.cars - 2);
  }

  /** Exhaust / kicked-up dust behind a fast car, tinted for the terrain. */
  puff(x: number, y: number, tint: number): void {
    this.puffs.setParticleTint(tint);
    this.puffs.explode(1, x, y);
  }

  /** Spray when something hits the water (car becomes a boat, or a mine). */
  splash(x: number, y: number, size = 1): void {
    this.water.explode(Math.round(18 * size), x, y);
    audio.sfx('splash', x, size);
  }

  /** Foam left behind a moving boat. */
  wake(x: number, y: number): void {
    this.wakes.explode(1, x, y);
  }

  /** Bullet impact sparks. */
  ricochet(x: number, y: number): void {
    this.sparks.explode(5, x, y);
    audio.sfx('hit', x);
  }

  /** Muzzle flash at the gun barrels. */
  muzzle(x: number, y: number): void {
    this.sparks.explode(2, x, y);
    audio.sfx('gun', x);
  }

  smokeScreen(x: number, y: number): void {
    this.screen.explode(3, x, y);
  }

  missileTrail(x: number, y: number): void {
    this.trail.explode(1, x, y);
  }

  explosion(x: number, y: number, size = 1): void {
    this.fire.explode(Math.round(28 * size), x, y);
    this.smoke.explode(Math.round(16 * size), x, y);
    this.debris.explode(Math.round(18 * size), x, y);
    this.shake(260 * size, 0.012 * size);
    audio.sfx(size >= 1 ? 'bigExplosion' : 'explosion', x, size);
    // A brief warm flash for big blasts.
    if (size >= 1 && settings.shake) this.scene.cameras.main.flash(90, 255, 190, 120, false);
  }

  /** Camera shake, unless the player turned it off. */
  shake(duration: number, intensity: number): void {
    if (settings.shake) this.scene.cameras.main.shake(duration, intensity);
  }

  /** Floating score text that drifts up and fades. */
  popup(x: number, y: number, text: string, color: string): void {
    const t = this.scene.add
      .text(Phaser.Math.Clamp(x, 50, this.scene.scale.width - 50), y, text, {
        fontFamily: '"Courier New", monospace',
        fontSize: '15px',
        fontStyle: 'bold',
        color,
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.fx + 5);
    this.popups.push({ text: t, life: 1.3 });
  }

  /** Burn mark left on the road by a bomb. */
  scorch(x: number, y: number): void {
    const s = this.scene.add.image(x, y, 'spark').setTint(0x000000).setAlpha(0.55).setScale(3.2, 2.4).setDepth(1.5);
    this.scorches.push(s);
  }

  /**
   * Scroll world-anchored effects down by `dy` (the world moved) and age
   * popups by `dt` seconds.
   */
  scroll(dy: number, dt = 0): void {
    for (const em of [this.fire, this.smoke, this.debris, this.sparks, this.screen, this.trail, this.water, this.wakes, this.puffs]) {
      em.forEachAlive((p) => {
        p.y += dy;
      }, this);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.life -= dt;
      p.text.y += dy - 40 * dt;
      p.text.setAlpha(Math.min(1, p.life / 0.4));
      if (p.life <= 0) {
        p.text.destroy();
        this.popups.splice(i, 1);
      }
    }
    for (let i = this.scorches.length - 1; i >= 0; i--) {
      const s = this.scorches[i];
      s.y += dy;
      if (s.y > this.scene.scale.height + 40) {
        s.destroy();
        this.scorches.splice(i, 1);
      }
    }
  }
}
