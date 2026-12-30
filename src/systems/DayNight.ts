import Phaser from 'phaser';
import { DEPTH, GAME_HEIGHT, GAME_WIDTH } from '../config';

export type Phase = 'day' | 'dusk' | 'night' | 'dawn';

/** Seconds of driving spent in each phase, in order. */
const PHASES: Array<[Phase, number]> = [
  ['day', 80],
  ['dusk', 14],
  ['night', 55],
  ['dawn', 14],
];
const CYCLE = PHASES.reduce((a, [, s]) => a + s, 0);

/** Overlay colour and opacity at the key moments of the cycle. */
const DAY = { color: 0x000000, alpha: 0 };
const SUNSET = { color: 0x3a1606, alpha: 0.32 };
const NIGHT = { color: 0x02061a, alpha: 0.8 };
const SUNRISE = { color: 0x2a1030, alpha: 0.3 };

interface Light {
  key: 'light-cone' | 'light-glow';
  x: number;
  y: number;
  scale: number;
  alpha: number;
  angle: number;
}

/**
 * Time of day. A full-screen overlay is tinted for dusk and dawn and goes
 * dark at night; headlights and other lights are cut out of it each frame
 * by stamping soft light shapes with the ERASE blend mode.
 */
export class DayNight {
  private rt: Phaser.GameObjects.RenderTexture;
  private t = 0;
  private lights: Light[] = [];
  private lastPhase: Phase = 'day';
  private color = 0;
  private alpha = 0;
  /** Called when a new phase begins. */
  onPhase?: (phase: Phase) => void;

  constructor(scene: Phaser.Scene) {
    // Above cars and the player, below explosions/sparks so those still glow.
    this.rt = scene.add.renderTexture(0, 0, GAME_WIDTH, GAME_HEIGHT).setOrigin(0).setDepth(DEPTH.fx - 5);
    this.rt.setVisible(false);
  }

  get phase(): Phase {
    let t = this.t % CYCLE;
    for (const [p, s] of PHASES) {
      if (t < s) return p;
      t -= s;
    }
    return 'day';
  }

  /** 0 in daylight .. 1 at full night. */
  get darkness(): number {
    return this.alpha / NIGHT.alpha;
  }

  /**
   * Set the time of day for the start of a stage. With `immediate` (start of
   * a run) the clock jumps straight there; otherwise it moves to the nearest
   * transition so the sky changes smoothly (e.g. night -> dawn -> day).
   */
  setTime(target: 'day' | 'dusk' | 'night', immediate = false): void {
    const cur = this.phase;
    const dark = cur === 'dusk' || cur === 'night';
    let phase: Phase;
    if (immediate) phase = target;
    else if (target === 'day') phase = dark ? 'dawn' : 'day';
    else if (target === 'dusk') phase = cur === 'night' ? 'night' : 'dusk';
    else phase = dark ? 'night' : 'dusk';
    let start = 0;
    for (const [p, s] of PHASES) {
      if (p === phase) break;
      start += s;
    }
    this.t = Math.floor(this.t / CYCLE) * CYCLE + start + 0.01;
    // No "SUNDOWN" / "DAYBREAK" announcement for a jump.
    this.lastPhase = this.phase;
    this.advance(0);
  }

  /** Debug: jump to the start of the next phase. */
  skip(): void {
    const t = this.t % CYCLE;
    let acc = 0;
    for (const [, s] of PHASES) {
      acc += s;
      if (t < acc) {
        this.t += acc - t + 0.01;
        return;
      }
    }
  }

  /** Advance the clock (only while the player is driving). */
  advance(dt: number): void {
    this.t += dt;
    const phase = this.phase;
    if (phase !== this.lastPhase) {
      this.lastPhase = phase;
      this.onPhase?.(phase);
    }
    // Work out the overlay colour for this moment.
    let t = this.t % CYCLE;
    for (const [p, s] of PHASES) {
      if (t < s) {
        const k = t / s;
        if (p === 'day') this.set(DAY, DAY, 0);
        else if (p === 'night') this.set(NIGHT, NIGHT, 0);
        else if (p === 'dusk') k < 0.5 ? this.set(DAY, SUNSET, k * 2) : this.set(SUNSET, NIGHT, (k - 0.5) * 2);
        else k < 0.5 ? this.set(NIGHT, SUNRISE, k * 2) : this.set(SUNRISE, DAY, (k - 0.5) * 2);
        break;
      }
      t -= s;
    }
  }

  private set(a: { color: number; alpha: number }, b: { color: number; alpha: number }, k: number): void {
    const s = k * k * (3 - 2 * k);
    const ca = Phaser.Display.Color.IntegerToColor(a.color);
    const cb = Phaser.Display.Color.IntegerToColor(b.color);
    const mix = Phaser.Display.Color.Interpolate.ColorWithColor(ca, cb, 100, s * 100);
    this.color = Phaser.Display.Color.GetColor(mix.r, mix.g, mix.b);
    this.alpha = Phaser.Math.Linear(a.alpha, b.alpha, s);
  }

  /** Headlight cone with the car's nose at (x, y), pointing up the screen. */
  headlight(x: number, y: number, scale = 1, angle = 0, alpha = 1): void {
    this.lights.push({ key: 'light-cone', x, y, scale, alpha, angle });
  }

  /** Round glow of `radius` px. */
  glow(x: number, y: number, radius: number, alpha = 1): void {
    this.lights.push({ key: 'light-glow', x, y, scale: radius / 64, alpha, angle: 0 });
  }

  /** Draw the overlay for this frame and clear the light list. */
  render(): void {
    const rt = this.rt;
    if (this.alpha < 0.01) {
      rt.setVisible(false);
      this.lights.length = 0;
      return;
    }
    rt.setVisible(true);
    rt.clear().fill(this.color, this.alpha);
    // Lights only matter once it's properly dark; at sunset the tint is just colour.
    const strength = Phaser.Math.Clamp((this.alpha - 0.2) / (NIGHT.alpha - 0.2), 0, 1);
    if (strength > 0) {
      for (const l of this.lights) {
        // The cone texture's nose is at its bottom centre.
        const originY = l.key === 'light-cone' ? 1 : 0.5;
        rt.stamp(l.key, undefined, l.x, l.y, {
          originX: 0.5,
          originY,
          scale: l.scale,
          angle: l.angle,
          alpha: l.alpha * strength,
          blendMode: Phaser.BlendModes.ERASE,
        });
      }
    }
    rt.render();
    this.lights.length = 0;
  }
}
