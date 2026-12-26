import Phaser from 'phaser';
import { COLORS, DEPTH, GAME_HEIGHT, GAME_WIDTH, PLAYER, PLAYER_ANCHOR_Y } from '../config';
import { InputManager } from '../input/InputManager';
import { Road } from '../road/Road';
import { Scenery } from '../road/Scenery';
import { RoadObjects } from '../road/RoadObjects';
import { PIECE_KINDS } from '../road/pieces';
import { PlayerCar } from '../entities/PlayerCar';
import { Effects } from '../systems/Effects';
import type { HudData } from './HudScene';

const FONT = '"Courier New", monospace';

export class GameScene extends Phaser.Scene {
  private inputs!: InputManager;
  private road!: Road;
  private scenery!: Scenery;
  private objects!: RoadObjects;
  private debugKeys: Phaser.Input.Keyboard.Key[] = [];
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
    this.objects = new RoadObjects(this, this.road);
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

    // Debug: number keys 1-6 queue a specific road piece (only while the overlay is on).
    const K = Phaser.Input.Keyboard.KeyCodes;
    this.debugKeys = [K.ONE, K.TWO, K.THREE, K.FOUR, K.FIVE, K.SIX].map((k) => this.input.keyboard!.addKey(k));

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
    if (this.debugOn) {
      this.debugKeys.forEach((key, i) => {
        if (Phaser.Input.Keyboard.JustDown(key)) this.road.forceNext(PIECE_KINDS[i]);
      });
    }

    if (this.paused) {
      this.pauseHint.setText(`${this.inputs.label('pause')}  RESUME`);
      this.updateDebug();
      return;
    }

    this.player.update(input, dt);

    const dy = this.player.status === 'driving' ? this.player.speed * dt : PLAYER.cruiseSpeed * 0.25 * dt;
    this.distance += dy;
    this.fx.scroll(dy);

    this.road.update(this.distance);
    this.road.draw(this.distance);
    this.scenery.update(this.distance);
    this.objects.update(this.distance);

    this.checkRoadEdge();
    this.checkHazards();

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
    // Check the car's centre and its nose, so driving into a fork's median
    // or a bridge rail crashes as soon as the bonnet touches it.
    const centre = Road.worldAt(p.y, this.distance);
    const nose = centre + 18;
    if (!this.road.isOnRoad(p.x, centre, p.halfWidth) || !this.road.isOnRoad(p.x, nose, p.halfWidth - 3)) {
      this.crashPlayer();
    }
  }

  private checkHazards(): void {
    const p = this.player;
    if (p.status !== 'driving') return;
    const hit = this.objects.collide(p.x, Road.worldAt(p.y, this.distance), 11, 22);
    if (hit === 'barrier' && !p.invulnerable) {
      this.crashPlayer();
    } else if (hit === 'oil' && !p.invulnerable) {
      p.skid();
      this.inputs.rumble(300, 0.3, 0.8);
    }
  }

  private crashPlayer(): void {
    const p = this.player;
    this.fx.explosion(p.x, p.y, 1);
    this.inputs.rumble(450, 1, 0.7);
    p.crash();
    this.crashes++;

    this.time.delayedCall(PLAYER.respawnDelay, () => {
      const w = Road.worldAt(PLAYER_ANCHOR_Y, this.distance);
      this.objects.clearNear(w, 100, 700);
      p.respawn(this.road.safeX(p.x, w));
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
    const w = Road.worldAt(p.y, this.distance);
    const r = this.road.sample(w);
    this.debugText.setText(
      [
        `fps     ${this.game.loop.actualFps.toFixed(0)}`,
        `dist    ${this.distance.toFixed(0)}`,
        `speed   ${p.speed.toFixed(0)}  vx ${p.lateralVelocity.toFixed(0)}`,
        `status  ${p.status}${p.invulnerable ? ' (inv)' : ''}`,
        `piece   ${this.road.describe(w)}`,
        `road    ${r.outerLeft.toFixed(0)}..${r.outerRight.toFixed(0)}  diff ${Road.difficultyAt(w).toFixed(2)}`,
        `input   ${this.inputs.lastDevice}`,
        `steer   ${s.steer.toFixed(2)}  gas ${s.throttle.toFixed(2)}  brk ${s.brake.toFixed(2)}`,
        `pad     ${pad ? pad.id.slice(0, 30) : 'none'}`,
        `keys 1-6 queue: ${PIECE_KINDS.map((k, i) => `${i + 1}${k.slice(0, 4)}`).join(' ')}`,
      ].join('\n'),
    );
  }
}
