import Phaser from 'phaser';
import { DEPTH, GAME_WIDTH } from '../config';
import { newSample, Road } from '../road/Road';
import type { RoadObjects } from '../road/RoadObjects';

export type VehicleKind = 'sedan' | 'van' | 'rammer' | 'spiker' | 'gunner' | 'truck';

export interface VehicleDef {
  texture: string;
  /** Collision half extents (x across, w along the road). */
  hw: number;
  hh: number;
  /** Relative mass for shoves. The player is 1.4. */
  mass: number;
  hostile: boolean;
  /** Points for destroying it (enemies only). */
  score: number;
  /** Max sideways speed when steering. */
  lateral: number;
  label: string;
  /** Machine-gun hits to destroy. Infinity = bullets bounce off. */
  hp: number;
}

export const VEHICLES: Record<VehicleKind, VehicleDef> = {
  sedan: { texture: 'civ-sedan', hw: 11, hh: 22, mass: 1, hostile: false, score: 0, lateral: 120, label: 'CIVILIAN', hp: 1 },
  van: { texture: 'civ-van', hw: 12, hh: 27, mass: 1.4, hostile: false, score: 0, lateral: 100, label: 'CIVILIAN', hp: 2 },
  rammer: { texture: 'enemy-rammer', hw: 13, hh: 25, mass: 1.7, hostile: true, score: 500, lateral: 260, label: 'BRUISER', hp: 4 },
  spiker: { texture: 'enemy-spiker', hw: 15, hh: 28, mass: 3.2, hostile: true, score: 1000, lateral: 200, label: 'THRESHER', hp: 14 },
  gunner: { texture: 'enemy-gunner', hw: 12, hh: 25, mass: 1.1, hostile: true, score: 750, lateral: 230, label: 'VIPER', hp: 3 },
  truck: { texture: 'supply-truck', hw: 15, hh: 42, mass: 4, hostile: false, score: 0, lateral: 90, label: 'SUPPLY', hp: Infinity },
};

/** Water form of each vehicle (same footprint as the car). */
const BOAT_TEXTURE: Record<VehicleKind, string> = {
  sedan: 'boat-civ',
  van: 'boat-civ-big',
  rammer: 'boat-rammer',
  spiker: 'boat-spiker',
  gunner: 'boat-gunner',
  truck: 'boat-barge',
};

/** Civilian paint colours (multiplied over the light body texture). */
const PAINT = [0xffffff, 0x6fa8ff, 0xe8c35a, 0x4fc2a8, 0xb9c0c9, 0xf0955a, 0x9fd36a];

/** Player collision half extents, shared with Traffic. */
export const PLAYER_HW = 12;
export const PLAYER_HH = 24;

type AiState = 'cruise' | 'approach' | 'windup' | 'attack' | 'recover' | 'leave';

/** What a vehicle can see each frame. */
export interface VehicleContext {
  dt: number;
  now: number;
  distance: number;
  road: Road;
  objects: RoadObjects;
  /** Player info; `playerActive` is false while crashed/respawning/invulnerable. */
  playerX: number;
  playerW: number;
  playerSpeed: number;
  playerActive: boolean;
  difficulty: number;
  /** Ask the projectile system for a bullet heading back down the road. */
  fireBullet: (x: number, w: number, worldSpeed: number, owner: Vehicle) => void;
}

const KNOCK_DECAY = 900;
const MAX_SPEED = 820;

/**
 * A road vehicle: civilian traffic or a ground enemy. Lives in world
 * coordinates (x across, w along the road); the sprite is positioned from
 * the camera distance every frame.
 */
export class Vehicle {
  readonly kind: VehicleKind;
  readonly def: VehicleDef;
  readonly sprite: Phaser.GameObjects.Image;
  private blades: Phaser.GameObjects.Image[] = [];

  x: number;
  w: number;
  speed: number;
  alive = true;

  /** Steering velocity and collision shove (px/s). */
  vx = 0;
  knockVx = 0;
  /** Scene time of the last contact with the player (for blame). */
  lastPlayerContact = -Infinity;
  /** Cooldown so one overlap isn't resolved as many hits. */
  contactCooldown = 0;
  /** Set by Traffic each frame: speed of a slower car directly ahead, or Infinity. */
  blockedSpeed = Infinity;
  hp: number;
  /** Supply truck: has the player docked yet, and is the ramp lowered? */
  docked = false;
  rampOpen = false;
  /** Supply stop: SupplyStop drives this truck directly while set. */
  scripted = false;
  /** Supply stop finished: the truck stays parked at the roadside, not solid. */
  parked = false;
  /** Forces the ramp up (false) or down (true); null = automatic. */
  rampOverride: boolean | null = null;
  /** On river water (drawn as a boat). `wasOnWater` lets Traffic spot the splash. */
  onWater = false;
  wasOnWater = false;

  private paint = 0xffffff;
  private flashLeft = 0;
  /** Seconds left blinded by the player's smoke screen. */
  private blindLeft = 0;
  private wobbleSeed = Math.random() * 10;

  private cruiseSpeed: number;
  private laneFrac: number;
  private laneCheck = 0;
  private dodging = false;
  private stunLeft = 0;
  private skidUntil = 0;
  private skidDir = 0;
  private spin = 0;

  // ---- enemy AI ----
  state: AiState;
  private stateTime = 0;
  private age = 0;
  private side = 1;
  private attacks = 0;
  private fireTimer = 0;
  private burstLeft = 0;
  /** Spiker blade extension 0..1. */
  bladeExt = 0;

  private sample = newSample();
  private sampleAhead = newSample();
  /** Drivable span here, narrowed by the road shape a little way ahead. */
  private span = { left: 0, right: 0 };

  constructor(scene: Phaser.Scene, kind: VehicleKind, x: number, w: number, speed: number, laneFrac: number) {
    this.kind = kind;
    this.def = VEHICLES[kind];
    this.x = x;
    this.w = w;
    this.speed = speed;
    this.cruiseSpeed = speed;
    this.laneFrac = laneFrac;
    this.hp = this.def.hp;
    this.state = this.def.hostile ? 'approach' : 'cruise';
    this.sprite = scene.add.image(x, -100, this.def.texture).setDepth(DEPTH.cars);
    if (kind === 'sedan' || kind === 'van') {
      this.paint = PAINT[Math.floor(Math.random() * PAINT.length)];
      this.sprite.setTint(this.paint);
    }
    if (kind === 'spiker') {
      for (let i = 0; i < 4; i++) {
        this.blades.push(scene.add.image(0, 0, 'spiker-blade').setDepth(DEPTH.cars - 1).setOrigin(0, 0.5).setVisible(false));
      }
    }
  }

  get hw(): number {
    return this.def.hw;
  }

  get hh(): number {
    return this.def.hh;
  }

  get hostile(): boolean {
    return this.def.hostile;
  }

  get leaving(): boolean {
    return this.state === 'leave';
  }

  /** Extra sideways reach when the spiker's blades are out. */
  get bladeReach(): number {
    return this.bladeExt > 0.6 ? 12 * this.bladeExt : 0;
  }

  /** Gunner is about to open fire (used for a muzzle-flash warning). */
  get aboutToFire(): boolean {
    return this.kind === 'gunner' && this.state === 'attack' && this.burstLeft === 0 && this.fireTimer < 0.45;
  }

  /** True while the rammer is mid-lunge (its shoves hit harder). */
  get lunging(): boolean {
    return this.kind === 'rammer' && this.state === 'attack';
  }

  knock(vx: number, stunMs = 300): void {
    this.knockVx = Phaser.Math.Clamp(this.knockVx + vx, -600, 600);
    this.stunLeft = Math.max(this.stunLeft, stunMs / 1000);
  }

  /** Machine-gun hit. Returns true if this destroyed the vehicle. */
  damage(amount: number): boolean {
    if (this.hp === Infinity) return false;
    this.hp -= amount;
    this.flashLeft = 0.07;
    return this.hp <= 0;
  }

  /** Caught in the player's smoke screen: steering wanders and it slows down. */
  blind(seconds: number): void {
    this.blindLeft = Math.max(this.blindLeft, seconds);
  }

  get blinded(): boolean {
    return this.blindLeft > 0;
  }

  skid(now: number): void {
    if (now < this.skidUntil) return;
    this.skidUntil = now + 900;
    this.skidDir = Math.random() < 0.5 ? -1 : 1;
    this.speed *= 0.8;
  }

  /** Called by Traffic when this vehicle's attack connected (or missed). */
  attackLanded(): void {
    if (this.state === 'attack') {
      this.attacks++;
      this.setState('recover');
    }
  }

  /** Give up and drive away. */
  leave(): void {
    if (this.def.hostile) this.setState('leave');
  }

  update(ctx: VehicleContext): void {
    const { dt } = ctx;
    this.age += dt;
    this.stateTime += dt;
    this.contactCooldown = Math.max(0, this.contactCooldown - dt);

    const r = ctx.road.sample(this.w, this.sample);
    this.wasOnWater = this.onWater;
    this.onWater = r.surface === 'water';
    if (this.scripted) return;
    this.computeSpan(r, ctx);
    let targetX: number;
    let targetSpeed: number;
    let lateral = this.def.lateral;

    if (!this.def.hostile) {
      targetX = this.laneX(r, ctx);
      targetSpeed = Math.min(this.cruiseSpeed, this.blockedSpeed);
      // Swerve harder when dodging a closure.
      if (this.dodging) lateral *= 1.6;
      // After the supply stop the truck stays parked where it pulled over.
      if (this.parked) {
        targetX = this.x;
        targetSpeed = 0;
      }
    } else {
      [targetX, targetSpeed, lateral] = this.think(r, ctx);
      targetX = this.avoidBarriers(this.clampToRoad(r, targetX), ctx);
    }

    // Smoke: lose the road, wander and brake.
    if (this.blindLeft > 0) {
      this.blindLeft -= dt;
      targetX = this.x + Math.sin(this.age * 5 + this.wobbleSeed) * 90;
      targetSpeed *= 0.6;
      lateral = Math.max(lateral, 160);
    }
    this.flashLeft = Math.max(0, this.flashLeft - dt);

    // Longitudinal: ease toward the target speed.
    const accel = this.def.hostile ? 520 : 160;
    const ds = targetSpeed - this.speed;
    this.speed += Phaser.Math.Clamp(ds, -accel * 1.6 * dt, accel * dt);
    this.speed = Phaser.Math.Clamp(this.speed, 0, MAX_SPEED);
    this.w += this.speed * dt;

    // Lateral: steer toward targetX unless stunned or skidding.
    const skidding = ctx.now < this.skidUntil;
    const stunned = this.stunLeft > 0;
    this.stunLeft = Math.max(0, this.stunLeft - dt);
    // Approach the target without overshooting: never move faster than we
    // could still stop in the remaining distance.
    const rate = 900;
    const d = targetX - this.x;
    const ad = Math.abs(d);
    let desired = Math.sign(d) * Math.min(lateral, Math.sqrt(2 * rate * ad) * 0.8, ad * 6);
    if (stunned) desired = 0;
    if (skidding) desired = this.skidDir * 75;
    this.vx += Phaser.Math.Clamp(desired - this.vx, -rate * dt, rate * dt);

    this.x += (this.vx + this.knockVx) * dt;
    this.x = Phaser.Math.Clamp(this.x, -40, GAME_WIDTH + 40);
    const kd = KNOCK_DECAY * dt;
    this.knockVx = Math.abs(this.knockVx) <= kd ? 0 : this.knockVx - Math.sign(this.knockVx) * kd;

    this.spin = skidding ? this.spin + dt * Math.PI * 2.2 * this.skidDir : 0;

    // Spiker blades extend while attacking.
    if (this.kind === 'spiker') {
      const want = this.state === 'attack' ? 1 : 0;
      this.bladeExt = Phaser.Math.Clamp(this.bladeExt + (want ? dt / 0.55 : -dt / 0.3), 0, 1);
    }

    // Gunner fire control.
    if (this.kind === 'gunner') this.updateGun(ctx);
  }

  /** Position sprites for the current camera distance. */
  render(distance: number, now: number): void {
    const y = Road.screenAt(this.w, distance);
    const s = this.sprite;
    s.setPosition(this.x, y);
    s.rotation = ((this.vx + this.knockVx * 0.6) / 330) * 0.2 + this.spin;
    if (this.flashLeft > 0) {
      s.setTint(0xff6a5a);
    } else if (this.kind === 'gunner') {
      const flash = (this.aboutToFire || this.burstLeft > 0) && Math.floor(now / 70) % 2 === 0;
      if (flash) s.setTint(0xffc080);
      else s.clearTint();
    } else if (this.paint !== 0xffffff) {
      s.setTint(this.paint);
    } else {
      s.clearTint();
    }
    const base = this.onWater ? BOAT_TEXTURE[this.kind] : this.def.texture;
    if (this.kind === 'truck') {
      // The open texture is taller (ramp hangs off the back); keep the body still.
      const open = this.rampOverride ?? (this.rampOpen && !this.docked);
      s.setTexture(open ? `${base}-open` : base);
      s.setOrigin(0.5, open ? 42 / 98 : 0.5);
    } else if (s.texture.key !== base) {
      s.setTexture(base);
    }

    if (this.blades.length) {
      const show = this.bladeExt > 0.02;
      const flick = 0.55 + 0.45 * Math.abs(Math.sin(now * 0.04));
      const offsets = [-15, 17];
      this.blades.forEach((b, i) => {
        b.setVisible(show);
        if (!show) return;
        const right = i % 2 === 0;
        const dy = offsets[i >> 1];
        b.setPosition(this.x + (right ? this.hw + 1 : -this.hw - 1), y + dy);
        b.setScale((right ? 1 : -1) * this.bladeExt, flick);
      });
    }
  }

  destroy(): void {
    this.alive = false;
    this.sprite.destroy();
    this.blades.forEach((b) => b.destroy());
  }

  // ------------------------------------------------------------------
  // Civilian lane keeping

  private spanFor(r: ReturnType<Road['sample']>, x: number): { left: number; right: number } {
    // Traffic never takes the garage pit lane.
    if (r.count === 1 || r.pit) return r.spans[0];
    const a = r.spans[0];
    const b = r.spans[1];
    const ca = (a.left + a.right) / 2;
    const cb = (b.left + b.right) / 2;
    return Math.abs(x - ca) <= Math.abs(x - cb) ? a : b;
  }

  /**
   * Intersect the span we're in with the matching span a short distance
   * ahead, so vehicles start moving over before a narrows or curve.
   */
  private computeSpan(r: ReturnType<Road['sample']>, ctx: VehicleContext): void {
    const here = this.spanFor(r, this.x);
    const ra = ctx.road.sample(this.w + 50 + this.speed * 0.5, this.sampleAhead);
    const ahead = this.spanFor(ra, this.x);
    let left = Math.max(here.left, ahead.left);
    let right = Math.min(here.right, ahead.right);
    if (right - left < this.hw * 2 + 4) {
      // Ahead and here barely overlap (sharp bend): aim for the road ahead.
      left = ahead.left;
      right = ahead.right;
    }
    this.span.left = left;
    this.span.right = right;
  }

  private laneX(_r: ReturnType<Road['sample']>, ctx: VehicleContext): number {
    const span = this.span;
    const pad = this.hw + 6;
    const lx = (f: number) => span.left + pad + Math.max(0, span.right - span.left - pad * 2) * f;

    // Every so often, look ahead for barriers and switch lanes if needed.
    this.laneCheck -= ctx.dt;
    if (this.laneCheck <= 0) {
      this.laneCheck = 0.1;
      const look = 340;
      this.dodging = ctx.objects.barrierAhead(this.x, this.w, look, this.hw);
      if (ctx.objects.barrierAhead(lx(this.laneFrac), this.w, look, this.hw)) {
        // Prefer the clear lane nearest to where we are now.
        const options = [0.15, 0.85, 0.5, 0.3, 0.7].sort((a, b) => Math.abs(lx(a) - this.x) - Math.abs(lx(b) - this.x));
        for (const f of options) {
          if (!ctx.objects.barrierAhead(lx(f), this.w, look, this.hw)) {
            this.laneFrac = f;
            break;
          }
        }
      }
    }
    return lx(this.laneFrac);
  }

  /** Clamp an x target to the drivable span the vehicle is in. */
  private clampToRoad(_r: ReturnType<Road['sample']>, x: number): number {
    const span = this.span;
    const pad = this.hw + 4;
    if (span.right - span.left < pad * 2) return (span.left + span.right) / 2;
    return Phaser.Math.Clamp(x, span.left + pad, span.right - pad);
  }

  /** If a barrier lies ahead on the way to `tx`, pick the nearest clear x instead. */
  private avoidBarriers(tx: number, ctx: VehicleContext): number {
    const look = 150 + this.speed * 0.7;
    if (!ctx.objects.barrierAhead(tx, this.w, look, this.hw)) return tx;
    const pad = this.hw + 4;
    const lo = this.span.left + pad;
    const hi = this.span.right - pad;
    for (let off = 18; off < 300; off += 18) {
      for (const cand of [tx - off, tx + off]) {
        if (cand < lo || cand > hi) continue;
        if (!ctx.objects.barrierAhead(cand, this.w, look, this.hw)) return cand;
      }
    }
    return tx;
  }

  // ------------------------------------------------------------------
  // Enemy AI. Returns [targetX, targetSpeed, lateralSpeed].

  private setState(s: AiState): void {
    this.state = s;
    this.stateTime = 0;
  }

  private think(r: ReturnType<Road['sample']>, ctx: VehicleContext): [number, number, number] {
    const lat = this.def.lateral;

    if (this.state === 'leave' || !ctx.playerActive) {
      if (this.state !== 'leave' && !ctx.playerActive) {
        // Player is down: idle at a distance and keep lane.
        return [this.clampToRoad(r, this.x), ctx.playerSpeed + (this.w > ctx.playerW ? 60 : -60), lat * 0.5];
      }
      return [this.clampToRoad(r, this.x), Math.min(MAX_SPEED, ctx.playerSpeed + 260), lat * 0.6];
    }

    // Give up after a while so enemies cycle.
    const patience = this.kind === 'gunner' ? 24 : 22;
    if (this.age > patience || this.attacks >= (this.kind === 'spiker' ? 3 : 5)) {
      this.setState('leave');
      return [this.x, Math.min(MAX_SPEED, ctx.playerSpeed + 260), lat];
    }

    switch (this.kind) {
      case 'rammer':
      case 'spiker':
        return this.thinkAlongside(r, ctx);
      case 'gunner':
        return this.thinkGunner(r, ctx);
      default:
        return [this.x, this.speed, lat];
    }
  }

  /** Speed that closes the gap to world position `targetW` relative to the player. */
  private chase(ctx: VehicleContext, targetW: number, gain = 2, maxClose = 280): number {
    return ctx.playerSpeed + Phaser.Math.Clamp((targetW - this.w) * gain, -maxClose, maxClose);
  }

  /** Rammer and spiker: get alongside the player, then attack sideways. */
  private thinkAlongside(r: ReturnType<Road['sample']>, ctx: VehicleContext): [number, number, number] {
    const lat = this.def.lateral;
    const px = ctx.playerX;
    const gap = this.hw + PLAYER_HW;
    const dw = this.w - ctx.playerW;

    switch (this.state) {
      case 'approach': {
        // Pick the side with more room.
        const span = this.spanFor(r, px);
        this.side = px - span.left > span.right - px ? -1 : 1;
        const tx = this.clampToRoad(r, px + this.side * (gap + 34));
        if (Math.abs(dw) < 24 && Math.abs(this.x - tx) < 22 && this.stateTime > 0.6) {
          this.setState(this.kind === 'rammer' ? 'windup' : 'attack');
        }
        return [tx, this.chase(ctx, ctx.playerW), lat];
      }
      case 'windup': {
        // Telegraph: swing out a little before lunging.
        const tx = this.clampToRoad(r, px + this.side * (gap + 50));
        if (this.stateTime > 0.4) this.setState('attack');
        return [tx, this.chase(ctx, ctx.playerW), lat];
      }
      case 'attack': {
        if (this.kind === 'rammer') {
          // Lunge through where the player is.
          const tx = px - this.side * 20;
          if (this.stateTime > 0.8) {
            this.attacks++;
            this.setState('recover');
          }
          return [tx, this.chase(ctx, ctx.playerW, 3), 420];
        }
        // Spiker: spin the blades up at a distance (the warning), then close in.
        const closing = this.stateTime > 0.9;
        const tx = this.clampToRoad(r, px + this.side * (closing ? gap + 2 : gap + 30));
        if (this.stateTime > 4.5) {
          this.attacks++;
          this.setState('recover');
        }
        return [tx, this.chase(ctx, ctx.playerW, 2.5), closing ? 150 : 220];
      }
      case 'recover': {
        const tx = this.clampToRoad(r, px + this.side * (gap + 70));
        if (this.stateTime > (this.kind === 'rammer' ? 1.3 : 2)) this.setState('approach');
        return [tx, this.chase(ctx, ctx.playerW - 40), lat];
      }
      default:
        return [this.x, this.speed, lat];
    }
  }

  /** Gunner: sit ahead of the player in their lane and shoot backwards. */
  private thinkGunner(r: ReturnType<Road['sample']>, ctx: VehicleContext): [number, number, number] {
    const targetW = ctx.playerW + 290;
    const tx = this.clampToRoad(r, ctx.playerX);
    if (this.state === 'approach' && Math.abs(this.w - targetW) < 80) this.setState('attack');
    if (this.state === 'attack' && this.w < ctx.playerW + 60) this.setState('approach'); // got passed
    // Lag behind the player's lane a little so shots can be dodged.
    return [tx, this.chase(ctx, targetW, 1.8, 320), this.def.lateral * 0.7];
  }

  private updateGun(ctx: VehicleContext): void {
    if (this.state !== 'attack' || !ctx.playerActive) {
      this.burstLeft = 0;
      this.fireTimer = Math.max(this.fireTimer, 0.6);
      return;
    }
    this.fireTimer -= ctx.dt;
    if (this.fireTimer > 0) return;
    if (this.burstLeft <= 0) this.burstLeft = 3;
    ctx.fireBullet(this.x, this.w - this.hh, this.speed - 400, this);
    this.burstLeft--;
    if (this.burstLeft > 0) {
      this.fireTimer = 0.14;
    } else {
      this.attacks++;
      this.fireTimer = Math.max(0.5, Phaser.Math.Linear(1.9, 1.2, ctx.difficulty));
    }
  }
}
