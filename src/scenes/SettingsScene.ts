import Phaser from 'phaser';
import { COLORS, DEPTH, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { InputManager } from '../input/InputManager';
import { audio } from '../audio/Audio';
import { saveSettings, settings } from '../systems/Settings';
import { bar, FONT, Menu } from '../ui/Menu';

/**
 * Settings overlay, opened from the title screen or the pause menu. It pauses
 * the scene that opened it and resumes it on BACK.
 */
export class SettingsScene extends Phaser.Scene {
  private inputs!: InputManager;
  private menu!: Menu;
  private from = 'Title';
  private readyAt = 0;

  constructor() {
    super('Settings');
  }

  create(data: { from?: string }): void {
    this.from = data.from ?? 'Title';
    this.scene.pause(this.from);
    this.scene.bringToTop();
    this.inputs = new InputManager(this);
    this.readyAt = this.time.now + 150;

    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x05070b, 0.92).setOrigin(0).setDepth(DEPTH.overlay);
    this.add
      .text(GAME_WIDTH / 2, 150, 'SETTINGS', { fontFamily: FONT, fontSize: '36px', fontStyle: 'bold', color: COLORS.ui })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    const step = (key: 'music' | 'sfx', dir: number) => {
      settings[key] = Math.round(Phaser.Math.Clamp(settings[key] + dir * 0.1, 0, 1) * 10) / 10;
      saveSettings();
      audio.applyVolumes();
    };
    this.menu = new Menu(
      this,
      GAME_WIDTH / 2,
      260,
      [
        { label: () => `MUSIC  ${bar(settings.music)}`, adjust: (d) => step('music', d), select: () => step('music', 1) },
        { label: () => `EFFECTS  ${bar(settings.sfx)}`, adjust: (d) => step('sfx', d), select: () => step('sfx', 1) },
        {
          label: () => `RUMBLE  ${settings.rumble ? 'ON' : 'OFF'}`,
          adjust: () => this.toggle('rumble'),
          select: () => this.toggle('rumble'),
        },
        {
          label: () => `SCREEN SHAKE  ${settings.shake ? 'ON' : 'OFF'}`,
          adjust: () => this.toggle('shake'),
          select: () => this.toggle('shake'),
        },
        { label: () => 'CONTROLS…', select: () => this.scene.launch('Controls', { from: 'Settings' }) },
        { label: () => 'BACK', select: () => this.close() },
      ],
      48,
      20,
    );
    this.menu.container.setDepth(DEPTH.overlay + 1);

    this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT - 80, '', { fontFamily: FONT, fontSize: '13px', color: COLORS.uiDim, align: 'center' })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay)
      .setName('hint');

    // Coming back from the Controls screen: ignore the press that closed it.
    this.events.on(Phaser.Scenes.Events.RESUME, () => (this.readyAt = this.time.now + 150));
  }

  private toggle(key: 'rumble' | 'shake'): void {
    settings[key] = !settings[key];
    saveSettings();
    if (key === 'rumble' && settings.rumble) this.inputs.rumble(200, 0.6, 0.6);
  }

  private close(): void {
    audio.sfx('menuBack');
    this.scene.stop();
    this.scene.resume(this.from);
  }

  update(): void {
    const s = this.inputs.update();
    (this.children.getByName('hint') as Phaser.GameObjects.Text).setText(
      `◀ ▶ ADJUST     ${this.inputs.label('confirm')} SELECT     ${this.inputs.label('back')} BACK`,
    );
    if (this.time.now < this.readyAt) return;
    if (s.backPressed) {
      this.close();
      return;
    }
    this.menu.update(s);
  }
}
