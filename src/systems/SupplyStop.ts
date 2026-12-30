import Phaser from 'phaser';
import { PLAYER, PLAYER_ANCHOR_Y } from '../config';
import type { PlayerCar } from '../entities/PlayerCar';
import type { Vehicle } from '../entities/Vehicle';
import { Road } from '../road/Road';

type Phase = 'enter' | 'pullover' | 'stopped' | 'exit' | 'swing';

/** Seconds per phase. */
const TIME: Record<Phase, number> = {
  enter: 0.6, // car drives up the ramp into the trailer
  pullover: 2.1, // truck steers to the roadside and brakes to a stop
  stopped: 0.35, // ramp drops
  exit: 0.75, // car rolls back down the ramp
  swing: 0.45, // car pulls out beside the truck
};

/** Where the truck sits on screen while the camera follows it. */
const TRUCK_SCREEN_Y = 515;
/** Car centre relative to the truck centre when fully inside the trailer. */
const INSIDE = 4;
/** Truck body half-length (rear doors are this far behind its centre). */
const TRUCK_REAR = 42;
/** Speed the car pulls away at once control returns. */
const RELEASE_SPEED = PLAYER.cruiseSpeed * 0.55;

export interface SupplyStopHooks {
  /** Truck has stopped and the ramp is down. */
  rampDown: () => void;
  /** Car is back on the road: hand out the special and resume play. */
  done: (x: number, w: number) => void;
}

/**
 * The supply-truck stop, played as a short cutscene:
 * the car drives into the trailer, the truck pulls over to the roadside and
 * stops, the ramp drops and the car backs out beside it with its new weapon.
 *
 * While it runs the camera follows the truck, the player has no control and
 * can't be hurt. GameScene asks for the scroll distance each frame.
 */
export class SupplyStop {
  private phase: Phase = 'enter';
  private t = 0;
  private startOffset: number;
  private startScreenY: number;
  private startSpeed: number;
  private startX = 0;
  private parkX = 0;
  private exitX = 0;
  /** Camera distance, driven by the truck while the stop runs. */
  distance: number;
  finished = false;

  constructor(
    private readonly truck: Vehicle,
    private readonly player: PlayerCar,
    private readonly road: Road,
    distance: number,
    private readonly hooks: SupplyStopHooks,
  ) {
    this.distance = distance;
    const truckY = Road.screenAt(truck.w, distance);
    this.startOffset = player.y - truckY;
    this.startScreenY = truckY;
    this.startSpeed = Math.max(truck.speed, 120);
    truck.scripted = true;
    truck.rampOverride = true;
    truck.vx = 0;
    truck.knockVx = 0;
    player.beginLoading();
    player.sprite.x = truck.x;
  }

  /** Advance the cutscene. Returns how far the camera moved this frame. */
  update(dt: number): number {
    if (this.finished) return 0;
    const truck = this.truck;
    this.t += dt;
    const k = Math.min(1, this.t / TIME[this.phase]);

    // Truck motion.
    if (this.phase === 'enter') {
      truck.speed = this.startSpeed;
    } else if (this.phase === 'pullover') {
      // Brake evenly to a stop while easing over to the roadside.
      truck.speed = this.startSpeed * (1 - k);
      truck.x = Phaser.Math.Linear(this.startX, this.parkX, easeInOut(k));
    } else {
      truck.speed = 0;
    }
    truck.w += truck.speed * dt;

    // Camera: keep the truck near a fixed screen height.
    const camK = this.phase === 'enter' ? easeInOut(k) : 1;
    const screenY = Phaser.Math.Linear(this.startScreenY, TRUCK_SCREEN_Y, camK);
    const newDistance = truck.w - (PLAYER_ANCHOR_Y - screenY);
    const moved = Math.max(0, newDistance - this.distance);
    this.distance += moved;
    const truckY = Road.screenAt(truck.w, this.distance);

    // Car position relative to the truck.
    const p = this.player;
    const outside = TRUCK_REAR + p.sprite.height / 2 + 6;
    let offset = INSIDE;
    let carX = truck.x;
    let lean = 0;
    if (this.phase === 'enter') offset = Phaser.Math.Linear(this.startOffset, INSIDE, easeInOut(k));
    else if (this.phase === 'exit') offset = Phaser.Math.Linear(INSIDE, outside, easeInOut(k));
    else if (this.phase === 'swing') {
      offset = outside;
      carX = Phaser.Math.Linear(truck.x, this.exitX, easeInOut(k));
      lean = Math.sin(k * Math.PI) * -0.22 * Math.sign(truck.x - this.exitX || 1);
    }
    p.sprite.setPosition(carX, truckY + offset).setRotation(lean);
    this.cropInside(truckY);

    if (k >= 1) this.nextPhase();
    return moved;
  }

  /** Hide the part of the car that is inside the trailer. */
  private cropInside(truckY: number): void {
    const s = this.player.sprite;
    const h = s.height;
    const top = Phaser.Math.Clamp(truckY + TRUCK_REAR - (s.y - h / 2), 0, h);
    s.setVisible(top < h - 1);
    if (top > 0) s.setCrop(0, top, s.width, h - top);
    else s.setCrop();
  }

  private nextPhase(): void {
    const truck = this.truck;
    this.t = 0;
    switch (this.phase) {
      case 'enter': {
        this.phase = 'pullover';
        truck.rampOverride = false;
        this.startX = truck.x;
        // Stop where the truck will be once it has braked to a halt.
        const stopW = truck.w + this.startSpeed * TIME.pullover * 0.5;
        const span = this.spanAt(truck.x, stopW);
        this.parkX = span.right - truck.hw + 3;
        this.exitX = Phaser.Math.Clamp(this.parkX - truck.hw - 26, span.left + 16, span.right - 16);
        break;
      }
      case 'pullover':
        this.phase = 'stopped';
        truck.rampOverride = true;
        this.hooks.rampDown();
        break;
      case 'stopped':
        this.phase = 'exit';
        break;
      case 'exit':
        this.phase = 'swing';
        // Re-check the road now that the truck has stopped.
        {
          const span = this.spanAt(truck.x, truck.w);
          this.exitX = Phaser.Math.Clamp(truck.x - truck.hw - 26, span.left + 16, span.right - 16);
        }
        break;
      case 'swing': {
        this.finished = true;
        truck.scripted = false;
        truck.parked = true;
        truck.rampOverride = false;
        const p = this.player;
        p.release(p.x, p.y, RELEASE_SPEED, 1600);
        this.hooks.done(p.x, Road.worldAt(p.y, this.distance));
        break;
      }
    }
  }

  /** The drivable span (fork branch) nearest to x at world position w. */
  private spanAt(x: number, w: number): { left: number; right: number } {
    const r = this.road.sample(w);
    let best = r.spans[0];
    let bestDist = Infinity;
    for (let i = 0; i < r.count; i++) {
      const s = r.spans[i];
      const d = x < s.left ? s.left - x : x > s.right ? x - s.right : 0;
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return { left: best.left, right: best.right };
  }
}

function easeInOut(k: number): number {
  return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
}
