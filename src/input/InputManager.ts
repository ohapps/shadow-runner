import Phaser from 'phaser';
import { type BindAction, keyName, padName, settings } from '../systems/Settings';
import { audio } from '../audio/Audio';
import { touch, type TouchButton } from './TouchControls';

export type InputDevice = 'keyboard' | 'gamepad' | 'touch';

/** A snapshot of player intent for one frame, independent of device. */
export interface InputState {
  /** -1 (full left) .. 1 (full right) */
  steer: number;
  /** 0 .. 1 */
  throttle: number;
  /** 0 .. 1 */
  brake: number;
  fire: boolean;
  special: boolean;
  /** Edge-triggered (true only on the frame pressed). */
  firePressed: boolean;
  specialPressed: boolean;
  switchWeaponPressed: boolean;
  pausePressed: boolean;
  confirmPressed: boolean;
  backPressed: boolean;
  debugPressed: boolean;
  /** Menu navigation pulses (edge + auto-repeat). Arrows / D-pad / stick. */
  navX: -1 | 0 | 1;
  navY: -1 | 0 | 1;
}

/**
 * Standard-mapping button indices (W3C "standard" gamepad layout).
 * Xbox labels shown; PlayStation equivalents in comments.
 */
export const PadButton = {
  A: 0, // Cross
  B: 1, // Circle
  X: 2, // Square
  Y: 3, // Triangle
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  Back: 8, // Share / View
  Start: 9, // Options / Menu
  LS: 10,
  RS: 11,
  Up: 12,
  Down: 13,
  Left: 14,
  Right: 15,
} as const;

const STICK_DEADZONE = 0.22;
/**
 * Fire trigger hysteresis. Phaser's own `pressed` flag needs the trigger at
 * 1.0, which many pads never quite report, so read the analog value instead:
 * on above FIRE_ON, off only once released below FIRE_OFF (no flicker).
 */
const FIRE_ON = 0.3;
const FIRE_OFF = 0.15;

/** Radial deadzone with rescaling so movement starts smoothly at the edge. */
function applyDeadzone(v: number, dz: number): number {
  const a = Math.abs(v);
  if (a < dz) return 0;
  return Math.sign(v) * Math.min(1, (a - dz) / (1 - dz));
}

type LabelAction = 'fire' | 'special' | 'switch' | 'pause' | 'confirm' | 'back' | 'throttle' | 'brake' | 'steer';

/** What the on-screen buttons are called in prompts. */
const TOUCH_LABELS: Record<LabelAction, string> = {
  fire: 'FIRE',
  special: 'SPECIAL',
  switch: 'SWAP',
  pause: 'MENU',
  confirm: 'FIRE',
  back: 'MENU',
  throttle: 'GO',
  brake: 'STOP',
  steer: 'PAD',
};

/** The parts of a gamepad the game reads (standard mapping). */
export interface PadView {
  id: string;
  buttons: ReadonlyArray<{ pressed: boolean; value: number }>;
  isButtonDown(i: number): boolean;
  getButtonValue(i: number): number;
  leftStick: { x: number; y: number };
  vibration: unknown;
}

function padView(gp: Gamepad): PadView {
  const buttons = gp.buttons;
  return {
    id: gp.id,
    buttons,
    isButtonDown: (i) => i < buttons.length && buttons[i].pressed,
    getButtonValue: (i) => (i < buttons.length ? buttons[i].value : 0),
    leftStick: { x: gp.axes[0] ?? 0, y: gp.axes[1] ?? 0 },
    vibration: (gp as Gamepad & { vibrationActuator?: unknown }).vibrationActuator ?? null,
  };
}

/**
 * Unifies keyboard, gamepad and touch into a single InputState.
 * Create one per scene and call `update()` once per frame before reading `state`.
 */
export class InputManager {
  readonly state: InputState = {
    steer: 0,
    throttle: 0,
    brake: 0,
    fire: false,
    special: false,
    firePressed: false,
    specialPressed: false,
    switchWeaponPressed: false,
    pausePressed: false,
    confirmPressed: false,
    backPressed: false,
    debugPressed: false,
    navX: 0,
    navY: 0,
  };

  /** The device that most recently produced input; drives on-screen prompts. */
  lastDevice: InputDevice = touch.visible ? 'touch' : 'keyboard';

  private scene: Phaser.Scene;
  private keys: Record<string, Phaser.Input.Keyboard.Key>;
  /** Hysteresis state for analog triggers (LT=6, RT=7) used as buttons. */
  private trig: boolean[] = [];
  private prevTrig: boolean[] = [];
  private keyCache = new Map<number, Phaser.Input.Keyboard.Key>();
  /** Key codes pressed since the last update. Phaser's JustDown loses a tap
   *  that goes down and up within one frame; this doesn't. */
  private tapped = new Set<number>();
  /** Touch presses already handled (see TouchControls.presses). */
  private touchSeen = { ...touch.presses };
  private navSeen = touch.navPresses;
  private prevPadButtons: boolean[] = [];
  /** First pad poll only records state, so a button held over from the
   *  previous scene doesn't register as a fresh press. */
  private padPrimed = false;
  private navHeld = { x: 0, y: 0, next: 0 };
  private onDisconnect?: () => void;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const kb = scene.input.keyboard!;
    const K = Phaser.Input.Keyboard.KeyCodes;
    this.keys = kb.addKeys({
      left: K.LEFT,
      right: K.RIGHT,
      up: K.UP,
      down: K.DOWN,
      a: K.A,
      d: K.D,
      w: K.W,
      s: K.S,
      pause: K.ESC,
      pauseAlt: K.P,
      confirm: K.ENTER,
      debug: K.F1,
      debugAlt: K.BACKTICK,
    }) as Record<string, Phaser.Input.Keyboard.Key>;

    kb.on('keydown', this.onKeyDown, this);
    // While this scene was paused under an overlay, presses belonged to the
    // overlay: forget them, and re-prime the pad so held buttons don't count.
    scene.events.on(Phaser.Scenes.Events.RESUME, this.reprime, this);

    // Stop the browser from scrolling / tabbing on game keys.
    kb.addCapture([K.SPACE, K.UP, K.DOWN, K.LEFT, K.RIGHT, K.F1]);

    const gp = scene.input.gamepad;
    if (gp) {
      gp.on('disconnected', this.handleDisconnect, this);
      gp.on('connected', this.handleConnect, this);
    }
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
  }

  /** Register a callback fired when the active controller disconnects. */
  setDisconnectHandler(fn: () => void): void {
    this.onDisconnect = fn;
  }

  /**
   * The first connected gamepad, read straight from the browser. (Phaser keeps
   * a separate copy per scene that ignores input until the pad's timestamp
   * passes the copy's creation time, so overlays opened mid-game could miss
   * presses entirely.)
   */
  get pad(): PadView | null {
    const list = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of list) {
      if (gp && gp.connected) return padView(gp);
    }
    return null;
  }

  get hasGamepad(): boolean {
    return this.pad !== null;
  }

  update(): InputState {
    const s = this.state;
    const k = this.keys;
    const JustDown = (key: Phaser.Input.Keyboard.Key) => this.tapped.has(key.keyCode);

    // ---------- keyboard ----------
    // Steering, pause, confirm and debug are fixed; the rest come from settings.
    const kHeld = (a: BindAction) => settings.keys[a].some((c) => this.key(c).isDown || this.tapped.has(c));
    const kPressed = (a: BindAction) => settings.keys[a].some((c) => this.tapped.has(c));
    const held = (key: Phaser.Input.Keyboard.Key) => key.isDown || this.tapped.has(key.keyCode);
    let kbSteer = 0;
    if (held(k.left) || held(k.a)) kbSteer -= 1;
    if (held(k.right) || held(k.d)) kbSteer += 1;
    const kbThrottle = kHeld('gas') ? 1 : 0;
    const kbBrake = kHeld('brake') ? 1 : 0;
    const kbFire = kHeld('fire');
    const kbSpecial = kHeld('special');

    const kbFirePressed = kPressed('fire');
    const kbSpecialPressed = kPressed('special');
    const kbSwitch = kPressed('switch');
    const kbPause = JustDown(k.pause) || JustDown(k.pauseAlt);
    const kbConfirm = JustDown(k.confirm) || kbFirePressed;
    const kbBack = JustDown(k.pause);
    const kbDebug = JustDown(k.debug) || JustDown(k.debugAlt);

    const kbActive =
      kbSteer !== 0 || kbThrottle || kbBrake || kbFire || kbSpecial || kbSwitch || kbPause || kbConfirm;

    // ---------- gamepad ----------
    let padSteer = 0;
    let padThrottle = 0;
    let padBrake = 0;
    let padFire = false;
    let padSpecial = false;
    let padFirePressed = false;
    let padSpecialPressed = false;
    let padSwitch = false;
    let padPause = false;
    let padConfirm = false;
    let padBack = false;
    let padDebug = false;
    let padActive = false;

    const pad = this.pad;
    if (pad) {
      const down = (i: number) => pad.isButtonDown(i);
      const value = (i: number) => (i < pad.buttons.length ? pad.getButtonValue(i) : 0);
      const pressed = (i: number) => down(i) && !this.prevPadButtons[i];
      const isTrigger = (i: number) => i === PadButton.LT || i === PadButton.RT;

      // Triggers as buttons: Phaser's own pressed flag needs exactly 1.0,
      // so read the analog value with hysteresis instead.
      for (const i of [PadButton.LT, PadButton.RT]) {
        this.prevTrig[i] = !!this.trig[i];
        const v = value(i);
        if (v >= FIRE_ON) this.trig[i] = true;
        else if (v < FIRE_OFF) this.trig[i] = false;
      }
      const held = (a: BindAction) => settings.pad[a].some((i) => (isTrigger(i) ? this.trig[i] : down(i)));
      const edge = (a: BindAction) =>
        settings.pad[a].some((i) => (isTrigger(i) ? this.trig[i] && !this.prevTrig[i] : pressed(i)));
      const analog = (a: BindAction) =>
        Math.max(0, ...settings.pad[a].map((i) => (isTrigger(i) ? applyDeadzone(value(i), 0.06) : down(i) ? 1 : 0)));

      const lx = applyDeadzone(pad.leftStick.x, STICK_DEADZONE);
      const ly = applyDeadzone(pad.leftStick.y, STICK_DEADZONE);
      let dpadX = 0;
      if (down(PadButton.Left)) dpadX -= 1;
      if (down(PadButton.Right)) dpadX += 1;
      padSteer = dpadX !== 0 ? dpadX : lx;

      // Stick up / down always work as gas / brake too.
      const stickUp = ly < -0.5 ? Math.min(1, (-ly - 0.5) / 0.4) : 0;
      const stickDown = ly > 0.5 ? Math.min(1, (ly - 0.5) / 0.4) : 0;
      padThrottle = Math.max(analog('gas'), stickUp);
      padBrake = Math.max(analog('brake'), stickDown);

      padFire = held('fire');
      padSpecial = held('special');
      padFirePressed = edge('fire');
      padSpecialPressed = edge('special');
      padSwitch = edge('switch');
      padPause = pressed(PadButton.Start);
      padConfirm = pressed(PadButton.A) || pressed(PadButton.Start);
      padBack = pressed(PadButton.B);
      padDebug = pressed(PadButton.Back);

      padActive =
        padSteer !== 0 ||
        padThrottle > 0 ||
        padBrake > 0 ||
        padFire ||
        padSpecial ||
        pad.buttons.some((b) => b.pressed);

      if (!this.padPrimed) {
        // Swallow edges on the first poll (see padPrimed).
        padFirePressed = padSpecialPressed = padSwitch = padPause = padConfirm = padBack = padDebug = false;
        this.padPrimed = true;
      }
      this.prevPadButtons = pad.buttons.map((b) => b.pressed);
    } else {
      this.padPrimed = false;
      this.prevPadButtons = [];
      this.trig = [];
      this.prevTrig = [];
    }

    // ---------- touch ----------
    const tapped = (b: TouchButton) => touch.presses[b] !== this.touchSeen[b];
    const tFire = tapped('fire');
    const tSpecial = tapped('special');
    const tSwitch = tapped('switch');
    const tMenu = tapped('menu');
    this.touchSeen = { ...touch.presses };
    const touchActive =
      tFire || tSpecial || tSwitch || tMenu || touch.held.fire || touch.held.special || touch.steer !== 0 || touch.gas || touch.brake;

    if (padActive) {
      this.lastDevice = 'gamepad';
      touch.show(false);
      // Some browsers accept a gamepad press as the gesture that allows sound.
      if (!audio.running) audio.unlock();
    }
    else if (kbActive) this.lastDevice = 'keyboard';
    else if (touchActive || (this.lastDevice === 'gamepad' && touch.visible)) this.lastDevice = 'touch';

    // ---------- merge ----------
    s.steer = Phaser.Math.Clamp(kbSteer + padSteer + touch.steer, -1, 1);
    s.throttle = Math.max(kbThrottle, padThrottle, touch.gas ? 1 : 0);
    s.brake = Math.max(kbBrake, padBrake, touch.brake ? 1 : 0);
    s.fire = kbFire || padFire || touch.held.fire || tFire;
    s.special = kbSpecial || padSpecial || touch.held.special || tSpecial;
    s.firePressed = kbFirePressed || padFirePressed || tFire;
    s.specialPressed = kbSpecialPressed || padSpecialPressed || tSpecial;
    s.switchWeaponPressed = kbSwitch || padSwitch || tSwitch;
    s.pausePressed = kbPause || padPause || tMenu;
    s.confirmPressed = kbConfirm || padConfirm || tFire;
    s.backPressed = kbBack || padBack || tSpecial || tMenu;
    s.debugPressed = kbDebug || padDebug;
    this.updateNav(pad);
    this.tapped.clear();
    return s;
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (!e.repeat) this.tapped.add(e.keyCode);
  }

  /** Arrow keys / D-pad / stick → navX, navY pulses with key-repeat. */
  private updateNav(pad: PadView | null): void {
    const k = this.keys;
    const held = (key: Phaser.Input.Keyboard.Key) => key.isDown || this.tapped.has(key.keyCode);
    let x = (held(k.right) ? 1 : 0) - (held(k.left) ? 1 : 0);
    let y = (held(k.down) ? 1 : 0) - (held(k.up) ? 1 : 0);
    if (pad && this.padPrimed) {
      const B = PadButton;
      if (x === 0) x = (pad.isButtonDown(B.Right) ? 1 : 0) - (pad.isButtonDown(B.Left) ? 1 : 0);
      if (y === 0) y = (pad.isButtonDown(B.Down) ? 1 : 0) - (pad.isButtonDown(B.Up) ? 1 : 0);
      if (x === 0 && Math.abs(pad.leftStick.x) > 0.6) x = Math.sign(pad.leftStick.x);
      if (y === 0 && Math.abs(pad.leftStick.y) > 0.6) y = Math.sign(pad.leftStick.y);
    }
    if (x === 0 && y === 0) {
      // A flick of the touch pad can be over before this frame: still count it.
      const flick = touch.navPresses !== this.navSeen;
      x = touch.navX || (flick ? touch.lastNav.x : 0);
      y = touch.navY || (flick ? touch.lastNav.y : 0);
    }
    this.navSeen = touch.navPresses;
    const now = this.scene.time.now;
    const h = this.navHeld;
    const s = this.state;
    s.navX = 0;
    s.navY = 0;
    if (x !== h.x || y !== h.y) {
      // Direction changed: fire immediately, then wait before repeating.
      h.x = x;
      h.y = y;
      h.next = now + 380;
      s.navX = x as -1 | 0 | 1;
      s.navY = y as -1 | 0 | 1;
    } else if ((x !== 0 || y !== 0) && now >= h.next) {
      h.next = now + 110;
      s.navX = x as -1 | 0 | 1;
      s.navY = y as -1 | 0 | 1;
    }
  }

  /**
   * Fire a rumble effect on the active pad (no-op where unsupported).
   * strong = low-frequency motor, weak = high-frequency motor (0..1).
   */
  rumble(duration: number, strong = 0.8, weak = 0.5): void {
    if (!settings.rumble) return;
    // Phones that can vibrate (Android) do so for the bigger hits.
    if (this.lastDevice === 'touch' && strong >= 0.4) navigator.vibrate?.(Math.min(duration, 200));
    const pad = this.pad;
    const actuator = pad?.vibration as
      | { playEffect?: (type: string, params: object) => Promise<unknown> }
      | undefined
      | null;
    if (!actuator?.playEffect) return;
    actuator
      .playEffect('dual-rumble', {
        startDelay: 0,
        duration,
        strongMagnitude: strong,
        weakMagnitude: weak,
      })
      .catch(() => {
        /* unsupported on this browser/pad */
      });
  }

  /** Keyboard Key object for a key code (created on first use). */
  private key(code: number): Phaser.Input.Keyboard.Key {
    let k = this.keyCache.get(code);
    if (!k) {
      k = this.scene.input.keyboard!.addKey(code, true);
      this.keyCache.set(code, k);
    }
    return k;
  }

  /** Human-readable prompt label for an action, based on the last device used. */
  label(action: LabelAction): string {
    if (this.lastDevice === 'touch') return TOUCH_LABELS[action];
    const pad = this.lastDevice === 'gamepad';
    const primary = (a: BindAction) => {
      const c = (pad ? settings.pad : settings.keys)[a][0];
      return c === undefined ? '—' : pad ? padName(c) : keyName(c);
    };
    switch (action) {
      case 'fire':
        return primary('fire');
      case 'special':
        return primary('special');
      case 'switch':
        return primary('switch');
      case 'throttle':
        return primary('gas');
      case 'brake':
        return primary('brake');
      case 'pause':
        return pad ? 'MENU' : 'ESC';
      case 'confirm':
        return pad ? 'A' : 'ENTER';
      case 'back':
        return pad ? 'B' : 'ESC';
      case 'steer':
        return pad ? 'L-STICK' : 'ARROWS';
    }
  }

  private handleConnect(): void {
    this.lastDevice = 'gamepad';
  }

  private handleDisconnect(): void {
    if (!this.hasGamepad) {
      touch.show(true);
      this.lastDevice = touch.visible ? 'touch' : 'keyboard';
      this.onDisconnect?.();
    }
  }

  private reprime(): void {
    this.tapped.clear();
    this.touchSeen = { ...touch.presses };
    this.navSeen = touch.navPresses;
    this.padPrimed = false;
  }

  destroy(): void {
    this.scene.input.keyboard?.off('keydown', this.onKeyDown, this);
    this.scene.events.off(Phaser.Scenes.Events.RESUME, this.reprime, this);
    const gp = this.scene.input.gamepad;
    if (gp) {
      gp.off('disconnected', this.handleDisconnect, this);
      gp.off('connected', this.handleConnect, this);
    }
  }
}
