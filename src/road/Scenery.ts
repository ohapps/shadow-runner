import Phaser from 'phaser';
import { DEPTH, GAME_HEIGHT, GAME_WIDTH, ROAD } from '../config';
import { Road } from './Road';

interface Prop {
  sprite: Phaser.GameObjects.Image;
  world: number;
}

const KINDS = ['tree', 'tree', 'tree', 'bush', 'bush', 'rock'];

/**
 * Roadside decoration (trees, bushes, rocks) spawned ahead of the camera
 * and recycled once it scrolls off the bottom. Purely visual for now.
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
    const side = this.rng.frac() < 0.5 ? -1 : 1;
    const gap = ROAD.shoulder + 18;
    let x: number;
    if (side < 0) {
      const max = r.left - gap;
      if (max < 12) return;
      x = this.rng.realInRange(8, max);
    } else {
      const min = r.right + gap;
      if (min > GAME_WIDTH - 12) return;
      x = this.rng.realInRange(min, GAME_WIDTH - 8);
    }

    const key = this.rng.pick(KINDS);
    const sprite = this.pool.pop() ?? this.scene.add.image(0, 0, key).setDepth(DEPTH.scenery);
    sprite
      .setTexture(key)
      .setVisible(true)
      .setPosition(x, 0)
      .setAngle(this.rng.between(0, 3) * 90)
      .setScale(this.rng.realInRange(0.8, 1.25));
    this.props.push({ sprite, world });
  }
}
