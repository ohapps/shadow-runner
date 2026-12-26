import Phaser from 'phaser';
import { COLORS, DEPTH, GAME_HEIGHT, GAME_WIDTH, PLAYER } from '../config';
import { InputManager } from '../input/InputManager';
import { Road } from '../road/Road';
import { Scenery } from '../road/Scenery';
import { PlayerCar } from '../entities/PlayerCar';
import { Effects } from '../systems/Effects';
import type { HudData } from './HudScene';

const FONT = '"Courier New", monospace';

export class GameScene extends Phaser.Scene {
  private inputs!: InputManager;
  private road!: Road;
  private scenery!: Scenery;
  private player!: PlayerCar;
  private fx!: Effects;

  /** World coordinate at the player's anchor line. */
  private distance = 0;
  private score = 0;
  private crashes = 0;
  private paused = false;

  private pauseLayer!: Phaser.GameObjects.Container;
  private pauseHint!: Phaser.GameObjects.Text;
  private debugText!: Phaser.GameObjects.Text;
  private debugOn = false;
  private hud: HudData = { score: 0, speed: 0, crashes: 0 };

  constructor() {
    super('Game');
  }

  create(): void {
    this.distance = 0;
    this.score = 0;
    this.crashes = 0;
    this.paused = false;

    this.inputs = new InputManager(this);
    this.inputs.setDisconnectHandler(() => this.setPaused(true));

    const seed = Math.random() * 1000;
    this.road = new Road(this, seed);
    this.scenery = new Scenery(this, this.road, seed.toString());
    this.player = new PlayerCar(this, GAME_WIDTH / 2);
    this.fx = new Effects(this);

    this.buildPauseLayer();
    this.debugText = this.add
      .text(8, 52, '', {
        fontFamily: FONT,
        fontSize: '11px',
        color: '#9cff9c',
        backgroundColor: '#000000aa',
        padding: { x: 4, y: 3 },
      })
      .setDepth(DEPTH.overlay)
      .setVisible(false);

    this.scene.launch('Hud');
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scene.stop('Hud'));

    // Pause automatically if the tab loses focus.
    this.game.events.on(Phaser.Core.Events.BLUR, this.onBlur, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(Phaser.Core.Events.BLUR, this.onBlur, this));
  }

  update(_time: number, delta: number): void {
    const input = this.inputs.update();
    // Clamp dt so a long frame (tab switch, breakpoint) can't teleport the car.
    const dt = Math.min(delta, 50) / 1000;

    if (input.debugPressed) {
      this.debugOn = !this.debugOn;
      this.debugText.setVisible(this.debugOn);
    }
    if (input.pausePressed) this.setPaused(!this.paused);

    if (this.paused) {
      this.pauseHint.setText(`${this.inputs.label('pause')}  RESUME`);
      this.updateDebug();
      return;
    }

    this.player.update(input, dt);

    const dy = this.player.status === 'driving' ? this.player.speed * dt : PLAYER.cruiseSpeed * 0.25 * dt;
    this.distance += dy;
    this.fx.scroll(dy);

    this.road.draw(this.distance);
    this.scenery.update(this.distance);

    this.checkRoadEdge();

    if (this.player.status === 'driving') {
      // Score: distance covered, with a bonus for driving fast.
      const fast = this.player.speed / PLAYER.maxSpeed;
      this.score += dy * 0.05 * (1 + fast);
    }

    this.hud.score = this.score;
    this.hud.speed = this.player.status === 'driving' ? this.player.speed : 0;
    this.hud.crashes = this.crashes;
    this.game.events.emit('hud', this.hud);

    this.updateDebug();
  }

  private checkRoadEdge(): void {
    const p = this.player;
    if (p.status !== 'driving' || p.invulnerable) return;
    const world = Road.worldAt(p.y, this.distance);
    if (!this.road.isOnRoad(p.x, world, p.halfWidth)) {
      this.crashPlayer();
    }
  }

  private crashPlayer(): void {
    const p = this.player;
    this.fx.explosion(p.x, p.y, 1);
    this.inputs.rumble(450, 1, 0.7);
    p.crash();
    this.crashes++;

    this.time.delayedCall(PLAYER.respawnDelay, () => {
      const r = this.road.sample(Road.worldAt(p.y, this.distance));
      p.respawn(r.center);
    });
  }

  private setPaused(value: boolean): void {
    this.paused = value;
    this.pauseLayer.setVisible(value);
    if (value) this.time.paused = true;
    else this.time.paused = false;
  }

  private onBlur(): void {
    this.setPaused(true);
  }

  private buildPauseLayer(): void {
    const shade = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.6).setOrigin(0);
    const title = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 30, 'PAUSED', {
        fontFamily: FONT,
        fontSize: '42px',
        fontStyle: 'bold',
        color: COLORS.ui,
      })
      .setOrigin(0.5);
    this.pauseHint = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 24, '', { fontFamily: FONT, fontSize: '16px', color: COLORS.uiDim })
      .setOrigin(0.5);
    this.pauseLayer = this.add.container(0, 0, [shade, title, this.pauseHint]).setDepth(DEPTH.overlay).setVisible(false);
  }

  private updateDebug(): void {
    if (!this.debugOn) return;
    const s = this.inputs.state;
    const p = this.player;
    const pad = this.inputs.pad;
    const r = this.road.sample(Road.worldAt(p.y, this.distance));
    this.debugText.setText(
      [
        `fps     ${this.game.loop.actualFps.toFixed(0)}`,
        `dist    ${this.distance.toFixed(0)}`,
        `speed   ${p.speed.toFixed(0)}  vx ${p.lateralVelocity.toFixed(0)}`,
        `status  ${p.status}${p.invulnerable ? ' (inv)' : ''}`,
        `road    c ${r.center.toFixed(0)}  hw ${r.halfWidth.toFixed(0)}`,
        `input   ${this.inputs.lastDevice}`,
        `steer   ${s.steer.toFixed(2)}  gas ${s.throttle.toFixed(2)}  brk ${s.brake.toFixed(2)}`,
        `pad     ${pad ? pad.id.slice(0, 30) : 'none'}`,
      ].join('\n'),
    );
  }
}
