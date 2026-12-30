import Phaser from 'phaser';
import { COLORS, DEPTH, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { InputManager } from '../input/InputManager';
import { audio } from '../audio/Audio';
import { FONT } from '../ui/Menu';
import {
  carMark,
  carTexture,
  MARK_NAMES,
  MAX_LEVEL,
  pickChoices,
  UPGRADES,
  type UpgradeId,
  type UpgradeLevels,
} from '../systems/Upgrades';

export interface UpgradeSceneData {
  levels: UpgradeLevels;
  /** Picks to make in a row. */
  picks: number;
  /** Called once per pick with the chosen upgrade. */
  onPick: (id: UpgradeId) => void;
  /** Called after the last pick; the Game scene is resumed by then. */
  onDone: () => void;
}

const CARD_W = 400;
const CARD_H = 112;
const CARD_Y = [250, 380, 510];

/**
 * Stage-clear upgrade picker: choose 1 of 3. Pauses the Game scene while open.
 */
export class UpgradeScene extends Phaser.Scene {
  private inputs!: InputManager;
  private data_!: UpgradeSceneData;
  private levels!: UpgradeLevels;
  private picksLeft = 0;
  private pickNo = 0;
  private choices: UpgradeId[] = [];
  private index = 0;
  private readyAt = 0;
  private layer?: Phaser.GameObjects.Container;
  private cards: Phaser.GameObjects.Rectangle[] = [];
  private title!: Phaser.GameObjects.Text;
  private carInfo!: Phaser.GameObjects.Text;
  private carIcon!: Phaser.GameObjects.Image;
  private hint!: Phaser.GameObjects.Text;

  constructor() {
    super('Upgrade');
  }

  create(data: UpgradeSceneData): void {
    this.data_ = data;
    this.levels = { ...data.levels };
    this.picksLeft = data.picks;
    this.pickNo = 0;
    this.layer = undefined;
    this.scene.pause('Game');
    this.scene.bringToTop();
    this.inputs = new InputManager(this);

    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x05070b, 0.88).setOrigin(0).setDepth(DEPTH.overlay);
    this.title = this.add
      .text(GAME_WIDTH / 2, 130, '', {
        fontFamily: FONT,
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ffd23f',
        stroke: '#000000',
        strokeThickness: 5,
        align: 'center',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay + 1);
    this.carIcon = this.add.image(GAME_WIDTH / 2 - 120, 650, 'player-car').setDepth(DEPTH.overlay + 1).setScale(1.3);
    this.carInfo = this.add
      .text(GAME_WIDTH / 2 - 92, 650, '', { fontFamily: FONT, fontSize: '14px', color: COLORS.ui, lineSpacing: 4 })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.overlay + 1);
    this.hint = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT - 50, '', { fontFamily: FONT, fontSize: '13px', color: COLORS.uiDim, align: 'center' })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay + 1);
    audio.sfx('extraLife');
    this.showChoices();
  }

  private showChoices(): void {
    this.layer?.destroy();
    this.cards = [];
    this.choices = pickChoices(this.levels);
    this.index = 0;
    this.readyAt = this.time.now + 450; // don't take a press meant for the game
    const total = this.data_.picks;
    this.title.setText(total > 1 ? `UPGRADE EARNED\nPICK ${this.pickNo + 1} OF ${total}` : 'UPGRADE EARNED\nCHOOSE ONE');

    const items: Phaser.GameObjects.GameObject[] = [];
    this.choices.forEach((id, i) => {
      const def = UPGRADES[id];
      const lvl = this.levels[id];
      const y = CARD_Y[i];
      const card = this.add
        .rectangle(GAME_WIDTH / 2, y, CARD_W, CARD_H, 0x101824, 0.95)
        .setStrokeStyle(2, 0x2a3646)
        .setInteractive({ useHandCursor: true });
      card.on('pointerover', () => this.select(i));
      card.on('pointerdown', () => {
        if (this.time.now > this.readyAt) this.choose(i);
      });
      this.cards.push(card);
      const pips = '■'.repeat(lvl) + '□'.repeat(MAX_LEVEL - lvl);
      items.push(
        card,
        this.add.text(GAME_WIDTH / 2 - CARD_W / 2 + 18, y - 38, def.name, {
          fontFamily: FONT,
          fontSize: '20px',
          fontStyle: 'bold',
          color: def.color,
        }),
        this.add
          .text(GAME_WIDTH / 2 + CARD_W / 2 - 18, y - 36, pips, { fontFamily: FONT, fontSize: '16px', color: def.color })
          .setOrigin(1, 0),
        this.add.text(GAME_WIDTH / 2 - CARD_W / 2 + 18, y - 4, `LEVEL ${lvl + 1}`, {
          fontFamily: FONT,
          fontSize: '12px',
          color: COLORS.uiDim,
        }),
        this.add.text(GAME_WIDTH / 2 - CARD_W / 2 + 18, y + 14, def.levels[lvl], {
          fontFamily: FONT,
          fontSize: '14px',
          fontStyle: 'bold',
          color: COLORS.ui,
          wordWrap: { width: CARD_W - 36 },
        }),
      );
    });
    this.layer = this.add.container(0, 0, items).setDepth(DEPTH.overlay + 1);
    this.layer.setAlpha(0);
    this.tweens.add({ targets: this.layer, alpha: 1, duration: 200 });
    this.refresh();
  }

  private select(i: number): void {
    if (i === this.index) return;
    this.index = i;
    audio.sfx('menuMove');
    this.refresh();
  }

  private refresh(): void {
    this.cards.forEach((c, i) => {
      const on = i === this.index;
      c.setStrokeStyle(on ? 3 : 2, on ? 0x3fe0ff : 0x2a3646);
      c.setFillStyle(on ? 0x16263a : 0x101824, 0.95);
    });
    // Show what the selected pick would do to the car model.
    const now = carMark(this.levels);
    const id = this.choices[this.index];
    const after = id ? carMark({ ...this.levels, [id]: this.levels[id] + 1 }) : now;
    this.carIcon.setTexture(carTexture(after));
    this.carInfo.setText(
      after > now ? `${MARK_NAMES[now]}\n→ ${MARK_NAMES[after]}!` : `YOUR CAR\n${MARK_NAMES[now]}`,
    );
    this.carInfo.setColor(after > now ? '#ffd23f' : COLORS.ui);
  }

  private choose(i: number): void {
    const id = this.choices[i];
    if (!id) return;
    this.levels[id]++;
    audio.sfx('pickup');
    this.data_.onPick(id);
    this.picksLeft--;
    this.pickNo++;
    if (this.picksLeft > 0 && pickChoices(this.levels).length > 0) {
      this.showChoices();
      return;
    }
    this.scene.stop();
    this.scene.resume('Game');
    this.data_.onDone();
  }

  update(): void {
    const s = this.inputs.update();
    this.hint.setText(`↑ ↓  CHOOSE     ${this.inputs.label('confirm')}  INSTALL`);
    if (this.time.now <= this.readyAt) return;
    if (s.navY !== 0 && this.choices.length > 0) {
      this.select((this.index + s.navY + this.choices.length) % this.choices.length);
    }
    if (s.confirmPressed) this.choose(this.index);
  }
}
