import Phaser from 'phaser';
import { COLORS, DEPTH, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { InputManager } from '../input/InputManager';
import { audio } from '../audio/Audio';
import { FONT } from '../ui/Menu';
import { buildCarTexture } from '../art/carParts';
import { emptyUpgrades, MAX_LEVEL, UPGRADE_IDS, UPGRADES, upgradePrice, type UpgradeId } from '../systems/Upgrades';

interface Entry {
  /** Texture key for the picture beside the text ('' = none). */
  icon?: string;
  /** Tint for the icon (e.g. grey smoke made from a white pixel). */
  tint?: number;
  /** Fixed icon scale, for tiny textures. */
  scale?: number;
  title: string;
  /** Shown on the right of the title, e.g. points. */
  tag?: string;
  body: string;
}

const UPGRADE_SUMMARY: Record<UpgradeId, string> = {
  armor: '+25 max armor per level, up to 175.',
  engine: '+8% top speed and +15% acceleration per level.',
  guns: 'Level 1: both barrels fire. Level 2: 30% faster. Level 3: a third gun and wider spread.',
  tires: 'More grip on ice, oil and water, sharper steering and shorter spins.',
  cargo: '+50% special ammo from every load, per level.',
  ram: 'A heavier car that shoves harder. Ram damage -30%, -60%, then none.',
};

interface Page {
  title: string;
  entries: Entry[];
  /** Extra line at the bottom of the page. */
  footer?: string;
}

/**
 * How to Play: pages describing the game, the road, weapons, enemies and the
 * garage, with the game's own sprites beside each entry. Opened from the
 * title screen or the pause menu; pauses whatever opened it.
 */
export class HowToPlayScene extends Phaser.Scene {
  private inputs!: InputManager;
  private from = 'Title';
  private readyAt = 0;
  private pageIndex = 0;
  private pages: Page[] = [];
  private layer?: Phaser.GameObjects.Container;
  private header!: Phaser.GameObjects.Text;
  private dots!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;

  constructor() {
    super('HowToPlay');
  }

  create(data: { from?: string }): void {
    this.from = data.from ?? 'Title';
    this.scene.pause(this.from);
    this.scene.bringToTop();
    this.inputs = new InputManager(this);
    this.readyAt = this.time.now + 200;
    this.tapDir = 0;
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => (this.tapDir = p.worldX < GAME_WIDTH / 3 ? -1 : 1));
    this.pageIndex = 0;
    this.layer = undefined;
    this.pages = this.buildPages();

    const D = DEPTH.overlay;
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x05070b, 1).setOrigin(0).setDepth(D);
    this.add
      .text(GAME_WIDTH / 2, 30, 'HOW TO PLAY', { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: COLORS.ui })
      .setOrigin(0.5)
      .setDepth(D + 1);
    this.header = this.add
      .text(GAME_WIDTH / 2, 66, '', { fontFamily: FONT, fontSize: '17px', fontStyle: 'bold', color: '#ffb13b' })
      .setOrigin(0.5)
      .setDepth(D + 1);
    this.add.rectangle(30, 84, GAME_WIDTH - 60, 2, 0x3fe0ff, 0.5).setOrigin(0).setDepth(D + 1);
    this.dots = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT - 52, '', { fontFamily: FONT, fontSize: '14px', color: COLORS.uiAccent })
      .setOrigin(0.5)
      .setDepth(D + 1);
    this.hint = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT - 26, '', { fontFamily: FONT, fontSize: '12px', color: COLORS.uiDim })
      .setOrigin(0.5)
      .setDepth(D + 1);

    this.showPage(0);
  }

  // ------------------------------------------------------------------

  private buildPages(): Page[] {
    // Upgrade pictures: the car with just that upgrade fully installed.
    for (const id of UPGRADE_IDS) {
      buildCarTexture(this, `howto-${id}`, { ...emptyUpgrades(), [id]: MAX_LEVEL });
    }
    // Smoke screen picture: a few grey puffs.
    if (!this.textures.exists('howto-smoke')) {
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      for (const [x, y, r, c] of [[12, 22, 9, 0x8a929e], [22, 14, 10, 0xaab2bd], [26, 26, 8, 0x9aa3b0], [16, 30, 7, 0xbfc6cf]] as const) {
        g.fillStyle(c);
        g.fillCircle(x, y, r);
      }
      g.generateTexture('howto-smoke', 36, 40);
      g.destroy();
    }
    const prices = [1, 2, 3].map((l) => `$${upgradePrice(l).toLocaleString('en-US')}`).join(' / ');

    return [
      {
        title: 'THE MISSION',
        entries: [
          {
            icon: 'player-car',
            title: 'YOUR CAR',
            body: 'Drive the Shadow Runner interceptor up the highway. Take down enemy agents, spare the civilians, and survive as long as you can.',
          },
          {
            title: 'STAGES AND CHECKPOINTS',
            body: 'Each stage lasts about 1.5 minutes and ends at a checkered CHECKPOINT. Crossing it pays bonuses (no cars lost, no civilians hit, fast time), repairs some armor and saves your progress.',
          },
          {
            title: 'ARMOR AND CARS',
            body: 'Hits wear down the ARMOR meter at the top. At zero the car is lost, along with its specials. Smoke means damage, flames mean almost gone. Spare cars are shown under the meter, and you earn more by scoring.',
          },
          {
            title: 'CONTINUE',
            body: 'Lose your last car and you can CONTINUE from the last checkpoint, keeping the score, cash and upgrades you had there. Easy has no limit, Normal allows 3 and Hard just 1.',
          },
          {
            title: 'DIFFICULTY',
            body: 'Harder levels bring more enemies, heavier damage, fewer supplies and a tougher boss, but score more: x1.5 on Normal, x2 on Hard.',
          },
          {
            title: 'SCORE AND CASH',
            body: 'Distance, speed, takedowns and stage bonuses score points. They also earn CASH to spend in the garage. Hitting a civilian costs 500 points.',
          },
          {
            title: 'THE FINAL STAGE',
            body: 'Stage 10 ends with the JUGGERNAUT. Destroy it to complete the mission (winning runs get a ★), then FINISH, or keep going in OVERTIME: endless stages that only get harder.',
          },
        ],
      },
      {
        title: 'THE ROAD',
        entries: [
          {
            title: 'ROAD EDGES',
            body: 'The edges act like walls: you bounce off and take light damage. Nosing into a narrowing road or a fork hurts more.',
          },
          {
            icon: 'barrier',
            title: 'BARRIERS AND ROADWORKS',
            body: 'You can smash through, but it costs armor and speed. Better to steer around.',
          },
          { icon: 'oil', title: 'OIL', body: 'Sends any car spinning. Steer straight through it and hold on.' },
          {
            icon: 'sign-river',
            title: 'BRIDGES AND RIVERS',
            body: 'Brushing a bridge rail is fine, but driving off it into the water loses the car. At a river the car rolls down the ramp and becomes a boat.',
          },
          { icon: 'mine', title: 'RIVER MINES', body: 'Floating mines do heavy damage. Shoot them or steer clear.' },
          {
            icon: 'snowdrift',
            title: 'ICE AND NIGHT',
            body: 'Frostline Pass is icy, so steer early. After sundown only your headlights light the road; enemy shots and bomb targets glow.',
          },
        ],
      },
      {
        title: 'WEAPONS',
        entries: [
          {
            icon: 'player-bullet',
            scale: 3,
            title: 'MACHINE GUN',
            body: 'Unlimited ammo. Hold FIRE for constant fire. Every bullet can hit a civilian, so watch what is ahead.',
          },
          {
            icon: 'supply-truck',
            title: 'SUPPLY TRUCK',
            body: 'Shows up regularly. Line up behind it and drive straight into the lowered ramp: the truck pulls over, fully repairs the car and loads a special weapon.',
          },
          {
            icon: 'oil',
            title: 'OIL SLICK',
            tag: 'x10',
            body: 'Drops oil behind you. Chasing cars spin out. Your own oil cannot hurt you.',
          },
          {
            icon: 'howto-smoke',
            title: 'SMOKE SCREEN',
            tag: 'x3',
            body: 'Leaves a cloud behind you. Cars that drive into it lose their way and slow down.',
          },
          {
            icon: 'missile',
            scale: 2.5,
            title: 'SKY DART MISSILES',
            tag: 'x4',
            body: 'Homing missiles. They go for drones first: the only weapon that can bring one down.',
          },
        ],
        footer: 'DEFAULT BUTTONS - SPECIAL: LT / K   SWITCH: Y / L\nSpecials are lost with the car.',
      },
      {
        title: 'ENEMIES',
        entries: [
          {
            icon: 'enemy-rammer',
            title: 'BRUISER',
            tag: '500',
            body: 'Comes up from behind and rams you toward the edge. Takes 4 hits.',
          },
          {
            icon: 'enemy-gunner',
            title: 'VIPER',
            tag: '750',
            body: 'Stays ahead in your lane and fires bursts back at you. It flashes orange just before it shoots.',
          },
          {
            icon: 'enemy-spiker',
            title: 'THRESHER',
            tag: '1,000',
            body: 'Heavy armored car (14 hits). Its hub blades spin out before it moves in on your side. Keep clear of its flanks.',
          },
          {
            icon: 'enemy-drone',
            title: 'HORNET DRONE',
            tag: '1,500',
            body: 'Drops bombs where red rings mark the road ahead of you, so keep moving. Only Sky Darts can hit it.',
          },
          {
            icon: 'civ-sedan',
            title: 'CIVILIANS',
            tag: '-500',
            body: 'Innocent drivers. Don\'t shoot or wreck them.',
          },
          {
            icon: 'boss-hull',
            title: 'THE JUGGERNAUT',
            tag: 'BOSS',
            body: 'Stage 10. Shoot its two turrets, then its hangar while the door is open, then the exposed core. Dodge sideways when it flashes red. Sky Darts hit hard.',
          },
        ],
        footer: 'Push enemies off the road or into hazards for a takedown.\nA red arrow warns of an enemy coming up behind you.',
      },
      {
        title: 'GARAGE AND UPGRADES',
        entries: [
          {
            title: 'THE GARAGE',
            body: `After every checkpoint a pit lane branches off to the right. Drive in to open the garage, or stay on the road to save your cash. Upgrades cost ${prices} per level and you keep them when you lose a car. Repairs and special ammo are for sale too.`,
          },
          ...UPGRADE_IDS.map(
            (id): Entry => ({
              icon: `howto-${id}`,
              title: UPGRADES[id].name,
              body: UPGRADE_SUMMARY[id],
            }),
          ),
        ],
      },
    ];
  }

  private showPage(index: number): void {
    this.pageIndex = (index + this.pages.length) % this.pages.length;
    const page = this.pages[this.pageIndex];
    this.layer?.destroy();
    const items: Phaser.GameObjects.GameObject[] = [];
    this.header.setText(page.title);

    const iconX = 52;
    const textX = 96;
    const textW = GAME_WIDTH - textX - 24;
    let y = 102;
    const dense = page.entries.length > 6;
    for (const e of page.entries) {
      const title = this.add.text(e.icon ? textX : 30, y, e.title, {
        fontFamily: FONT,
        fontSize: dense ? '13px' : '14px',
        fontStyle: 'bold',
        color: COLORS.uiAccent,
      });
      items.push(title);
      if (e.tag) {
        items.push(
          this.add
            .text(GAME_WIDTH - 24, y, e.tag, { fontFamily: FONT, fontSize: '13px', fontStyle: 'bold', color: '#ffd23f' })
            .setOrigin(1, 0),
        );
      }
      const body = this.add.text(e.icon ? textX : 30, y + title.height + 2, e.body, {
        fontFamily: FONT,
        fontSize: dense ? '11px' : '12px',
        color: COLORS.ui,
        lineSpacing: 2,
        wordWrap: { width: e.icon ? textW : GAME_WIDTH - 54 },
      });
      items.push(body);
      const h = title.height + 2 + body.height;
      if (e.icon && this.textures.exists(e.icon)) {
        // A tile behind each picture so dark sprites (oil, tyres) still show.
        const cy = y + Math.max(h, 58) / 2;
        items.push(this.add.rectangle(iconX, cy, 52, 56, 0x2a3240).setStrokeStyle(1, 0x3a4658));
        const img = this.add.image(iconX, cy, e.icon);
        const scale = e.scale ?? Math.min(36 / img.width, 46 / img.height, 1.6);
        img.setScale(scale);
        if (e.tint !== undefined) img.setTint(e.tint);
        items.push(img);
      }
      y += Math.max(h, e.icon ? 58 : 0) + (dense ? 8 : 12);
    }
    if (page.footer) {
      items.push(
        this.add
          .text(GAME_WIDTH / 2, Math.max(y + 6, 0), page.footer, {
            fontFamily: FONT,
            fontSize: '12px',
            color: '#ffd23f',
            align: 'center',
            lineSpacing: 4,
          })
          .setOrigin(0.5, 0),
      );
    }
    this.layer = this.add.container(0, 0, items).setDepth(DEPTH.overlay + 1);
    this.dots.setText(this.pages.map((_, i) => (i === this.pageIndex ? '●' : '○')).join(' '));
  }

  private close(): void {
    audio.sfx('menuBack');
    this.scene.stop();
    this.scene.resume(this.from);
  }

  /** Tapping the left or right side of the page turns it. */
  private tapDir = 0;

  update(): void {
    const s = this.inputs.update();
    const last = this.pageIndex === this.pages.length - 1;
    this.hint.setText(
      `← →  PAGE ${this.pageIndex + 1}/${this.pages.length}     ${this.inputs.label('confirm')}  ${last ? 'DONE' : 'NEXT'}     ${this.inputs.label('back')}  BACK`,
    );
    const swipe = this.tapDir;
    this.tapDir = 0;
    if (this.time.now <= this.readyAt) return;
    if (s.backPressed) {
      this.close();
      return;
    }
    if (s.navX !== 0 || s.navY !== 0 || swipe !== 0) {
      const dir = swipe || s.navX || s.navY;
      audio.sfx('menuMove');
      this.showPage(this.pageIndex + dir);
    } else if (s.confirmPressed) {
      if (last) this.close();
      else {
        audio.sfx('menuMove');
        this.showPage(this.pageIndex + 1);
      }
    }
  }
}
