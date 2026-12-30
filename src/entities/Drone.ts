import Phaser from 'phaser';
import { DEPTH, GAME_WIDTH } from '../config';

export interface DroneContext {
  dt: number;
  playerX: number;
  playerActive: boolean;
  difficulty: number;
  /** Drop a bomb from screen point (x, y). */
  dropBomb: (fromX: number, fromY: number) => void;
}

/**
 * "Hornet" bomber drone. Flies in screen space (it's airborne, so it doesn't
 * scroll with the road), shadows the player from ahead and drops bombs
 * aimed at where the player will be. Can't be rammed; Phase 4's
 * anti-air missiles will be the counter.
 */
export class Drone {
  readonly sprite: Phaser.GameObjects.Image;
  readonly shadow: Phaser.GameObjects.Image;
  alive = true;
  /** Anti-air missile hits to bring it down. */
  hp = 1;
  readonly score = 1500;
  readonly label = 'HORNET';

  x: number;
  y = -40;
  private state: 'enter' | 'hover' | 'leave' = 'enter';
  private t = 0;
  private dropTimer = 1.4;
  private bombsLeft: number;
  private vx = 0;

  constructor(scene: Phaser.Scene, x: number, difficulty: number) {
    this.x = x;
    this.bombsLeft = Math.round(4 + difficulty * 4);
    this.shadow = scene.add.image(x, 0, 'drone-shadow').setDepth(DEPTH.cars - 2);
    this.sprite = scene.add.image(x, this.y, 'enemy-drone').setDepth(DEPTH.fx - 2);
  }

  get leaving(): boolean {
    return this.state === 'leave';
  }

  leave(): void {
    this.state = 'leave';
  }

  /** Returns false once it has flown off screen and should be removed. */
  update(ctx: DroneContext): boolean {
    const { dt } = ctx;
    this.t += dt;

    switch (this.state) {
      case 'enter':
        this.y += 160 * dt;
        if (this.y >= 150) this.state = 'hover';
        break;
      case 'hover': {
        // Bob gently; track the player's x with some lag.
        this.y = 150 + Math.sin(this.t * 1.7) * 14;
        if (!ctx.playerActive) {
          this.leave();
          break;
        }
        this.dropTimer -= dt;
        if (this.dropTimer <= 0 && this.bombsLeft > 0) {
          ctx.dropBomb(this.x, this.y);
          this.bombsLeft--;
          this.dropTimer = Math.max(0.6, Phaser.Math.Linear(2.1, 1.3, ctx.difficulty));
        }
        if (this.bombsLeft <= 0 && this.dropTimer <= 0.6) this.leave();
        break;
      }
      case 'leave':
        this.y -= 200 * dt;
        break;
    }

    const targetX = this.state === 'leave' ? this.x : ctx.playerX + Math.sin(this.t * 0.9) * 40;
    const desired = Phaser.Math.Clamp((targetX - this.x) * 2.2, -170, 170);
    this.vx += Phaser.Math.Clamp(desired - this.vx, -400 * dt, 400 * dt);
    this.x = Phaser.Math.Clamp(this.x + this.vx * dt, 24, GAME_WIDTH - 24);

    this.sprite.setPosition(this.x, this.y);
    this.sprite.rotation = (this.vx / 170) * 0.25;
    // Shadow falls down-right on the ground (the drone is high up).
    this.shadow.setPosition(this.x + 12, this.y + 40);

    return !(this.state === 'leave' && this.y < -60);
  }

  destroy(): void {
    this.alive = false;
    this.sprite.destroy();
    this.shadow.destroy();
  }
}
