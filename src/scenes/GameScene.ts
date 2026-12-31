import Phaser from 'phaser';
import { COLORS, DAMAGE, DEPTH, GAME_HEIGHT, GAME_WIDTH, MILES_PER_PX, PLAYER, PLAYER_ANCHOR_Y, RULES, TRAFFIC } from '../config';
import { InputManager } from '../input/InputManager';
import { Road } from '../road/Road';
import { Scenery } from '../road/Scenery';
import { RoadObjects } from '../road/RoadObjects';
import { PIECE_KINDS } from '../road/pieces';
import { PlayerCar } from '../entities/PlayerCar';
import { Effects } from '../systems/Effects';
import { Traffic, type SpawnKind } from '../systems/Traffic';
import { SPECIALS, Weapons } from '../systems/Weapons';
import { DayNight } from '../systems/DayNight';
import { SupplyStop } from '../systems/SupplyStop';
import { type Checkpoint, freshCheckpoint, saveCheckpoint } from '../systems/Progress';
import { difficultyOf, type Difficulty, type DifficultyId } from '../systems/Difficulty';
import { ARENA_START, FINAL_INDEX, isOvertime, stage, stageIndexAt, stageProgress, stageStart } from '../road/stages';
import { Boss, type BossEnv } from '../entities/Boss';
import { audio } from '../audio/Audio';
import {
  CASH_PER_POINT,
  MAX_LEVEL,
  REPAIR_PER_POINT,
  sanitizeUpgrades,
  SPECIAL_PRICES,
  upgradePrice,
  upgradeStats,
  type UpgradeLevels,
} from '../systems/Upgrades';
import { buildCarTexture } from '../art/carParts';
import type { GarageShop } from './GarageScene';
import { Menu } from '../ui/Menu';
import { ZONES, zoneAt, zoneIndexAt } from '../road/zones';
import type { HudData } from './HudScene';
import { BOSS_BONUS } from './VictoryScene';

const FONT = '"Courier New", monospace';

export class GameScene extends Phaser.Scene {
  private inputs!: InputManager;
  private road!: Road;
  private scenery!: Scenery;
  private objects!: RoadObjects;
  private debugKeys: Phaser.Input.Keyboard.Key[] = [];
  private player!: PlayerCar;
  private fx!: Effects;
  private traffic!: Traffic;
  private weapons!: Weapons;
  private dayNight!: DayNight;
  /** Supply-truck cutscene in progress, if any. */
  private supplyStop: SupplyStop | null = null;
  /** Where a continue restarts this run: the start of the current stage. */
  private checkpoint!: Checkpoint;
  /** The run's difficulty level. */
  private level!: Difficulty;
  /** 0-based stage the player is on. */
  private stageIndex = 0;
  /** Per-stage stats for the clear bonus. */
  private stageTime = 0;
  private stageCarsLost = 0;
  private stageCivilians = 0;
  /** Which zone stretch the player is in (counts up; zone = n % ZONES.length). */
  private wakeTick = 0;
  private toolKeys: Phaser.Input.Keyboard.Key[] = [];
  private spawnKeys: Array<[Phaser.Input.Keyboard.Key, SpawnKind]> = [];

  /** World coordinate at the player's anchor line. */
  private distance = 0;
  private score = 0;
  private crashes = 0;
  private takedowns = 0;
  private paused = false;
  /** Reserve cars. */
  private lives = 0;
  /** Armor fraction last frame, for the "armor critical" warning. */
  private lastArmor = 1;
  private smokeTick = 0;
  /** Installed upgrades and unspent garage cash. */
  private upgrades!: UpgradeLevels;
  private cash = 0;
  private scoreSeen = 0;
  /** Which stage's garage was last visited (one visit each). */
  private garageVisited = -1;
  private carTexIndex = 0;
  /** In the garage: the engine stays off until the player leaves. */
  private shopping = false;
  /** The final boss, while it's on the road. */
  private boss: Boss | null = null;
  /** The boss warning has been given (the arena is being cleared). */
  private bossWarned = false;
  /** The boss is beaten: the victory sequence is running. */
  private victory = false;
  /** Seconds of slow motion left (the boss's death). */
  private slowmo = 0;
  private lastBossHit = 0;
  private nextExtraLife = 0;
  private gameOver = false;
  private civiliansHit = 0;

  private pauseLayer!: Phaser.GameObjects.Container;
  private pauseHint!: Phaser.GameObjects.Text;
  private pauseMenu!: Menu;
  /** Frames to ignore menu input for (after opening the menu or returning to it). */
  private menuWait = 0;
  private debugText!: Phaser.GameObjects.Text;
  private debugOn = false;
  private hud: HudData = {
    score: 0,
    speed: 0,
    crashes: 0,
    takedowns: 0,
    special: '',
    specialHint: '',
    armor: 1,
    cash: 0,
    lives: 0,
    stage: 1,
    stageProgress: 0,
    boss: null,
  };

  constructor() {
    super('Game');
  }

  /**
   * `checkpoint` continues a run from the start of a stage; omit it for a new
   * game at `difficulty`. `lives` carries the reserve cars into Overtime after the ending.
   */
  create(data?: { checkpoint?: Checkpoint; lives?: number; difficulty?: DifficultyId }): void {
    const cp = data?.checkpoint ?? freshCheckpoint(difficultyOf(data?.difficulty).id);
    this.level = difficultyOf(cp.difficulty);
    const continuing = !!data?.checkpoint && data.lives === undefined;
    this.checkpoint = { ...cp };
    this.stageIndex = cp.stage;
    this.distance = stageStart(cp.stage);
    this.supplyStop = null;
    this.score = cp.score;
    this.crashes = 0;
    this.takedowns = cp.takedowns;
    this.paused = false;
    // The scene clock's paused flag survives a restart; make sure it's running.
    this.time.paused = false;
    this.lives = data?.lives ?? this.level.lives;
    this.boss = null;
    this.bossWarned = false;
    this.victory = false;
    this.slowmo = 0;
    this.lastBossHit = 0;
    this.nextExtraLife = (Math.floor(cp.score / this.level.extraLifeEvery) + 1) * this.level.extraLifeEvery;
    this.gameOver = false;
    this.lastArmor = 1;
    this.civiliansHit = cp.civilians;
    this.resetStageStats();

    this.inputs = new InputManager(this);
    this.inputs.setDisconnectHandler(() => this.setPaused(true));

    const seed = Math.random() * 1000;
    this.road = new Road(this, seed, this.distance);
    this.scenery = new Scenery(this, this.road, seed.toString());
    this.objects = new RoadObjects(this, this.road);
    this.player = new PlayerCar(this, GAME_WIDTH / 2);
    this.fx = new Effects(this);
    this.traffic = new Traffic(this, this.road, this.objects, this.fx, {
      playerHit: (cause) => {
        const collision = cause !== 'bullet' && cause !== 'bomb';
        const ram = cause === 'ram' || cause === 'ramHard';
        const amount = DAMAGE[cause] * (ram ? this.player.ramDamageMul : 1);
        if (amount > 0) this.damagePlayer(amount, collision);
      },
      destroyed: (info) => this.onDestroyed(info),
      bump: (k) => {
        this.inputs.rumble(120 + 160 * k, 0.25 + 0.5 * k, 0.4 + 0.4 * k);
        audio.sfx('bump', this.player.x, 0.5 + k);
        if (k > 0.5) this.fx.shake(120, 0.004 * k);
      },
      supply: (truck) => {
        if (this.supplyStop) return;
        this.inputs.rumble(160, 0.3, 0.3);
        audio.sfx('bump', this.player.x, 0.4);
        this.game.events.emit('hud-message', 'SUPPLY STOP', '#3fff8a', 1800);
        this.supplyStop = new SupplyStop(truck, this.player, this.road, this.distance, {
          rampDown: () => {
            this.inputs.rumble(120, 0.2, 0.3);
            audio.sfx('menuSelect');
          },
          done: (x, w) => {
            // Nothing left lying in the road right where the car rejoins it.
            this.objects.clearNear(w, 150, 450);
            const kind = this.weapons.resupply();
            const label = SPECIALS[kind].label;
            const repaired = this.player.armor < this.player.maxArmor;
            this.player.repair(this.player.maxArmor);
            this.game.events.emit('hud-message', repaired ? `${label} LOADED - ARMOR REPAIRED` : `${label} LOADED`, COLORS.uiAccent);
            this.fx.popup(x, this.player.y - 40, `+${label}`, COLORS.uiAccent);
            this.inputs.rumble(200, 0.2, 0.6);
            audio.sfx('pickup');
          },
        });
      },
      truckIncoming: () => {
        this.game.events.emit('hud-message', 'SUPPLY TRUCK AHEAD', '#3fff8a');
        audio.sfx('alert');
      },
    }, this.distance);
    this.traffic.aggression = this.level.aggression;
    this.traffic.supplyScale = this.level.supply;
    this.weapons = new Weapons(this, this.objects, this.traffic, this.fx);
    this.upgrades = sanitizeUpgrades(cp.upgrades);
    this.cash = cp.cash ?? 0;
    this.scoreSeen = this.score;
    this.garageVisited = -1;
    this.shopping = false;
    this.applyUpgrades();
    this.objects.onMine = (x, w) => {
      const y = Road.screenAt(w, this.distance);
      this.fx.explosion(x, y, 0.6);
      this.fx.splash(x, y, 1.3);
    };
    this.objects.onSmash = (x, w) => {
      const y = Road.screenAt(w, this.distance);
      this.fx.explosion(x, y, 0.35);
      this.fx.puff(x, y, 0xd8a040);
      this.fx.puff(x, y, 0xeeeeee);
    };
    this.dayNight = new DayNight(this);
    this.dayNight.setTime(stage(this.stageIndex).time, true);
    this.dayNight.onPhase = (phase) => {
      if (phase === 'dusk') this.game.events.emit('hud-message', 'SUNDOWN - HEADLIGHTS ON', '#ffb13b');
      else if (phase === 'dawn') this.game.events.emit('hud-message', 'DAYBREAK', '#ffd23f');
    };

    this.buildPauseLayer();
    this.debugText = this.add
      .text(8, 62, '', {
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
    // Debug: 7-0 and minus spawn traffic / enemies.
    const spawnMap: Array<[number, SpawnKind]> = [
      [K.SEVEN, 'civilian'],
      [K.EIGHT, 'rammer'],
      [K.NINE, 'spiker'],
      [K.ZERO, 'gunner'],
      [K.MINUS, 'drone'],
    ];
    this.spawnKeys = spawnMap.map(([code, kind]) => [this.input.keyboard!.addKey(code), kind]);
    // Debug: T supply truck, Y fill specials, U repair armor, N next time of day, R river, F finish, G garage.
    this.toolKeys = [K.T, K.Y, K.U, K.N, K.R, K.F, K.G, K.B].map((k) => this.input.keyboard!.addKey(k));

    this.scene.launch('Hud');
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scene.stop('Hud');
      audio.setEngine(false);
      audio.muffle(0);
    });
    // Back from Settings/Controls (opened from the pause menu).
    this.events.on(Phaser.Scenes.Events.RESUME, () => (this.menuWait = 8));
    audio.music('drive');
    audio.muffle(0);

    if (continuing) this.traffic.holdEnemies(6);
    this.time.delayedCall(500, () => this.announceStage(continuing ? 'CONTINUE - ' : data?.lives !== undefined ? 'OVERTIME - ' : ''));

    // Pause automatically if the tab loses focus.
    this.game.events.on(Phaser.Core.Events.BLUR, this.onBlur, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(Phaser.Core.Events.BLUR, this.onBlur, this));
  }

  update(_time: number, delta: number): void {
    const input = this.inputs.update();
    // Clamp dt so a long frame (tab switch, breakpoint) can't teleport the car.
    let dt = Math.min(delta, 50) / 1000;
    if (this.slowmo > 0) {
      this.slowmo -= dt;
      dt *= 0.3;
    }

    // The debug overlay (and its spawn/cheat keys) only exists in development builds.
    if (input.debugPressed && import.meta.env.DEV) {
      this.debugOn = !this.debugOn;
      this.debugText.setVisible(this.debugOn);
    }
    if (input.pausePressed && !this.gameOver) this.setPaused(!this.paused);
    if (this.debugOn) {
      this.debugKeys.forEach((key, i) => {
        if (Phaser.Input.Keyboard.JustDown(key)) this.road.forceNext(PIECE_KINDS[i]);
      });
      for (const [key, kind] of this.spawnKeys) {
        if (Phaser.Input.Keyboard.JustDown(key)) this.traffic.spawn(kind, this.distance);
      }
      if (Phaser.Input.Keyboard.JustDown(this.toolKeys[0])) this.traffic.spawn('truck', this.distance);
      // F: jump to just before this stage's finish line.
      if (Phaser.Input.Keyboard.JustDown(this.toolKeys[5]) && this.player.status === 'driving') this.jumpToFinish();
      if (Phaser.Input.Keyboard.JustDown(this.toolKeys[1])) this.weapons.fillAll();
      if (Phaser.Input.Keyboard.JustDown(this.toolKeys[2])) this.player.repair(this.player.maxArmor);
      if (Phaser.Input.Keyboard.JustDown(this.toolKeys[3])) this.dayNight.skip();
      if (Phaser.Input.Keyboard.JustDown(this.toolKeys[4])) this.road.forceNext('river');
      if (Phaser.Input.Keyboard.JustDown(this.toolKeys[6])) this.openGarage();
      // B: jump to the final stage, just before the boss arena.
      if (Phaser.Input.Keyboard.JustDown(this.toolKeys[7]) && this.player.status === 'driving') this.jumpToBoss();
    }

    if (this.paused) {
      this.pauseHint.setText(
        `↑ ↓  CHOOSE     ${this.inputs.label('confirm')}  SELECT     ${this.inputs.label('back')}  RESUME`,
      );
      if (this.menuWait > 0) this.menuWait--;
      else {
        if (input.backPressed) this.setPaused(false);
        else this.pauseMenu.update(input);
      }
      this.updateDebug();
      return;
    }

    this.updateTerrain();
    this.player.update(input, dt);

    let dy: number;
    if (this.supplyStop) {
      // The supply truck's cutscene moves the camera.
      dy = this.supplyStop.update(dt);
      if (this.supplyStop.finished) this.supplyStop = null;
    } else {
      dy = this.player.status === 'driving' ? this.player.speed * dt : PLAYER.cruiseSpeed * 0.25 * dt;
    }
    this.distance += dy;
    this.fx.scroll(dy, dt);

    this.road.update(this.distance);
    this.road.draw(this.distance);
    this.scenery.update(this.distance);
    this.objects.update(this.distance);
    this.traffic.update(dt, this.distance, this.player);
    this.weapons.update(input, dt, this.distance, this.player);
    this.updateBoss(dt);

    this.checkGarage();
    this.checkRoadEdge();
    this.checkHazards();
    this.updateBoat();
    this.updateStage(dt);
    if (this.player.status === 'driving') this.dayNight.advance(dt);
    const loading = this.player.status === 'loading';
    audio.setEngine(
      (this.player.status === 'driving' || loading) && !this.gameOver && !this.shopping,
      loading ? 0.12 : this.player.speed / PLAYER.maxSpeed,
      this.player.boat,
    );
    this.updateLights();

    if (this.player.status === 'driving') {
      // Score: distance covered, with a bonus for driving fast.
      const fast = this.player.speed / PLAYER.maxSpeed;
      this.score += dy * 0.05 * (1 + fast) * this.level.score;
      this.updateDamageFx();
    }
    this.checkExtraLife();
    this.updateCash();

    this.hud.score = this.score;
    this.hud.speed = this.player.status === 'driving' ? this.player.speed : 0;
    this.hud.crashes = this.crashes;
    this.hud.takedowns = this.takedowns;
    this.hud.cash = this.cash;
    this.hud.armor = this.player.status === 'crashed' ? 0 : this.player.armorFraction;
    this.hud.lives = this.lives;
    this.hud.stage = this.stageIndex + 1;
    this.hud.stageProgress = stageProgress(Road.worldAt(PLAYER_ANCHOR_Y, this.distance));
    this.hud.boss = this.boss && !this.boss.gone ? { name: this.boss.name, health: this.boss.health, phase: this.boss.phase } : null;
    this.hud.special = this.weapons.specialText;
    this.hud.specialHint =
      this.inputs.lastDevice === 'touch'
        ? '' // the on-screen buttons are labelled
        : this.weapons.availableCount > 1
        ? `${this.inputs.label('special')} USE   ${this.inputs.label('switch')} SWITCH`
        : `${this.inputs.label('special')} USE`;
    this.game.events.emit('hud', this.hud);

    this.updateDebug();
  }

  /** Grip from the zone (or the river), and announce new zones. */
  private updateTerrain(): void {
    const p = this.player;
    const w = Road.worldAt(p.y, this.distance);
    const zone = zoneAt(w);
    const onWater = this.road.sample(w).surface === 'water';
    p.grip = onWater ? 0.45 : zone.grip;

    // Terrain changes with the stage; the stage banner announces it.
  }

  /** Car ⇄ boat when crossing onto or off the river. */
  private updateBoat(): void {
    const p = this.player;
    if (p.status !== 'driving') return;
    const w = Road.worldAt(p.y, this.distance);
    const onWater = this.road.sample(w).surface === 'water';
    if (p.setBoat(onWater)) {
      this.fx.splash(p.x, p.y + (onWater ? -20 : 20), onWater ? 1.2 : 0.7);
      this.inputs.rumble(220, 0.5, 0.4);
    }
    if (p.boat && this.wakeTick++ % 2 === 0) {
      this.fx.wake(p.x + (Math.random() - 0.5) * 12, p.y + 26);
    } else if (!p.boat && p.speed > PLAYER.maxSpeed * 0.6 && this.wakeTick++ % 3 === 0) {
      // Dust at speed: grey on grass, sandy in the desert, snow spray up north.
      const grip = p.grip;
      const tint = grip < 0.7 ? 0xf2f6fa : grip < 1 ? 0xd2a46a : 0x9aa1ab;
      this.fx.puff(p.x + (Math.random() - 0.5) * 14, p.y + 26, tint);
    }
  }

  /** Feed every light source to the night overlay. */
  private updateLights(): void {
    const dn = this.dayNight;
    const p = this.player;
    if (p.status === 'driving' && p.sprite.visible) {
      dn.headlight(p.x, p.y - 22, 1, p.sprite.angle);
      dn.glow(p.x, p.y, 34, 0.7);
    }
    for (const v of this.traffic.vehicles) {
      const y = Road.screenAt(v.w, this.distance);
      if (y < -320 || y > GAME_HEIGHT + 40) continue;
      dn.headlight(v.x, y - v.hh + 2, v.kind === 'truck' ? 0.7 : 0.55, v.sprite.angle, 0.9);
      dn.glow(v.x, y + v.hh, 16, 0.6); // tail lights
    }
    for (const d of this.traffic.drones) dn.glow(d.x, d.y, 46, 0.9);
    this.traffic.projectiles.forEachLight((x, y, r) => dn.glow(x, y, r, 0.9));
    const blink = Math.floor(this.time.now / 300) % 2 === 0;
    for (const m of this.objects.mines) dn.glow(m.x, m.y, blink ? 22 : 12, 0.9);
    this.boss?.forEachLight((x, y, r) => dn.glow(x, y, r, 0.9));
    dn.render();
  }

  /**
   * The road edges act as walls: the car bounces back onto the road and takes
   * a little damage. Only driving off a bridge into the water costs the car.
   */
  private checkRoadEdge(): void {
    const p = this.player;
    if (p.status !== 'driving') return;
    // Check the car's centre and its nose, so nosing into a fork's median or
    // a narrowing road counts as soon as the bonnet touches it.
    const centre = Road.worldAt(p.y, this.distance);
    const nose = centre + 18;
    const hw = p.halfWidth;
    const centreOk = this.road.isOnRoad(p.x, centre, hw);
    const noseOk = this.road.isOnRoad(p.x, nose, hw - 3);
    if (centreOk && noseOk) return;

    // Off the side of a bridge: into the river.
    const failW = centreOk ? nose : centre;
    const r = this.road.sample(failW);
    if (r.water && !p.invulnerable && !this.overSpan(r, p.x)) {
      this.fx.splash(p.x, p.y, 1.6);
      audio.sfx('splash', p.x);
      this.crashPlayer();
      return;
    }

    let x = this.clampToRoad(p.x, centre, hw);
    x = this.clampToRoad(x, nose, hw - 3);
    const dir = Math.sign(x - p.x) || (p.x < GAME_WIDTH / 2 ? 1 : -1);
    const headOn = centreOk && !noseOk;
    p.bounce(x + dir, dir * (headOn ? 300 : 220), headOn ? 0.75 : 0.93);
    if (p.canBeHit(true)) {
      this.fx.ricochet(p.x - dir * hw, p.y - (headOn ? 18 : 0));
      audio.sfx('bump', p.x, headOn ? 1.2 : 0.8);
      this.damagePlayer(headOn ? DAMAGE.headOn : DAMAGE.edge, true);
    }
  }

  /** Is x over one of the sample's drivable spans? */
  private overSpan(r: { count: number; spans: Array<{ left: number; right: number }> }, x: number): boolean {
    for (let i = 0; i < r.count; i++) if (x >= r.spans[i].left && x <= r.spans[i].right) return true;
    return false;
  }

  /** x moved into the nearest drivable span at w, keeping `pad` from its edges. */
  private clampToRoad(x: number, w: number, pad: number): number {
    const r = this.road.sample(w);
    let best = x;
    let bestDist = Infinity;
    for (let i = 0; i < r.count; i++) {
      const s = r.spans[i];
      const cx = s.right - s.left < pad * 2 ? (s.left + s.right) / 2 : Phaser.Math.Clamp(x, s.left + pad, s.right - pad);
      const d = Math.abs(cx - x);
      if (d < bestDist) {
        bestDist = d;
        best = cx;
      }
    }
    return best;
  }

  private checkHazards(): void {
    const p = this.player;
    if (p.status !== 'driving') return;
    const hit = this.objects.collide(p.x, Road.worldAt(p.y, this.distance), 11, 22);
    if (hit === 'barrier') {
      // Smashed through: costs armor and speed.
      p.knock((Math.random() - 0.5) * 160, -p.speed * 0.3);
      this.damagePlayer(DAMAGE.barrier, true);
    } else if (hit === 'mine') {
      this.damagePlayer(DAMAGE.mine, false);
    } else if (hit === 'oil' && !p.invulnerable) {
      p.skid();
      this.inputs.rumble(300, 0.3, 0.8);
      audio.sfx('skid', p.x);
    }
  }

  /** Wear down the player's armor; the car is lost when it runs out. */
  private damagePlayer(amount: number, collision: boolean): void {
    const p = this.player;
    if (p.status !== 'driving' || !p.canBeHit(collision)) return;
    const destroyed = p.damage(amount * this.level.damage, collision);
    if (destroyed) {
      this.crashPlayer();
      return;
    }
    const k = Math.min(1, amount / 40);
    this.inputs.rumble(120 + 220 * k, 0.3 + 0.5 * k, 0.5 + 0.4 * k);
    if (amount >= 20) this.fx.shake(140, 0.004 + 0.006 * k);
    audio.sfx('hit', p.x, 0.6 + k);
    const f = p.armorFraction;
    if (f <= DAMAGE.fireAt && this.lastArmor > DAMAGE.fireAt) {
      this.game.events.emit('hud-message', 'ARMOR CRITICAL', '#ff5a3c');
      audio.sfx('alert');
    }
    this.lastArmor = f;
  }

  /** Smoke when the armor is low, flames when it's nearly gone. */
  private updateDamageFx(): void {
    const p = this.player;
    const f = p.armorFraction;
    this.lastArmor = f;
    if (f > DAMAGE.smokeAt || p.boat) return;
    this.smokeTick++;
    const every = f <= DAMAGE.fireAt ? 3 : 6;
    if (this.smokeTick % every !== 0) return;
    const x = p.x + (Math.random() - 0.5) * 10;
    this.fx.puff(x, p.y - 10, f <= DAMAGE.fireAt ? 0x333333 : 0x777777);
    if (f <= DAMAGE.fireAt && this.smokeTick % 6 === 0) this.fx.puff(x, p.y - 14, 0xff7a20);
  }

  private crashPlayer(): void {
    const p = this.player;
    this.fx.explosion(p.x, p.y, 1);
    this.inputs.rumble(450, 1, 0.7);
    p.crash();
    this.crashes++;
    this.traffic.onPlayerCrash();
    this.weapons.clear();

    // A car is lost: specials go down with it.
    if (this.lives <= 0) {
      this.endGame();
      return;
    }
    this.lives--;
    this.stageCarsLost++;
    const lostSpecials = this.weapons.dropSpecials();
    const left = this.lives === 0 ? 'LAST CAR' : `${this.lives} CAR${this.lives === 1 ? '' : 'S'} LEFT`;
    this.game.events.emit('hud-message', lostSpecials ? `${left} - SPECIALS LOST` : left, '#ff8a5a');

    this.time.delayedCall(PLAYER.respawnDelay, () => {
      const w = Road.worldAt(PLAYER_ANCHOR_Y, this.distance);
      this.objects.clearNear(w, 100, 700);
      this.traffic.clearForRespawn(this.distance);
      p.respawn(this.road.safeX(p.x, w));
    });
  }

  private checkExtraLife(): void {
    if (this.gameOver) return;
    while (this.score >= this.nextExtraLife) {
      this.nextExtraLife += this.level.extraLifeEvery;
      if (this.lives < RULES.maxLives) {
        this.lives++;
        this.game.events.emit('hud-message', 'EXTRA CAR!', '#3fff8a');
        audio.sfx('extraLife');
        this.inputs.rumble(250, 0.3, 0.7);
      }
    }
  }

  private endGame(): void {
    this.gameOver = true;
    audio.music(null);
    audio.setEngine(false);
    this.game.events.emit('hud-message', 'MISSION FAILED', '#ff5a3c', RULES.gameOverDelay);
    this.time.delayedCall(RULES.gameOverDelay, () => {
      this.scene.start('GameOver', {
        score: Math.floor(this.score),
        miles: this.distance * MILES_PER_PX,
        takedowns: this.takedowns,
        civilians: this.civiliansHit,
        stage: this.stageIndex + 1,
        checkpoint: this.checkpoint,
      });
    });
  }

  /** Debug: skip ahead to shortly before the current stage's finish line. */
  private jumpToFinish(): void {
    const target = stageStart(this.stageIndex + 1) - 1500 - (PLAYER_ANCHOR_Y - this.player.y);
    if (target <= this.distance) return;
    this.distance = target;
    this.road.update(this.distance);
    this.objects.clearNear(Road.worldAt(this.player.y, this.distance), 400, 1600);
    this.traffic.clearForRespawn(this.distance);
    const w = Road.worldAt(this.player.y, this.distance);
    this.player.sprite.x = this.road.safeX(this.player.x, w);
  }

  // ------------------------------------------------------------------
  // The final boss

  /** Warn, clear the arena, bring the Juggernaut in and run the fight. */
  private updateBoss(dt: number): void {
    if (this.stageIndex !== FINAL_INDEX || this.checkpoint.won || this.gameOver) return;
    const w = Road.worldAt(PLAYER_ANCHOR_Y, this.distance);
    if (!this.bossWarned && w > ARENA_START - 2600) {
      this.bossWarned = true;
      this.traffic.bossMode = true;
      this.traffic.stageBreak(4);
      this.game.events.emit('hud-message', 'WARNING\nJUGGERNAUT APPROACHING', '#ff5a3c', 3200);
      audio.sfx('alert');
      audio.music(null);
      this.inputs.rumble(400, 0.4, 0.4);
    }
    if (!this.boss && !this.victory && w > ARENA_START + 400) {
      this.boss = new Boss(this, GAME_WIDTH / 2, this.bossEnv(), this.level.bossHealth, this.level.bossRate);
      this.weapons.setBoss(this.boss);
      audio.music('boss');
      this.fx.shake(600, 0.01);
      this.game.events.emit('hud-message', 'DESTROY THE TURRETS', '#ffb13b', 2600);
    }
    const boss = this.boss;
    if (!boss || boss.gone) return;
    const r = this.road.sample(Road.worldAt(boss.y, this.distance));
    boss.setArena(r.outerLeft, r.outerRight);
    const p = this.player;
    boss.update(dt, { x: p.x, y: p.y, active: p.status === 'driving' && !p.invulnerable && !this.supplyStop }, this.time.now);

    // Running into the hull: knocked aside, and it hurts (more when it brakes into you).
    if (p.status === 'driving' && boss.alive) {
      const b = boss.rect;
      if (Math.abs(p.x - b.x) < b.hw + 11 && Math.abs(p.y - b.y) < b.hh + 22) {
        const left = b.x - b.hw - 16;
        const right = b.x + b.hw + 16;
        const toLeft = Math.abs(p.x - left) < Math.abs(p.x - right) ? left > r.outerLeft + 14 : right > r.outerRight - 14;
        const nx = toLeft ? left : right;
        p.bounce(nx, toLeft ? -260 : 260, 0.8);
        this.damagePlayer(boss.ramming ? 30 : 15, true);
        this.inputs.rumble(250, 0.6, 0.8);
        this.fx.shake(200, 0.012);
        audio.sfx('bump', p.x, 1.4);
      }
    }
  }

  private bossEnv(): BossEnv {
    const scroll = () => (this.player.status === 'driving' ? this.player.speed : PLAYER.cruiseSpeed * 0.25);
    const wAt = (y: number) => Road.worldAt(y, this.distance);
    return {
      fire: (x, y, vx, vy, quiet) => this.traffic.projectiles.fireBullet(x, wAt(y), scroll() - vy, null, vx, quiet),
      dropBarrel: (x, y) => this.objects.drop('barrel', x, wAt(y)),
      dropMine: (x, y) => this.objects.drop('mine', x, wAt(y)),
      launchDrone: (x) => this.traffic.addDrone(x, this.distance),
      launchRammer: (x, y) => this.traffic.addVehicle('rammer', x, wAt(y), scroll() - 220),
      callSupply: (x) => {
        this.traffic.addVehicle('truck', x, wAt(-110), 165);
      },
      droneCount: () => this.traffic.drones.length,
      explosion: (x, y, scale) => {
        this.fx.explosion(x, y, scale);
        if (scale > 0.8) audio.sfx('bigExplosion', x);
        else audio.sfx('explosion', x, 0.6);
      },
      sparks: (x, y) => this.fx.ricochet(x, y),
      shake: (ms, k) => {
        this.fx.shake(ms, k);
        this.inputs.rumble(ms, 0.4, Math.min(1, k * 60));
      },
      sfx: (name) => {
        if (name === 'hit') {
          // Bullets land many times a second: keep the clink sparse.
          if (this.time.now - this.lastBossHit < 90) return;
          this.lastBossHit = this.time.now;
          audio.sfx('hit', this.player.x, 0.5);
        } else if (name === 'explosion') audio.sfx('bigExplosion');
        else if (name === 'alarm') audio.sfx('alert');
        else audio.sfx('bombDrop');
      },
      phaseChanged: (phase) => {
        const points = 5000 * this.level.score;
        this.score += points;
        this.fx.popup(this.boss?.x ?? GAME_WIDTH / 2, (this.boss?.y ?? 200) + 40, `+${points}`, '#ffd23f');
        const msg = phase === 2 ? 'TURRETS DOWN\nHIT THE HANGAR WHEN IT OPENS' : 'HANGAR DESTROYED\nTHE CORE IS EXPOSED - SUPPLY TRUCK INBOUND';
        this.game.events.emit('hud-message', msg, '#ffb13b', 3000);
      },
      defeated: (x, y) => this.bossDefeated(x, y),
    };
  }

  /** The Juggernaut is destroyed: slow motion, MISSION COMPLETE, then the ending. */
  private bossDefeated(x: number, y: number): void {
    this.victory = true;
    this.slowmo = 1.6;
    this.weapons.setBoss(null);
    this.traffic.stageBreak(999);
    this.objects.clearAll();
    this.fx.explosion(x, y, 2);
    this.fx.popup(x, y, `+${BOSS_BONUS * this.level.score}`, '#ffd23f');
    this.player.repair(this.player.maxArmor);
    this.inputs.rumble(1200, 1, 1);
    audio.music(null);
    this.time.delayedCall(900, () => {
      this.game.events.emit('hud-message', 'MISSION COMPLETE', '#3fff8a', 3600);
      audio.sfx('extraLife');
    });
    this.time.delayedCall(4800, () => {
      const cp = this.checkpoint;
      this.scene.start('Victory', {
        score: Math.floor(this.score),
        lives: this.lives,
        continues: cp.continues,
        takedowns: this.takedowns,
        civilians: this.civiliansHit,
        miles: this.distance * MILES_PER_PX,
        stageCarsLost: this.stageCarsLost,
        stageCivilians: this.stageCivilians,
        stageTime: this.stageTime,
        runId: cp.runId,
        difficulty: cp.difficulty,
        upgrades: { ...this.upgrades },
        cash: Math.floor(this.cash),
      });
    });
  }

  /** Debug: skip to the final stage, shortly before the boss arena. */
  private jumpToBoss(): void {
    if (this.stageIndex > FINAL_INDEX || this.checkpoint.won) return;
    const target = ARENA_START - 3200 - (PLAYER_ANCHOR_Y - this.player.y);
    if (target <= this.distance) return;
    this.stageIndex = FINAL_INDEX;
    this.distance = target;
    this.road.update(this.distance);
    this.objects.clearNear(Road.worldAt(this.player.y, this.distance), 400, 1600);
    this.traffic.clearForRespawn(this.distance);
    this.dayNight.setTime('night', true);
    const w = Road.worldAt(this.player.y, this.distance);
    this.player.sprite.x = this.road.safeX(this.player.x, w);
    this.announceStage();
  }

  private resetStageStats(): void {
    this.stageTime = 0;
    this.stageCarsLost = 0;
    this.stageCivilians = 0;
  }

  /** "STAGE 4 - VALLEY NIGHTFALL" (plus an ice warning in the snow). */
  private announceStage(prefix = ''): void {
    const s = stage(this.stageIndex);
    const icy = ZONES[s.zone % ZONES.length].grip < 0.7 ? '\nICY ROADS' : '';
    const endless =
      this.stageIndex === FINAL_INDEX
        ? '\nFINAL STAGE - STOCK UP ON SKY DARTS'
        : isOvertime(this.stageIndex)
          ? '\nIT ONLY GETS WORSE'
          : '';
    this.game.events.emit('hud-message', `${prefix}STAGE ${s.number}\n${s.name}${icy}${endless}`, '#e6f1ff', 2600);
  }

  /** Time the stage and spot the player crossing its finish line. */
  private updateStage(dt: number): void {
    if (this.gameOver) return;
    this.stageTime += dt;
    if (this.player.status !== 'driving' && this.player.status !== 'loading') return;
    const w = Road.worldAt(this.player.y, this.distance);
    if (stageIndexAt(w) > this.stageIndex) this.clearStage();
  }

  /** Finish line crossed: bonuses, checkpoint, then the next stage. */
  private clearStage(): void {
    const cleared = stage(this.stageIndex);
    const n = cleared.number;
    const secs = Math.floor(this.stageTime);
    const lines: Array<[string, number]> = [['STAGE BONUS', 1000 * n]];
    if (this.stageCarsLost === 0) lines.push(['NO CARS LOST', 1000 * n]);
    if (this.stageCivilians === 0) lines.push(['NO CIVILIANS HIT', 500 * n]);
    const timeBonus = Math.max(0, 120 - secs) * 10 * n;
    if (timeBonus > 0) lines.push([`TIME ${Math.floor(secs / 60)}:${(secs % 60).toString().padStart(2, '0')}`, timeBonus]);
    for (const line of lines) line[1] = Math.round(line[1] * this.level.score);
    const total = lines.reduce((a, [, v]) => a + v, 0);
    this.score += total;

    this.stageIndex++;
    this.checkpoint = {
      runId: this.checkpoint.runId,
      difficulty: this.checkpoint.difficulty,
      stage: this.stageIndex,
      score: Math.floor(this.score),
      continues: this.checkpoint.continues,
      takedowns: this.takedowns,
      civilians: this.civiliansHit,
      upgrades: { ...this.upgrades },
      cash: Math.floor(this.cash),
      won: this.checkpoint.won,
    };
    saveCheckpoint(this.checkpoint);

    // Patch the car up between stages.
    if (this.player.status !== 'crashed') this.player.repair(this.player.maxArmor * this.level.stageRepair);
    this.traffic.stageBreak(6);
    this.dayNight.setTime(stage(this.stageIndex).time);
    this.resetStageStats();
    this.game.events.emit('stage-clear', { title: `STAGE ${n} CLEAR`, lines, total });
    audio.sfx('extraLife');
    this.inputs.rumble(300, 0.3, 0.6);
    this.time.delayedCall(4200, () => {
      if (!this.gameOver) this.announceStage();
    });
  }

  /** Apply the installed upgrades to the car (stats and look) and weapons. */
  private applyUpgrades(): void {
    const stats = upgradeStats(this.upgrades);
    // Alternate between two texture keys so the one on screen is never removed mid-frame.
    this.carTexIndex ^= 1;
    const key = buildCarTexture(this, `player-car-live-${this.carTexIndex}`, this.upgrades);
    this.player.applyUpgrades(stats, key);
    this.weapons.gunLevel = stats.gunLevel;
    this.weapons.cargoMul = stats.cargoMul;
  }

  /** Cash builds up with the score (and drops with score penalties), without the difficulty's score multiplier. */
  private updateCash(): void {
    const d = this.score - this.scoreSeen;
    this.scoreSeen = this.score;
    this.cash = Math.max(0, this.cash + (d / this.level.score) * CASH_PER_POINT);
  }

  /** Driving under the garage roof opens the shop (once per garage). */
  private checkGarage(): void {
    const p = this.player;
    if (p.status !== 'driving' || this.gameOver) return;
    const w = Road.worldAt(p.y, this.distance);
    if (!this.road.inGarage(p.x, w)) return;
    const garage = stageIndexAt(w);
    if (garage === this.garageVisited) return;
    this.garageVisited = garage;
    this.openGarage();
  }

  /** Open the garage shop over the game (pauses this scene until the player leaves). */
  private openGarage(): void {
    if (this.scene.isActive('Garage')) return;
    this.shopping = true;
    audio.setEngine(false);
    const p = this.player;
    const save = () => {
      this.checkpoint.upgrades = { ...this.upgrades };
      this.checkpoint.cash = Math.floor(this.cash);
      // Only saved checkpoints (stage 2 onwards) go to storage.
      if (this.checkpoint.stage >= 1) saveCheckpoint(this.checkpoint);
    };
    const spend = (price: number): boolean => {
      if (this.cash < price) return false;
      this.cash -= price;
      return true;
    };
    const shop: GarageShop = {
      cash: () => Math.floor(this.cash),
      levels: () => ({ ...this.upgrades }),
      armor: () => ({ now: p.armor, max: p.maxArmor }),
      ammo: () => ({ ...this.weapons.ammo }),
      cargoMul: () => this.weapons.cargoMul,
      repairCost: () => Math.ceil((p.maxArmor - p.armor) * REPAIR_PER_POINT),
      buyUpgrade: (id) => {
        const lvl = this.upgrades[id];
        if (lvl >= MAX_LEVEL || !spend(upgradePrice(lvl + 1))) return false;
        this.upgrades[id] = lvl + 1;
        this.applyUpgrades();
        save();
        return true;
      },
      repair: () => {
        const cost = Math.ceil((p.maxArmor - p.armor) * REPAIR_PER_POINT);
        if (cost <= 0 || !spend(cost)) return false;
        p.repair(p.maxArmor);
        save();
        return true;
      },
      buySpecial: (kind) => {
        if (!spend(SPECIAL_PRICES[kind])) return false;
        this.weapons.addSpecial(kind);
        save();
        return true;
      },
      leave: () => {
        this.shopping = false;
        // Roll out of the garage and merge back onto the road.
        p.release(p.x, p.y, Math.max(p.speed * 0.5, PLAYER.cruiseSpeed * 0.7), 1500);
        this.traffic.holdEnemies(4);
      },
    };
    this.scene.launch('Garage', shop);
  }

  private onDestroyed(info: { hostile: boolean; blamed: boolean; score: number; label: string; x: number; y: number }): void {
    if (info.hostile) {
      // Enemies wrecking themselves (or each other) earn nothing.
      if (!info.blamed) return;
      this.takedowns++;
      const points = Math.round(info.score * this.level.score);
      this.score += points;
      this.fx.popup(info.x, info.y - 20, `${info.label} +${points}`, COLORS.uiAccent);
    } else if (info.blamed) {
      this.civiliansHit++;
      this.stageCivilians++;
      const penalty = TRAFFIC.civilianPenalty * this.level.score;
      this.score = Math.max(0, this.score - penalty);
      this.fx.popup(info.x, info.y - 20, `CIVILIAN -${penalty}`, '#ff5a4a');
    }
  }

  private setPaused(value: boolean): void {
    if (value === this.paused) return;
    this.paused = value;
    this.pauseLayer.setVisible(value);
    this.time.paused = value;
    if (value) {
      this.pauseMenu.index = 0;
      this.pauseMenu.refresh();
      this.menuWait = 10;
      audio.setEngine(false);
    }
    audio.muffle(value ? 0.85 : 0);
    audio.sfx(value ? 'menuSelect' : 'menuBack');
  }

  private onBlur(): void {
    if (!this.gameOver && !this.scene.isActive('Garage')) this.setPaused(true);
  }

  private buildPauseLayer(): void {
    const shade = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.6).setOrigin(0);
    const title = this.add
      .text(GAME_WIDTH / 2, 230, 'PAUSED', {
        fontFamily: FONT,
        fontSize: '42px',
        fontStyle: 'bold',
        color: COLORS.ui,
      })
      .setOrigin(0.5);
    const levelText = this.add
      .text(GAME_WIDTH / 2, 268, this.level.name, { fontFamily: FONT, fontSize: '14px', fontStyle: 'bold', color: this.level.color })
      .setOrigin(0.5);
    this.pauseHint = this.add
      .text(GAME_WIDTH / 2, 620, '', { fontFamily: FONT, fontSize: '13px', color: COLORS.uiDim })
      .setOrigin(0.5);
    this.pauseMenu = new Menu(this, GAME_WIDTH / 2, 320, [
      { label: () => 'RESUME', select: () => this.setPaused(false) },
      this.level.continues === Infinity
        ? { label: () => 'RESTART', select: () => this.scene.restart() }
        : // With limited continues, replaying a checkpoint for free would be a way around them.
          { label: () => 'START OVER', select: () => this.scene.restart({ difficulty: this.level.id }) },
      { label: () => 'HOW TO PLAY', select: () => this.scene.launch('HowToPlay', { from: 'Game' }) },
      { label: () => 'CONTROLS', select: () => this.scene.launch('Controls', { from: 'Game' }) },
      { label: () => 'SETTINGS', select: () => this.scene.launch('Settings', { from: 'Game' }) },
      { label: () => 'QUIT TO TITLE', select: () => this.scene.start('Title') },
    ]);
    this.pauseLayer = this.add
      .container(0, 0, [shade, title, levelText, this.pauseHint, this.pauseMenu.container])
      .setDepth(DEPTH.overlay)
      .setVisible(false);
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
        `status  ${p.status}${p.invulnerable ? ' (inv)' : ''}  lives ${this.lives}  armor ${Math.round(p.armor)}  next+ ${this.nextExtraLife}`,
        `piece   ${this.road.describe(w)}  zone ${ZONES[zoneIndexAt(w)].name.split(' ')[0]}  grip ${p.grip.toFixed(2)}`,
        `time    ${this.dayNight.phase}  dark ${this.dayNight.darkness.toFixed(2)}`,
        `road    ${r.outerLeft.toFixed(0)}..${r.outerRight.toFixed(0)}  diff ${Road.difficultyAt(w).toFixed(2)}`,
        `input   ${this.inputs.lastDevice}`,
        `steer   ${s.steer.toFixed(2)}  gas ${s.throttle.toFixed(2)}  brk ${s.brake.toFixed(2)}`,
        `pad     ${pad ? pad.id.slice(0, 30) : 'none'}`,
        `traffic civ ${this.traffic.civilianCount}  enemies ${this.traffic.enemyCount}  shots ${this.traffic.projectiles.bulletCount}/${this.traffic.projectiles.bombCount}`,
        `keys 1-6 queue: ${PIECE_KINDS.map((k, i) => `${i + 1}${k.slice(0, 4)}`).join(' ')}`,
        `weapons ${this.weapons.debugText}`,
        `keys 7-0,- spawn: civ ram thr vip drone  T truck  Y ammo  U repair  N time  R river  F finish  G garage`,
      ].join('\n'),
    );
  }
}
