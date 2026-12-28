import Phaser from 'phaser';

export type InputDevice = 'keyboard' | 'gamepad';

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

/**
 * Unifies keyboard and gamepad into a single InputState.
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
  lastDevice: InputDevice = 'keyboard';

  private scene: Phaser.Scene;
  private keys: Record<string, Phaser.Input.Keyboard.Key>;
  private triggerFire = false;
  private triggerSpecial = false;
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
      fire: K.SPACE,
      fireAlt: K.J,
      special: K.K,
      specialAlt: K.SHIFT,
      switchWeapon: K.L,
      pause: K.ESC,
      pauseAlt: K.P,
      confirm: K.ENTER,
      debug: K.F1,
      debugAlt: K.BACKTICK,
    }) as Record<string, Phaser.Input.Keyboard.Key>;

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

  /** The first connected gamepad, if any. */
  get pad(): Phaser.Input.Gamepad.Gamepad | null {
    const gp = this.scene.input.gamepad;
    if (!gp || gp.total === 0) return null;
    const pads = gp.getAll();
    return pads.find((p) => p && p.connected) ?? null;
  }

  get hasGamepad(): boolean {
    return this.pad !== null;
  }

  update(): InputState {
    const s = this.state;
    const k = this.keys;
    const JustDown = Phaser.Input.Keyboard.JustDown;

    // ---------- keyboard ----------
    let kbSteer = 0;
    if (k.left.isDown || k.a.isDown) kbSteer -= 1;
    if (k.right.isDown || k.d.isDown) kbSteer += 1;
    const kbThrottle = k.up.isDown || k.w.isDown ? 1 : 0;
    const kbBrake = k.down.isDown || k.s.isDown ? 1 : 0;
    const kbFire = k.fire.isDown || k.fireAlt.isDown;
    const kbSpecial = k.special.isDown || k.specialAlt.isDown;

    const kbFirePressed = JustDown(k.fire) || JustDown(k.fireAlt);
    const kbSpecialPressed = JustDown(k.special) || JustDown(k.specialAlt);
    const kbSwitch = JustDown(k.switchWeapon);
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
      const value = (i: number) => pad.getButtonValue(i);
      const pressed = (i: number) => down(i) && !this.prevPadButtons[i];

      const lx = applyDeadzone(pad.leftStick.x, STICK_DEADZONE);
      const ly = applyDeadzone(pad.leftStick.y, STICK_DEADZONE);
      let dpadX = 0;
      if (down(PadButton.Left)) dpadX -= 1;
      if (down(PadButton.Right)) dpadX += 1;
      padSteer = dpadX !== 0 ? dpadX : lx;

      // Right trigger = fire (held = continuous). Read as analog with hysteresis.
      const rtRaw = value(PadButton.RT);
      const wasTriggerFire = this.triggerFire;
      if (rtRaw >= FIRE_ON) this.triggerFire = true;
      else if (rtRaw < FIRE_OFF) this.triggerFire = false;

      // Left trigger = special weapon, same hysteresis.
      const ltRaw = value(PadButton.LT);
      const wasTriggerSpecial = this.triggerSpecial;
      if (ltRaw >= FIRE_ON) this.triggerSpecial = true;
      else if (ltRaw < FIRE_OFF) this.triggerSpecial = false;

      // Gas: RB, D-pad up or stick pushed up. Brake: LB, D-pad down or stick down.
      const stickUp = ly < -0.5 ? Math.min(1, (-ly - 0.5) / 0.4) : 0;
      const stickDown = ly > 0.5 ? Math.min(1, (ly - 0.5) / 0.4) : 0;
      padThrottle = Math.max(down(PadButton.RB) || down(PadButton.Up) ? 1 : 0, stickUp);
      padBrake = Math.max(down(PadButton.LB) || down(PadButton.Down) ? 1 : 0, stickDown);

      padFire = this.triggerFire || down(PadButton.A);
      padSpecial = this.triggerSpecial || down(PadButton.B);
      padFirePressed = (this.triggerFire && !wasTriggerFire) || pressed(PadButton.A);
      padSpecialPressed = (this.triggerSpecial && !wasTriggerSpecial) || pressed(PadButton.B);
      padSwitch = pressed(PadButton.Y);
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
      this.triggerFire = false;
      this.triggerSpecial = false;
    }

    if (padActive) this.lastDevice = 'gamepad';
    else if (kbActive) this.lastDevice = 'keyboard';

    // ---------- merge ----------
    s.steer = Phaser.Math.Clamp(kbSteer + padSteer, -1, 1);
    s.throttle = Math.max(kbThrottle, padThrottle);
    s.brake = Math.max(kbBrake, padBrake);
    s.fire = kbFire || padFire;
    s.special = kbSpecial || padSpecial;
    s.firePressed = kbFirePressed || padFirePressed;
    s.specialPressed = kbSpecialPressed || padSpecialPressed;
    s.switchWeaponPressed = kbSwitch || padSwitch;
    s.pausePressed = kbPause || padPause;
    s.confirmPressed = kbConfirm || padConfirm;
    s.backPressed = kbBack || padBack;
    s.debugPressed = kbDebug || padDebug;
    this.updateNav(pad);
    return s;
  }

  /** Arrow keys / D-pad / stick → navX, navY pulses with key-repeat. */
  private updateNav(pad: Phaser.Input.Gamepad.Gamepad | null): void {
    const k = this.keys;
    let x = (k.right.isDown ? 1 : 0) - (k.left.isDown ? 1 : 0);
    let y = (k.down.isDown ? 1 : 0) - (k.up.isDown ? 1 : 0);
    if (pad && this.padPrimed) {
      const B = PadButton;
      if (x === 0) x = (pad.isButtonDown(B.Right) ? 1 : 0) - (pad.isButtonDown(B.Left) ? 1 : 0);
      if (y === 0) y = (pad.isButtonDown(B.Down) ? 1 : 0) - (pad.isButtonDown(B.Up) ? 1 : 0);
      if (x === 0 && Math.abs(pad.leftStick.x) > 0.6) x = Math.sign(pad.leftStick.x);
      if (y === 0 && Math.abs(pad.leftStick.y) > 0.6) y = Math.sign(pad.leftStick.y);
    }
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

  /** Human-readable prompt label for an action, based on the last device used. */
  label(action: 'fire' | 'special' | 'switch' | 'pause' | 'confirm' | 'throttle' | 'brake' | 'steer'): string {
    const pad = this.lastDevice === 'gamepad';
    switch (action) {
      case 'fire':
        return pad ? 'RT' : 'SPACE';
      case 'special':
        return pad ? 'LT' : 'K';
      case 'switch':
        return pad ? 'Y' : 'L';
      case 'pause':
        return pad ? 'START' : 'ESC';
      case 'confirm':
        return pad ? 'A / START' : 'ENTER';
      case 'throttle':
        return pad ? 'RB' : 'UP';
      case 'brake':
        return pad ? 'LB' : 'DOWN';
      case 'steer':
        return pad ? 'L-STICK' : 'ARROWS';
    }
  }

  private handleConnect(): void {
    this.lastDevice = 'gamepad';
  }

  private handleDisconnect(): void {
    if (!this.hasGamepad) {
      this.lastDevice = 'keyboard';
      this.onDisconnect?.();
    }
  }

  destroy(): void {
    const gp = this.scene.input.gamepad;
    if (gp) {
      gp.off('disconnected', this.handleDisconnect, this);
      gp.off('connected', this.handleConnect, this);
    }
  }
}
