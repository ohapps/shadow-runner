import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from './config';
import { BootScene } from './scenes/BootScene';
import { PreloadScene } from './scenes/PreloadScene';
import { TitleScene } from './scenes/TitleScene';
import { GameScene } from './scenes/GameScene';
import { HudScene } from './scenes/HudScene';
import { GameOverScene } from './scenes/GameOverScene';
import { SettingsScene } from './scenes/SettingsScene';
import { ControlsScene } from './scenes/ControlsScene';
import { GarageScene } from './scenes/GarageScene';
import { HowToPlayScene } from './scenes/HowToPlayScene';
import { touch } from './input/TouchControls';
import { updateView } from './ui/View';
import { VictoryScene } from './scenes/VictoryScene';
import { DifficultyScene } from './scenes/DifficultyScene';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: '#07090d',
  pixelArt: true,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  input: {
    keyboard: true,
    gamepad: true,
  },
  scene: [BootScene, PreloadScene, TitleScene, GameScene, HudScene, GameOverScene, SettingsScene, ControlsScene, GarageScene, HowToPlayScene, VictoryScene, DifficultyScene],
};

touch.mount();
const game = new Phaser.Game(config);
touch.onLayout = () => game.scale.refresh();
game.events.on(Phaser.Core.Events.PRE_STEP, () => updateView(game));
game.events.once(Phaser.Core.Events.READY, () => document.getElementById('boot')?.remove());

// Handy for debugging from the browser console.
if (import.meta.env.DEV) {
  (window as unknown as { game: Phaser.Game }).game = game;
  void import('./audio/Audio').then(({ audio }) => ((window as unknown as { audio: unknown }).audio = audio));
}
