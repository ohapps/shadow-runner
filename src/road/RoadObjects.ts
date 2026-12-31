import Phaser from 'phaser';
import { DEPTH, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { newSample, Road } from './Road';
import type { RoadObjectKind, RoadObjectSpec } from './pieces';

interface ActiveObject {
  kind: RoadObjectKind;
  w: number;
  sprite: Phaser.GameObjects.Image;
  /** Oil patches only affect the car once. */
  used: boolean;
  /** Oil dropped by the player's oil-slick special (the player is immune to it). */
  playerMade: boolean;
}

/** 'slick' is oil the player dropped, so wrecks it causes are the player's doing. */
export type HazardHit = 'barrier' | 'mine' | 'oil' | 'slick' | null;

/** Collision half-extents for hazards (world px). */
const HIT: Partial<Record<RoadObjectKind, { hw: number; hh: number }>> = {
  barrier: { hw: 12, hh: 6 },
  oil: { hw: 13, hh: 8 },
  mine: { hw: 9, hh: 9 },
  barrel: { hw: 9, hh: 9 },
};

/** Hazards that block the way (AI steers around them; touching one is fatal). */
const SOLID = (k: RoadObjectKind) => k === 'barrier' || k === 'mine' || k === 'barrel';

/**
 * Spawns roadside signs and on-road hazards emitted by the road generator,
 * scrolls them with the world, and reports collisions with the player.
 */
export class RoadObjects {
  private scene: Phaser.Scene;
  private road: Road;
  private pending: RoadObjectSpec[] = [];
  private active: ActiveObject[] = [];
  private pools = new Map<string, Phaser.GameObjects.Image[]>();
  private scratch = newSample();
  /** Called when a mine goes off at screen x, world w. */
  onMine?: (x: number, w: number) => void;
  /** The player smashed a barrier at (x, w). */
  onSmash?: (x: number, w: number) => void;

  constructor(scene: Phaser.Scene, road: Road) {
    this.scene = scene;
    this.road = road;
  }

  update(distance: number): void {
    const fresh = this.road.takeObjects();
    if (fresh.length) {
      this.pending.push(...fresh);
      this.pending.sort((a, b) => a.w - b.w);
    }

    const topWorld = Road.worldAt(-40, distance);
    const bottomWorld = Road.worldAt(GAME_HEIGHT + 40, distance);

    while (this.pending.length && this.pending[0].w <= topWorld) {
      const spec = this.pending.shift()!;
      if (spec.w < bottomWorld) continue; // already scrolled past (e.g. after a debug skip)
      this.spawn(spec);
    }

    for (let i = this.active.length - 1; i >= 0; i--) {
      const o = this.active[i];
      if (o.w < bottomWorld) {
        this.release(i);
        continue;
      }
      o.sprite.y = Road.screenAt(o.w, distance);
      if (o.kind === 'mine') o.sprite.setScale(1 + 0.06 * Math.sin(o.w * 0.05 + this.scene.time.now * 0.004));
    }
  }

  /** Screen positions of mines (for their warning lights at night). */
  get mines(): Array<{ x: number; y: number }> {
    return this.active.filter((o) => o.kind === 'mine').map((o) => ({ x: o.sprite.x, y: o.sprite.y }));
  }

  /** A bullet at (x, w): detonate any mine it touches. Returns true on a hit. */
  shootMine(x: number, w: number): boolean {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const o = this.active[i];
      if (o.kind !== 'mine') continue;
      if (Math.abs(o.w - w) < 12 && Math.abs(o.sprite.x - x) < 11) {
        this.detonate(i);
        return true;
      }
    }
    return false;
  }

  private detonate(index: number): void {
    const o = this.active[index];
    const x = o.sprite.x;
    const w = o.w;
    this.release(index);
    this.onMine?.(x, w);
  }

  private spawn(spec: RoadObjectSpec): void {
    const r = this.road.sample(spec.w);
    let x: number;
    let depth: number = DEPTH.scenery;

    if (spec.kind.startsWith('sign-')) {
      const gap = 30;
      x = spec.side === 'left' ? r.outerLeft - gap : r.outerRight + gap;
      if (x < 14) x = r.outerRight + gap;
      if (x > GAME_WIDTH - 14) x = r.outerLeft - gap;
      depth = DEPTH.scenery + 1;
    } else {
      const frac = spec.frac ?? 0.5;
      x = r.outerLeft + (r.outerRight - r.outerLeft) * frac;
      depth = spec.kind === 'oil' ? DEPTH.ground + 1 : spec.kind === 'mine' ? DEPTH.ground + 2 : DEPTH.cars - 1;
    }

    const sprite = this.acquire(spec.kind).setPosition(x, 0).setDepth(depth).setVisible(true);
    sprite.setRotation(spec.kind === 'oil' ? (spec.w % 7) * 0.4 : 0);
    this.active.push({ kind: spec.kind, w: spec.w, sprite, used: false, playerMade: false });
  }

  /** Drop a drum or mine on the road at screen x, world w (the boss's deck drops). */
  drop(kind: 'barrel' | 'mine', x: number, w: number): void {
    const sprite = this.acquire(kind).setPosition(x, 0).setDepth(kind === 'mine' ? DEPTH.ground + 2 : DEPTH.cars - 1).setVisible(true);
    sprite.setRotation(0);
    this.active.push({ kind, w, sprite, used: false, playerMade: false });
  }

  /** Remove every hazard (the boss arena is cleared for the victory lap). */
  clearAll(): void {
    for (let i = this.active.length - 1; i >= 0; i--) this.release(i);
    this.pending = [];
  }

  /** Oil-slick special: drop a patch at screen x, world w. */
  addSlick(x: number, w: number): void {
    const sprite = this.acquire('oil').setPosition(x, 0).setDepth(DEPTH.ground + 1).setVisible(true);
    sprite.setRotation(Math.random() * Math.PI);
    this.active.push({ kind: 'oil', w, sprite, used: false, playerMade: true });
  }

  /**
   * Check the player's footprint (centre x, world w, half extents) against
   * hazards. Returns the most serious hit this frame.
   */
  collide(x: number, w: number, halfW: number, halfH: number): HazardHit {
    let result: HazardHit = null;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const o = this.active[i];
      const hit = HIT[o.kind];
      if (!hit || o.used || o.playerMade) continue;
      if (Math.abs(o.w - w) > hit.hh + halfH) continue;
      if (Math.abs(o.sprite.x - x) > hit.hw + halfW) continue;
      if (o.kind === 'barrier' || o.kind === 'barrel') {
        // The player smashes through barriers and drums (taking damage for it).
        const bx = o.sprite.x;
        const bw = o.w;
        this.release(i);
        this.onSmash?.(bx, bw);
        return 'barrier';
      }
      if (o.kind === 'mine') {
        this.detonate(i);
        return 'mine';
      }
      if (o.kind === 'oil') {
        o.used = true;
        result = 'oil';
      }
    }
    return result;
  }

  /** Hazard test for AI vehicles. Unlike `collide`, oil is never used up. */
  hitTest(x: number, w: number, halfW: number, halfH: number): HazardHit {
    let result: HazardHit = null;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const o = this.active[i];
      const hit = HIT[o.kind];
      if (!hit) continue;
      if (Math.abs(o.w - w) > hit.hh + halfH) continue;
      if (Math.abs(o.sprite.x - x) > hit.hw + halfW) continue;
      if (o.kind === 'barrier' || o.kind === 'barrel') return 'barrier';
      if (o.kind === 'mine') {
        this.detonate(i);
        return 'mine';
      }
      if (result !== 'slick') result = o.playerMade ? 'slick' : 'oil';
    }
    return result;
  }

  /**
   * Is there a barrier within `ahead` world units in front of (x, w) that a
   * vehicle of half-width `halfW` would hit? Includes barriers not yet spawned.
   */
  barrierAhead(x: number, w: number, ahead: number, halfW: number): boolean {
    const reach = halfW + (HIT.barrier?.hw ?? 12) + 6;
    for (const o of this.active) {
      if (!SOLID(o.kind) || o.w < w || o.w > w + ahead) continue;
      if (Math.abs(o.sprite.x - x) < reach) return true;
    }
    for (const p of this.pending) {
      if (p.w > w + ahead) break; // sorted by w
      if (!SOLID(p.kind) || p.w < w) continue;
      const r = this.road.sample(p.w, this.scratch);
      const bx = r.outerLeft + (r.outerRight - r.outerLeft) * (p.frac ?? 0.5);
      if (Math.abs(bx - x) < reach) return true;
    }
    return false;
  }

  /** Remove hazards near world `w` so a respawning player isn't instantly hit. */
  clearNear(w: number, behind: number, ahead: number): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const o = this.active[i];
      if (HIT[o.kind] && o.w > w - behind && o.w < w + ahead) this.release(i);
    }
    this.pending = this.pending.filter((p) => !(HIT[p.kind] && p.w > w - behind && p.w < w + ahead));
  }

  private acquire(key: string): Phaser.GameObjects.Image {
    const pool = this.pools.get(key);
    return pool?.pop() ?? this.scene.add.image(0, 0, key);
  }

  private release(index: number): void {
    const o = this.active[index];
    o.sprite.setVisible(false);
    let pool = this.pools.get(o.kind);
    if (!pool) {
      pool = [];
      this.pools.set(o.kind, pool);
    }
    pool.push(o.sprite);
    this.active.splice(index, 1);
  }
}
