import { settings } from '../systems/Settings';

/**
 * All of Shadow Runner's sound is synthesised with the Web Audio API: no
 * audio files. One shared engine (`audio`) provides:
 *  - one-shot effects (`sfx`), panned by screen x,
 *  - a looping engine note that follows the player's speed,
 *  - a small step sequencer playing two original tracks.
 *
 * Browsers only allow sound after a user gesture; `unlock()` is called from
 * key/pointer events (and tried on gamepad presses, which some browsers accept).
 */

export type Sfx =
  | 'gun'
  | 'enemyShot'
  | 'hit'
  | 'explosion'
  | 'bigExplosion'
  | 'splash'
  | 'pickup'
  | 'extraLife'
  | 'oil'
  | 'smoke'
  | 'missile'
  | 'bombDrop'
  | 'skid'
  | 'bump'
  | 'alert'
  | 'menuMove'
  | 'menuSelect'
  | 'menuBack';

export type Track = 'title' | 'drive' | 'garage' | 'boss' | 'ending';

const SCREEN_W = 480;

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private musicFilter!: BiquadFilterNode;
  private sfxBus!: GainNode;
  private noise!: AudioBuffer;

  private engineOsc: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private engineGain!: GainNode;
  private engineFilter!: BiquadFilterNode;

  private track: Track | null = null;
  private step = 0;
  private nextTime = 0;
  private timer: number | null = null;
  /** Last play time per effect, to stop rapid repeats from stacking up. */
  private lastPlayed = new Map<Sfx, number>();

  /** True once the browser has let audio start. */
  get running(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  /** Create (if needed) and resume the audio context. Safe to call often. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.build();
    }
    // Anything but running: iOS also has an "interrupted" state (a call, switching apps).
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
  }

  private build(): void {
    const ctx = this.ctx!;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    // Gentle limiter so stacked explosions don't clip.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    this.master.connect(comp).connect(ctx.destination);

    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 18000;
    this.musicBus = ctx.createGain();
    this.musicBus.connect(this.musicFilter).connect(this.master);
    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.applyVolumes();

    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 500;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter.connect(this.engineGain).connect(this.sfxBus);

    // If a track was requested before unlocking, start it now.
    if (this.track) {
      const t = this.track;
      this.track = null;
      this.music(t);
    }
  }

  /** Re-read volume settings. */
  applyVolumes(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // Squared for a more natural-feeling slider.
    this.musicBus.gain.setTargetAtTime(settings.music * settings.music * 0.5, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(settings.sfx * settings.sfx, t, 0.05);
  }

  /** Muffle the music (pause menu, night). 0 = clear, 1 = very muffled. */
  muffle(amount: number): void {
    if (!this.ctx) return;
    const f = 18000 * Math.pow(1 - amount * 0.97, 2) + 300;
    this.musicFilter.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.2);
  }

  // ------------------------------------------------------------ helpers

  private out(x?: number): AudioNode {
    if (x === undefined || !this.ctx!.createStereoPanner) return this.sfxBus;
    const pan = this.ctx!.createStereoPanner();
    pan.pan.value = Math.max(-0.8, Math.min(0.8, (x / SCREEN_W) * 2 - 1));
    pan.connect(this.sfxBus);
    return pan;
  }

  private tone(
    dest: AudioNode,
    type: OscillatorType,
    f0: number,
    f1: number,
    t: number,
    dur: number,
    vol: number,
    attack = 0.005,
  ): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noiseBurst(
    dest: AudioNode,
    t: number,
    dur: number,
    vol: number,
    filter: BiquadFilterType,
    f0: number,
    f1 = f0,
    q = 1,
  ): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bq = ctx.createBiquadFilter();
    bq.type = filter;
    bq.Q.value = q;
    bq.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) bq.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bq).connect(g).connect(dest);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  // ------------------------------------------------------------ effects

  /** Play a one-shot effect. `x` (screen px) pans it; `size` scales some effects. */
  sfx(name: Sfx, x?: number, size = 1): void {
    if (!this.running) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const minGap: Partial<Record<Sfx, number>> = { gun: 0.05, hit: 0.04, enemyShot: 0.05, splash: 0.08, bump: 0.12, skid: 0.3 };
    const last = this.lastPlayed.get(name) ?? -1;
    if (t - last < (minGap[name] ?? 0.02)) return;
    this.lastPlayed.set(name, t);
    const out = this.out(x);

    switch (name) {
      case 'gun':
        this.noiseBurst(out, t, 0.05, 0.25, 'bandpass', 2400, 1200, 1.5);
        this.tone(out, 'square', 220, 90, t, 0.05, 0.08);
        break;
      case 'enemyShot':
        this.tone(out, 'sawtooth', 900, 300, t, 0.09, 0.09);
        this.noiseBurst(out, t, 0.06, 0.12, 'highpass', 3000);
        break;
      case 'hit':
        this.tone(out, 'square', 1400 + Math.random() * 400, 700, t, 0.04, 0.06);
        break;
      case 'explosion':
      case 'bigExplosion': {
        const big = name === 'bigExplosion' ? 1.6 : 1;
        const s = big * size;
        this.noiseBurst(out, t, 0.7 * s, 0.6, 'lowpass', 1800, 80, 0.7);
        this.tone(out, 'sine', 110 * (2 - Math.min(1.5, s) * 0.5), 30, t, 0.5 * s, 0.6);
        this.noiseBurst(out, t, 0.12, 0.3, 'highpass', 2500);
        break;
      }
      case 'splash':
        this.noiseBurst(out, t, 0.45 * size, 0.35, 'bandpass', 900, 300, 0.8);
        this.noiseBurst(out, t + 0.03, 0.3, 0.15, 'highpass', 4000);
        break;
      case 'pickup':
        [0, 4, 7, 12].forEach((n, i) => this.tone(out, 'square', 523 * Math.pow(2, n / 12), 523 * Math.pow(2, n / 12), t + i * 0.06, 0.12, 0.12));
        break;
      case 'extraLife':
        [0, 4, 7, 12, 7, 12, 16].forEach((n, i) =>
          this.tone(out, 'triangle', 659 * Math.pow(2, n / 12), 659 * Math.pow(2, n / 12), t + i * 0.07, 0.16, 0.2),
        );
        break;
      case 'oil':
        this.tone(out, 'sine', 300, 70, t, 0.25, 0.3);
        this.noiseBurst(out, t, 0.2, 0.15, 'lowpass', 600);
        break;
      case 'smoke':
        this.noiseBurst(out, t, 0.6, 0.25, 'bandpass', 1500, 500, 0.5);
        break;
      case 'missile':
        this.noiseBurst(out, t, 0.6, 0.3, 'bandpass', 600, 3000, 2);
        this.tone(out, 'sawtooth', 200, 800, t, 0.4, 0.06);
        break;
      case 'bombDrop':
        this.tone(out, 'sine', 1800, 500, t, 0.9, 0.08, 0.05);
        break;
      case 'skid':
        this.noiseBurst(out, t, 0.5, 0.2, 'bandpass', 2200, 1600, 6);
        break;
      case 'bump':
        this.tone(out, 'sine', 140, 60, t, 0.12, 0.35 * size);
        this.noiseBurst(out, t, 0.08, 0.2 * size, 'lowpass', 900);
        break;
      case 'alert':
        this.tone(out, 'square', 880, 880, t, 0.1, 0.1);
        this.tone(out, 'square', 1175, 1175, t + 0.13, 0.12, 0.1);
        break;
      case 'menuMove':
        this.tone(out, 'square', 660, 660, t, 0.04, 0.08);
        break;
      case 'menuSelect':
        this.tone(out, 'square', 660, 660, t, 0.06, 0.1);
        this.tone(out, 'square', 990, 990, t + 0.06, 0.1, 0.1);
        break;
      case 'menuBack':
        this.tone(out, 'square', 520, 330, t, 0.12, 0.09);
        break;
    }
  }

  // ------------------------------------------------------------ engine

  /** Engine note. `speed01` 0..1; `boat` changes the tone; on=false fades it out. */
  setEngine(on: boolean, speed01 = 0, boat = false): void {
    if (!this.running) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    if (on && !this.engineOsc) {
      this.engineOsc = ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineSub = ctx.createOscillator();
      this.engineSub.type = 'square';
      this.engineOsc.connect(this.engineFilter);
      this.engineSub.connect(this.engineFilter);
      this.engineOsc.start();
      this.engineSub.start();
    }
    if (!this.engineOsc || !this.engineSub) return;
    const base = boat ? 42 : 55;
    const f = base + speed01 * (boat ? 70 : 95);
    this.engineOsc.frequency.setTargetAtTime(f, t, 0.08);
    this.engineSub.frequency.setTargetAtTime(f / 2 + 0.7, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime((boat ? 280 : 380) + speed01 * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(on ? 0.07 + speed01 * 0.05 : 0, t, on ? 0.1 : 0.15);
  }

  // ------------------------------------------------------------ music

  /** Switch tracks (null = silence). Starts once audio is unlocked. */
  music(track: Track | null): void {
    if (track === this.track) return;
    this.track = track;
    if (!this.ctx) return;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (!track) return;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || !this.track || ctx.state !== 'running') return;
    const song = SONGS[this.track];
    const stepDur = 60 / song.bpm / 4; // 16th notes
    while (this.nextTime < ctx.currentTime + 0.12) {
      song.play(this, this.step, this.nextTime, stepDur);
      this.step++;
      this.nextTime += stepDur;
    }
  }

  // Instruments used by the songs.
  note(midi: number, t: number, dur: number, type: OscillatorType, vol: number): void {
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    this.tone(this.musicBus, type, f, f, t, dur, vol, 0.008);
  }

  kick(t: number, vol = 0.7): void {
    this.tone(this.musicBus, 'sine', 140, 40, t, 0.18, vol, 0.002);
  }

  snare(t: number, vol = 0.3): void {
    this.noiseBurst(this.musicBus, t, 0.14, vol, 'highpass', 1800);
    this.tone(this.musicBus, 'triangle', 220, 160, t, 0.08, vol * 0.5, 0.002);
  }

  hat(t: number, vol = 0.12, open = false): void {
    this.noiseBurst(this.musicBus, t, open ? 0.12 : 0.035, vol, 'highpass', 7000);
  }
}

// ---------------------------------------------------------------- songs

interface Song {
  bpm: number;
  play(a: AudioEngine, step: number, t: number, stepDur: number): void;
}

/** Chord roots (MIDI) and whether minor, for an 8-bar loop. */
const DRIVE_CHORDS: Array<[number, boolean]> = [
  [45, true], // A minor
  [45, true],
  [41, false], // F
  [43, false], // G
  [45, true],
  [48, false], // C
  [41, false],
  [40, false], // E (turnaround)
];

/** Original lead line for "Night Circuit": [step-in-2-bars, semitone above A4, length in steps]. */
const DRIVE_LEAD: Array<[number, number, number]> = [
  [0, 0, 3], [3, 3, 1], [4, 7, 2], [6, 5, 2], [8, 3, 4], [12, 0, 2], [14, -2, 2],
  [16, 0, 3], [19, 3, 1], [20, 7, 2], [22, 10, 2], [24, 12, 6], [30, 10, 2],
];

const DRIVE: Song = {
  bpm: 138,
  play(a, step, t, sd) {
    const s16 = step % 16;
    const bar = Math.floor(step / 16) % 8;
    const [root, minor] = DRIVE_CHORDS[bar];
    const third = minor ? 3 : 4;
    // Drums
    if (s16 % 4 === 0) a.kick(t);
    if (s16 === 4 || s16 === 12) a.snare(t);
    if (s16 % 2 === 1) a.hat(t);
    if (s16 === 14 && bar % 2 === 1) a.hat(t, 0.1, true);
    // Driving eighth-note bass with an octave bounce
    if (s16 % 2 === 0) a.note(root + (s16 % 4 === 2 ? 12 : 0), t, sd * 1.8, 'sawtooth', 0.13);
    // Arpeggio
    const arp = [0, third, 7, 12, 7, third];
    a.note(root + 24 + arp[step % arp.length], t, sd * 0.9, 'square', 0.035);
    // Lead (plays on the second half of the loop)
    if (bar >= 4) {
      const pos = step % 32;
      for (const [st, semi, len] of DRIVE_LEAD) {
        if (st === pos) a.note(69 + semi, t, sd * len * 0.95, 'triangle', 0.11);
      }
    }
  },
};

const TITLE_CHORDS = [45, 41, 48, 43]; // Am F C G (one bar each)

const TITLE: Song = {
  bpm: 96,
  play(a, step, t, sd) {
    const s16 = step % 16;
    const bar = Math.floor(step / 16) % 4;
    const root = TITLE_CHORDS[bar];
    const minor = bar === 0;
    // Soft pad: chord tones on each bar
    if (s16 === 0) {
      for (const n of [0, minor ? 3 : 4, 7]) a.note(root + 12 + n, t, sd * 15, 'triangle', 0.045);
      a.note(root, t, sd * 14, 'sine', 0.16);
    }
    // Sparse rising arpeggio
    const arp = [0, 7, 12, minor ? 15 : 16, 19, 12, 7, 12];
    if (s16 % 2 === 0) a.note(root + 24 + arp[(s16 / 2) % arp.length], t, sd * 1.6, 'square', 0.03);
    // Pulse
    if (s16 === 0 || s16 === 10) a.kick(t, 0.35);
    if (s16 === 8) a.hat(t, 0.08, true);
  },
};

/** "Pit Crew": an original laid-back shop groove. Two-bar vamp Dm7 - G7, then Cmaj7 - A7. */
const GARAGE_CHORDS: Array<[number, number[]]> = [
  [38, [0, 3, 7, 10]], // Dm7
  [43, [0, 4, 7, 10]], // G7
  [36, [0, 4, 7, 11]], // Cmaj7
  [45, [0, 4, 7, 10]], // A7
];

/** Bass line per bar: [16th step, semitones above the root]. */
const GARAGE_BASS: Array<[number, number]> = [
  [0, 0], [3, 12], [6, 7], [8, 0], [10, 10], [12, 12], [14, 7],
];

/** Lead motif over two bars: [16th step, MIDI note, length in steps]. */
const GARAGE_LEAD: Array<[number, number, number]> = [
  [2, 74, 2], [4, 77, 2], [6, 76, 1], [7, 74, 3], [12, 72, 2], [14, 69, 2],
  [18, 71, 2], [20, 74, 2], [22, 77, 4], [28, 76, 2], [30, 74, 2],
];

const GARAGE: Song = {
  bpm: 104,
  play(a, step, t, sd) {
    const s16 = step % 16;
    const bar = Math.floor(step / 16) % 8;
    const [root, chord] = GARAGE_CHORDS[Math.floor(bar / 2) % 4];
    // Relaxed swing: push every off-beat 16th a little late.
    const tt = s16 % 2 === 1 ? t + sd * 0.28 : t;
    // Drums: kick on 1 and the "and" of 2, rim clap on 2 and 4, soft shuffled hats.
    if (s16 === 0 || s16 === 6 || (s16 === 10 && bar % 2 === 1)) a.kick(t, 0.5);
    if (s16 === 4 || s16 === 12) a.snare(t, 0.16);
    if (s16 % 2 === 0) a.hat(tt, 0.06);
    else if (s16 === 15) a.hat(tt, 0.05, true);
    // Round bass
    for (const [st, semi] of GARAGE_BASS) if (st === s16) a.note(root + semi, tt, sd * 1.7, 'triangle', 0.2);
    // Electric-piano style chord stabs on the off-beats
    if (s16 === 2 || s16 === 7 || s16 === 10) {
      for (const n of chord) a.note(root + 24 + n, tt, sd * 1.2, 'triangle', 0.028);
    }
    // Lead: comes in on the second half of the loop
    if (bar >= 4) {
      const pos = step % 32;
      for (const [st, note, len] of GARAGE_LEAD) if (st === pos) a.note(note, tt, sd * len * 0.9, 'square', 0.035);
    }
  },
};

/** "Iron Tide": an original boss theme. Pounding D minor, a chromatic climb every 4 bars. */
const BOSS_ROOTS = [38, 38, 34, 36, 38, 38, 41, 40]; // Dm Dm Bb C Dm Dm F E
const BOSS: Song = {
  bpm: 152,
  play(a, step, t, sd) {
    const s16 = step % 16;
    const bar = Math.floor(step / 16) % 8;
    const root = BOSS_ROOTS[bar];
    // Drums: four on the floor with a snare on 2 and 4 and rolling sixteenths at the end of each phrase.
    if (s16 % 4 === 0) a.kick(t, 0.8);
    if (s16 === 4 || s16 === 12) a.snare(t, 0.32);
    if (bar % 4 === 3 && s16 >= 12) a.snare(t, 0.18);
    a.hat(t, s16 % 2 === 0 ? 0.08 : 0.05);
    // Galloping bass: root, root, octave.
    const gallop = [0, 0, 12, 0];
    a.note(root + gallop[s16 % 4], t, sd * 0.9, 'sawtooth', 0.14);
    // Brass-like stabs on the off-beats.
    if (s16 === 2 || s16 === 6 || s16 === 10) {
      for (const n of [12, 15, 19]) a.note(root + n + 12, t, sd * 1.4, 'square', 0.026);
    }
    // Alarm lead in the second half: a falling minor figure.
    if (bar >= 4 && s16 % 4 === 0) {
      const fig = [26, 25, 22, 20];
      a.note(root + fig[(s16 / 4) % 4] + 12, t, sd * 3.2, 'triangle', 0.09);
    }
  },
};

/** "Sunrise Run": an original ending theme. Bright, major and unhurried. */
const ENDING_CHORDS: Array<[number, number[]]> = [
  [43, [0, 4, 7]], // G
  [38, [0, 4, 7]], // D
  [40, [0, 3, 7]], // Em
  [36, [0, 4, 7]], // C
];
const ENDING_LEAD = [71, 74, 79, 78, 76, 74, 71, 72, 74, 76, 74, 71, 69, 67, 69, 71];
const ENDING: Song = {
  bpm: 100,
  play(a, step, t, sd) {
    const s16 = step % 16;
    const bar = Math.floor(step / 16) % 8;
    const [root, chord] = ENDING_CHORDS[bar % 4];
    if (s16 === 0) {
      for (const n of chord) a.note(root + 12 + n, t, sd * 15, 'triangle', 0.05);
      a.note(root, t, sd * 15, 'sine', 0.18);
    }
    if (s16 === 0 || s16 === 8) a.kick(t, 0.4);
    if (s16 === 4 || s16 === 12) a.snare(t, 0.12);
    if (s16 % 2 === 0) a.hat(t, 0.05);
    // Arpeggio
    const arp = [0, chord[1], 7, 12];
    if (s16 % 2 === 1) a.note(root + 24 + arp[((s16 - 1) / 2) % 4], t, sd * 1.2, 'square', 0.022);
    // Melody: one note per beat in the second half.
    if (bar >= 4 && s16 % 4 === 0) a.note(ENDING_LEAD[((bar - 4) * 4 + s16 / 4) % ENDING_LEAD.length], t, sd * 3.6, 'triangle', 0.1);
  },
};

const SONGS: Record<Track, Song> = { title: TITLE, drive: DRIVE, garage: GARAGE, boss: BOSS, ending: ENDING };

export const audio = new AudioEngine();

// Unlock on the first real gesture anywhere on the page.
if (typeof window !== 'undefined') {
  const unlock = () => audio.unlock();
  window.addEventListener('keydown', unlock);
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('touchend', unlock);
}
