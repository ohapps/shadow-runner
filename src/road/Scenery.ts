import Phaser from 'phaser';
import { DEPTH, GAME_HEIGHT, GAME_WIDTH, ROAD } from '../config';
import { Road } from './Road';
import { zoneAt } from './zones';

interface Prop {
  sprite: Phaser.GameObjects.Image;
  world: number;
}


/**
 * Roadside decoration (trees, bushes, rocks) spawned ahead of the camera on
 * whatever grass is available (both verges and fork medians) and recycled
 * once it scrolls off the bottom. Nothing is placed over water.
 */
export class Scenery {
  private scene: Phaser.Scene;
  private road: Road;
  private props: Prop[] = [];
  private pool: Phaser.GameObjects.Image[] = [];
  private nextWorld = 0;
  private rng: Phaser.Math.RandomDataGenerator;

  constructor(scene: Phaser.Scene, road: Road, seed: string) {
    this.scene = scene;
    this.road = road;
    this.rng = new Phaser.Math.RandomDataGenerator([seed]);
  }

  update(distance: number): void {
    const topWorld = Road.worldAt(-60, distance);
    const bottomWorld = Road.worldAt(GAME_HEIGHT + 60, distance);

    if (this.nextWorld < bottomWorld) this.nextWorld = bottomWorld;
    while (this.nextWorld < topWorld) {
      this.spawnRow(this.nextWorld);
      this.nextWorld += this.rng.between(18, 46);
    }

    for (let i = this.props.length - 1; i >= 0; i--) {
      const p = this.props[i];
      if (p.world < bottomWorld) {
        p.sprite.setVisible(false);
        this.pool.push(p.sprite);
        this.props.splice(i, 1);
        continue;
      }
      p.sprite.y = Road.screenAt(p.world, distance);
    }
  }

  private spawnRow(world: number): void {
    const r = this.road.sample(world);
    if (r.water || r.shore) return;

    const gap = ROAD.shoulder + 18;
    // Candidate grass intervals: [min, max, isMedian]
    const intervals: Array<[number, number, boolean]> = [];
    if (r.outerLeft - gap > 12) intervals.push([8, r.outerLeft - gap, false]);
    if (r.outerRight + gap < GAME_WIDTH - 12) intervals.push([r.outerRight + gap, GAME_WIDTH - 8, false]);
    if (r.count === 2) {
      const lo = r.spans[0].right + ROAD.shoulder + 12;
      const hi = r.spans[1].left - ROAD.shoulder - 12;
      if (hi - lo > 8) intervals.push([lo, hi, true]);
    }
    if (intervals.length === 0) return;

    // Weight by interval width so narrow verges get fewer props.
    const total = intervals.reduce((acc, [a, b]) => acc + (b - a), 0);
    let roll = this.rng.frac() * total;
    let chosen = intervals[0];
    for (const iv of intervals) {
      roll -= iv[1] - iv[0];
      if (roll <= 0) {
        chosen = iv;
        break;
      }
    }

    const [min, max, isMedian] = chosen;
    const zone = zoneAt(world);
    let key = this.rng.pick(isMedian ? zone.medianProps : zone.props);
    let x = this.rng.realInRange(min, max);
    // Reeds line river banks (not in the snow).
    if (r.surface === 'water' && zone.grip > 0.7 && this.rng.frac() < 0.45) {
      key = 'reeds';
      const nearMax = min < 20 || (isMedian && this.rng.frac() < 0.5);
      x = nearMax ? max - this.rng.realInRange(0, 10) : min + this.rng.realInRange(0, 10);
    }
    const sprite = this.pool.pop() ?? this.scene.add.image(0, 0, key).setDepth(DEPTH.scenery);
    sprite
      .setTexture(key)
      .setVisible(true)
      .setPosition(x, 0)
      .setAngle(this.rng.between(0, 3) * (key.startsWith('container') ? 180 : 90))
      .setScale(isMedian ? this.rng.realInRange(0.7, 0.95) : this.rng.realInRange(0.8, 1.25));
    this.props.push({ sprite, world });
  }
}
