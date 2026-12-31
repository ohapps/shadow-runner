import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { InputManager } from '../input/InputManager';
import { audio } from '../audio/Audio';
import { Road } from '../road/Road';
import { Scenery } from '../road/Scenery';
import { FINAL_INDEX } from '../road/stages';
import { buildCarTexture } from '../art/carParts';
import { saveCheckpoint, type Checkpoint } from '../systems/Progress';
import { difficultyOf, type DifficultyId } from '../systems/Difficulty';
import { sanitizeUpgrades, type UpgradeLevels } from '../systems/Upgrades';
import { recordWin } from '../systems/HighScores';
import { Menu, FONT } from '../ui/Menu';

export interface VictoryData {
  score: number;
  lives: number;
  continues: number;
  takedowns: number;
  civilians: number;
  miles: number;
  stageCarsLost: number;
  stageCivilians: number;
  stageTime: number;
  runId: string;
  difficulty: DifficultyId;
  upgrades: UpgradeLevels;
  cash: number;
}

/** Final tally bonuses. */
export const BOSS_BONUS = 25000;
export const SPARE_CAR_BONUS = 5000;
export const NO_CONTINUE_BONUS = 20000;

const STORY = [
  'THE JUGGERNAUT IS SCRAP METAL.',
  'ITS CONVOY IS SCATTERED AND THE\nCOAST ROAD IS OPEN AGAIN.',
  'COMMAND SENDS ONE LAST MESSAGE:\n"GOOD WORK, RUNNER. GET SOME SLEEP."',
  'THE SUN COMES UP OVER THE OPEN ROAD.',
];

const CREDITS = [
  ['SHADOW RUNNER', 'title'],
  ['COVERT PURSUIT DIVISION', 'dim'],
  ['', ''],
  ['THE CAST', 'head'],
  ['THE RUNNER  ...  YOU', ''],
  ['BRUISERS, VIPERS, THRESHERS', ''],
  ['HORNET DRONES', ''],
  ['AND THE JUGGERNAUT', ''],
  ['', ''],
  ['MADE WITH', 'head'],
  ['PHASER 4 AND TYPESCRIPT', ''],
  ['EVERY SPRITE, SOUND AND SONG', ''],
  ['GENERATED IN THE BROWSER', ''],
  ['BUILT WITH CLAUDE CODE', ''],
  ['', ''],
  ['MUSIC', 'head'],
  ['NIGHT CIRCUIT  -  PIT CREW', ''],
  ['IRON TIDE  -  SUNRISE RUN', ''],
  ['', ''],
  ['', ''],
  ['THANK YOU FOR PLAYING', 'title'],
] as const;

type Section = 'tally' | 'ending' | 'credits' | 'choice';

/**
 * The win: a final tally, a short ending (the car driving into the sunrise
 * while the story is told), scrolling credits, then FINISH (enter the score)
 * or OVERTIME (keep driving into endless stages with everything you have).
 */
export class VictoryScene extends Phaser.Scene {
  private inputs!: InputManager;
  private d!: VictoryData;
  private section: Section = 'tally';
  private readyAt = 0;
  private finalScore = 0;
  private layer!: Phaser.GameObjects.Container;
  private prompt!: Phaser.GameObjects.Text;
  private road?: Road;
  private scenery?: Scenery;
  private distance = 0;
  private car?: Phaser.GameObjects.Image;
  private carY = 0;
  private storyText?: Phaser.GameObjects.Text;
  private storyIndex = 0;
  private sectionTime = 0;
  private credits?: Phaser.GameObjects.Container;
  private menu?: Menu;

  constructor() {
    super('Victory');
  }

  create(data: VictoryData): void {
    this.d = { ...data, upgrades: sanitizeUpgrades(data.upgrades) };
    this.inputs = new InputManager(this);
    this.readyAt = this.time.now + 800;
    this.road = undefined;
    this.scenery = undefined;
    this.car = undefined;
    this.credits = undefined;
    this.menu = undefined;
    this.storyText = undefined;
    this.distance = 0;
    recordWin();

    // The run is now an Overtime run: the next checkpoint is stage 11.
    this.layer = this.add.container(0, 0).setDepth(50);
    this.prompt = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT - 30, '', { fontFamily: FONT, fontSize: '13px', color: COLORS.uiDim })
      .setOrigin(0.5)
      .setDepth(60);
    audio.music('ending');
    audio.setEngine(false);
    this.showTally();
  }

  // ---------------------------------------------------------------- tally

  private showTally(): void {
    this.section = 'tally';
    this.sectionTime = 0;
    const d = this.d;
    const n = FINAL_INDEX + 1;
    const lines: Array<[string, number]> = [['STAGE BONUS', 1000 * n]];
    if (d.stageCarsLost === 0) lines.push(['NO CARS LOST', 1000 * n]);
    if (d.stageCivilians === 0) lines.push(['NO CIVILIANS HIT', 500 * n]);
    lines.push(['JUGGERNAUT DESTROYED', BOSS_BONUS]);
    if (d.lives > 0) lines.push([`SPARE CARS x${d.lives}`, d.lives * SPARE_CAR_BONUS]);
    if (d.continues === 0) lines.push(['NO CONTINUES', NO_CONTINUE_BONUS]);
    const level = difficultyOf(d.difficulty);
    for (const line of lines) line[1] = Math.round(line[1] * level.score);
    const total = lines.reduce((a, [, v]) => a + v, 0);
    this.finalScore = d.score + total;

    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x05070b).setOrigin(0).setDepth(0);
    const title = this.add
      .text(GAME_WIDTH / 2, 110, 'MISSION\nCOMPLETE', {
        fontFamily: FONT,
        fontSize: '46px',
        fontStyle: 'bold',
        color: '#3fff8a',
        align: 'center',
        stroke: '#000000',
        strokeThickness: 6,
      })
      .setOrigin(0.5);
    this.layer.add(title);
    this.tweens.add({ targets: title, scale: { from: 1.4, to: 1 }, alpha: { from: 0, to: 1 }, duration: 600, ease: 'Back.Out' });

    const startScore = this.add
      .text(GAME_WIDTH / 2, 210, `${level.name}    SCORE ${d.score.toLocaleString('en-US')}`, { fontFamily: FONT, fontSize: '16px', color: COLORS.uiDim })
      .setOrigin(0.5);
    this.layer.add(startScore);
    lines.forEach(([label, value], i) => {
      const y = 260 + i * 30;
      const l = this.add.text(70, y, label, { fontFamily: FONT, fontSize: '16px', color: COLORS.ui }).setAlpha(0);
      const v = this.add
        .text(GAME_WIDTH - 70, y, `+${value.toLocaleString('en-US')}`, { fontFamily: FONT, fontSize: '16px', fontStyle: 'bold', color: '#ffd23f' })
        .setOrigin(1, 0)
        .setAlpha(0);
      this.layer.add([l, v]);
      this.tweens.add({
        targets: [l, v],
        alpha: 1,
        delay: 700 + i * 380,
        duration: 200,
        onStart: () => audio.sfx('menuMove'),
      });
    });
    const y = 260 + lines.length * 30 + 24;
    const final = this.add
      .text(GAME_WIDTH / 2, y, `FINAL SCORE\n${this.finalScore.toLocaleString('en-US')}`, {
        fontFamily: FONT,
        fontSize: '26px',
        fontStyle: 'bold',
        color: COLORS.ui,
        align: 'center',
      })
      .setOrigin(0.5, 0)
      .setAlpha(0);
    this.layer.add(final);
    this.tweens.add({
      targets: final,
      alpha: 1,
      delay: 900 + lines.length * 380,
      duration: 300,
      onStart: () => audio.sfx('extraLife'),
    });
    const stats = this.add
      .text(
        GAME_WIDTH / 2,
        y + 80,
        `${this.d.miles.toFixed(1)} MI    TAKEDOWNS ${this.d.takedowns}    CONTINUES ${this.d.continues}`,
        { fontFamily: FONT, fontSize: '12px', color: COLORS.uiDim },
      )
      .setOrigin(0.5, 0)
      .setAlpha(0);
    this.layer.add(stats);
    this.tweens.add({ targets: stats, alpha: 1, delay: 1300 + lines.length * 380, duration: 300 });

    // Save the Overtime checkpoint straight away, so the win (and the score) can't be lost.
    const cp: Checkpoint = {
      runId: d.runId,
      difficulty: d.difficulty,
      stage: FINAL_INDEX + 1,
      score: this.finalScore,
      continues: d.continues,
      takedowns: d.takedowns,
      civilians: d.civilians,
      upgrades: { ...d.upgrades },
      cash: d.cash,
      won: true,
    };
    saveCheckpoint(cp);
  }

  // ---------------------------------------------------------------- ending

  private showEnding(): void {
    this.section = 'ending';
    this.sectionTime = 0;
    this.layer.removeAll(true);
    this.children.list.filter((o) => o !== this.layer && o !== this.prompt).forEach((o) => o.destroy());

    const seed = 7;
    this.road = new Road(this, seed, 0);
    this.scenery = new Scenery(this, this.road, 'ending');
    // Sunrise: warm wash over everything, brighter towards the top of the screen.
    for (let i = 0; i < 10; i++) {
      this.add
        .rectangle(0, i * (GAME_HEIGHT / 10), GAME_WIDTH, GAME_HEIGHT / 10, i < 4 ? 0xffb070 : 0xff7a5a, 0.32 - i * 0.022)
        .setOrigin(0)
        .setDepth(40);
    }
    const key = buildCarTexture(this, 'ending-car', this.d.upgrades);
    this.carY = GAME_HEIGHT + 60;
    this.car = this.add.image(GAME_WIDTH / 2, this.carY, key).setDepth(30);
    this.storyIndex = -1;
    this.storyText = this.add
      .text(GAME_WIDTH / 2, 150, '', {
        fontFamily: FONT,
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#ffffff',
        align: 'center',
        lineSpacing: 6,
        stroke: '#000000',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(55);
  }

  private updateEnding(dt: number): void {
    if (!this.road || !this.car || !this.storyText) return;
    this.distance += 240 * dt;
    this.road.update(this.distance);
    this.road.draw(this.distance);
    this.scenery?.update(this.distance);
    // The car rolls up into view, cruises, then pulls away up the road.
    const t = this.sectionTime;
    const target = t < 9 ? 560 : 560 - (t - 9) * (t - 9) * 90;
    this.carY += (target - this.carY) * Math.min(1, dt * (t < 9 ? 1.2 : 6));
    this.car.setPosition(GAME_WIDTH / 2 + Math.sin(t * 0.6) * 18, this.carY);
    // One line of story every 3 seconds.
    const idx = Math.min(STORY.length - 1, Math.floor(t / 3));
    if (idx !== this.storyIndex) {
      this.storyIndex = idx;
      this.storyText.setText(STORY[idx]).setAlpha(0);
      this.tweens.add({ targets: this.storyText, alpha: 1, duration: 500 });
    }
    if (t > 13) this.showCredits();
  }

  // ---------------------------------------------------------------- credits

  private showCredits(): void {
    this.section = 'credits';
    this.sectionTime = 0;
    this.storyText?.setVisible(false);
    const items: Phaser.GameObjects.GameObject[] = [];
    let y = 0;
    for (const [text, style] of CREDITS) {
      const size = style === 'title' ? '24px' : style === 'head' ? '15px' : '13px';
      const color = style === 'title' ? '#3fe0ff' : style === 'head' ? '#ffb13b' : style === 'dim' ? COLORS.uiDim : '#ffffff';
      items.push(
        this.add
          .text(GAME_WIDTH / 2, y, text, {
            fontFamily: FONT,
            fontSize: size,
            fontStyle: style === 'title' || style === 'head' ? 'bold' : 'normal',
            color,
            stroke: '#000000',
            strokeThickness: 4,
          })
          .setOrigin(0.5, 0),
      );
      y += style === 'title' ? 40 : 24;
    }
    const shade = this.add.rectangle(GAME_WIDTH / 2, -40, 340, y + 80, 0x05070b, 0.55).setOrigin(0.5, 0);
    this.credits = this.add.container(0, GAME_HEIGHT + 20, [shade, ...items]).setDepth(55);
  }

  private updateCredits(dt: number): void {
    if (!this.credits) return;
    this.distance += 240 * dt;
    this.road?.update(this.distance);
    this.road?.draw(this.distance);
    this.scenery?.update(this.distance);
    this.credits.y -= 48 * dt;
    if (this.credits.y < -(this.credits.getBounds().height - 160)) this.showChoice();
  }

  // ---------------------------------------------------------------- choice

  private showChoice(): void {
    if (this.section === 'choice') return;
    this.section = 'choice';
    this.readyAt = this.time.now + 300;
    this.credits?.destroy();
    this.credits = undefined;
    const shade = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, 360, 300, 0x05070b, 0.88).setStrokeStyle(2, 0x3fe0ff).setDepth(56);
    const title = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 110, `FINAL SCORE ${this.finalScore.toLocaleString('en-US')}`, {
        fontFamily: FONT,
        fontSize: '18px',
        fontStyle: 'bold',
        color: COLORS.ui,
      })
      .setOrigin(0.5)
      .setDepth(57);
    const info = this.add
      .text(
        GAME_WIDTH / 2,
        GAME_HEIGHT / 2 + 80,
        `OVERTIME: ENDLESS STAGES FROM STAGE ${FINAL_INDEX + 2}\nKEEP YOUR SCORE, ${this.d.lives} SPARE CAR${this.d.lives === 1 ? '' : 'S'} AND UPGRADES`,
        { fontFamily: FONT, fontSize: '11px', color: COLORS.uiDim, align: 'center', lineSpacing: 4 },
      )
      .setOrigin(0.5)
      .setDepth(57);
    this.menu = new Menu(
      this,
      GAME_WIDTH / 2,
      GAME_HEIGHT / 2 - 40,
      [
        { label: () => 'FINISH', select: () => this.finish() },
        { label: () => 'OVERTIME', select: () => this.overtime() },
      ],
      34,
      40,
    );
    this.menu.container.setDepth(57);
    this.layer.add([shade, title, info]);
  }

  private finish(): void {
    const d = this.d;
    this.scene.start('GameOver', {
      score: this.finalScore,
      miles: d.miles,
      takedowns: d.takedowns,
      civilians: d.civilians,
      stage: FINAL_INDEX + 1,
      won: true,
      runId: d.runId,
      difficulty: d.difficulty,
      continues: d.continues,
    });
  }

  private overtime(): void {
    const d = this.d;
    const cp: Checkpoint = {
      runId: d.runId,
      difficulty: d.difficulty,
      stage: FINAL_INDEX + 1,
      score: this.finalScore,
      continues: d.continues,
      takedowns: d.takedowns,
      civilians: d.civilians,
      upgrades: { ...d.upgrades },
      cash: d.cash,
      won: true,
    };
    // At least one car to drive, plus the spares.
    this.scene.start('Game', { checkpoint: cp, lives: d.lives });
  }

  // ---------------------------------------------------------------- loop

  update(_time: number, delta: number): void {
    const s = this.inputs.update();
    const dt = Math.min(delta, 50) / 1000;
    this.sectionTime += dt;
    const ready = this.time.now > this.readyAt;
    const confirm = this.inputs.label('confirm');

    switch (this.section) {
      case 'tally':
        this.prompt.setText(this.sectionTime > 3 ? `PRESS ${confirm} TO CONTINUE` : '');
        if (ready && (s.confirmPressed || this.sectionTime > 9)) {
          audio.sfx('menuSelect');
          this.showEnding();
        }
        break;
      case 'ending':
        this.prompt.setText(`${confirm}  SKIP`);
        this.updateEnding(dt);
        if (ready && s.confirmPressed && this.sectionTime > 1) this.showCredits();
        break;
      case 'credits':
        this.prompt.setText(`${confirm}  SKIP`);
        this.updateCredits(dt);
        if (ready && s.confirmPressed && this.sectionTime > 0.5) this.showChoice();
        break;
      case 'choice':
        this.prompt.setText(`↑ ↓  CHOOSE     ${confirm}  SELECT`);
        this.distance += 120 * dt;
        this.road?.update(this.distance);
        this.road?.draw(this.distance);
        this.scenery?.update(this.distance);
        if (ready) this.menu?.update(s);
        break;
    }
  }
}
