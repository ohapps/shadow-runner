import Phaser from 'phaser';
import { DEPTH, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { Road } from './Road';
import type { RoadObjectKind, RoadObjectSpec } from './pieces';

interface ActiveObject {
  kind: RoadObjectKind;
  w: number;
  sprite: Phaser.GameObjects.Image;
  /** Oil patches only affect the car once. */
  used: boolean;
}

export type HazardHit = 'barrier' | 'oil' | null;

/** Collision half-extents for hazards (world px). */
const HIT: Partial<Record<RoadObjectKind, { hw: number; hh: number }>> = {
  barrier: { hw: 12, hh: 6 },
  oil: { hw: 13, hh: 8 },
};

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
    }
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
      depth = spec.kind === 'oil' ? DEPTH.ground + 1 : DEPTH.cars - 1;
    }

    const sprite = this.acquire(spec.kind).setPosition(x, 0).setDepth(depth).setVisible(true);
    sprite.setRotation(spec.kind === 'oil' ? (spec.w % 7) * 0.4 : 0);
    this.active.push({ kind: spec.kind, w: spec.w, sprite, used: false });
  }

  /**
   * Check the player's footprint (centre x, world w, half extents) against
   * hazards. Returns the most serious hit this frame.
   */
  collide(x: number, w: number, halfW: number, halfH: number): HazardHit {
    let result: HazardHit = null;
    for (const o of this.active) {
      const hit = HIT[o.kind];
      if (!hit || o.used) continue;
      if (Math.abs(o.w - w) > hit.hh + halfH) continue;
      if (Math.abs(o.sprite.x - x) > hit.hw + halfW) continue;
      if (o.kind === 'barrier') return 'barrier';
      if (o.kind === 'oil') {
        o.used = true;
        result = 'oil';
      }
    }
    return result;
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
