import Phaser from 'phaser';
import { DEPTH, GAME_HEIGHT } from '../config';
import { BOSS_H, BOSS_W } from '../art/boss';
import { view } from '../ui/View';

/** What the boss can do to the world. Implemented by the game scene (screen coordinates). */
export interface BossEnv {
  /** Enemy bullet from screen (x, y) moving at (vx, vy) screen px/s. */
  fire(x: number, y: number, vx: number, vy: number, quiet: boolean): void;
  dropBarrel(x: number, y: number): void;
  dropMine(x: number, y: number): void;
  launchDrone(x: number, y: number): void;
  launchRammer(x: number, y: number): void;
  /** Send a supply truck down the lane at screen x. */
  callSupply(x: number): void;
  droneCount(): number;
  explosion(x: number, y: number, scale: number): void;
  sparks(x: number, y: number): void;
  shake(ms: number, intensity: number): void;
  sfx(name: 'hit' | 'explosion' | 'alarm' | 'launch'): void;
  phaseChanged(phase: number): void;
  /** Destroyed: start the victory sequence. */
  defeated(x: number, y: number): void;
}

/** The player as the boss sees it. */
export interface BossPlayer {
  x: number;
  y: number;
  /** Driving and hittable. */
  active: boolean;
}

type State = 'enter' | 'fight' | 'break' | 'dying' | 'dead';

/** A weak point in hull-local coordinates. */
interface WeakPoint {
  x: number;
  y: number;
  hw: number;
  hh: number;
  hp: number;
  maxHp: number;
}

const TURRET_HP = 45;
const BAY_HP = 90;
const CORE_HP = 120;
const BULLET_DAMAGE = 1;
const MISSILE_DAMAGE = 10;
/** Where the boss cruises (centre y), below the top of the visible playfield. */
const cruiseY = () => view.top + 200;
const HALF_W = BOSS_W / 2;
const HALF_H = BOSS_H / 2;

/**
 * The Juggernaut. Lives in screen space: it keeps pace a little way ahead of
 * the player, weaving across the arena. Three phases, each with one kind of
 * weak point; bullets that hit anything else just spark off the armor.
 *
 *  1. Turrets: two rear turrets fire spreads; drums roll off the deck.
 *  2. Hangar: the bay door opens to launch drones and Bruisers (only then is
 *     the bay open to fire); mines drop behind.
 *  3. Core: the reactor is exposed. Sudden braking rams, hard swerves, fans
 *     of shots and mines.
 */
export class Boss {
  readonly name = 'JUGGERNAUT';
  x: number;
  y: number;
  phase = 1;
  private state: State = 'enter';
  private stateTime = 0;
  private t = 0;
  private env: BossEnv;
  private hull: Phaser.GameObjects.Image;
  private turretImgs: Phaser.GameObjects.Image[];
  private door: Phaser.GameObjects.Image;
  private coreImg: Phaser.GameObjects.Image;
  private turrets: WeakPoint[] = [
    { x: -40, y: 78, hw: 14, hh: 14, hp: TURRET_HP, maxHp: TURRET_HP },
    { x: 40, y: 78, hw: 14, hh: 14, hp: TURRET_HP, maxHp: TURRET_HP },
  ];
  private bay: WeakPoint = { x: 0, y: 78, hw: 26, hh: 20, hp: BAY_HP, maxHp: BAY_HP };
  private core: WeakPoint = { x: 0, y: 78, hw: 26, hh: 20, hp: CORE_HP, maxHp: CORE_HP };
  private turretTimers = [1.2, 2.2];
  private dropTimer = 4;
  /** Hangar door 0 (shut) .. 1 (open). */
  private doorOpen = 0;
  private doorTimer = 2.5;
  private doorPhase: 'shut' | 'opening' | 'open' | 'closing' = 'shut';
  private launches = 0;
  private fanTimer = 2;
  private chargeTimer = 5;
  private charge: 'none' | 'warn' | 'rush' | 'back' = 'none';
  private chargeTime = 0;
  private chargeX = 0;
  private targetX: number;
  private flashUntil = 0;
  private hitShake = 0;
  /** Keep to one side for a while (letting the supply truck through). */
  private yieldX = 0;
  private yieldUntil = 0;
  private arenaLeft = 48;
  private arenaRight = 432;

  /** `health` scales every weak point; `rate` speeds up the attack timers (not the warnings). */
  constructor(scene: Phaser.Scene, x: number, env: BossEnv, health = 1, private rate = 1) {
    this.env = env;
    for (const p of [...this.turrets, this.bay, this.core]) p.hp = p.maxHp = Math.round(p.maxHp * health);
    this.x = x;
    this.targetX = x;
    this.y = -HALF_H - 20;
    const d = DEPTH.cars + 2;
    this.hull = scene.add.image(x, this.y, 'boss-hull').setDepth(d);
    this.turretImgs = this.turrets.map(() => scene.add.image(0, 0, 'boss-turret').setDepth(d + 1));
    this.door = scene.add.image(0, 0, 'boss-door').setDepth(d + 1);
    this.coreImg = scene.add.image(0, 0, 'boss-core').setDepth(d).setVisible(false);
    this.place();
  }

  get alive(): boolean {
    return this.state !== 'dying' && this.state !== 'dead';
  }

  get gone(): boolean {
    return this.state === 'dead';
  }

  /** 0..1 health across all three phases (for the HUD bar). */
  get health(): number {
    const total = this.turrets.reduce((a, t) => a + t.maxHp, 0) + this.bay.maxHp + this.core.maxHp;
    const left = this.turrets.reduce((a, t) => a + t.hp, 0) + this.bay.hp + this.core.hp;
    return Math.max(0, left / total);
  }

  /** Arena edges (screen x of the drivable road). */
  setArena(left: number, right: number): void {
    this.arenaLeft = left;
    this.arenaRight = right;
  }

  /** Hull rectangle for collisions with the player (screen space). */
  get rect(): { x: number; y: number; hw: number; hh: number } {
    return { x: this.x, y: this.y, hw: HALF_W - 6, hh: HALF_H - 6 };
  }

  /** Is it bearing down on the player (a phase 3 ram)? Contact hurts more. */
  get ramming(): boolean {
    return this.charge === 'rush';
  }

  update(dt: number, player: BossPlayer, now: number): void {
    this.t += dt;
    this.stateTime += dt;
    switch (this.state) {
      case 'enter':
        // Roar in from the top of the screen.
        this.y = Phaser.Math.Linear(-HALF_H - 20, cruiseY(), Phaser.Math.Easing.Cubic.Out(Math.min(1, this.stateTime / 3)));
        if (this.stateTime >= 3) this.setState('fight');
        break;
      case 'fight':
        this.move(dt, player);
        if (player.active) this.attack(dt, player);
        break;
      case 'break':
        // Between phases: blasts across the hull, then the next phase starts.
        this.move(dt, player);
        if (Math.random() < dt * 8) this.blast(0.5);
        if (this.stateTime > 1.8) this.setState('fight');
        break;
      case 'dying':
        this.x += Math.sin(this.t * 30) * 0.6;
        this.y += dt * 30;
        if (Math.random() < dt * 14) this.blast(0.7);
        if (this.stateTime > 3) {
          for (let i = 0; i < 6; i++) this.blast(1.4);
          this.env.shake(900, 0.03);
          this.env.sfx('explosion');
          this.setState('dead');
          this.env.defeated(this.x, this.y);
          this.destroy();
          return;
        }
        break;
      case 'dead':
        return;
    }
    this.updateDoor(dt);
    this.place(now);
  }

  // ---- movement --------------------------------------------------------

  private move(dt: number, player: BossPlayer): void {
    const minX = this.arenaLeft + HALF_W + 6;
    const maxX = this.arenaRight - HALF_W - 6;
    const swerve = this.phase === 3 ? 1.6 : this.phase === 2 ? 1.1 : 0.8;
    if (this.t < this.yieldUntil) {
      this.targetX = this.yieldX;
    } else if (this.charge === 'none' || this.charge === 'back') {
      // Weave across the road, leaning towards the player.
      const weave = Math.sin(this.t * 0.7 * swerve) * (maxX - minX) * 0.4;
      this.targetX = Phaser.Math.Clamp((minX + maxX) / 2 + weave * 0.7 + (player.x - (minX + maxX) / 2) * 0.35, minX, maxX);
    } else {
      this.targetX = this.chargeX;
    }
    const speed = this.phase === 3 ? 170 : 110;
    this.x += Phaser.Math.Clamp(this.targetX - this.x, -speed * dt, speed * dt);
    this.x = Phaser.Math.Clamp(this.x, minX, maxX);

    // Phase 3 rams: brake hard so the player runs up into it.
    let wantY = cruiseY() + Math.sin(this.t * 1.3) * 10;
    if (this.charge === 'rush') wantY = player.y - HALF_H - 10;
    else if (this.charge === 'warn') wantY = cruiseY() - 16;
    const vy = this.charge === 'rush' ? 520 : this.charge === 'back' ? 140 : 90;
    this.y += Phaser.Math.Clamp(wantY - this.y, -vy * dt, vy * dt);
    this.y = Math.min(this.y, GAME_HEIGHT - HALF_H - 40);
  }

  // ---- attacks ---------------------------------------------------------

  private attack(dt: number, player: BossPlayer): void {
    const fast = dt * this.rate;
    if (this.phase === 1) {
      this.turrets.forEach((tp, i) => {
        if (tp.hp <= 0) return;
        this.turretTimers[i] -= fast;
        if (this.turretTimers[i] <= 0) {
          this.turretTimers[i] = 2.1;
          const [tx, ty] = this.world(tp);
          const a = Math.atan2(player.y - ty, player.x - tx);
          for (const da of [-0.2, 0, 0.2]) {
            this.env.fire(tx + Math.cos(a) * 16, ty + Math.sin(a) * 16, Math.cos(a + da) * 300, Math.sin(a + da) * 300, da !== 0);
          }
        }
      });
      this.dropTimer -= fast;
      if (this.dropTimer <= 0) {
        this.dropTimer = 4.5;
        for (const off of [-40, 40]) this.env.dropBarrel(this.x + off + Phaser.Math.Between(-10, 10), this.y + HALF_H + 8);
      }
    } else if (this.phase === 2) {
      this.dropTimer -= fast;
      if (this.dropTimer <= 0) {
        this.dropTimer = 5;
        this.env.dropMine(this.x + Phaser.Math.Between(-50, 50), this.y + HALF_H + 8);
      }
    } else {
      // Phase 3: fans of shots from the core vents, mines, and rams.
      this.fanTimer -= fast;
      if (this.fanTimer <= 0 && this.charge === 'none') {
        this.fanTimer = 2.4;
        const [cx, cy] = this.world(this.core);
        for (let k = -3; k <= 3; k++) {
          const a = Math.PI / 2 + k * 0.22;
          this.env.fire(cx, cy + 18, Math.cos(a) * 260, Math.sin(a) * 260, k !== 0);
        }
      }
      this.dropTimer -= fast;
      if (this.dropTimer <= 0) {
        this.dropTimer = 3.6;
        this.env.dropMine(this.x + Phaser.Math.Between(-55, 55), this.y + HALF_H + 8);
      }
      this.updateCharge(dt, player);
    }
  }

  private updateCharge(dt: number, player: BossPlayer): void {
    this.chargeTime += dt;
    switch (this.charge) {
      case 'none':
        this.chargeTimer -= dt * this.rate;
        if (this.chargeTimer <= 0) {
          this.charge = 'warn';
          this.chargeTime = 0;
          this.chargeX = Phaser.Math.Clamp(player.x, this.arenaLeft + HALF_W + 6, this.arenaRight - HALF_W - 6);
          this.env.sfx('alarm');
        }
        break;
      case 'warn':
        if (this.chargeTime > 0.9) {
          this.charge = 'rush';
          this.chargeTime = 0;
        }
        break;
      case 'rush':
        if (this.chargeTime > 0.9) {
          this.charge = 'back';
          this.chargeTime = 0;
        }
        break;
      case 'back':
        if (this.chargeTime > 1.6) {
          this.charge = 'none';
          this.chargeTimer = Phaser.Math.FloatBetween(4.5, 6.5);
        }
        break;
    }
  }

  private updateDoor(dt: number): void {
    if (this.phase !== 2 || this.state !== 'fight') {
      this.doorOpen = Math.max(0, this.doorOpen - dt * 3);
      return;
    }
    this.doorTimer -= dt;
    switch (this.doorPhase) {
      case 'shut':
        if (this.doorTimer <= 0) {
          this.doorPhase = 'opening';
          this.env.sfx('alarm');
        }
        break;
      case 'opening':
        this.doorOpen = Math.min(1, this.doorOpen + dt * 2.5);
        if (this.doorOpen >= 1) {
          this.doorPhase = 'open';
          this.doorTimer = 3.2;
          this.launch();
        }
        break;
      case 'open':
        if (this.doorTimer <= 0) this.doorPhase = 'closing';
        break;
      case 'closing':
        this.doorOpen = Math.max(0, this.doorOpen - dt * 2.5);
        if (this.doorOpen <= 0) {
          this.doorPhase = 'shut';
          this.doorTimer = 3.4;
        }
        break;
    }
  }

  /** Send something out of the hangar: drones while there's room, otherwise a Bruiser. */
  private launch(): void {
    const [bx, by] = this.world(this.bay);
    this.env.sfx('launch');
    if (this.launches % 2 === 0 && this.env.droneCount() < 2) this.env.launchDrone(bx, by);
    else this.env.launchRammer(bx, by + 30);
    this.launches++;
  }

  // ---- taking hits -----------------------------------------------------

  /** Screen position of a weak point. */
  private world(p: WeakPoint): [number, number] {
    return [this.x + p.x, this.y + p.y];
  }

  /** The weak point currently open to fire, if any. */
  private weakPoints(): WeakPoint[] {
    if (this.state !== 'fight') return [];
    if (this.phase === 1) return this.turrets.filter((t) => t.hp > 0);
    if (this.phase === 2) return this.doorOpen > 0.6 ? [this.bay] : [];
    return [this.core];
  }

  private inside(p: WeakPoint, x: number, y: number, pad: number): boolean {
    const [wx, wy] = this.world(p);
    return Math.abs(x - wx) < p.hw + pad && Math.abs(y - wy) < p.hh + pad;
  }

  /** A player bullet at screen (x, y). Returns true if it hit the boss at all. */
  bulletAt(x: number, y: number): boolean {
    if (!this.alive || this.state === 'enter') return false;
    for (const p of this.weakPoints()) {
      // Shots come from behind: anything climbing a weak point's column from
      // the rear edge reaches it (the rear plating doesn't shield it).
      const [wx, wy] = this.world(p);
      if (Math.abs(x - wx) < p.hw + 2 && y > wy - p.hh - 2 && y < this.y + HALF_H + 4) {
        this.damage(p, BULLET_DAMAGE);
        this.env.sparks(x, y);
        return true;
      }
    }
    if (Math.abs(x - this.x) < HALF_W - 4 && Math.abs(y - this.y) < HALF_H - 4) {
      // Bounced off the armor.
      if (Math.random() < 0.3) this.env.sparks(x, y);
      return true;
    }
    return false;
  }

  /** Where a homing missile should aim (screen), or null if nothing is open. */
  get aim(): { x: number; y: number } | null {
    const p = this.weakPoints()[0];
    if (!p) return null;
    const [x, y] = this.world(p);
    return { x, y };
  }

  /** A missile at screen (x, y). Returns true if it struck the boss. */
  missileAt(x: number, y: number): boolean {
    if (!this.alive || this.state === 'enter') return false;
    for (const p of this.weakPoints()) {
      if (this.inside(p, x, y, 8)) {
        this.damage(p, MISSILE_DAMAGE);
        this.env.explosion(x, y, 0.6);
        return true;
      }
    }
    if (Math.abs(x - this.x) < HALF_W && Math.abs(y - this.y) < HALF_H) {
      this.env.explosion(x, y, 0.4);
      return true;
    }
    return false;
  }

  private damage(p: WeakPoint, amount: number): void {
    p.hp = Math.max(0, p.hp - amount);
    this.flashUntil = this.t + 0.06;
    this.hitShake = 0.08;
    this.env.sfx('hit');
    if (p.hp > 0) return;

    if (this.phase === 1) {
      const [tx, ty] = this.world(p);
      this.env.explosion(tx, ty, 0.9);
      this.env.shake(250, 0.012);
      if (this.turrets.every((t) => t.hp <= 0)) this.nextPhase();
    } else if (this.phase === 2) {
      this.nextPhase();
    } else {
      this.setState('dying');
      this.env.shake(600, 0.02);
    }
  }

  private nextPhase(): void {
    this.phase++;
    this.setState('break');
    this.dropTimer = 3;
    this.doorPhase = 'shut';
    this.doorTimer = 1.5;
    this.charge = 'none';
    this.chargeTimer = 4;
    this.blast(1.1);
    this.env.shake(500, 0.018);
    this.env.sfx('explosion');
    this.env.phaseChanged(this.phase);
    if (this.phase === 3) {
      // A supply run before the last stand, down the lane furthest from the boss.
      const mid = (this.arenaLeft + this.arenaRight) / 2;
      const right = this.x > mid;
      this.yieldX = right ? 1e4 : -1e4; // clamped to the arena edge
      this.yieldUntil = this.t + 5;
      this.env.callSupply(right ? this.arenaLeft + 40 : this.arenaRight - 40);
    }
  }

  private blast(scale: number): void {
    this.env.explosion(
      this.x + Phaser.Math.Between(-HALF_W + 10, HALF_W - 10),
      this.y + Phaser.Math.Between(-HALF_H + 10, HALF_H - 10),
      scale * Phaser.Math.FloatBetween(0.5, 1),
    );
  }

  private setState(s: State): void {
    this.state = s;
    this.stateTime = 0;
  }

  // ---- drawing ---------------------------------------------------------

  private place(now = 0): void {
    this.hitShake = Math.max(0, this.hitShake - 1 / 60);
    const jx = this.hitShake > 0 ? Phaser.Math.Between(-2, 2) : 0;
    const x = this.x + jx;
    const y = this.y;
    this.hull.setPosition(x, y);
    const flash = this.t < this.flashUntil;
    const warn = this.charge === 'warn' && Math.floor(now / 90) % 2 === 0;
    if (flash) this.hull.setTint(0xffffff);
    else if (warn) this.hull.setTint(0xff6a5a);
    else if (this.state === 'dying') this.hull.setTint(Math.floor(now / 70) % 2 ? 0xff8a4a : 0x8a8a8a);
    else this.hull.clearTint();

    this.turrets.forEach((tp, i) => {
      const img = this.turretImgs[i];
      img.setPosition(x + tp.x, y + tp.y);
      if (tp.hp <= 0) img.setTexture('boss-turret-wreck').setRotation(0);
      else img.setRotation(Math.sin(this.t * 1.5 + i) * 0.5);
      img.setVisible(this.phase === 1 || tp.hp <= 0);
    });
    // Phase 3 blows the hangar open to expose the core.
    this.coreImg.setVisible(this.phase >= 3).setPosition(x + this.core.x, y + this.core.y);
    if (this.phase >= 3) this.coreImg.setAlpha(0.75 + 0.25 * Math.sin(this.t * 8));
    this.door
      .setVisible(this.phase < 3)
      .setPosition(x + this.bay.x, y + this.bay.y - (this.bay.hh * this.doorOpen))
      .setScale(1, Math.max(0.05, 1 - this.doorOpen * 0.95));
    this.door.setTint(this.phase === 2 && this.doorPhase !== 'shut' ? 0xffd0a0 : 0xffffff);
  }

  /** Glowing points for the night overlay: tail lights, the core, open bay. */
  forEachLight(cb: (x: number, y: number, r: number) => void): void {
    if (this.gone) return;
    // Its own work lights, so it reads at night.
    cb(this.x, this.y, 120);
    cb(this.x - HALF_W + 22, this.y + HALF_H - 16, 18);
    cb(this.x + HALF_W - 22, this.y + HALF_H - 16, 18);
    cb(this.x, this.y - HALF_H + 10, 60);
    if (this.phase >= 3 || this.doorOpen > 0.3) cb(this.x, this.y + this.core.y, 50);
    if (this.phase === 1) for (const t of this.turrets) if (t.hp > 0) cb(this.x + t.x, this.y + t.y, 26);
  }

  destroy(): void {
    this.hull.destroy();
    this.turretImgs.forEach((i) => i.destroy());
    this.door.destroy();
    this.coreImg.destroy();
  }
}
