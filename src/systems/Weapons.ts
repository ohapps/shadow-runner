import Phaser from 'phaser';
import { audio } from '../audio/Audio';
import { DEPTH, GAME_HEIGHT, GAME_WIDTH, WEAPONS } from '../config';
import { Road } from '../road/Road';
import type { RoadObjects } from '../road/RoadObjects';
import type { InputState } from '../input/InputManager';
import type { PlayerCar } from '../entities/PlayerCar';
import type { Drone } from '../entities/Drone';
import type { Vehicle } from '../entities/Vehicle';
import type { Boss } from '../entities/Boss';

/** A missile homing on the boss's open weak point. */
interface BossAim {
  kind: 'boss';
  readonly alive: boolean;
  readonly x: number;
  readonly y: number;
}

type Target = Drone | Vehicle | BossAim;
import type { Traffic } from './Traffic';
import type { Effects } from './Effects';

export type SpecialKind = 'oil' | 'smoke' | 'missile';

export const SPECIALS: Record<SpecialKind, { label: string; ammo: number }> = {
  oil: { label: 'OIL SLICK', ammo: 10 },
  smoke: { label: 'SMOKE SCREEN', ammo: 3 },
  missile: { label: 'SKY DART', ammo: 4 },
};

const ORDER: SpecialKind[] = ['oil', 'smoke', 'missile'];

interface Bullet {
  x: number;
  w: number;
  startW: number;
  speed: number;
  /** Sideways drift (spread shots), px/s. */
  vx: number;
  sprite: Phaser.GameObjects.Image;
}

interface Missile {
  x: number;
  y: number;
  angle: number;
  life: number;
  target: Target | null;
  sprite: Phaser.GameObjects.Image;
}

interface Cloud {
  x: number;
  w: number;
  life: number;
}

/**
 * The player's arsenal: an always-available twin machine gun, plus special
 * weapons collected from the supply truck (oil slick, smoke screen and
 * Sky Dart anti-air missiles). One special is selected at a time.
 */
export class Weapons {
  private scene: Phaser.Scene;
  private objects: RoadObjects;
  private traffic: Traffic;
  private fx: Effects;

  readonly ammo: Record<SpecialKind, number> = { oil: 0, smoke: 0, missile: 0 };
  selected: SpecialKind | null = null;

  /** Gun upgrade level 0..3 and special-ammo multiplier (see Upgrades). */
  gunLevel = 0;
  cargoMul = 1;

  private bullets: Bullet[] = [];
  private bulletPool: Phaser.GameObjects.Image[] = [];
  private missiles: Missile[] = [];
  private clouds: Cloud[] = [];
  private gunCooldown = 0;
  private gunSide = 1;
  private specialCooldown = 0;
  private smokeLeft = 0;
  private smokeTick = 0;
  /** Next special the supply truck hands out. */
  private supplyIndex = 0;

  constructor(scene: Phaser.Scene, objects: RoadObjects, traffic: Traffic, fx: Effects) {
    this.scene = scene;
    this.objects = objects;
    this.traffic = traffic;
    this.fx = fx;
  }

  /** Text for the HUD, e.g. "OIL SLICK x10", or '' when empty. */
  get specialText(): string {
    if (!this.selected) return '';
    return `${SPECIALS[this.selected].label} x${this.ammo[this.selected]}`;
  }

  get availableCount(): number {
    return ORDER.filter((k) => this.ammo[k] > 0).length;
  }

  /** Load a special from the supply truck. Returns the kind given. */
  resupply(): SpecialKind {
    // Missiles first if a drone is overhead and we have none; otherwise rotate.
    let kind: SpecialKind;
    if (this.traffic.drones.length > 0 && this.ammo.missile === 0) {
      kind = 'missile';
    } else {
      kind = ORDER[this.supplyIndex % ORDER.length];
      this.supplyIndex++;
    }
    this.ammo[kind] += Math.round(SPECIALS[kind].ammo * this.cargoMul);
    if (!this.selected || this.ammo[this.selected] === 0) this.selected = kind;
    return kind;
  }

  /** Add one load of a special (bought in the garage). */
  addSpecial(kind: SpecialKind): void {
    this.ammo[kind] += Math.round(SPECIALS[kind].ammo * this.cargoMul);
    if (!this.selected || this.ammo[this.selected] === 0) this.selected = kind;
  }

  /** Lose every special (a car was lost). Returns true if anything was carried. */
  dropSpecials(): boolean {
    const had = this.availableCount > 0;
    for (const k of ORDER) this.ammo[k] = 0;
    this.selected = null;
    return had;
  }

  /** Debug: fill every special. */
  fillAll(): void {
    for (const k of ORDER) this.ammo[k] = SPECIALS[k].ammo;
    if (!this.selected) this.selected = 'oil';
  }

  /** The boss, while one is on the road. */
  private boss: Boss | null = null;
  private bossAim: BossAim | null = null;

  setBoss(boss: Boss | null): void {
    this.boss = boss;
    this.bossAim = boss
      ? {
          kind: 'boss',
          get alive() {
            return boss.alive && boss.aim !== null;
          },
          get x() {
            return boss.aim?.x ?? boss.x;
          },
          get y() {
            return boss.aim?.y ?? boss.y;
          },
        }
      : null;
  }

  update(input: InputState, dt: number, distance: number, player: PlayerCar): void {
    const driving = player.status === 'driving';
    const pw = Road.worldAt(player.y, distance);

    this.gunCooldown -= dt;
    this.specialCooldown -= dt;

    if (driving && input.fire && this.gunCooldown <= 0) {
      this.gunCooldown = WEAPONS.gunInterval * (this.gunLevel >= 2 ? 0.7 : 1);
      this.fireGun(player, pw);
    }

    if (input.switchWeaponPressed) this.cycle();
    if (driving && input.specialPressed && this.specialCooldown <= 0) this.useSpecial(player, pw, distance);

    this.updateBullets(dt, distance);
    this.updateMissiles(dt, distance);
    this.updateSmoke(dt, distance, player, pw);
  }

  /** Cancel shots in flight and stop any smoke (player crashed). */
  clear(): void {
    for (const b of this.bullets) {
      b.sprite.setVisible(false);
      this.bulletPool.push(b.sprite);
    }
    this.bullets = [];
    for (const m of this.missiles) m.sprite.destroy();
    this.missiles = [];
    this.smokeLeft = 0;
  }

  // ------------------------------------------------------------------

  private cycle(): void {
    const start = this.selected ? ORDER.indexOf(this.selected) : -1;
    for (let i = 1; i <= ORDER.length; i++) {
      const k = ORDER[(start + i) % ORDER.length];
      if (this.ammo[k] > 0) {
        this.selected = k;
        return;
      }
    }
  }

  private fireGun(player: PlayerCar, pw: number): void {
    const w = pw + 26;
    const speed = player.speed + WEAPONS.bulletSpeed;
    if (this.gunLevel === 0) {
      // Stock: barrels alternate.
      this.gunSide = -this.gunSide;
      this.addBullet(player.x + this.gunSide * 6, w, speed, 0, player.y);
    } else {
      // Twin: both barrels every shot. Triple spread adds a centre gun and fans the sides out.
      const spread = this.gunLevel >= 3 ? 130 : 0;
      this.addBullet(player.x - 6, w, speed, -spread, player.y);
      this.addBullet(player.x + 6, w, speed, spread, player.y);
      if (this.gunLevel >= 3) this.addBullet(player.x, w + 4, speed, 0, player.y);
    }
  }

  private addBullet(x: number, w: number, speed: number, vx: number, y: number): void {
    const sprite = (this.bulletPool.pop() ?? this.scene.add.image(0, 0, 'player-bullet').setDepth(DEPTH.player - 1)).setVisible(true);
    this.bullets.push({ x, w, startW: w, speed, vx, sprite });
    this.fx.muzzle(x, y - 28);
  }

  private updateBullets(dt: number, distance: number): void {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.w += b.speed * dt;
      b.x += b.vx * dt;
      const y = Road.screenAt(b.w, distance);
      b.sprite.setPosition(b.x, y);

      let done = y < -20 || b.w - b.startW > WEAPONS.bulletRange;
      if (!done) {
        for (const v of this.traffic.vehicles) {
          if (!v.alive) continue;
          if (Math.abs(b.x - v.x) < v.hw + 2 && Math.abs(b.w - v.w) < v.hh + 6) {
            done = this.traffic.shoot(v, 1);
            if (done) break;
          }
        }
        if (!done && this.boss) done = this.boss.bulletAt(b.x, y);
        if (!done) done = this.objects.shootMine(b.x, b.w);
      }
      if (done) {
        b.sprite.setVisible(false);
        this.bulletPool.push(b.sprite);
        this.bullets.splice(i, 1);
      }
    }
  }

  private useSpecial(player: PlayerCar, pw: number, distance: number): void {
    const kind = this.selected;
    if (!kind || this.ammo[kind] <= 0) return;

    switch (kind) {
      case 'oil':
        this.objects.addSlick(player.x, pw - 36);
        audio.sfx('oil', player.x);
        this.specialCooldown = 0.3;
        break;
      case 'smoke':
        if (this.smokeLeft > 0) return; // one cloud at a time
        this.smokeLeft = WEAPONS.smokeDuration;
        audio.sfx('smoke', player.x);
        this.specialCooldown = 0.4;
        break;
      case 'missile':
        this.launchMissile(player, distance);
        audio.sfx('missile', player.x);
        this.specialCooldown = 0.35;
        break;
    }
    this.ammo[kind]--;
    if (this.ammo[kind] === 0) this.cycle();
    if (this.ammo[kind] === 0 && this.selected === kind) this.selected = null;
  }

  // ---- missiles (airborne, screen space) ----

  private launchMissile(player: PlayerCar, distance: number): void {
    const x = player.x;
    const y = player.y - 28;
    const sprite = this.scene.add.image(x, y, 'missile').setDepth(DEPTH.fx - 1);
    this.missiles.push({ x, y, angle: -Math.PI / 2, life: WEAPONS.missileLife, target: this.pickTarget(x, y, distance), sprite });
  }

  /** Prefer drones, then the boss's open weak point, then the nearest enemy vehicle ahead. */
  private pickTarget(x: number, y: number, distance: number): Target | null {
    let best: Target | null = null;
    let bestD = Infinity;
    for (const d of this.traffic.drones) {
      if (!d.alive) continue;
      const dist = Math.hypot(d.x - x, d.y - y);
      if (dist < bestD) {
        bestD = dist;
        best = d;
      }
    }
    if (best) return best;
    if (this.bossAim?.alive) return this.bossAim;
    for (const v of this.traffic.vehicles) {
      if (!v.alive || !v.hostile) continue;
      const vy = Road.screenAt(v.w, distance);
      if (vy > y || vy < -40) continue;
      const dist = Math.hypot(v.x - x, vy - y);
      if (dist < bestD) {
        bestD = dist;
        best = v;
      }
    }
    return best;
  }

  private targetPos(t: Target, distance: number): [number, number] {
    if ('shadow' in t || t.kind === 'boss') return [t.x, t.y];
    return [t.x, Road.screenAt(t.w, distance)];
  }

  private updateMissiles(dt: number, distance: number): void {
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.life -= dt;
      if (m.target && !m.target.alive) m.target = this.bossAim?.alive ? this.bossAim : null;

      if (m.target) {
        const [tx, ty] = this.targetPos(m.target, distance);
        const want = Math.atan2(ty - m.y, tx - m.x);
        const diff = Phaser.Math.Angle.Wrap(want - m.angle);
        m.angle += Phaser.Math.Clamp(diff, -WEAPONS.missileTurn * dt, WEAPONS.missileTurn * dt);
      }
      m.x += Math.cos(m.angle) * WEAPONS.missileSpeed * dt;
      m.y += Math.sin(m.angle) * WEAPONS.missileSpeed * dt;
      m.sprite.setPosition(m.x, m.y).setRotation(m.angle + Math.PI / 2);
      this.fx.missileTrail(m.x - Math.cos(m.angle) * 10, m.y - Math.sin(m.angle) * 10);

      let hit = false;
      for (const d of this.traffic.drones) {
        if (d.alive && Math.hypot(d.x - m.x, d.y - m.y) < 22) {
          this.traffic.missileHitDrone(d);
          hit = true;
          break;
        }
      }
      if (!hit && this.boss?.missileAt(m.x, m.y)) {
        // The boss makes its own explosion.
        m.sprite.destroy();
        this.missiles.splice(i, 1);
        continue;
      }
      if (!hit) {
        for (const v of this.traffic.vehicles) {
          if (!v.alive || v.kind === 'truck') continue;
          const vy = Road.screenAt(v.w, distance);
          if (Math.abs(v.x - m.x) < v.hw + 3 && Math.abs(vy - m.y) < v.hh + 3) {
            this.traffic.missileHit(v);
            hit = true;
            break;
          }
        }
      }

      const gone = m.life <= 0 || m.x < -30 || m.x > GAME_WIDTH + 30 || m.y < -40 || m.y > GAME_HEIGHT + 40;
      if (hit || gone) {
        if (hit) this.fx.explosion(m.x, m.y, 0.5);
        m.sprite.destroy();
        this.missiles.splice(i, 1);
      }
    }
  }

  // ---- smoke screen (world space clouds behind the car) ----

  private updateSmoke(dt: number, distance: number, player: PlayerCar, pw: number): void {
    if (this.smokeLeft > 0 && player.status === 'driving') {
      this.smokeLeft -= dt;
      this.smokeTick -= dt;
      if (this.smokeTick <= 0) {
        this.smokeTick = 0.07;
        const x = player.x + Phaser.Math.Between(-8, 8);
        const w = pw - 32;
        this.clouds.push({ x, w, life: WEAPONS.smokeLife });
        this.fx.smokeScreen(x, Road.screenAt(w, distance));
      }
    }
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.clouds.splice(i, 1);
        continue;
      }
      this.traffic.smokeAt(c.x, c.w, WEAPONS.smokeRadius);
    }
  }

  get debugText(): string {
    return `gun ${this.bullets.length}  msl ${this.missiles.length}  smoke ${this.clouds.length}  ammo o${this.ammo.oil} s${this.ammo.smoke} m${this.ammo.missile}`;
  }
}
