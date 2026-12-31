import Phaser from 'phaser';
import { DEPTH, GAME_HEIGHT, PLAYER, PLAYER_ANCHOR_Y, TRAFFIC } from '../config';
import { view } from '../ui/View';
import { newSample, Road } from '../road/Road';
import { stageAt } from '../road/stages';
import type { RoadObjects } from '../road/RoadObjects';
import type { PlayerCar } from '../entities/PlayerCar';
import { Drone } from '../entities/Drone';
import { PLAYER_HH, PLAYER_HW, Vehicle, type VehicleContext, type VehicleKind } from '../entities/Vehicle';
import { BOMB_FALL_TIME, Projectiles } from './Projectiles';
import type { Effects } from './Effects';

export type EnemyKind = 'rammer' | 'spiker' | 'gunner' | 'drone';
export type SpawnKind = 'civilian' | 'truck' | EnemyKind;
export type WreckCause = 'offroad' | 'barrier' | 'bullet' | 'bomb' | 'gun' | 'missile';

/** Callbacks into the game scene. */
export interface TrafficEvents {
  /** Something hostile got the player. `cause` is for debug/HUD text. */
  /** The player was hit. `cause`: 'blades' | 'bullet' | 'bomb' | 'ram' | 'ramHard'. */
  playerHit: (cause: 'blades' | 'bullet' | 'bomb' | 'ram' | 'ramHard') => void;
  /** A vehicle or drone was destroyed at screen (x, y). */
  destroyed: (info: { hostile: boolean; blamed: boolean; score: number; label: string; x: number; y: number }) => void;
  /** A non-fatal bump, for rumble/shake. 0..1 */
  bump: (strength: number) => void;
  /** The player drove into the back of the supply truck. */
  supply: (truck: Vehicle) => void;
  /** A supply truck has entered the road. */
  truckIncoming: () => void;
}


/**
 * Owns civilian traffic, ground enemies, drones and their projectiles:
 * spawning, AI context, collisions with the player and each other.
 */
export class Traffic {
  private scene: Phaser.Scene;
  private road: Road;
  private objects: RoadObjects;
  private fx: Effects;
  private events: TrafficEvents;

  readonly vehicles: Vehicle[] = [];
  readonly drones: Drone[] = [];
  readonly projectiles: Projectiles;

  /** Boss fight: no regular traffic or enemies spawn (the boss sends its own). */
  bossMode = false;
  /** Added to the stage difficulty for enemy numbers, spawn gaps and fire rate (from the difficulty level). */
  aggression = 0;
  /** Multiplies the wait between supply trucks. */
  supplyScale = 1;
  private civTimer = 1;
  private truckTimer: number = TRAFFIC.supplyFirst;
  private enemyTimer = 0;
  private wakeTick = 0;
  private grace = 0;
  /** Where this run started (traffic start-up distances are relative to it). */
  private origin = 0;
  private arrows: Phaser.GameObjects.Image[] = [];
  private sample = newSample();
  private ctx: VehicleContext;
  /** Checked live in wreck(): a wreck can only be blamed on a player who is still driving. */
  private player: PlayerCar | null = null;

  constructor(scene: Phaser.Scene, road: Road, objects: RoadObjects, fx: Effects, events: TrafficEvents, origin = 0) {
    this.origin = origin;
    this.scene = scene;
    this.road = road;
    this.objects = objects;
    this.fx = fx;
    this.events = events;
    this.projectiles = new Projectiles(scene);
    this.enemyTimer = Phaser.Math.FloatBetween(TRAFFIC.enemyInterval[0], TRAFFIC.enemyInterval[1]) * 0.5;
    this.ctx = {
      dt: 0,
      now: 0,
      distance: 0,
      road,
      objects,
      playerX: 0,
      playerW: 0,
      playerSpeed: 0,
      playerActive: false,
      difficulty: 0,
      fireBullet: (x, w, speed, owner) => this.projectiles.fireBullet(x, w, speed, owner),
    };
  }

  get enemyCount(): number {
    return this.vehicles.filter((v) => v.hostile && !v.leaving).length + this.drones.filter((d) => !d.leaving).length;
  }

  get civilianCount(): number {
    return this.vehicles.filter((v) => !v.hostile && v.kind !== 'truck').length;
  }

  update(dt: number, distance: number, player: PlayerCar): void {
    const now = this.scene.time.now;
    const playerW = Road.worldAt(player.y, distance);
    const driving = player.status === 'driving';
    const difficulty = Road.difficultyAt(distance);

    const ctx = this.ctx;
    ctx.dt = dt;
    ctx.now = now;
    ctx.distance = distance;
    ctx.playerX = player.x;
    ctx.playerW = playerW;
    ctx.playerSpeed = driving ? player.speed : PLAYER.cruiseSpeed * 0.25;
    ctx.playerActive = driving && !player.invulnerable;
    ctx.difficulty = difficulty + this.aggression;

    if (driving) this.grace = Math.max(0, this.grace - dt);
    this.spawnTick(dt, distance, player, difficulty);

    this.computeBlocking();
    for (const v of this.vehicles) v.update(ctx);

    for (let i = this.drones.length - 1; i >= 0; i--) {
      const d = this.drones[i];
      const keep = d.update({
        dt,
        playerX: player.x,
        playerActive: ctx.playerActive,
        difficulty,
        dropBomb: (fx, fy) => {
          // Aim where the player will be when the bomb lands.
          const lead = (driving ? player.speed : 0) * BOMB_FALL_TIME;
          this.projectiles.dropBomb(fx, fy, player.x + player.lateralVelocity * 0.25, playerW + lead);
        },
      });
      if (!keep) {
        d.destroy();
        this.drones.splice(i, 1);
      }
    }

    this.vehicleCollisions(now);
    this.player = player;
    if (driving) this.playerCollisions(player, playerW, now, !ctx.playerActive);
    this.hazardsAndRoad(distance, now);

    this.projectiles.update(dt, distance, now, {
      bulletAt: (x, w, r, owner) => this.bulletHit(x, w, r, owner, player, playerW),
      bombAt: (x, w, r) => this.bombHit(x, w, r, player, playerW, distance),
    });

    this.cullAndRender(distance, now);
  }

  // ------------------------------------------------------------------
  // Spawning

  private spawnTick(dt: number, distance: number, player: PlayerCar, difficulty: number): void {
    if (player.status !== 'driving' || this.bossMode) return;

    const run = distance - this.origin;
    if (run > TRAFFIC.civilianStart) {
      this.civTimer -= dt * (0.6 + 0.4 * (player.speed / PLAYER.cruiseSpeed));
      if (this.civTimer <= 0) {
        this.civTimer = Phaser.Math.FloatBetween(TRAFFIC.civilianInterval[0], TRAFFIC.civilianInterval[1]);
        if (this.civilianCount < TRAFFIC.maxCivilians) this.spawn('civilian', distance);
      }
    }

    // Supply truck: one at a time, on a timer.
    if (run > TRAFFIC.civilianStart && !this.vehicles.some((v) => v.kind === 'truck')) {
      this.truckTimer -= dt;
      if (this.truckTimer <= 0 && this.spawn('truck', distance)) {
        // Later stages hand out fewer trucks.
        const scale = stageAt(distance).supplyScale;
        this.truckTimer = Phaser.Math.FloatBetween(TRAFFIC.supplyInterval[0], TRAFFIC.supplyInterval[1]) * scale * this.supplyScale;
      }
    }

    if (run > TRAFFIC.enemyStart && this.grace <= 0) {
      this.enemyTimer -= dt;
      const heat = difficulty + this.aggression;
      const maxEnemies = 1 + Math.floor(heat * 2.5);
      if (this.enemyTimer <= 0) {
        // Difficulty passes 1 in the endless stages, so keep the gaps above a floor.
        const lo = Math.max(1, Phaser.Math.Linear(TRAFFIC.enemyInterval[0], TRAFFIC.enemyIntervalHard[0], heat));
        const hi = Math.max(1.8, Phaser.Math.Linear(TRAFFIC.enemyInterval[1], TRAFFIC.enemyIntervalHard[1], heat));
        this.enemyTimer = Phaser.Math.FloatBetween(lo, hi);
        if (this.enemyCount < maxEnemies) this.spawn(this.pickEnemy(difficulty), distance);
      }
    }
  }

  /** Which types can appear depends only on the stage, not on the difficulty level. */
  private pickEnemy(d: number): EnemyKind {
    const options: Array<[EnemyKind, number]> = [
      ['rammer', 3],
      // Stage 2 brings gunners, stage 3 threshers, stage 4 drones (two at once when it gets wild).
      ['gunner', d >= 0.14 ? 2 : 0],
      ['spiker', d >= 0.3 ? 1.6 : 0],
      ['drone', d >= 0.46 && this.drones.length < (d + this.aggression >= 1.4 ? 2 : 1) ? 1.2 : 0],
    ];
    const total = options.reduce((s, o) => s + o[1], 0);
    let roll = Math.random() * total;
    for (const [kind, weight] of options) {
      roll -= weight;
      if (roll <= 0) return kind;
    }
    return 'rammer';
  }

  /** Spawn something now (also used by debug keys). Returns false if there was no room. */
  spawn(kind: SpawnKind, distance: number): boolean {
    const difficulty = Road.difficultyAt(distance) + this.aggression;
    if (kind === 'drone') {
      const r = this.road.sample(Road.worldAt(150, distance), this.sample);
      this.drones.push(new Drone(this.scene, (r.outerLeft + r.outerRight) / 2, difficulty));
      return true;
    }

    // Civilians and gunners enter from the top; rammers and spikers from behind.
    const fromBehind = kind === 'rammer' || kind === 'spiker';
    const w = fromBehind
      ? Road.worldAt(GAME_HEIGHT + 70, distance)
      : Road.worldAt(kind === 'truck' ? -110 : -70, distance);
    const r = this.road.sample(w, this.sample);
    const span = r.pit ? r.spans[0] : r.spans[Math.floor(Math.random() * r.count)];

    const vkind: VehicleKind = kind === 'civilian' ? (Math.random() < 0.25 ? 'van' : 'sedan') : kind;
    const hw = vkind === 'spiker' || vkind === 'truck' ? 15 : 13;
    const pad = hw + 6;
    if (span.right - span.left < pad * 2) return false;

    // Try a few lanes for one that's clear of other vehicles and barriers.
    const fracs = Phaser.Utils.Array.Shuffle([0.15, 0.5, 0.85, 0.3, 0.7]);
    for (const f of fracs) {
      const x = span.left + pad + (span.right - span.left - pad * 2) * f;
      const crowded = this.vehicles.some((v) => Math.abs(v.w - w) < 140 && Math.abs(v.x - x) < 36);
      if (crowded) continue;
      if (!fromBehind && this.objects.barrierAhead(x, w - 60, 240, hw)) continue;

      const playerSpeed = this.ctx.playerSpeed || PLAYER.cruiseSpeed;
      let speed: number;
      if (kind === 'civilian') speed = Phaser.Math.Between(140, 220);
      else if (kind === 'truck') speed = 165;
      else if (fromBehind) speed = playerSpeed + 180;
      else speed = Math.max(120, playerSpeed - 120); // gunner drops down into view, then settles ahead
      this.vehicles.push(new Vehicle(this.scene, vkind, x, w, speed, f));
      if (kind === 'truck') this.events.truckIncoming();
      return true;
    }
    return false;
  }

  /** Put a vehicle on the road at an exact spot (the boss launching Bruisers, a supply truck). */
  addVehicle(kind: VehicleKind, x: number, w: number, speed: number): Vehicle {
    const v = new Vehicle(this.scene, kind, x, w, speed, 0.5);
    this.vehicles.push(v);
    if (kind === 'truck') this.events.truckIncoming();
    return v;
  }

  /** Launch a drone from screen (x, y). */
  addDrone(x: number, distance: number): void {
    this.drones.push(new Drone(this.scene, x, Road.difficultyAt(distance) + this.aggression));
  }

  // ------------------------------------------------------------------
  // Collisions

  /** Civilians slow down for slower vehicles directly ahead in their lane. */
  private computeBlocking(): void {
    for (const v of this.vehicles) {
      v.blockedSpeed = Infinity;
      if (v.hostile) continue;
      for (const o of this.vehicles) {
        if (o === v) continue;
        const ahead = o.w - v.w;
        if (ahead > 0 && ahead < v.hh + o.hh + 50 && Math.abs(o.x - v.x) < v.hw + o.hw + 4) {
          v.blockedSpeed = Math.min(v.blockedSpeed, o.speed - 10);
        }
      }
    }
  }

  private vehicleCollisions(now: number): void {
    const vs = this.vehicles;
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i];
      for (let j = i + 1; j < vs.length; j++) {
        const b = vs[j];
        const dx = b.x - a.x;
        const dw = b.w - a.w;
        const ox = a.hw + b.hw - Math.abs(dx);
        const ow = a.hh + b.hh - Math.abs(dw);
        if (ox <= 0 || ow <= 0) continue;

        // Blame spreads through chain reactions the player started; only
        // those get a real shove, ordinary AI fender-benders just separate.
        const blame = Math.max(a.lastPlayerContact, b.lastPlayerContact);
        const chain = now - blame < TRAFFIC.blameWindow;
        if (chain) {
          a.lastPlayerContact = blame;
          b.lastPlayerContact = blame;
        }

        if (ox < ow) {
          const dir = Math.sign(dx) || 1;
          const total = a.def.mass + b.def.mass;
          a.x -= dir * ox * (b.def.mass / total);
          b.x += dir * ox * (a.def.mass / total);
          if (chain) {
            const push = 160 + Math.abs(a.vx + a.knockVx - (b.vx + b.knockVx)) * 0.5;
            a.knock(-dir * push * (b.def.mass / total), 200);
            b.knock(dir * push * (a.def.mass / total), 200);
          }
        } else {
          const [back, front] = dw > 0 ? [a, b] : [b, a];
          back.w -= ow;
          const mid = (back.speed * back.def.mass + front.speed * front.def.mass) / (back.def.mass + front.def.mass);
          back.speed = Math.min(back.speed, mid - 20);
          front.speed = Math.max(front.speed, mid + 20);
        }
      }
    }
  }

  /**
   * Resolve player/vehicle overlaps. While the player is invulnerable
   * (`ghost`), overlaps are still separated every frame so nothing can sit on
   * top of the car, but only the vehicle moves: no shoves, damage or blame.
   */
  private playerCollisions(player: PlayerCar, pw: number, now: number, ghost: boolean): void {
    const pvx = player.lateralVelocity;
    for (const v of this.vehicles) {
      if (!v.alive || v.parked || v.scripted) continue;
      const dx = v.x - player.x;
      const dw = v.w - pw;
      const reach = ghost ? 0 : v.bladeReach;
      const ox = v.hw + PLAYER_HW + reach - Math.abs(dx);
      const ow = v.hh + PLAYER_HH - Math.abs(dw);
      if (ox <= 0 || ow <= 0) continue;

      if (ghost) {
        if (ox < ow) v.x += (Math.sign(dx) || 1) * ox;
        else if (dw > 0) v.w += ow;
        else v.w -= ow;
        continue;
      }
      if (v.contactCooldown > 0) continue;

      // Drive straight into the back of the supply truck to dock.
      if (v.kind === 'truck' && !v.docked && dw > 0 && Math.abs(dx) < 14) {
        v.docked = true;
        v.contactCooldown = 0.5;
        this.events.supply(v);
        return;
      }

      v.lastPlayerContact = now;
      v.contactCooldown = 0.12;

      // Thresher blades shred the player on side contact.
      if (reach > 0 && Math.abs(dw) < v.hh + PLAYER_HH - 8) {
        // Throw the player clear so the blades don't keep grinding.
        player.knock(-(Math.sign(dx) || 1) * 420);
        this.events.playerHit('blades');
        return;
      }

      const mv = v.def.mass;
      const PLAYER_MASS = player.mass;
      const total = PLAYER_MASS + mv;
      if (ox - reach < ow) {
        // Side impact: shove both apart, heavier car moves less.
        const dir = Math.sign(dx) || 1;
        const closing = Math.max(0, (pvx - (v.vx + v.knockVx)) * dir);
        let k = 300 + closing * 0.8;
        if (v.lunging) k += 260;
        v.x += dir * ox * (PLAYER_MASS / total);
        player.sprite.x -= dir * ox * (mv / total);
        // A lunging rammer is the aggressor: it barely recoils.
        v.knock(dir * k * (PLAYER_MASS / total) * (v.lunging ? 0.4 : 1), 350);
        player.knock(-dir * k * (mv / total) * 1.1);
        v.attackLanded();
        this.events.bump(Math.min(1, k / 700));
        // Enemies shoving into you wear down your armor a little.
        if (v.def.hostile) {
          if (v.lunging) this.events.playerHit('ramHard');
          else if (k > 450) this.events.playerHit('ram');
        }
      } else if (dw > 0) {
        // Player rear-ends the vehicle: it gets shoved forward, player loses speed.
        v.w += ow;
        const before = player.speed;
        const vehicleBefore = v.speed;
        v.speed = Math.max(v.speed, before) + 40 * (PLAYER_MASS / mv);
        player.knock((Math.random() - 0.5) * 120, -Math.max(0, before - vehicleBefore) * 0.5 - 50);
        this.events.bump(0.4);
      } else {
        // Hit from behind: the vehicle is bounced back, player gets a push.
        v.w -= ow;
        v.speed = Math.min(v.speed, player.speed) - 80;
        player.knock((Math.random() - 0.5) * 160, 60);
        this.events.bump(0.5);
      }
    }
  }

  /** Vehicles crash on leaving the road or hitting barriers, and skid on oil. */
  private hazardsAndRoad(distance: number, now: number): void {
    for (const v of this.vehicles) {
      if (!v.alive || v.kind === 'truck') continue;
      const y = Road.screenAt(v.w, distance);
      if (y < -120 || y > GAME_HEIGHT + 120) continue; // only judge on/near screen
      if (!this.road.isOnRoad(v.x, v.w, v.hw * 0.4)) {
        this.wreck(v, distance, now, 'offroad');
        continue;
      }
      const hit = this.objects.hitTest(v.x, v.w, v.hw - 2, v.hh - 4);
      if (hit === 'barrier' || hit === 'mine') this.wreck(v, distance, now, 'barrier');
      else if (hit === 'oil') v.skid(now);
      else if (hit === 'slick') {
        // The player's own oil: whatever happens next is on them.
        v.skid(now);
        v.lastPlayerContact = now;
      }
    }
  }

  private bulletHit(x: number, w: number, r: number, owner: Vehicle | null, player: PlayerCar, pw: number): boolean {
    if (this.ctx.playerActive && Math.abs(x - player.x) < PLAYER_HW + r - 2 && Math.abs(w - pw) < PLAYER_HH + r - 4) {
      this.events.playerHit('bullet');
      return true;
    }
    for (const v of this.vehicles) {
      if (v === owner || !v.alive) continue;
      if (Math.abs(x - v.x) < v.hw + r && Math.abs(w - v.w) < v.hh + r) {
        if (v.kind !== 'truck') this.wreck(v, this.ctx.distance, this.ctx.now, 'bullet');
        return true;
      }
    }
    return false;
  }

  private bombHit(x: number, w: number, r: number, player: PlayerCar, pw: number, distance: number): void {
    const y = Road.screenAt(w, distance);
    const ground = this.road.sample(w, this.sample);
    if (ground.surface === 'water' || ground.water) {
      // Bombs into the river throw up spray rather than leaving a burn mark.
      this.fx.explosion(x, y, 0.6);
      this.fx.splash(x, y, 1.4);
    } else {
      this.fx.explosion(x, y, 0.9);
      this.fx.scorch(x, y);
    }
    if (this.ctx.playerActive && Math.hypot(x - player.x, (w - pw) * 0.8) < r + PLAYER_HW) {
      this.events.playerHit('bomb');
    }
    for (const v of this.vehicles) {
      if (v.alive && v.kind !== 'truck' && Math.hypot(x - v.x, (w - v.w) * 0.8) < r + v.hw) this.wreck(v, distance, this.ctx.now, 'bomb');
    }
  }

  /** Player machine-gun hit. Returns true if the vehicle stopped the bullet. */
  shoot(v: Vehicle, damage: number): boolean {
    if (!v.alive) return false;
    const now = this.scene.time.now;
    const y = Road.screenAt(v.w, this.ctx.distance);
    if (v.hp === Infinity) {
      this.fx.ricochet(v.x, y + v.hh);
      return true;
    }
    v.lastPlayerContact = now;
    this.fx.ricochet(v.x, y + v.hh * 0.6);
    if (v.damage(damage)) this.wreck(v, this.ctx.distance, now, 'gun');
    return true;
  }

  /** Player missile hit on a ground vehicle (trucks are flown over). */
  missileHit(v: Vehicle): void {
    if (!v.alive || v.kind === 'truck') return;
    v.lastPlayerContact = this.scene.time.now;
    this.wreck(v, this.ctx.distance, this.scene.time.now, 'missile');
  }

  /** Player missile hit on a drone. */
  missileHitDrone(d: Drone): void {
    if (!d.alive) return;
    d.hp--;
    if (d.hp > 0) return;
    this.fx.explosion(d.x, d.y, 1);
    this.events.destroyed({ hostile: true, blamed: this.player?.status === 'driving', score: d.score, label: d.label, x: d.x, y: d.y });
    d.destroy();
    const i = this.drones.indexOf(d);
    if (i >= 0) this.drones.splice(i, 1);
  }

  /** Smoke screen: blind any vehicle within `r` of world point (x, w). */
  smokeAt(x: number, w: number, r: number): void {
    const now = this.scene.time.now;
    for (const v of this.vehicles) {
      if (!v.alive || v.kind === 'truck') continue;
      if (Math.abs(v.x - x) < r + v.hw && Math.abs(v.w - w) < r + v.hh) {
        v.blind(1.1);
        v.lastPlayerContact = now;
      }
    }
  }

  private wreck(v: Vehicle, distance: number, now: number, cause: WreckCause): void {
    if (!v.alive || v.kind === 'truck') return;
    const y = Road.screenAt(v.w, distance);
    this.fx.explosion(v.x, y, v.def.mass > 2 ? 1.1 : 0.75);
    // Only shoves the player made count (enemy bullets and bombs are never the
    // player's doing), and nothing counts once the player is off the road.
    const driving = this.player?.status === 'driving';
    const blamed =
      driving &&
      (cause === 'gun' ||
        cause === 'missile' ||
        ((cause === 'offroad' || cause === 'barrier') && now - v.lastPlayerContact < TRAFFIC.blameWindow));
    this.events.destroyed({ hostile: v.hostile, blamed, score: v.def.score, label: v.def.label, x: v.x, y });
    v.destroy();
  }

  // ------------------------------------------------------------------
  // Housekeeping

  private cullAndRender(distance: number, now: number): void {
    let arrowIdx = 0;
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      if (!v.alive) {
        this.vehicles.splice(i, 1);
        continue;
      }
      const y = Road.screenAt(v.w, distance);
      const tooFarBehind = y > GAME_HEIGHT + (v.hostile && !v.leaving ? 420 : 140);
      const tooFarAhead = y < -500;
      if (tooFarBehind || tooFarAhead) {
        v.destroy();
        this.vehicles.splice(i, 1);
        continue;
      }
      if (v.kind === 'truck' && this.player) {
        const pw = Road.worldAt(this.player.y, distance);
        v.rampOpen = v.w > pw && v.w - pw < 340 && Math.abs(v.x - this.player.x) < 90;
      }
      v.render(distance, now);
      if (v.onWater !== v.wasOnWater && y > -40 && y < GAME_HEIGHT + 40) this.fx.splash(v.x, y - (v.onWater ? v.hh : -v.hh), 0.6);
      if (v.onWater && (this.wakeTick + i) % 3 === 0) this.fx.wake(v.x + (Math.random() - 0.5) * 10, y + v.hh);

      // Warn about enemies closing in from below the screen.
      if (v.hostile && !v.leaving && y > view.bottom - 10) {
        const a = this.arrows[arrowIdx] ?? this.scene.add.image(0, 0, 'warn-arrow').setDepth(DEPTH.overlay - 1);
        this.arrows[arrowIdx++] = a;
        a.setPosition(v.x, view.bottom - 14).setVisible(Math.floor(now / 160) % 2 === 0);
      }
    }
    for (let i = arrowIdx; i < this.arrows.length; i++) this.arrows[i].setVisible(false);
    this.wakeTick++;
  }

  /** Player just crashed: enemies back off, shots are cancelled. */
  onPlayerCrash(): void {
    for (const v of this.vehicles) v.leave();
    for (const d of this.drones) d.leave();
    this.projectiles.clear();
  }

  /** Stage cleared: enemies peel off and none arrive for a few seconds. */
  stageBreak(seconds: number): void {
    for (const v of this.vehicles) if (v.hostile) v.leave();
    for (const d of this.drones) d.leave();
    this.projectiles.clear();
    this.grace = Math.max(this.grace, seconds);
  }

  /** Quiet period with no new enemies (e.g. the start of a continued stage). */
  holdEnemies(seconds: number): void {
    this.grace = Math.max(this.grace, seconds);
  }

  /** Clear the area around a respawn point (no score either way). */
  clearForRespawn(distance: number): void {
    const pw = Road.worldAt(PLAYER_ANCHOR_Y, distance);
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      if (v.kind !== 'truck' && v.w > pw - 220 && v.w < pw + 260) {
        v.destroy();
        this.vehicles.splice(i, 1);
      }
    }
    this.projectiles.clear();
    this.grace = TRAFFIC.respawnGrace;
  }
}
