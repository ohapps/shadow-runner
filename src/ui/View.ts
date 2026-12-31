import type Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { touch } from '../input/TouchControls';

/**
 * How much of the 480x800 playfield is on screen. Normally all of it. On a
 * phone held sideways the height is what limits the game's size, so while
 * driving a strip is trimmed off the top and bottom, making everything about
 * 20% bigger. Menus and overlays are laid out for the full height and keep it.
 */
const FULL = { top: 0, bottom: GAME_HEIGHT };
/** The car stays above y=716, and the boss's weak points sit near y=280. */
const LANDSCAPE = { top: 64, bottom: 724 };

/** The visible rows of the playfield right now. */
export let view = FULL;

/** Call every frame, before the scenes update. */
export function updateView(game: Phaser.Game): void {
  // An overlay (garage, settings...) pauses the Game scene, so it isn't "active" then.
  const driving = game.scene.isActive('Game');
  const next = driving && touch.available && window.innerWidth > window.innerHeight ? LANDSCAPE : FULL;
  if (next !== view) {
    view = next;
    game.scale.setGameSize(GAME_WIDTH, view.bottom - view.top);
  }
  if (driving) game.scene.getScene('Game').cameras.main.scrollY = view.top;
}
