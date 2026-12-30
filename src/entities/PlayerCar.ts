import Phaser from 'phaser';
import { DAMAGE, DEPTH, GAME_WIDTH, PLAYER, PLAYER_ANCHOR_Y } from '../config';
import type { InputState } from '../input/InputManager';
import { carTexture, type UpgradeStats } from '../systems/Upgrades';

/** How fast a collision shove bleeds off (px/s^2). */
const KNOCK_DECAY = 1500;

/** 'loading': riding inside the supply truck (positioned by SupplyStop). */
export type PlayerStatus = 'driving' | 'crashed' | 'respawning' | 'loading';

/**
 * The player's interceptor. Owns speed (which drives world scroll) and
 * lateral movement. The car sits near PLAYER_ANCHOR_Y and drifts up when
 * accelerating / down when braking for a sense of momentum.
 */
export class PlayerCar {
  readonly sprite: Phaser.GameObjects.Image;
  speed: number = PLAYER.cruiseSpeed;
  status: PlayerStatus = 'driving';
  /** Tyre (or hull) grip set each frame from the terrain: 1 normal, lower slides. */
  grip = 1;
  /** Currently a boat (on river water). */
  boat = false;
  /** Armor left; the car is lost at 0. */
  armor: number = DAMAGE.maxArmor;
  maxArmor: number = DAMAGE.maxArmor;
  /** Upgradable handling (see Upgrades.upgradeStats). */
  maxSpeed: number = PLAYER.maxSpeed;
  mass = 1.4;
  ramDamageMul = 1;
  private accelMul = 1;
  private steerMul = 1;
  private skidMul = 1;
  private gripRestore = 0;
  private carKey = 'player-car';

  private vx = 0;
  /** Sideways shove from collisions; decays independently of steering. */
  private knockVx = 0;
  private yOffset = 0;
  private invulnUntil = 0;
  private skidUntil = 0;
  /** Collision hits are ignored until this time. */
  private hitUntil = 0;
  private flashUntil = 0;
  private skidDir = 0;
  private skidSpin = 0;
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
      this.speed += PLAYER.accel * this.accelMul * input.throttle * dt;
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
    this.speed = Phaser.Math.Clamp(this.speed, PLAYER.minSpeed, this.maxSpeed);

    // ---- lateral ----
    // Steering is a bit weaker at very low speed so the car can't strafe while stopped.
    const steerAuthority = Phaser.Math.Clamp(0.35 + this.speed / PLAYER.cruiseSpeed, 0.35, 1);
    const skidding = this.skidding;
    // While skidding on oil, steering barely responds and the car slides sideways.
    const steer = skidding ? input.steer * 0.25 + this.skidDir * 0.6 : input.steer;
    const targetVx = steer * PLAYER.lateralSpeed * this.steerMul * steerAuthority;
    // Low grip (ice, water) makes the car slower to respond and slow to stop sliding.
    // Pursuit tires give back part of the lost grip.
    const g = this.grip + (1 - this.grip) * this.gripRestore;
    const rate = skidding
      ? PLAYER.lateralAccel * 0.5
      : input.steer !== 0
        ? PLAYER.lateralAccel * (0.45 + 0.55 * g)
        : PLAYER.lateralFriction * g * g;
    const dv = targetVx - this.vx;
    this.vx += Phaser.Math.Clamp(dv, -rate * dt, rate * dt);

    const s = this.sprite;
    s.x = Phaser.Math.Clamp(s.x + (this.vx + this.knockVx) * dt, 14, GAME_WIDTH - 14);
    const kd = KNOCK_DECAY * dt;
    this.knockVx = Math.abs(this.knockVx) <= kd ? 0 : this.knockVx - Math.sign(this.knockVx) * kd;

    // ---- vertical drift with speed ----
    const speedT = (this.speed - PLAYER.cruiseSpeed) / (this.maxSpeed - PLAYER.cruiseSpeed);
    const targetOffset = -Phaser.Math.Clamp(speedT, -1, 1) * PLAYER.verticalTravel;
    this.yOffset = Phaser.Math.Linear(this.yOffset, targetOffset, Math.min(1, dt * 2.5));
    s.y = PLAYER_ANCHOR_Y + this.yOffset;

    // Body lean in the direction of travel, plus a full spin while skidding.
    if (skidding) {
      // Exactly one full turn over the skid so it ends facing forward.
      this.skidSpin += ((dt * Math.PI * 2) / ((PLAYER.skidTime * this.skidMul) / 1000)) * this.skidDir;
    } else {
      this.skidSpin = 0;
    }
    s.rotation = ((this.vx + this.knockVx * 0.5) / PLAYER.lateralSpeed) * 0.18 + this.skidSpin;

    // Blink while invulnerable; flash red when hit.
    const now = this.scene.time.now;
    s.setAlpha(now < this.invulnUntil ? (Math.floor(now / 90) % 2 ? 0.35 : 1) : 1);
    if (now < this.flashUntil) s.setTint(0xff5040);
    else s.clearTint();
  }

  /** Switch between car and boat form. Returns true if it changed. */
  setBoat(on: boolean): boolean {
    if (on === this.boat) return false;
    this.boat = on;
    this.sprite.setTexture(on ? 'player-boat' : this.carKey);
    return true;
  }

  get skidding(): boolean {
    return this.scene.time.now < this.skidUntil;
  }

  /** Hit an oil slick: lose grip and spin for a moment. */
  skid(): void {
    if (this.status !== 'driving' || this.skidding) return;
    this.skidUntil = this.scene.time.now + PLAYER.skidTime * this.skidMul;
    this.skidDir = Math.random() < 0.5 ? -1 : 1;
    this.speed *= 0.85;
  }

  /** Collision shove: sideways velocity kick plus an optional speed change. */
  knock(vx: number, speedDelta = 0): void {
    if (this.status !== 'driving') return;
    this.knockVx = Phaser.Math.Clamp(this.knockVx + vx, -520, 520);
    this.speed = Phaser.Math.Clamp(this.speed + speedDelta, PLAYER.minSpeed, this.maxSpeed);
  }

  /** Apply upgrade stats and the matching car model. Raising max armor adds the difference. */
  applyUpgrades(stats: UpgradeStats, mark: number): void {
    const gained = stats.maxArmor - this.maxArmor;
    this.maxArmor = stats.maxArmor;
    if (gained > 0) this.armor += gained;
    this.armor = Math.min(this.armor, this.maxArmor);
    this.maxSpeed = PLAYER.maxSpeed * stats.speedMul;
    this.accelMul = stats.accelMul;
    this.steerMul = stats.steerMul;
    this.skidMul = stats.skidMul;
    this.gripRestore = stats.gripRestore;
    this.mass = 1.4 * stats.massMul;
    this.ramDamageMul = stats.ramDamageMul;
    this.carKey = carTexture(mark);
    if (!this.boat) this.sprite.setTexture(this.carKey);
  }

  /** Can a hit land right now? Collision hits also respect the cooldown. */
  canBeHit(collision: boolean): boolean {
    if (this.invulnerable) return false;
    return !collision || this.scene.time.now >= this.hitUntil;
  }

  /** Take armor damage. Returns true if the car is destroyed. */
  damage(amount: number, collision: boolean): boolean {
    const now = this.scene.time.now;
    this.armor = Math.max(0, this.armor - amount);
    if (collision) this.hitUntil = now + DAMAGE.hitCooldown;
    this.flashUntil = now + 140;
    return this.armor <= 0;
  }

  repair(amount: number): void {
    this.armor = Math.min(this.maxArmor, this.armor + amount);
  }

  get armorFraction(): number {
    return this.armor / this.maxArmor;
  }

  /** Bounce off a wall: snap back to `x`, kicked away from it, losing some speed. */
  bounce(x: number, kick: number, speedFactor: number): void {
    if (this.status !== 'driving') return;
    this.sprite.x = x;
    this.vx = 0;
    this.knockVx = kick;
    this.speed = Math.max(PLAYER.minSpeed, this.speed * speedFactor);
  }

  crash(): void {
    if (this.status !== 'driving') return;
    this.status = 'crashed';
    this.vx = 0;
    this.knockVx = 0;
    this.sprite.setVisible(false);
  }

  /** Place the car back on the road at x, moving at cruise speed, briefly invulnerable. */
  respawn(x: number): void {
    this.status = 'driving';
    this.speed = PLAYER.cruiseSpeed * 0.8;
    this.vx = 0;
    this.knockVx = 0;
    this.yOffset = 0;
    this.skidUntil = 0;
    this.skidSpin = 0;
    this.sprite.setPosition(x, PLAYER_ANCHOR_Y).setRotation(0).setVisible(true).setAlpha(1).clearTint();
    this.setBoat(false);
    this.armor = this.maxArmor;
    this.hitUntil = 0;
    this.flashUntil = 0;
    this.invulnUntil = this.scene.time.now + PLAYER.invulnTime;
  }

  /** Drive into the supply truck: controls off, SupplyStop moves the sprite. */
  beginLoading(): void {
    if (this.status !== 'driving') return;
    this.status = 'loading';
    this.vx = 0;
    this.knockVx = 0;
    this.skidUntil = 0;
    this.skidSpin = 0;
    this.sprite.setRotation(0).setAlpha(1);
  }

  /** Hand control back after leaving the supply truck, briefly invulnerable. */
  release(x: number, y: number, speed: number, invulnMs: number): void {
    this.status = 'driving';
    this.speed = speed;
    this.vx = 0;
    this.knockVx = 0;
    this.yOffset = y - PLAYER_ANCHOR_Y;
    this.sprite.setPosition(x, y).setRotation(0).setVisible(true).setAlpha(1).setCrop();
    this.invulnUntil = this.scene.time.now + invulnMs;
  }

  /** Lateral velocity, exposed for debug display. */
  get lateralVelocity(): number {
    return this.vx + this.knockVx;
  }
}
