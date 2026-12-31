import Phaser from 'phaser';
import { audio } from '../audio/Audio';
import { DEPTH, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { Road } from '../road/Road';
import type { Vehicle } from '../entities/Vehicle';

interface Bullet {
  x: number;
  w: number;
  speed: number;
  /** Sideways drift (screen px/s), for spread shots. */
  vx: number;
  owner: Vehicle | null;
  sprite: Phaser.GameObjects.Image;
}

interface Bomb {
  /** Ground target in world space. */
  x: number;
  w: number;
  fromX: number;
  fromY: number;
  t: number;
  ring: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Image;
}

export const BOMB_FALL_TIME = 1.1;
export const BOMB_RADIUS = 36;
const BULLET_R = 4;

/** Reported to Traffic so it can resolve hits against the player and vehicles. */
export interface ProjectileHooks {
  /** Bullet at (x, w) — return true if it hit something and should vanish. */
  bulletAt: (x: number, w: number, r: number, owner: Vehicle | null) => boolean;
  /** Bomb landed at (x, w). */
  bombAt: (x: number, w: number, r: number) => void;
}

/** Enemy bullets (world space) and drone bombs (fall onto a world-space target). */
export class Projectiles {
  private scene: Phaser.Scene;
  private bullets: Bullet[] = [];
  private bombs: Bomb[] = [];
  private bulletPool: Phaser.GameObjects.Image[] = [];
  /** A hook may call clear() mid-update; defer it until the loops finish. */
  private updating = false;
  private clearRequested = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  fireBullet(x: number, w: number, speed: number, owner: Vehicle | null, vx = 0, quiet = false): void {
    const sprite = (this.bulletPool.pop() ?? this.scene.add.image(0, 0, 'enemy-bullet').setDepth(DEPTH.fx - 3)).setVisible(true);
    this.bullets.push({ x, w, speed, vx, owner, sprite });
    if (!quiet) audio.sfx('enemyShot', x);
  }

  /** Drop a bomb from screen (fromX, fromY) onto ground point (x, w). */
  dropBomb(fromX: number, fromY: number, x: number, w: number): void {
    const ring = this.scene.add.image(x, 0, 'bomb-target').setDepth(DEPTH.ground + 2).setScale(0.3).setAlpha(0.9);
    const sprite = this.scene.add.image(fromX, fromY, 'bomb').setDepth(DEPTH.fx - 2);
    this.bombs.push({ x, w, fromX, fromY, t: 0, ring, sprite });
    audio.sfx('bombDrop', fromX);
  }

  update(dt: number, distance: number, now: number, hooks: ProjectileHooks): void {
    this.updating = true;
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      // A hit earlier this frame took the player down: stop resolving shots.
      if (this.clearRequested) break;
      const b = this.bullets[i];
      b.w += b.speed * dt;
      b.x += b.vx * dt;
      const y = Road.screenAt(b.w, distance);
      b.sprite.setPosition(b.x, y);
      if (y > GAME_HEIGHT + 20 || y < -40 || b.x < -10 || b.x > GAME_WIDTH + 10 || hooks.bulletAt(b.x, b.w, BULLET_R, b.owner)) {
        this.releaseBullet(i);
      }
    }

    for (let i = this.bombs.length - 1; i >= 0; i--) {
      if (this.clearRequested) break;
      const b = this.bombs[i];
      b.t += dt;
      const k = Math.min(1, b.t / BOMB_FALL_TIME);
      const gy = Road.screenAt(b.w, distance);
      // Ring tightens and pulses as the bomb comes down.
      const pulse = 0.85 + 0.15 * Math.sin(now * 0.025);
      b.ring.setPosition(b.x, gy).setScale((1.25 - 0.25 * k) * (BOMB_RADIUS / 30) * pulse);
      b.ring.setAlpha(0.5 + 0.5 * k);
      // The bomb arcs from the drone to the target and shrinks as it falls.
      const e = k * k;
      b.sprite.setPosition(Phaser.Math.Linear(b.fromX, b.x, k), Phaser.Math.Linear(b.fromY, gy, e));
      b.sprite.setScale(1.3 - 0.5 * k);
      if (k >= 1) {
        hooks.bombAt(b.x, b.w, BOMB_RADIUS);
        b.ring.destroy();
        b.sprite.destroy();
        this.bombs.splice(i, 1);
      }
    }
    this.updating = false;
    if (this.clearRequested) this.clear();
  }

  clear(): void {
    if (this.updating) {
      this.clearRequested = true;
      return;
    }
    this.clearRequested = false;
    for (let i = this.bullets.length - 1; i >= 0; i--) this.releaseBullet(i);
    for (const b of this.bombs) {
      b.ring.destroy();
      b.sprite.destroy();
    }
    this.bombs = [];
  }

  /** Screen positions of glowing things (bullets, bomb target rings) for night lighting. */
  forEachLight(cb: (x: number, y: number, radius: number) => void): void {
    for (const b of this.bullets) cb(b.sprite.x, b.sprite.y, 16);
    for (const b of this.bombs) cb(b.ring.x, b.ring.y, 44);
  }

  get bulletCount(): number {
    return this.bullets.length;
  }

  get bombCount(): number {
    return this.bombs.length;
  }

  private releaseBullet(i: number): void {
    const b = this.bullets[i];
    b.sprite.setVisible(false);
    this.bulletPool.push(b.sprite);
    this.bullets.splice(i, 1);
  }
}
