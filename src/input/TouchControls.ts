/**
 * On-screen controls for phones and tablets: a drive pad (steer, go, stop) and
 * weapon buttons, laid out around the game canvas by CSS (below it in portrait,
 * either side in landscape). They are plain DOM elements, so any number of
 * fingers work at once and nothing covers the road.
 *
 * InputManager reads `touch` every frame. Presses are counted rather than
 * flagged, so a tap shorter than one frame still registers.
 */

export type TouchButton = 'fire' | 'special' | 'switch' | 'menu';
const BUTTONS: TouchButton[] = ['fire', 'special', 'switch', 'menu'];

/** Pad travel (fraction of its radius) before steering, and before go/stop. */
const STEER_DEAD = 0.16;
const STEER_FULL = 0.6;
const DRIVE_DEAD = 0.38;

class TouchControls {
  /** This device has touch controls (a phone or tablet, or ?touch=1 for testing). */
  readonly available: boolean;
  /** The controls are on screen (hidden while a controller is in use). */
  visible = false;

  /** -1..1 */
  steer = 0;
  gas = false;
  brake = false;
  /** Menu direction the pad is held in. */
  navX: -1 | 0 | 1 = 0;
  navY: -1 | 0 | 1 = 0;
  held: Record<TouchButton, boolean> = { fire: false, special: false, switch: false, menu: false };
  /** Total presses so far, per button. */
  presses: Record<TouchButton, number> = { fire: 0, special: 0, switch: 0, menu: 0 };
  /** Total new pad directions so far, and the latest one. */
  navPresses = 0;
  lastNav: { x: -1 | 0 | 1; y: -1 | 0 | 1 } = { x: 0, y: 0 };

  /** Called when the controls appear or disappear, so the game can resize. */
  onLayout?: () => void;

  private root: HTMLElement | null = null;
  private pad!: HTMLElement;
  private knob!: HTMLElement;
  private padPointer: number | null = null;
  private buttons = {} as Record<TouchButton, HTMLElement>;
  /** Which button each finger is on. */
  private fingers = new Map<number, TouchButton>();

  constructor() {
    const forced = new URLSearchParams(location.search).get('touch') === '1';
    this.available = forced || (navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches);
  }

  /** Build the controls (once, before the game starts, so it sizes itself around them). */
  mount(): void {
    if (!this.available || this.root) return;
    const root = document.createElement('div');
    root.id = 'touch';
    root.innerHTML = `
      <div class="tc-drive"><div class="tc-pad" data-pad>
        <span class="tc-go">GO</span><span class="tc-stop">STOP</span>
        <span class="tc-left">◀</span><span class="tc-right">▶</span><i class="tc-knob"></i>
      </div></div>
      <div class="tc-small"><b data-btn="menu">MENU</b><b data-btn="switch">SWAP</b></div>
      <div class="tc-guns"><b data-btn="special">SPECIAL</b><b data-btn="fire">FIRE</b></div>`;
    document.body.appendChild(root);
    this.root = root;
    this.pad = root.querySelector('[data-pad]')!;
    this.knob = root.querySelector('.tc-knob')!;

    this.pad.addEventListener('pointerdown', (e) => {
      if (this.padPointer !== null) return;
      this.padPointer = e.pointerId;
      this.movePad(e);
    });
    for (const id of BUTTONS) {
      const el = root.querySelector<HTMLElement>(`[data-btn="${id}"]`)!;
      this.buttons[id] = el;
      el.addEventListener('pointerdown', (e) => {
        this.fingers.set(e.pointerId, id);
        this.presses[id]++;
        this.refreshButtons();
      });
    }
    // Fingers are followed anywhere on the page, so sliding off a control doesn't drop it.
    window.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.padPointer) this.movePad(e);
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId === this.padPointer) this.releasePad();
      if (this.fingers.delete(e.pointerId)) this.refreshButtons();
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => this.releaseAll());
    // No scrolling, zooming or long-press menus on the controls.
    root.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    // Put down the controller and touch the screen: the controls come back.
    window.addEventListener('pointerdown', () => this.show(true));
    this.show(true);
  }

  show(on: boolean): void {
    if (!this.root || on === this.visible) return;
    this.visible = on;
    document.body.classList.toggle('touch', on);
    if (!on) this.releaseAll();
    this.onLayout?.();
  }

  private movePad(e: PointerEvent): void {
    const r = this.pad.getBoundingClientRect();
    const radius = r.width / 2;
    let x = (e.clientX - r.left - radius) / radius;
    let y = (e.clientY - r.top - radius) / radius;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    const ax = Math.abs(x);
    this.steer = ax < STEER_DEAD ? 0 : Math.sign(x) * Math.min(1, (ax - STEER_DEAD) / (STEER_FULL - STEER_DEAD));
    this.gas = y < -DRIVE_DEAD;
    this.brake = y > DRIVE_DEAD;

    // Menus use whichever direction the thumb leans towards most.
    const sideways = ax > Math.abs(y);
    const nx = (sideways && ax > DRIVE_DEAD ? Math.sign(x) : 0) as -1 | 0 | 1;
    const ny = (!sideways && Math.abs(y) > DRIVE_DEAD ? Math.sign(y) : 0) as -1 | 0 | 1;
    if ((nx !== 0 || ny !== 0) && (nx !== this.navX || ny !== this.navY)) {
      this.navPresses++;
      this.lastNav = { x: nx, y: ny };
    }
    this.navX = nx;
    this.navY = ny;

    this.knob.style.transform = `translate(${x * radius * 0.6}px, ${y * radius * 0.6}px)`;
    this.pad.classList.toggle('go', this.gas);
    this.pad.classList.toggle('stop', this.brake);
  }

  private releasePad(): void {
    this.padPointer = null;
    this.steer = 0;
    this.gas = this.brake = false;
    this.navX = this.navY = 0;
    this.knob.style.transform = '';
    this.pad.classList.remove('go', 'stop');
  }

  private refreshButtons(): void {
    const down = new Set(this.fingers.values());
    for (const id of BUTTONS) {
      this.held[id] = down.has(id);
      this.buttons[id].classList.toggle('on', this.held[id]);
    }
  }

  private releaseAll(): void {
    this.releasePad();
    this.fingers.clear();
    this.refreshButtons();
  }
}

export const touch = new TouchControls();
