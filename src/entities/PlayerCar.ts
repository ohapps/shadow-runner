import Phaser from 'phaser';
import { DEPTH, GAME_WIDTH, PLAYER, PLAYER_ANCHOR_Y } from '../config';
import type { InputState } from '../input/InputManager';

export type PlayerStatus = 'driving' | 'crashed' | 'respawning';

/**
 * The player's interceptor. Owns speed (which drives world scroll) and
 * lateral movement. The car sits near PLAYER_ANCHOR_Y and drifts up when
 * accelerating / down when braking for a sense of momentum.
 */
export class PlayerCar {
  readonly sprite: Phaser.GameObjects.Image;
  speed: number = PLAYER.cruiseSpeed;
  status: PlayerStatus = 'driving';

  private vx = 0;
  private yOffset = 0;
  private invulnUntil = 0;
  private scene: Phaser.Scene;

  /** Half-width used for road edge checks (slightly forgiving). */
  readonly halfWidth = 11;

  constructor(scene: Phaser.Scene, x: number) {
    this.scene = scene;
    this.sprite = scene.add.image(x, PLAYER_ANCHOR_Y, 'player-car').setDepth(DEPTH.player);
  }

  get x(): number {
    return this.sprite.x;
  }

  get y(): number {
    return this.sprite.y;
  }

  get invulnerable(): boolean {
    return this.scene.time.now < this.invulnUntil || this.status !== 'driving';
  }

  update(input: InputState, dt: number): void {
    if (this.status !== 'driving') return;

    // ---- longitudinal ----
    if (input.throttle > 0) {
      this.speed += PLAYER.accel * input.throttle * dt;
    }
    if (input.brake > 0) {
      this.speed -= PLAYER.brake * input.brake * dt;
    }
    if (input.throttle === 0 && input.brake === 0) {
      // Coast toward cruise speed from either side.
      const diff = PLAYER.cruiseSpeed - this.speed;
      const step = PLAYER.drag * dt;
      this.speed += Phaser.Math.Clamp(diff, -step, step);
    }
    this.speed = Phaser.Math.Clamp(this.speed, PLAYER.minSpeed, PLAYER.maxSpeed);

    // ---- lateral ----
    // Steering is a bit weaker at very low speed so the car can't strafe while stopped.
    const steerAuthority = Phaser.Math.Clamp(0.35 + this.speed / PLAYER.cruiseSpeed, 0.35, 1);
    const targetVx = input.steer * PLAYER.lateralSpeed * steerAuthority;
    const rate = input.steer !== 0 ? PLAYER.lateralAccel : PLAYER.lateralFriction;
    const dv = targetVx - this.vx;
    this.vx += Phaser.Math.Clamp(dv, -rate * dt, rate * dt);

    const s = this.sprite;
    s.x = Phaser.Math.Clamp(s.x + this.vx * dt, 14, GAME_WIDTH - 14);

    // ---- vertical drift with speed ----
    const speedT = (this.speed - PLAYER.cruiseSpeed) / (PLAYER.maxSpeed - PLAYER.cruiseSpeed);
    const targetOffset = -Phaser.Math.Clamp(speedT, -1, 1) * PLAYER.verticalTravel;
    this.yOffset = Phaser.Math.Linear(this.yOffset, targetOffset, Math.min(1, dt * 2.5));
    s.y = PLAYER_ANCHOR_Y + this.yOffset;

    // Body lean in the direction of travel.
    s.rotation = (this.vx / PLAYER.lateralSpeed) * 0.18;

    // Blink while invulnerable.
    s.setAlpha(this.scene.time.now < this.invulnUntil ? (Math.floor(this.scene.time.now / 90) % 2 ? 0.35 : 1) : 1);
  }

  crash(): void {
    if (this.status !== 'driving') return;
    this.status = 'crashed';
    this.vx = 0;
    this.sprite.setVisible(false);
  }

  /** Place the car back on the road at x, moving at cruise speed, briefly invulnerable. */
  respawn(x: number): void {
    this.status = 'driving';
    this.speed = PLAYER.cruiseSpeed * 0.8;
    this.vx = 0;
    this.yOffset = 0;
    this.sprite.setPosition(x, PLAYER_ANCHOR_Y).setRotation(0).setVisible(true).setAlpha(1);
    this.invulnUntil = this.scene.time.now + PLAYER.invulnTime;
  }

  /** Lateral velocity, exposed for debug display. */
  get lateralVelocity(): number {
    return this.vx;
  }
}
