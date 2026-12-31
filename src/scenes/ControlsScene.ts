import Phaser from 'phaser';
import { COLORS, DEPTH, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { InputManager, PadButton } from '../input/InputManager';
import { audio } from '../audio/Audio';
import {
  BIND_ACTIONS,
  BIND_LABELS,
  type BindAction,
  bind,
  bindingLabel,
  keyName,
  padName,
  resetBindings,
} from '../systems/Settings';
import { FONT, Menu } from '../ui/Menu';

/** Keys and buttons that stay fixed (steering, pause, menus, debug). */
const RESERVED_KEYS = new Set([37, 39, 65, 68, 27, 13, 80, 112, 192]);
const RESERVED_PAD = new Set<number>([PadButton.Start, PadButton.Back, PadButton.Left, PadButton.Right, 16]);

/**
 * Controls screen: shows every binding for keyboard and controller and lets
 * the player remap them. Select an action, then press the new key or button;
 * whichever device it comes from is the one that's changed.
 */
export class ControlsScene extends Phaser.Scene {
  private inputs!: InputManager;
  private menu!: Menu;
  private from = 'Title';
  private readyAt = 0;
  private capturing: BindAction | null = null;
  /** Capture only arms once every button is released (so the A that opened it doesn't count). */
  private armed = false;
  private prevPad: boolean[] = [];
  private prompt!: Phaser.GameObjects.Text;
  private status!: Phaser.GameObjects.Text;
  private statusUntil = 0;

  constructor() {
    super('Controls');
  }

  create(data: { from?: string }): void {
    this.from = data.from ?? 'Title';
    this.scene.pause(this.from);
    this.scene.bringToTop();
    this.inputs = new InputManager(this);
    this.readyAt = this.time.now + 150;
    this.capturing = null;

    const D = DEPTH.overlay;
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x05070b, 0.95).setOrigin(0).setDepth(D);
    this.add
      .text(GAME_WIDTH / 2, 70, 'CONTROLS', { fontFamily: FONT, fontSize: '32px', fontStyle: 'bold', color: COLORS.ui })
      .setOrigin(0.5)
      .setDepth(D);
    this.add
      .text(GAME_WIDTH / 2, 116, `${'ACTION'.padEnd(16)}${'KEYBOARD'.padEnd(13)}${'CONTROLLER'.padEnd(13)}`, {
        fontFamily: FONT,
        fontSize: '13px',
        color: COLORS.uiDim,
      })
      .setOrigin(0.5)
      .setDepth(D);

    const row = (a: BindAction) =>
      `${BIND_LABELS[a].padEnd(16)}${bindingLabel('keys', a).padEnd(13)}${bindingLabel('pad', a).padEnd(13)}`;
    this.menu = new Menu(
      this,
      GAME_WIDTH / 2,
      150,
      [
        ...BIND_ACTIONS.map((a) => ({ label: () => row(a), select: () => this.startCapture(a) })),
        {
          label: () => 'RESET TO DEFAULTS',
          select: () => {
            resetBindings();
            this.flash('DEFAULT CONTROLS RESTORED', '#3fff8a');
          },
        },
        { label: () => 'BACK', select: () => this.close() },
      ],
      34,
      13,
    );
    this.menu.container.setDepth(D + 1);

    // Fixed controls, for reference.
    this.add
      .text(
        GAME_WIDTH / 2,
        440,
        [
          'TOUCH SCREENS USE THE ON-SCREEN PAD AND BUTTONS',
          '',
          'FIXED CONTROLS',
          '',
          'STEER        ← → / A D      L-STICK / D-PAD',
          'GAS / BRAKE  (ALSO)         L-STICK UP / DOWN',
          'PAUSE        ESC / P        MENU',
          'MENUS        ENTER / ESC    A / B',
          ...(import.meta.env.DEV ? ['DEBUG        F1             VIEW'] : []),
        ].join('\n'),
        { fontFamily: FONT, fontSize: '12px', color: COLORS.uiDim, align: 'left', lineSpacing: 4 },
      )
      .setOrigin(0.5, 0)
      .setDepth(D);

    this.prompt = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT - 70, '', { fontFamily: FONT, fontSize: '13px', color: COLORS.uiDim, align: 'center' })
      .setOrigin(0.5)
      .setDepth(D);
    this.status = this.add
      .text(GAME_WIDTH / 2, 395, '', { fontFamily: FONT, fontSize: '14px', fontStyle: 'bold', color: '#ffd23f' })
      .setOrigin(0.5)
      .setDepth(D);

    this.input.keyboard!.on('keydown', this.onKey, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.input.keyboard?.off('keydown', this.onKey, this));
  }

  private startCapture(a: BindAction): void {
    this.capturing = a;
    this.armed = false;
    this.readyAt = this.time.now + 200;
    this.flash(`PRESS A KEY OR BUTTON FOR ${BIND_LABELS[a]}`, '#ffd23f', 60000);
  }

  private finish(device: 'keys' | 'pad', code: number): void {
    const a = this.capturing!;
    if (device === 'keys' ? RESERVED_KEYS.has(code) : RESERVED_PAD.has(code)) {
      const name = device === 'keys' ? keyName(code) : padName(code);
      this.flash(`${name} IS RESERVED - TRY ANOTHER`, '#ff5a3c', 60000);
      audio.sfx('menuBack');
      return;
    }
    bind(device, a, code);
    this.capturing = null;
    audio.sfx('menuSelect');
    this.flash(`${BIND_LABELS[a]} = ${device === 'keys' ? keyName(code) : padName(code)}`, '#3fff8a');
    this.readyAt = this.time.now + 250;
  }

  private onKey(e: KeyboardEvent): void {
    // Ignore auto-repeat, e.g. the Space or Enter that opened capture still being held.
    if (!this.capturing || !this.armed || e.repeat) return;
    if (e.keyCode === 27) {
      // Escape cancels.
      this.capturing = null;
      this.flash('CANCELLED', COLORS.uiDim);
      this.readyAt = this.time.now + 200;
      return;
    }
    this.finish('keys', e.keyCode);
  }

  private flash(text: string, color: string, ms = 1800): void {
    this.status.setText(text).setColor(color);
    this.statusUntil = this.time.now + ms;
  }

  private close(): void {
    audio.sfx('menuBack');
    this.scene.stop();
    this.scene.resume(this.from);
  }

  update(): void {
    const s = this.inputs.update();
    if (this.time.now > this.statusUntil) this.status.setText('');
    const pad = this.inputs.pad;

    if (this.capturing) {
      this.prompt.setText(
        this.inputs.lastDevice === 'touch'
          ? 'PRESS A KEY OR CONTROLLER BUTTON\nMENU  CANCEL'
          : 'KEYBOARD: ESC TO CANCEL\nCONTROLLER: PRESS THE NEW BUTTON',
      );
      if (this.inputs.lastDevice === 'touch' && s.backPressed) {
        this.capturing = null;
        this.flash('CANCELLED', COLORS.uiDim);
        return;
      }
      // Watch the controller for a fresh press (triggers count past halfway).
      const now = pad ? pad.buttons.map((b) => b.value > 0.5) : [];
      if (!this.armed) {
        // Arm once nothing is held and a moment has passed.
        if (!now.some(Boolean) && this.time.now > this.readyAt) this.armed = true;
      } else {
        const i = now.findIndex((d, idx) => d && !this.prevPad[idx]);
        if (i >= 0) this.finish('pad', i);
      }
      this.prevPad = now;
      this.menu.refresh();
      return;
    }

    this.prompt.setText(
      `↑ ↓ CHOOSE     ${this.inputs.label('confirm')} REMAP     ${this.inputs.label('back')} BACK\nGAS, BRAKE, FIRE AND SPECIAL WORK BEST ON TRIGGERS OR BUMPERS`,
    );
    if (this.time.now < this.readyAt) return;
    if (s.backPressed) {
      this.close();
      return;
    }
    this.menu.update(s);
  }
}
