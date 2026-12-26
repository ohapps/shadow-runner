import Phaser from 'phaser';
import { COLORS, DEPTH, GAME_HEIGHT, GAME_WIDTH, PLAYER_ANCHOR_Y, ROAD } from '../config';

export interface RoadSlice {
  center: number;
  halfWidth: number;
  left: number;
  right: number;
}

/**
 * Phase 1 road: a single continuous ribbon whose center and width are smooth
 * functions of world distance. Phase 2 will replace `sample()` with a
 * chunk-based generator (forks, bridges, narrows) behind the same interface.
 *
 * Coordinates: world `w` increases in the direction of travel. The camera
 * position `distance` is the world coordinate at the player's anchor line.
 * screenY = PLAYER_ANCHOR_Y - (w - distance)
 */
export class Road {
  private gfx: Phaser.GameObjects.Graphics;
  private seed: number;
  private out: RoadSlice = { center: 0, halfWidth: 0, left: 0, right: 0 };

  constructor(scene: Phaser.Scene, seed = Math.random() * 1000) {
    this.seed = seed;
    this.gfx = scene.add.graphics().setDepth(DEPTH.ground);
  }

  /** World coordinate visible at a given screen Y. */
  static worldAt(screenY: number, distance: number): number {
    return distance + (PLAYER_ANCHOR_Y - screenY);
  }

  static screenAt(world: number, distance: number): number {
    return PLAYER_ANCHOR_Y - (world - distance);
  }

  /** Road shape at world coordinate `w`. Returned object is reused. */
  sample(w: number, target: RoadSlice = this.out): RoadSlice {
    const s = this.seed;
    // Fade curves/width changes in after the straight starting stretch.
    const t = Phaser.Math.Clamp((w - ROAD.straightStart) / 1200, 0, 1);
    const ease = t * t * (3 - 2 * t);

    const curve =
      Math.sin(w / 950 + s) * 70 + Math.sin(w / 2300 + s * 1.7) * 55 + Math.sin(w / 420 + s * 3.1) * 10;

    const midHalf = (ROAD.minHalfWidth + ROAD.maxHalfWidth) / 2;
    const span = (ROAD.maxHalfWidth - ROAD.minHalfWidth) / 2;
    const widthWave = Math.sin(w / 1700 + s * 0.6) * 0.75 + Math.sin(w / 650 + s * 2.3) * 0.25;
    const halfWidth = midHalf + 15 + (widthWave * span - 15) * ease;

    const maxOffset = GAME_WIDTH / 2 - halfWidth - ROAD.margin;
    const center = GAME_WIDTH / 2 + Phaser.Math.Clamp(curve * ease, -maxOffset, maxOffset);

    target.center = center;
    target.halfWidth = halfWidth;
    target.left = center - halfWidth;
    target.right = center + halfWidth;
    return target;
  }

  /** Is world point (x, w) on drivable surface? `pad` shrinks the road for car width. */
  isOnRoad(x: number, w: number, pad = 0): boolean {
    const r = this.sample(w);
    return x - pad >= r.left && x + pad <= r.right;
  }

  draw(distance: number): void {
    const g = this.gfx;
    g.clear();

    const strip = ROAD.stripHeight;
    const slice: RoadSlice = { center: 0, halfWidth: 0, left: 0, right: 0 };

    // grass base
    g.fillStyle(COLORS.grass);
    g.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Align strips to world space so patterns scroll with the road.
    const topWorld = Road.worldAt(0, distance);
    const firstStripWorld = Math.ceil(topWorld / strip) * strip;

    for (let w = firstStripWorld; ; w -= strip) {
      const y = Road.screenAt(w, distance);
      if (y > GAME_HEIGHT) break;

      const r = this.sample(w, slice);
      const band = Math.floor(w / strip);

      // grass banding
      if (Math.floor(w / 64) % 2 === 0) {
        g.fillStyle(COLORS.grassDark);
        g.fillRect(0, y, GAME_WIDTH, strip);
      }

      // asphalt
      g.fillStyle(band % 10 < 5 ? COLORS.road : COLORS.roadDark);
      g.fillRect(r.left, y, r.halfWidth * 2, strip);

      // curbs (alternating red/white every 3 strips)
      g.fillStyle(Math.floor(w / (strip * 3)) % 2 === 0 ? COLORS.curbA : COLORS.curbB);
      g.fillRect(r.left - ROAD.shoulder, y, ROAD.shoulder, strip);
      g.fillRect(r.right, y, ROAD.shoulder, strip);

      // lane dashes: lanes roughly 60px wide
      const lanes = Math.max(2, Math.round((r.halfWidth * 2) / 60));
      if (Math.floor(w / (strip * 4)) % 2 === 0) {
        g.fillStyle(COLORS.laneLine);
        for (let i = 1; i < lanes; i++) {
          const lx = r.left + (r.halfWidth * 2 * i) / lanes;
          g.fillRect(Math.round(lx) - 1, y, 3, strip);
        }
      }
    }
  }

  destroy(): void {
    this.gfx.destroy();
  }
}
