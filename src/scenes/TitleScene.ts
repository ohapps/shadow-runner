import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { InputManager } from '../input/InputManager';
import { Road } from '../road/Road';
import { loadScores } from '../systems/HighScores';
import { formatRow } from './GameOverScene';

const FONT = '"Courier New", monospace';

export class TitleScene extends Phaser.Scene {
  private inputs!: InputManager;
  private road!: Road;
  private distance = 0;
  private prompt!: Phaser.GameObjects.Text;
  private padStatus!: Phaser.GameObjects.Text;
  private controls!: Phaser.GameObjects.Text;

  constructor() {
    super('Title');
  }

  create(): void {
    this.inputs = new InputManager(this);
    this.road = new Road(this, 4.2);
    this.distance = 0;

    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x05070b, 0.55).setOrigin(0).setDepth(50);

    this.add
      .text(GAME_WIDTH / 2, 180, 'SHADOW\nRUNNER', {
        fontFamily: FONT,
        fontSize: '64px',
        fontStyle: 'bold',
        color: COLORS.ui,
        align: 'center',
        stroke: '#0a1b24',
        strokeThickness: 8,
        lineSpacing: -6,
      })
      .setOrigin(0.5)
      .setDepth(60)
      .setShadow(0, 0, COLORS.uiAccent, 18, true, true);

    this.add
      .text(GAME_WIDTH / 2, 290, 'COVERT PURSUIT DIVISION', {
        fontFamily: FONT,
        fontSize: '16px',
        color: COLORS.uiAccent,
      })
      .setOrigin(0.5)
      .setDepth(60);

    // Top five from the saved table.
    const scores = loadScores().slice(0, 5);
    this.add
      .text(GAME_WIDTH / 2, 322, 'TOP AGENTS', { fontFamily: FONT, fontSize: '13px', fontStyle: 'bold', color: COLORS.uiAccent })
      .setOrigin(0.5)
      .setDepth(60);
    scores.forEach((e, i) => {
      this.add
        .text(GAME_WIDTH / 2, 342 + i * 18, formatRow(`${i + 1}`, e.name, e.score.toLocaleString('en-US'), e.miles.toFixed(1)), {
          fontFamily: FONT,
          fontSize: '13px',
          color: i === 0 ? COLORS.ui : COLORS.uiDim,
        })
        .setOrigin(0.5)
        .setDepth(60);
    });

    this.prompt = this.add
      .text(GAME_WIDTH / 2, 470, '', { fontFamily: FONT, fontSize: '20px', color: COLORS.ui })
      .setOrigin(0.5)
      .setDepth(60);
    this.tweens.add({ targets: this.prompt, alpha: 0.25, duration: 650, yoyo: true, repeat: -1 });

    this.controls = this.add
      .text(GAME_WIDTH / 2, 590, '', {
        fontFamily: FONT,
        fontSize: '14px',
        color: COLORS.uiDim,
        align: 'center',
        lineSpacing: 6,
      })
      .setOrigin(0.5)
      .setDepth(60);

    this.padStatus = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT - 30, '', { fontFamily: FONT, fontSize: '12px', color: COLORS.uiDim })
      .setOrigin(0.5)
      .setDepth(60);

    // Browsers only expose a gamepad after a button press; any press on the
    // title screen both "wakes" the pad and starts the game.
    this.input.gamepad?.once('down', () => this.startGame());
  }

  update(_time: number, delta: number): void {
    const s = this.inputs.update();
    this.distance += 180 * (delta / 1000);
    this.road.update(this.distance);
    this.road.draw(this.distance);

    const pad = this.inputs.pad;
    const usingPad = this.inputs.lastDevice === 'gamepad';
    this.prompt.setText(usingPad ? 'PRESS  A  TO  START' : 'PRESS  ENTER  TO  START');
    this.controls.setText(
      usingPad
        ? 'STEER  L-STICK / D-PAD\nGAS  RB / STICK UP     BRAKE  LB / STICK DOWN\nFIRE  RT (HOLD) / A     SPECIAL  LT / B     SWITCH  Y\nPAUSE  START     DEBUG  VIEW'
        : 'STEER  ← →  or  A D\nGAS  ↑ / W     BRAKE  ↓ / S\nFIRE  SPACE     SPECIAL  K     SWITCH  L\nPAUSE  ESC     DEBUG  F1',
    );
    this.padStatus.setText(
      pad ? `CONTROLLER: ${pad.id.slice(0, 48)}` : 'NO CONTROLLER DETECTED - PRESS ANY BUTTON ON IT',
    );

    if (s.confirmPressed) this.startGame();
  }

  private startGame(): void {
    if (!this.scene.isActive()) return;
    this.scene.start('Game');
  }
}
