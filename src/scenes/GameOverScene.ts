import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { InputManager } from '../input/InputManager';
import { addScore, entryForRun, loadScores, qualifies, type ScoreEntry } from '../systems/HighScores';
import { audio } from '../audio/Audio';
import type { Checkpoint } from '../systems/Progress';
import { continuesLeft, difficultyOf, type DifficultyId } from '../systems/Difficulty';
import { stage } from '../road/stages';
import { Menu } from '../ui/Menu';

/** Seconds to decide whether to continue. */
const CONTINUE_TIME = 10;

const FONT = '"Courier New", monospace';
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-.';
const NAME_KEY = 'shadow-runner.lastName';

export interface GameOverData {
  score: number;
  miles: number;
  takedowns: number;
  civilians: number;
  /** Stage reached (1-based). */
  stage: number;
  difficulty?: DifficultyId;
  /** Where a continue would restart (offered if the run has continues left); absent after the ending. */
  checkpoint?: Checkpoint;
  /** The final boss was beaten in this run (from the ending, or a later Overtime game over). */
  won?: boolean;
  /** Run identity when there's no checkpoint (straight from the ending). */
  runId?: string;
  continues?: number;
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
  private mode: 'continue' | 'entry' | 'table' = 'table';
  private continueLayer?: Phaser.GameObjects.Container;
  private continueMenu!: Menu;
  private countText!: Phaser.GameObjects.Text;
  private countLeft = 0;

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
      stage: data.stage ?? 1,
      checkpoint: data.checkpoint,
      difficulty: data.difficulty ?? data.checkpoint?.difficulty ?? 'easy',
      won: data.won ?? data.checkpoint?.won ?? false,
      runId: data.runId ?? data.checkpoint?.runId,
      continues: data.continues ?? data.checkpoint?.continues ?? 0,
    };
    const finished = data.won === true && !data.checkpoint;
    this.inputs = new InputManager(this);
    this.readyAt = this.time.now + 700; // don't skip on a button still held from the game
    this.letterTexts = [];
    this.cursor = 0;
    this.continueLayer = undefined;

    this.add
      .text(GAME_WIDTH / 2, 90, finished ? 'MISSION COMPLETE' : this.data_.won ? 'OVERTIME OVER' : 'MISSION FAILED', {
        fontFamily: FONT,
        fontSize: finished ? '34px' : '40px',
        fontStyle: 'bold',
        color: finished ? '#3fff8a' : '#ff5a3c',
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
    const stats = [difficultyOf(d.difficulty).name, `${d.won ? '★ ' : ''}STAGE ${d.stage}`, `${d.miles.toFixed(1)} MI`, `TAKEDOWNS ${d.takedowns}`];
    if (d.civilians > 0) stats.push(`CIVILIANS HIT ${d.civilians}`);
    this.add
      .text(GAME_WIDTH / 2, 188, stats.join('   '), { fontFamily: FONT, fontSize: '13px', color: COLORS.uiDim })
      .setOrigin(0.5);

    this.prompt = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT - 50, '', { fontFamily: FONT, fontSize: '14px', color: COLORS.uiDim, align: 'center' })
      .setOrigin(0.5);

    this.tableLayer = this.add.container(0, 0);
    this.buildEntry();
    this.entryLayer.setVisible(false);

    if (d.checkpoint && continuesLeft(d.checkpoint) > 0) this.showContinue(d.checkpoint);
    else this.endRun();
  }

  /** CONTINUE? countdown: restart the checkpoint stage with its score, or end the run. */
  private showContinue(cp: Checkpoint): void {
    this.mode = 'continue';
    this.countLeft = CONTINUE_TIME;
    const s = stage(cp.stage);
    const cars = difficultyOf(cp.difficulty).lives;
    const left = continuesLeft(cp);
    const limit = left === Infinity ? '' : left === 1 ? '\nTHIS IS YOUR LAST CONTINUE' : `\n${left} CONTINUES LEFT`;
    const title = this.add
      .text(GAME_WIDTH / 2, 280, 'CONTINUE?', {
        fontFamily: FONT,
        fontSize: '38px',
        fontStyle: 'bold',
        color: '#ffd23f',
        stroke: '#000000',
        strokeThickness: 6,
      })
      .setOrigin(0.5);
    this.countText = this.add
      .text(GAME_WIDTH / 2, 350, `${CONTINUE_TIME}`, { fontFamily: FONT, fontSize: '64px', fontStyle: 'bold', color: COLORS.ui })
      .setOrigin(0.5);
    const info = this.add
      .text(
        GAME_WIDTH / 2,
        420,
        `RESTART STAGE ${s.number} - ${s.name}\nWITH SCORE ${cp.score.toLocaleString('en-US')} AND ${cars} SPARE CAR${cars === 1 ? '' : 'S'}${limit}`,
        { fontFamily: FONT, fontSize: '13px', color: COLORS.uiDim, align: 'center', lineSpacing: 4 },
      )
      .setOrigin(0.5);
    this.continueMenu = new Menu(
      this,
      GAME_WIDTH / 2,
      490,
      [
        {
          label: () => 'CONTINUE',
          select: () => this.scene.start('Game', { checkpoint: { ...cp, continues: cp.continues + 1 } }),
        },
        { label: () => 'END GAME', select: () => this.endRun() },
      ],
      44,
      22,
    );
    this.continueLayer = this.add.container(0, 0, [title, this.countText, info, this.continueMenu.container]);
  }

  /** No continue: high-score entry if the run made the table, otherwise the table. */
  private endRun(): void {
    this.continueLayer?.destroy();
    this.continueLayer = undefined;
    this.readyAt = Math.max(this.readyAt, this.time.now + 250);
    const d = this.data_;
    if (qualifies(d.score, d.runId) || (d.won && d.runId && entryForRun(d.runId) && !entryForRun(d.runId)?.won)) {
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
      // A continued run that didn't beat its own entry: point that entry out.
      const list = loadScores();
      const runId = d.runId;
      this.showTable(list, runId ? list.findIndex((e) => e.runId === runId) : -1);
    }
  }

  update(_time: number, delta: number): void {
    const s = this.inputs.update();
    const pad = this.inputs.lastDevice === 'gamepad';
    const ready = this.time.now > this.readyAt;

    if (this.mode === 'continue') {
      this.prompt.setText(`↑ ↓  CHOOSE     ${this.inputs.label('confirm')}  SELECT`);
      this.countLeft -= delta / 1000;
      const secs = Math.max(0, Math.ceil(this.countLeft));
      if (this.countText.text !== `${secs}`) {
        this.countText.setText(`${secs}`).setScale(1.25);
        this.tweens.add({ targets: this.countText, scale: 1, duration: 200 });
        if (secs > 0) audio.sfx('menuMove');
      }
      if (this.countLeft <= 0) {
        this.endRun();
        return;
      }
      if (ready) this.continueMenu.update(s);
      return;
    }

    if (this.mode === 'entry') {
      this.prompt.setText(
        this.inputs.lastDevice === 'touch'
          ? 'PAD UP/DOWN  LETTER     LEFT/RIGHT  MOVE\nFIRE  NEXT / DONE     SPECIAL  BACK'
          : pad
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
      stage: d.stage,
      continues: d.continues ?? 0,
      runId: d.runId,
      won: d.won || undefined,
      difficulty: d.difficulty,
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
      .text(GAME_WIDTH / 2, top + 30, TABLE_HEADER, {
        fontFamily: FONT,
        fontSize: '16px',
        color: COLORS.uiDim,
      })
      .setOrigin(0.5);
    this.tableLayer.add([header, cols]);
    list.forEach((e, i) => {
      const row = this.add
        .text(
          GAME_WIDTH / 2,
          top + 56 + i * 26,
          scoreRow(i, e),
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
export function formatRow(rank: string, name: string, score: string, level: string, stage: string, cont: string): string {
  return `${rank.padStart(2)}  ${name.padEnd(4)} ${score.padStart(9)}  ${level.padStart(3)}  ${stage.padStart(5)}  ${cont.padStart(4)}`;
}

export const TABLE_HEADER = formatRow('#', 'NAME', 'SCORE', 'LVL', 'STAGE', 'CONT');

/** One high-score table row. */
export function scoreRow(i: number, e: ScoreEntry): string {
  return formatRow(
    `${i + 1}`,
    e.won ? `${e.name}★` : e.name,
    e.score.toLocaleString('en-US'),
    difficultyOf(e.difficulty).tag,
    e.stage ? `${e.stage}` : '-',
    e.continues === undefined ? '-' : `${e.continues}`,
  );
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
