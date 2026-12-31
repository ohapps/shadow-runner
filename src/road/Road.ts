import Phaser from 'phaser';
import { COLORS, DEPTH, GAME_HEIGHT, GAME_WIDTH, PLAYER_ANCHOR_Y, ROAD } from '../config';
import {
  buildPiece,
  buildStraight,
  chooseKind,
  type Piece,
  type PieceKind,
  type RoadObjectSpec,
  type RoadState,
  SHAPE,
  smoothstep,
} from './pieces';
import { zoneForStrip } from './zones';
import {
  ARENA_START,
  difficultyAt,
  FINAL_INDEX,
  finishLinesBetween,
  FINISH_RUN_IN,
  FINISH_RUN_OUT,
  GARAGE,
  pastFinish,
  stageEnd,
  stageIndexAt,
} from './stages';

/** Half-width of the boss arena: nearly the whole screen. */
export const ARENA_HALF = 192;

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
  /** spans[1] is the garage pit lane (traffic ignores it). */
  pit: boolean;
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
    pit: false,
    kind: 'straight',
    t: 0,
  };
}

/** How far ahead of the top of the screen pieces are generated. */
const LOOKAHEAD = 1600;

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

  private banner: Phaser.GameObjects.Graphics;
  private bannerTexts: Phaser.GameObjects.Text[] = [];

  /** `startW` is where the run begins (0, or the start of a stage when continuing). */
  constructor(scene: Phaser.Scene, seed: number | string = Math.random() * 1000, startW = 0) {
    this.rng = new Phaser.Math.RandomDataGenerator([String(seed)]);
    this.gfx = scene.add.graphics().setDepth(DEPTH.ground);
    // Finish-line gantries hang over the cars.
    this.banner = scene.add.graphics().setDepth(DEPTH.player + 1);
    for (let i = 0; i < 6; i++) {
      this.bannerTexts.push(
        scene.add
          .text(0, 0, '', { fontFamily: '"Courier New", monospace', fontSize: '13px', fontStyle: 'bold', color: '#ffffff' })
          .setOrigin(0.5)
          .setDepth(DEPTH.player + 2)
          .setVisible(false),
      );
    }

    // Opening straight so the player can get going.
    const startState: RoadState = { center: GAME_WIDTH / 2, halfWidth: 150 };
    this.pieces.push({
      kind: 'straight',
      start: startW - GAME_HEIGHT,
      length: GAME_HEIGHT + ROAD.straightStart,
      from: startState,
      to: { ...startState },
    });
    this.ensure(Road.worldAt(0, startW));
  }

  static worldAt(screenY: number, distance: number): number {
    return distance + (PLAYER_ANCHOR_Y - screenY);
  }

  static screenAt(world: number, distance: number): number {
    return PLAYER_ANCHOR_Y - (world - distance);
  }

  /** Difficulty at world position w, set by the stage (see stages.ts). */
  static difficultyAt(w: number): number {
    return difficultyAt(w);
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
      const si = stageIndexAt(start);
      // Final stage: past the arena gate the road is one long, wide straight.
      if (si === FINAL_INDEX && start >= ARENA_START - FINISH_RUN_IN) {
        const wide = { center: GAME_WIDTH / 2, halfWidth: ARENA_HALF };
        const opening = last.to.halfWidth < ARENA_HALF - 1 || Math.abs(last.to.center - wide.center) > 1;
        last = opening
          ? { kind: 'straight', start, length: 900, from: last.to, to: wide }
          : buildStraight(start, wide, 4000);
        this.pieces.push(last);
        continue;
      }
      // Every stage ends at a finish line on plain straight road; the final
      // stage's features stop at the arena gate.
      const finish = si === FINAL_INDEX ? ARENA_START : stageEnd(si);
      const room = finish - FINISH_RUN_IN - start;
      const difficulty = Road.difficultyAt(start);
      const forced = this.forced.shift();
      const kind = forced ?? chooseKind(this.rng, difficulty, last.kind);
      const objects: RoadObjectSpec[] = [];
      let piece = room > 0 ? buildPiece(kind, start, last.to, this.rng, difficulty, objects) : null;
      if (piece && piece.length <= room) {
        this.pendingObjects.push(...objects);
      } else {
        // Doesn't fit before the finish: straight road through the line and a bit beyond.
        if (forced) this.forced.unshift(forced);
        piece = buildStraight(start, last.to, finish - start + (si === FINAL_INDEX ? FINISH_RUN_IN : FINISH_RUN_OUT));
      }
      last = piece;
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
    target.pit = false;
    const pd = pastFinish(w);
    if (pd >= GARAGE.branch && pd <= GARAGE.end) {
      // Garage pit lane: the road widens to the right, a median splits off
      // the lane, then it closes again and the road narrows back.
      const G = GARAGE;
      const widen = smoothstep(G.branch, G.branch + 300, pd) * (1 - smoothstep(G.end - 300, G.end, pd));
      const split = smoothstep(G.branch + 300, G.open, pd) * (1 - smoothstep(G.merge, G.merge + 150, pd));
      const left = Phaser.Math.Linear(target.outerLeft, G.mainLeft, widen);
      const right = Phaser.Math.Linear(target.outerRight, G.laneRight, widen);
      target.outerLeft = left;
      target.outerRight = right;
      if (split > 0.15) {
        target.count = 2;
        target.pit = true;
        target.spans[0].left = left;
        target.spans[0].right = G.split;
        target.spans[1].left = G.split + G.median * split;
        target.spans[1].right = right;
      } else {
        target.count = 1;
        target.spans[0].left = left;
        target.spans[0].right = right;
      }
    } else if (median > 3) {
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

        const pitLane = r.pit && i === 1;
        g.fillStyle(onBridge ? COLORS.deck : pitLane ? (band % 10 < 5 ? 0x6a6e76 : 0x62666e) : band % 10 < 5 ? COLORS.road : COLORS.roadDark);
        g.fillRect(s.left, y, width, strip);
        if (pitLane && band % 6 < 2) {
          // Yellow chevrons pointing into the garage.
          g.fillStyle(0xf2c230);
          const cx = (s.left + s.right) / 2;
          const off = (band % 6) * 5;
          g.fillRect(cx - 12 - off, y, 8, strip / 2);
          g.fillRect(cx + 4 + off, y, 8, strip / 2);
        }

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
    this.drawFinishLines(distance);
  }

  /** Is world point (x, w) under the garage roof, in the pit lane? */
  inGarage(x: number, w: number): boolean {
    const d = pastFinish(w);
    if (d < GARAGE.roof0 + 40 || d > GARAGE.roof1 - 40) return false;
    return x > GARAGE.split + GARAGE.median / 2;
  }

  /** Checkered finish lines and their overhead gantries at stage boundaries. */
  private drawFinishLines(distance: number): void {
    const b = this.banner;
    b.clear();
    this.bannerTexts.forEach((t) => t.setVisible(false));
    const top = Road.worldAt(-60, distance);
    const bottom = Road.worldAt(GAME_HEIGHT + 60, distance);
    let used = 0;
    // Garages after each finish line: a sign at the turn-off, and the building over the pit lane.
    for (const base of finishLinesBetween(bottom - GARAGE.roof1 - 60, top - 60)) {
      const signY = Road.screenAt(base + GARAGE.branch - 40, distance);
      if (signY > -40 && signY < GAME_HEIGHT + 40) {
        const sx = GARAGE.laneRight + 40;
        b.fillStyle(0x3a3f4b);
        b.fillRect(sx - 2, signY, 4, 26);
        b.fillStyle(0x0b4fa8);
        b.fillRect(sx - 38, signY - 30, 76, 32);
        b.lineStyle(2, 0xffffff);
        b.strokeRect(sx - 36, signY - 28, 72, 28);
        const t = this.bannerTexts[used++];
        if (t) t.setText('GARAGE\n→ KEEP RIGHT').setFontSize(9).setAlign('center').setPosition(sx, signY - 14).setVisible(true);
      }
      const y0 = Road.screenAt(base + GARAGE.roof1, distance);
      const y1 = Road.screenAt(base + GARAGE.roof0, distance);
      if (y1 < -20 || y0 > GAME_HEIGHT + 20) continue;
      const x0 = GARAGE.split + GARAGE.median - 12;
      const x1 = GARAGE.laneRight + 26;
      // Walls, roof with ridges, hazard-striped door edges, lit sign.
      b.fillStyle(0x1c2028);
      b.fillRect(x0 - 6, y0, x1 - x0 + 12, y1 - y0);
      b.fillStyle(0x4a505c);
      b.fillRect(x0, y0 + 6, x1 - x0, y1 - y0 - 12);
      b.fillStyle(0x3c414c);
      for (let yy = y0 + 14; yy < y1 - 10; yy += 16) b.fillRect(x0, yy, x1 - x0, 6);
      for (let xx = x0 - 6; xx < x1 + 6; xx += 12) {
        b.fillStyle(((xx - x0) / 12) % 2 === 0 ? 0xf2c230 : 0x111111);
        b.fillRect(xx, y1 - 6, 12, 6);
        b.fillRect(xx, y0, 12, 6);
      }
      b.fillStyle(0x0b0d12, 0.92);
      b.fillRect(x0 + 8, (y0 + y1) / 2 - 12, x1 - x0 - 16, 24);
      b.fillStyle(0xffb13b);
      b.fillRect(x0 + 8, (y0 + y1) / 2 - 12, x1 - x0 - 16, 2);
      const t = this.bannerTexts[used++];
      if (t) t.setText('GARAGE').setFontSize(13).setAlign('center').setPosition((x0 + x1) / 2, (y0 + y1) / 2).setVisible(true);
    }
    for (const w of finishLinesBetween(bottom, top)) {
      const k = stageIndexAt(w);
      const y = Road.screenAt(w, distance);
      const r = this.sample(w, this.scratch);
      const sq = 8;
      // Checkered line across the road (two rows).
      for (let i = 0; i < r.count; i++) {
        const s = r.spans[i];
        for (let x = s.left, n = 0; x < s.right; x += sq, n++) {
          const wSq = Math.min(sq, s.right - x);
          this.gfx.fillStyle(n % 2 === 0 ? 0xffffff : 0x111111);
          this.gfx.fillRect(x, y - sq, wSq, sq);
          this.gfx.fillStyle(n % 2 === 0 ? 0x111111 : 0xffffff);
          this.gfx.fillRect(x, y, wSq, sq);
        }
      }
      // Gantry: posts beyond the curbs and a banner across the road.
      const left = r.outerLeft - ROAD.shoulder - 14;
      const right = r.outerRight + ROAD.shoulder + 14;
      const by = y - 46;
      b.fillStyle(0x3a3f4b);
      b.fillRect(left - 4, by - 4, 8, 50);
      b.fillRect(right - 4, by - 4, 8, 50);
      b.fillStyle(0x0b0d12, 0.92);
      b.fillRect(left, by - 9, right - left, 18);
      b.fillStyle(0x3fe0ff);
      b.fillRect(left, by - 9, right - left, 2);
      b.fillRect(left, by + 7, right - left, 2);
      const t = this.bannerTexts[used++];
      if (t) t.setText(`CHECKPOINT  -  STAGE ${k + 1}`).setFontSize(13).setPosition((left + right) / 2, by).setVisible(true);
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
    this.banner.destroy();
    this.bannerTexts.forEach((t) => t.destroy());
  }
}

function hash(n: number): number {
  let x = (n * 374761393) | 0;
  x = (x ^ (x >>> 13)) * 1274126177;
  return Math.abs(x ^ (x >>> 16));
}
