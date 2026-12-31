import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { InputManager } from '../input/InputManager';
import { Road } from '../road/Road';
import { loadScores, loadWins } from '../systems/HighScores';
import { scoreRow, TABLE_HEADER } from './GameOverScene';
import { type Checkpoint, loadCheckpoint } from '../systems/Progress';
import { continuesLeft, difficultyOf } from '../systems/Difficulty';
import { audio } from '../audio/Audio';
import { Menu } from '../ui/Menu';

const FONT = '"Courier New", monospace';

export class TitleScene extends Phaser.Scene {
  private inputs!: InputManager;
  private road!: Road;
  private distance = 0;
  private prompt!: Phaser.GameObjects.Text;
  private padStatus!: Phaser.GameObjects.Text;
  private menu!: Menu;
  private soundHint!: Phaser.GameObjects.Text;
  private readyAt = 0;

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

    const checkpoint = loadCheckpoint();
    const left = checkpoint ? continuesLeft(checkpoint) : 0;

    // Top five from the saved table.
    const scores = loadScores().slice(0, 5);
    const wins = loadWins();
    this.add
      .text(GAME_WIDTH / 2, 322, wins > 0 ? `TOP AGENTS     ★ MISSIONS COMPLETE: ${wins}` : 'TOP AGENTS', { fontFamily: FONT, fontSize: '13px', fontStyle: 'bold', color: COLORS.uiAccent })
      .setOrigin(0.5)
      .setDepth(60);
    this.add
      .text(GAME_WIDTH / 2, 338, TABLE_HEADER, { fontFamily: FONT, fontSize: '13px', color: COLORS.uiDim })
      .setOrigin(0.5)
      .setDepth(60);
    scores.forEach((e, i) => {
      this.add
        .text(GAME_WIDTH / 2, 354 + i * 17, scoreRow(i, e), {
          fontFamily: FONT,
          fontSize: '13px',
          color: i === 0 ? COLORS.ui : COLORS.uiDim,
        })
        .setOrigin(0.5)
        .setDepth(60);
    });

    this.menu = new Menu(
      this,
      GAME_WIDTH / 2,
      474,
      [
        ...(checkpoint
          ? [
              {
                label: () => `CONTINUE  STAGE ${checkpoint.stage + 1}`,
                disabled: () => left <= 0,
                select: () => this.continueRun({ ...checkpoint, continues: checkpoint.continues + 1 }),
              },
            ]
          : []),
        { label: () => (checkpoint ? 'NEW GAME' : 'START MISSION'), select: () => this.scene.launch('Difficulty') },
        { label: () => 'HOW TO PLAY', select: () => this.scene.launch('HowToPlay', { from: 'Title' }) },
        { label: () => 'CONTROLS', select: () => this.scene.launch('Controls', { from: 'Title' }) },
        { label: () => 'SETTINGS', select: () => this.scene.launch('Settings', { from: 'Title' }) },
      ],
      checkpoint ? 32 : 38,
      22,
    );
    if (checkpoint) {
      this.add
        .text(GAME_WIDTH / 2, 474 + 16, `${difficultyOf(checkpoint.difficulty).name}   SCORE ${checkpoint.score.toLocaleString('en-US')}   ${left === Infinity ? '' : left > 0 ? `CONTINUES LEFT ${left}` : 'NO CONTINUES LEFT'}`.trim(), {
          fontFamily: FONT,
          fontSize: '11px',
          color: COLORS.uiDim,
        })
        .setOrigin(0.5)
        .setDepth(60);
    }
    this.menu.container.setDepth(60);

    this.prompt = this.add
      .text(GAME_WIDTH / 2, 668, '', {
        fontFamily: FONT,
        fontSize: '13px',
        color: COLORS.uiDim,
        align: 'center',
        backgroundColor: '#05070bd0',
        padding: { x: 8, y: 5 },
      })
      .setOrigin(0.5)
      .setDepth(60);

    this.soundHint = this.add
      .text(GAME_WIDTH / 2, 716, 'PRESS ANY KEY OR CLICK TO ENABLE SOUND', {
        fontFamily: FONT,
        fontSize: '12px',
        color: '#ffd23f',
      })
      .setOrigin(0.5)
      .setDepth(60);
    this.tweens.add({ targets: this.soundHint, alpha: 0.3, duration: 700, yoyo: true, repeat: -1 });

    this.padStatus = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT - 30, '', { fontFamily: FONT, fontSize: '12px', color: COLORS.uiDim })
      .setOrigin(0.5)
      .setDepth(60);

    audio.music('title');
    audio.setEngine(false);
    this.readyAt = this.time.now + 300;
    // Returning from Settings/Controls: ignore the press that closed them.
    this.events.on(Phaser.Scenes.Events.RESUME, () => (this.readyAt = this.time.now + 150));
  }

  update(_time: number, delta: number): void {
    const s = this.inputs.update();
    this.distance += 180 * (delta / 1000);
    this.road.update(this.distance);
    this.road.draw(this.distance);

    const pad = this.inputs.pad;
    const onTouch = this.inputs.lastDevice === 'touch';
    this.prompt.setText(
      onTouch ? 'TAP A MENU ITEM TO CHOOSE IT\nCONTROLS ARE ON THE PAD AND BUTTONS' : `↑ ↓  CHOOSE     ${this.inputs.label('confirm')}  SELECT\n` +
        `FIRE ${this.inputs.label('fire')}   SPECIAL ${this.inputs.label('special')}   GAS ${this.inputs.label('throttle')}   BRAKE ${this.inputs.label('brake')}`,
    );
    this.soundHint.setVisible(!audio.running).setText(onTouch ? 'TAP TO ENABLE SOUND' : 'PRESS ANY KEY OR CLICK TO ENABLE SOUND');
    this.padStatus.setText(
      pad ? `CONTROLLER: ${pad.id.slice(0, 48)}` : onTouch ? '' : 'NO CONTROLLER DETECTED - PRESS ANY BUTTON ON IT',
    );

    if (this.time.now > this.readyAt) this.menu.update(s);
  }

  private continueRun(checkpoint: Checkpoint): void {
    if (!this.scene.isActive()) return;
    this.scene.start('Game', { checkpoint });
  }
}
