import Phaser from 'phaser';
import { COLORS } from '../config';
import type { InputState } from '../input/InputManager';
import { audio } from '../audio/Audio';

export const FONT = '"Courier New", monospace';

export interface MenuItem {
  /** Text shown (re-read every frame, so it can show live values). */
  label: () => string;
  /** Confirm pressed on this item. */
  select?: () => void;
  /** Left/right pressed on this item (sliders, toggles). */
  adjust?: (dir: -1 | 1) => void;
  /** Greyed out and skipped by the cursor. */
  disabled?: () => boolean;
}

/**
 * A vertical, controller-friendly menu: up/down moves, confirm selects,
 * left/right adjusts. Items can also be tapped or clicked. Drive it by calling `update(input)` each frame.
 */
export class Menu {
  readonly container: Phaser.GameObjects.Container;
  index = 0;
  private texts: Phaser.GameObjects.Text[] = [];
  private cursor: Phaser.GameObjects.Text;
  /** Item tapped since the last update, and which side of it. */
  private tap: { index: number; dir: -1 | 1; at: number } | null = null;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private items: MenuItem[],
    spacing = 38,
    fontSize = 22,
    /** The first tap on an item only highlights it; tapping it again selects. */
    private tapToHighlight = false,
  ) {
    this.texts = items.map((_, i) =>
      scene.add
        .text(x, y + i * spacing, '', { fontFamily: FONT, fontSize: `${fontSize}px`, fontStyle: 'bold', color: COLORS.ui })
        .setOrigin(0.5),
    );
    this.cursor = scene.add.text(0, 0, '▶', { fontFamily: FONT, fontSize: `${fontSize - 4}px`, color: COLORS.uiAccent }).setOrigin(0.5);
    scene.tweens.add({ targets: this.cursor, alpha: 0.35, duration: 380, yoyo: true, repeat: -1 });
    // Tap areas: a full row each. The press must start and end on the same row,
    // so the tap that opened this menu can't also pick something in it.
    let pressed = -1;
    const zones = items.map((_, i) =>
      scene.add
        .zone(x, y + i * spacing, 400, spacing)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => (pressed = i))
        .on('pointerup', (p: Phaser.Input.Pointer) => {
          if (pressed === i) this.tap = { index: i, dir: p.worldX < x ? -1 : 1, at: performance.now() };
          pressed = -1;
        }),
    );
    this.container = scene.add.container(0, 0, [...zones, ...this.texts, this.cursor]);
    while (this.isDisabled(this.index) && this.index < items.length - 1) this.index++;
    this.refresh();
  }

  private isDisabled(i: number): boolean {
    return !!this.items[i].disabled?.();
  }

  /** Handle input; returns true if something was activated this frame. */
  update(s: InputState): boolean {
    let acted = false;
    if (s.navY !== 0) {
      const n = this.items.length;
      let i = this.index;
      for (let k = 0; k < n; k++) {
        i = (i + s.navY + n) % n;
        if (!this.isDisabled(i)) break;
      }
      if (i !== this.index) {
        this.index = i;
        audio.sfx('menuMove');
      }
    }
    // Old taps, from when the menu was not listening, are dropped (allowing for slow frames).
    const tap = this.tap && performance.now() - this.tap.at < 800 && !this.isDisabled(this.tap.index) ? this.tap : null;
    this.tap = null;
    let tapped = false;
    if (tap) {
      tapped = !this.tapToHighlight || tap.index === this.index;
      this.index = tap.index;
      if (!tapped) audio.sfx('menuMove');
    }
    const item = this.items[this.index];
    if (tap && tapped && item.adjust) {
      item.adjust(tap.dir);
      audio.sfx('menuMove');
      this.refresh();
      return true;
    }
    if (s.navX !== 0 && item.adjust) {
      item.adjust(s.navX);
      audio.sfx('menuMove');
      acted = true;
    }
    if ((s.confirmPressed || tapped) && item.select && !this.isDisabled(this.index)) {
      audio.sfx('menuSelect');
      item.select();
      acted = true;
    }
    // The action may have removed this menu (e.g. END GAME tears down the
    // CONTINUE screen); redrawing destroyed text would throw and stop the game.
    if (!this.container.scene) return acted;
    this.refresh();
    return acted;
  }

  refresh(): void {
    this.texts.forEach((t, i) => {
      const dis = this.isDisabled(i);
      t.setText(this.items[i].label());
      t.setColor(dis ? '#4a5566' : i === this.index ? COLORS.uiAccent : COLORS.ui);
    });
    const sel = this.texts[this.index];
    this.cursor.setPosition(sel.x - sel.width / 2 - 20, sel.y);
  }

  setVisible(v: boolean): this {
    this.container.setVisible(v);
    return this;
  }
}

/** "▮▮▮▮▯▯" volume bar for 0..1. */
export function bar(v: number, n = 10): string {
  const filled = Math.round(v * n);
  return '■'.repeat(filled) + '□'.repeat(n - filled);
}
