import Phaser from 'phaser';
import { COLORS, DEPTH, GAME_HEIGHT, GAME_WIDTH, PLAYER_ANCHOR_Y, ROAD } from '../config';
import {
  buildPiece,
  chooseKind,
  type Piece,
  type PieceKind,
  type RoadObjectSpec,
  type RoadState,
  SHAPE,
  smoothstep,
} from './pieces';
import { zoneForStrip } from './zones';

/** What the drivable span is made of. */
export type Surface = 'road' | 'ramp' | 'water';

export interface Span {
  left: number;
  right: number;
}

/** Road cross-section at one world coordinate. Returned objects are reused. */
export interface RoadSample {
  /** 1 normally, 2 inside a fork. */
  count: number;
  spans: [Span, Span];
  outerLeft: number;
  outerRight: number;
  /** Open water under a bridge (the whole width, not drivable). */
  water: boolean;
  shore: boolean;
  /** Drivable surface: asphalt, a boat-launch ramp, or river water. */
  surface: Surface;
  kind: PieceKind;
  /** 0..1 progress through the current piece. */
  t: number;
}

export function newSample(): RoadSample {
  return {
    count: 1,
    spans: [
      { left: 0, right: 0 },
      { left: 0, right: 0 },
    ],
    outerLeft: 0,
    outerRight: 0,
    water: false,
    shore: false,
    surface: 'road',
    kind: 'straight',
    t: 0,
  };
}

/** How far ahead of the top of the screen pieces are generated. */
const LOOKAHEAD = 1600;
/** Difficulty approaches 1 with this world-distance time constant (63% at this distance). */
const DIFFICULTY_SCALE = 45000;

/**
 * Chunk-based road. Pieces are generated lazily ahead of the camera and
 * discarded once they scroll away behind it.
 *
 * Coordinates: world `w` increases in the direction of travel. The camera
 * position `distance` is the world coordinate at the player's anchor line.
 * screenY = PLAYER_ANCHOR_Y - (w - distance)
 */
export class Road {
  private gfx: Phaser.GameObjects.Graphics;
  private rng: Phaser.Math.RandomDataGenerator;
  private pieces: Piece[] = [];
  private forced: PieceKind[] = [];
  private pendingObjects: RoadObjectSpec[] = [];
  private out = newSample();
  private scratch = newSample();

  constructor(scene: Phaser.Scene, seed: number | string = Math.random() * 1000) {
    this.rng = new Phaser.Math.RandomDataGenerator([String(seed)]);
    this.gfx = scene.add.graphics().setDepth(DEPTH.ground);

    // Opening straight so the player can get going.
    const startState: RoadState = { center: GAME_WIDTH / 2, halfWidth: 150 };
    this.pieces.push({
      kind: 'straight',
      start: -GAME_HEIGHT,
      length: GAME_HEIGHT + ROAD.straightStart,
      from: startState,
      to: { ...startState },
    });
    this.ensure(Road.worldAt(0, 0));
  }

  static worldAt(screenY: number, distance: number): number {
    return distance + (PLAYER_ANCHOR_Y - screenY);
  }

  static screenAt(world: number, distance: number): number {
    return PLAYER_ANCHOR_Y - (world - distance);
  }

  static difficultyAt(w: number): number {
    // Keeps rising for the whole run: ~0.5 after 30k, ~0.8 after 72k, ~0.93 after 120k.
    return w <= 0 ? 0 : 1 - Math.exp(-w / DIFFICULTY_SCALE);
  }

  /** Queue a piece kind to be generated next (debug). */
  forceNext(kind: PieceKind): void {
    this.forced.push(kind);
  }

  /** Objects emitted by newly generated pieces; the caller takes ownership. */
  takeObjects(): RoadObjectSpec[] {
    const objs = this.pendingObjects;
    this.pendingObjects = [];
    return objs;
  }

  /** Advance generation and drop pieces behind the camera. */
  update(distance: number): void {
    this.ensure(Road.worldAt(0, distance) + LOOKAHEAD);
    const bottom = Road.worldAt(GAME_HEIGHT + 200, distance);
    while (this.pieces.length > 2 && this.pieces[0].start + this.pieces[0].length < bottom) {
      this.pieces.shift();
    }
  }

  private ensure(untilW: number): void {
    let last = this.pieces[this.pieces.length - 1];
    while (last.start + last.length < untilW) {
      const start = last.start + last.length;
      const difficulty = Road.difficultyAt(start);
      const kind = this.forced.shift() ?? chooseKind(this.rng, difficulty, last.kind, start);
      last = buildPiece(kind, start, last.to, this.rng, difficulty, this.pendingObjects);
      this.pieces.push(last);
    }
  }

  private pieceAt(w: number): Piece {
    const ps = this.pieces;
    // Usually the answer is one of the first few pieces; linear scan is fine.
    for (let i = ps.length - 1; i >= 0; i--) {
      if (w >= ps[i].start) return ps[i];
    }
    return ps[0];
  }

  /** Road cross-section at world coordinate `w`. */
  sample(w: number, target: RoadSample = this.out): RoadSample {
    const p = this.pieceAt(w);
    const d = w - p.start;
    const t = Phaser.Math.Clamp(d / p.length, 0, 1);
    const s = smoothstep(0, 1, t);

    let center = Phaser.Math.Linear(p.from.center, p.to.center, s);
    let half = Phaser.Math.Linear(p.from.halfWidth, p.to.halfWidth, s);
    let median = 0;
    let water = false;
    let shore = false;
    let surface: Surface = 'road';

    const R = SHAPE.ramp;
    const env = smoothstep(0, R, d) * (1 - smoothstep(p.length - R, p.length, d));

    switch (p.kind) {
      case 'narrows':
        half = Phaser.Math.Linear(half, SHAPE.narrowHalf, env);
        break;
      case 'bridge': {
        half = Phaser.Math.Linear(half, SHAPE.bridgeHalf, env);
        const a = SHAPE.bridgeBank;
        const b = p.length - SHAPE.bridgeBank;
        water = d > a && d < b;
        shore = !water && d > a - SHAPE.shoreWidth && d < b + SHAPE.shoreWidth;
        break;
      }
      case 'fork': {
        half = Phaser.Math.Linear(half, SHAPE.forkHalf, env);
        center = Phaser.Math.Linear(center, GAME_WIDTH / 2, env);
        // The median opens after the road has widened and closes before it narrows.
        const m = smoothstep(R, R + 320, d) * (1 - smoothstep(p.length - R - 320, p.length - R, d));
        median = SHAPE.forkMedianHalf * m;
        break;
      }
      case 'construction':
        half = Phaser.Math.Linear(half, Math.max(half, SHAPE.workHalf), env);
        break;
      case 'river': {
        const rv = p.river!;
        // Road narrows to the dock, then: launch ramp → river → exit ramp → road.
        half = Phaser.Math.Linear(half, SHAPE.dockHalf, env);
        const L = SHAPE.launch;
        const in0 = R;
        const in1 = R + L;
        const out0 = p.length - R - L;
        const out1 = p.length - R;
        if ((d >= in0 && d < in1) || (d > out0 && d <= out1)) surface = 'ramp';
        else if (d >= in1 && d <= out0) surface = 'water';
        const O = SHAPE.riverOpen;
        const open = smoothstep(in1, in1 + O, d) * (1 - smoothstep(out0 - O, out0, d));
        half = Phaser.Math.Linear(half, rv.half, open);
        center += Math.sin(d / rv.period + rv.phase) * rv.amp * open;
        if (rv.island) {
          const a = p.length * 0.33;
          const b = p.length * 0.67;
          median = SHAPE.islandHalf * smoothstep(a, a + 300, d) * (1 - smoothstep(b - 300, b, d));
        }
        break;
      }
      default:
        break;
    }

    // Keep the road on screen.
    const maxOffset = Math.max(0, GAME_WIDTH / 2 - half - ROAD.margin);
    center = Phaser.Math.Clamp(center, GAME_WIDTH / 2 - maxOffset, GAME_WIDTH / 2 + maxOffset);

    target.outerLeft = center - half;
    target.outerRight = center + half;
    if (median > 3) {
      target.count = 2;
      target.spans[0].left = target.outerLeft;
      target.spans[0].right = center - median;
      target.spans[1].left = center + median;
      target.spans[1].right = target.outerRight;
    } else {
      target.count = 1;
      target.spans[0].left = target.outerLeft;
      target.spans[0].right = target.outerRight;
    }
    target.water = water;
    target.shore = shore;
    target.surface = surface;
    target.kind = p.kind;
    target.t = t;
    return target;
  }

  /** Is world point (x, w) on drivable surface? `pad` shrinks the road for car width. */
  isOnRoad(x: number, w: number, pad = 0): boolean {
    const r = this.sample(w, this.scratch);
    for (let i = 0; i < r.count; i++) {
      const s = r.spans[i];
      if (x - pad >= s.left && x + pad <= s.right) return true;
    }
    return false;
  }

  /** Center x of the span nearest `x` at world `w` (used for respawning). */
  safeX(x: number, w: number): number {
    const r = this.sample(w, this.scratch);
    let best = (r.spans[0].left + r.spans[0].right) / 2;
    let bestDist = Infinity;
    for (let i = 0; i < r.count; i++) {
      const s = r.spans[i];
      const c = (s.left + s.right) / 2;
      const dist = Math.abs(c - x);
      if (dist < bestDist) {
        bestDist = dist;
        best = c;
      }
    }
    return best;
  }

  draw(distance: number): void {
    const g = this.gfx;
    g.clear();

    const strip = ROAD.stripHeight;
    const r = newSample();


    const topWorld = Road.worldAt(0, distance);
    const firstStripWorld = Math.ceil(topWorld / strip) * strip;

    for (let w = firstStripWorld; ; w -= strip) {
      const y = Road.screenAt(w, distance);
      if (y > GAME_HEIGHT) break;

      this.sample(w, r);
      const band = Math.floor(w / strip);
      const onBridge = r.water || r.shore;
      const zone = zoneForStrip(w, (hash(band * 7 + 3) % 1000) / 1000);

      // ---- terrain ----
      if (r.water) {
        g.fillStyle(Math.floor(w / 48) % 2 === 0 ? COLORS.water : COLORS.waterDark);
        g.fillRect(0, y, GAME_WIDTH, strip);
        const h = hash(band);
        if (h % 5 === 0) {
          g.fillStyle(COLORS.waterLight);
          g.fillRect(h % GAME_WIDTH, y + 3, 14 + (h % 12), 2);
        }
      } else if (r.shore) {
        g.fillStyle(zone.shore);
        g.fillRect(0, y, GAME_WIDTH, strip);
      } else {
        g.fillStyle(Math.floor(w / 64) % 2 === 0 ? zone.groundAlt : zone.ground);
        g.fillRect(0, y, GAME_WIDTH, strip);
      }

      // ---- road surface ----
      for (let i = 0; i < r.count; i++) {
        const s = r.spans[i];
        const width = s.right - s.left;

        if (r.surface === 'water') {
          this.drawRiverStrip(g, s, w, y, band, zone.shore);
          continue;
        }
        if (r.surface === 'ramp') {
          // Concrete launch ramp with chevrons pointing the way.
          g.fillStyle(0x8d9096);
          g.fillRect(s.left - ROAD.shoulder, y, width + ROAD.shoulder * 2, strip);
          if (band % 4 < 2) {
            g.fillStyle(0xf2c230);
            const cx = (s.left + s.right) / 2;
            const off = (band % 4) * 6;
            g.fillRect(cx - 30 - off, y, 14, strip / 2);
            g.fillRect(cx + 16 + off, y, 14, strip / 2);
          }
          continue;
        }

        g.fillStyle(onBridge ? COLORS.deck : band % 10 < 5 ? COLORS.road : COLORS.roadDark);
        g.fillRect(s.left, y, width, strip);

        if (onBridge) {
          // guard rails with posts
          g.fillStyle(Math.floor(w / (strip * 4)) % 2 === 0 ? COLORS.railPost : COLORS.rail);
          g.fillRect(s.left - ROAD.shoulder, y, ROAD.shoulder, strip);
          g.fillRect(s.right, y, ROAD.shoulder, strip);
        } else {
          g.fillStyle(Math.floor(w / (strip * 3)) % 2 === 0 ? COLORS.curbA : COLORS.curbB);
          g.fillRect(s.left - ROAD.shoulder, y, ROAD.shoulder, strip);
          g.fillRect(s.right, y, ROAD.shoulder, strip);
        }

        const lanes = Math.max(1, Math.round(width / 60));
        if (lanes > 1 && Math.floor(w / (strip * 4)) % 2 === 0) {
          g.fillStyle(COLORS.laneLine);
          for (let l = 1; l < lanes; l++) {
            const lx = s.left + (width * l) / lanes;
            g.fillRect(Math.round(lx) - 1, y, 3, strip);
          }
        }
      }
    }
  }

  /** One strip of river: water with drifting ripples and sandy banks. */
  private drawRiverStrip(g: Phaser.GameObjects.Graphics, s: Span, w: number, y: number, band: number, bank: number): void {
    const width = s.right - s.left;
    g.fillStyle(Math.floor(w / 56) % 2 === 0 ? COLORS.water : COLORS.waterDark);
    g.fillRect(s.left, y, width, ROAD.stripHeight);
    const h = hash(band);
    if (h % 3 === 0) {
      g.fillStyle(COLORS.waterLight);
      g.fillRect(s.left + 6 + (h % Math.max(1, width - 30)), y + 3, 10 + (h % 14), 2);
    }
    // Banks: sand with a darker wet edge.
    g.fillStyle(bank);
    g.fillRect(s.left - 14, y, 14, ROAD.stripHeight);
    g.fillRect(s.right, y, 14, ROAD.stripHeight);
    g.fillStyle(0x6a5a3a);
    g.fillRect(s.left - 3, y, 3, ROAD.stripHeight);
    g.fillRect(s.right, y, 3, ROAD.stripHeight);
  }

  /** Current piece info for the debug overlay. */
  describe(w: number): string {
    const r = this.sample(w, this.scratch);
    return `${r.kind} ${(r.t * 100).toFixed(0)}%${r.count > 1 ? ' split' : ''}${r.water ? ' water' : ''}${r.surface !== 'road' ? ' ' + r.surface : ''}`;
  }

  destroy(): void {
    this.gfx.destroy();
  }
}

function hash(n: number): number {
  let x = (n * 374761393) | 0;
  x = (x ^ (x >>> 13)) * 1274126177;
  return Math.abs(x ^ (x >>> 16));
}
