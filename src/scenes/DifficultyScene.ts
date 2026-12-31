import Phaser from 'phaser';
import { COLORS, DEPTH, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { InputManager } from '../input/InputManager';
import { audio } from '../audio/Audio';
import { DIFFICULTIES, DIFFICULTY_IDS } from '../systems/Difficulty';
import { saveSettings, settings } from '../systems/Settings';
import { FONT, Menu } from '../ui/Menu';

/** Pick a difficulty for a new run. Overlay on the title screen; remembers the last choice. */
export class DifficultyScene extends Phaser.Scene {
  private inputs!: InputManager;
  private menu!: Menu;
  private blurb!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private readyAt = 0;

  constructor() {
    super('Difficulty');
  }

  create(): void {
    this.scene.pause('Title');
    this.scene.bringToTop();
    this.inputs = new InputManager(this);
    this.readyAt = this.time.now + 150;

    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x05070b, 0.98).setOrigin(0).setDepth(DEPTH.overlay);
    const text = (y: number, size: number, color: string, str = '') =>
      this.add
        .text(GAME_WIDTH / 2, y, str, { fontFamily: FONT, fontSize: `${size}px`, color, align: 'center', lineSpacing: 6 })
        .setOrigin(0.5)
        .setDepth(DEPTH.overlay);
    text(210, 32, COLORS.ui, 'DIFFICULTY').setFontStyle('bold');

    this.menu = new Menu(
      this,
      GAME_WIDTH / 2,
      310,
      DIFFICULTY_IDS.map((id) => ({
        label: () => DIFFICULTIES[id].name,
        select: () => {
          settings.difficulty = id;
          saveSettings();
          this.scene.stop('Title');
          this.scene.start('Game', { difficulty: id });
        },
      })),
      54,
      28,
    );
    this.menu.container.setDepth(DEPTH.overlay + 1);
    this.menu.index = DIFFICULTY_IDS.indexOf(settings.difficulty);
    this.menu.refresh();

    this.blurb = text(510, 13, COLORS.ui);
    text(580, 12, COLORS.uiDim, 'THE LEVEL IS LOCKED IN FOR THE WHOLE RUN');
    this.hint = text(GAME_HEIGHT - 80, 13, COLORS.uiDim);
  }

  update(): void {
    const s = this.inputs.update();
    this.hint.setText(`↑ ↓  CHOOSE     ${this.inputs.label('confirm')}  START     ${this.inputs.label('back')}  BACK`);
    if (this.time.now >= this.readyAt) {
      if (s.backPressed) {
        audio.sfx('menuBack');
        this.scene.stop();
        this.scene.resume('Title');
        return;
      }
      if (this.menu.update(s)) return;
    }
    const d = DIFFICULTIES[DIFFICULTY_IDS[this.menu.index]];
    this.blurb.setText(d.blurb).setColor(d.color);
  }
}
