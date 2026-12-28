import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { InputManager } from '../input/InputManager';
import { addScore, loadScores, qualifies, type ScoreEntry } from '../systems/HighScores';
import { audio } from '../audio/Audio';

const FONT = '"Courier New", monospace';
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-.';
const NAME_KEY = 'shadow-runner.lastName';

export interface GameOverData {
  score: number;
  miles: number;
  takedowns: number;
  civilians: number;
}

/**
 * Mission summary. If the score makes the top 10, the player enters three
 * initials arcade-style (up/down picks a letter, left/right or confirm moves
 * on; keyboard players can also just type), then the table is shown.
 */
export class GameOverScene extends Phaser.Scene {
  private inputs!: InputManager;
  private readyAt = 0;
  private data_!: GameOverData;
  private mode: 'entry' | 'table' = 'table';

  private initials = [0, 0, 0];
  private cursor = 0;
  private letterTexts: Phaser.GameObjects.Text[] = [];
  private caret!: Phaser.GameObjects.Rectangle;
  private entryLayer!: Phaser.GameObjects.Container;
  private tableLayer!: Phaser.GameObjects.Container;
  private prompt!: Phaser.GameObjects.Text;
  /** A letter key was typed this frame (J/K etc. also map to game actions). */
  private typed = false;

  constructor() {
    super('GameOver');
  }

  create(data: Partial<GameOverData>): void {
    this.data_ = {
      score: Math.floor(data.score ?? 0),
      miles: data.miles ?? 0,
      takedowns: data.takedowns ?? 0,
      civilians: data.civilians ?? 0,
    };
    this.inputs = new InputManager(this);
    this.readyAt = this.time.now + 700; // don't skip on a button still held from the game
    this.letterTexts = [];
    this.cursor = 0;

    this.add
      .text(GAME_WIDTH / 2, 90, 'MISSION FAILED', {
        fontFamily: FONT,
        fontSize: '40px',
        fontStyle: 'bold',
        color: '#ff5a3c',
        stroke: '#000000',
        strokeThickness: 6,
      })
      .setOrigin(0.5);

    const d = this.data_;
    this.add
      .text(GAME_WIDTH / 2, 150, `SCORE ${d.score.toLocaleString('en-US')}`, {
        fontFamily: FONT,
        fontSize: '26px',
        fontStyle: 'bold',
        color: COLORS.ui,
      })
      .setOrigin(0.5);
    const stats = [`DISTANCE ${d.miles.toFixed(1)} MI`, `TAKEDOWNS ${d.takedowns}`];
    if (d.civilians > 0) stats.push(`CIVILIANS HIT ${d.civilians}`);
    this.add
      .text(GAME_WIDTH / 2, 188, stats.join('    '), { fontFamily: FONT, fontSize: '13px', color: COLORS.uiDim })
      .setOrigin(0.5);

    this.prompt = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT - 50, '', { fontFamily: FONT, fontSize: '14px', color: COLORS.uiDim, align: 'center' })
      .setOrigin(0.5);

    this.tableLayer = this.add.container(0, 0);
    this.buildEntry();

    if (qualifies(d.score)) {
      this.mode = 'entry';
      // Start from the last initials used on this machine.
      const last = safeGet(NAME_KEY) ?? 'AAA';
      this.initials = [...last.padEnd(3, 'A').slice(0, 3)].map((c) => Math.max(0, LETTERS.indexOf(c)));
      this.entryLayer.setVisible(true);
      this.refreshEntry();
      this.input.keyboard?.on('keydown', this.onTyped, this);
    } else {
      this.mode = 'table';
      this.entryLayer.setVisible(false);
      this.showTable(loadScores(), -1);
    }
  }

  update(): void {
    const s = this.inputs.update();
    const pad = this.inputs.lastDevice === 'gamepad';
    const ready = this.time.now > this.readyAt;

    if (this.mode === 'entry') {
      this.prompt.setText(
        pad
          ? 'UP/DOWN  LETTER     LEFT/RIGHT  MOVE\nA  NEXT / DONE     B  BACK'
          : 'TYPE YOUR INITIALS  or  ↑ ↓ ← →\nENTER  NEXT / DONE     BACKSPACE  BACK',
      );
      const typed = this.typed;
      this.typed = false;
      if (!ready || typed) return;
      if (s.navY !== 0) this.bumpLetter(s.navY > 0 ? 1 : -1);
      if (s.navX !== 0) this.moveCursor(s.navX);
      if (s.confirmPressed) {
        if (this.cursor < 2) this.moveCursor(1);
        else this.submit();
      } else if (s.backPressed) {
        this.moveCursor(-1);
      }
    } else {
      this.prompt.setText(`PRESS ${this.inputs.label('confirm')} TO CONTINUE`);
      if (ready && s.confirmPressed) {
        audio.sfx('menuSelect');
        this.scene.start('Title');
      }
    }
  }

  // ---------------------------------------------------------------- entry

  private buildEntry(): void {
    const title = this.add
      .text(GAME_WIDTH / 2, 270, 'NEW HIGH SCORE!\nENTER YOUR INITIALS', {
        fontFamily: FONT,
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#3fff8a',
        align: 'center',
        lineSpacing: 6,
      })
      .setOrigin(0.5);
    const items: Phaser.GameObjects.GameObject[] = [title];
    for (let i = 0; i < 3; i++) {
      const t = this.add
        .text(GAME_WIDTH / 2 + (i - 1) * 64, 380, 'A', {
          fontFamily: FONT,
          fontSize: '56px',
          fontStyle: 'bold',
          color: COLORS.ui,
        })
        .setOrigin(0.5);
      this.letterTexts.push(t);
      items.push(t);
      // Little up/down arrows hint that letters cycle.
      items.push(
        this.add.text(t.x, 336, '▲', { fontFamily: FONT, fontSize: '14px', color: COLORS.uiDim }).setOrigin(0.5),
        this.add.text(t.x, 424, '▼', { fontFamily: FONT, fontSize: '14px', color: COLORS.uiDim }).setOrigin(0.5),
      );
    }
    this.caret = this.add.rectangle(0, 414, 44, 4, 0x3fe0ff).setOrigin(0.5);
    this.tweens.add({ targets: this.caret, alpha: 0.2, duration: 400, yoyo: true, repeat: -1 });
    items.push(this.caret);
    this.entryLayer = this.add.container(0, 0, items);
  }

  private refreshEntry(): void {
    this.letterTexts.forEach((t, i) => {
      t.setText(LETTERS[this.initials[i]]);
      t.setColor(i === this.cursor ? COLORS.uiAccent : COLORS.ui);
    });
    this.caret.x = this.letterTexts[this.cursor].x;
  }

  private bumpLetter(dir: number): void {
    const n = LETTERS.length;
    this.initials[this.cursor] = (this.initials[this.cursor] + dir + n) % n;
    this.refreshEntry();
    audio.sfx('menuMove');
  }

  private moveCursor(dir: number): void {
    const before = this.cursor;
    this.cursor = Phaser.Math.Clamp(this.cursor + dir, 0, 2);
    this.refreshEntry();
    if (this.cursor !== before) audio.sfx('menuMove');
  }

  private onTyped(e: KeyboardEvent): void {
    if (this.mode !== 'entry' || this.time.now <= this.readyAt) return;
    if (e.key === 'Backspace') {
      this.moveCursor(-1);
      return;
    }
    const ch = e.key.length === 1 ? e.key.toUpperCase() : '';
    const idx = ch ? LETTERS.indexOf(ch) : -1;
    if (idx < 0) return;
    this.typed = true;
    this.initials[this.cursor] = idx;
    if (this.cursor < 2) this.moveCursor(1);
    else this.refreshEntry();
  }

  private submit(): void {
    const name = this.initials.map((i) => LETTERS[i]).join('');
    safeSet(NAME_KEY, name);
    const d = this.data_;
    const entry: ScoreEntry = {
      name,
      score: d.score,
      miles: Math.round(d.miles * 10) / 10,
      takedowns: d.takedowns,
      date: new Date().toISOString().slice(0, 10),
    };
    const { list, rank } = addScore(entry);
    audio.sfx(rank >= 0 ? 'extraLife' : 'menuSelect');
    this.input.keyboard?.off('keydown', this.onTyped, this);
    this.entryLayer.setVisible(false);
    this.mode = 'table';
    this.readyAt = this.time.now + 400;
    this.showTable(list, rank);
  }

  // ---------------------------------------------------------------- table

  private showTable(list: ScoreEntry[], highlight: number): void {
    this.tableLayer.removeAll(true);
    const top = 250;
    const header = this.add
      .text(GAME_WIDTH / 2, top, 'TOP AGENTS', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: COLORS.uiAccent })
      .setOrigin(0.5);
    const cols = this.add
      .text(GAME_WIDTH / 2, top + 30, formatRow('#', 'NAME', 'SCORE', 'MILES'), {
        fontFamily: FONT,
        fontSize: '13px',
        color: COLORS.uiDim,
      })
      .setOrigin(0.5);
    this.tableLayer.add([header, cols]);
    list.forEach((e, i) => {
      const row = this.add
        .text(
          GAME_WIDTH / 2,
          top + 56 + i * 26,
          formatRow(`${i + 1}`, e.name, e.score.toLocaleString('en-US'), e.miles.toFixed(1)),
          {
            fontFamily: FONT,
            fontSize: '16px',
            fontStyle: i === highlight ? 'bold' : 'normal',
            color: i === highlight ? '#3fff8a' : COLORS.ui,
          },
        )
        .setOrigin(0.5);
      if (i === highlight) this.tweens.add({ targets: row, alpha: 0.4, duration: 450, yoyo: true, repeat: -1 });
      this.tableLayer.add(row);
    });
  }
}

/** Fixed-width row so columns line up in the monospace font. */
export function formatRow(rank: string, name: string, score: string, miles: string): string {
  return `${rank.padStart(2)}  ${name.padEnd(4)} ${score.padStart(9)}  ${miles.padStart(6)}`;
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}
