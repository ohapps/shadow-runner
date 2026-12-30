import Phaser from 'phaser';
import { generateVehicleTextures } from './vehicles';
import { generateEnvironmentTextures } from './environment';

/**
 * All Phase 1 art is generated at runtime with Graphics so there are no
 * external assets yet. Each function bakes a texture into the cache.
 */
export function generateTextures(scene: Phaser.Scene): void {
  playerCar(scene);
  playerCarMk(scene, 2);
  playerCarMk(scene, 3);
  pixel(scene);
  spark(scene);
  tree(scene);
  bush(scene);
  rock(scene);
  signs(scene);
  barrier(scene);
  oil(scene);
  generateVehicleTextures(scene);
  generateEnvironmentTextures(scene);
}

/** Diamond warning signs on a post, each with a simple symbol. */
function signs(scene: Phaser.Scene): void {
  const kinds: Array<[string, number, (g: Phaser.GameObjects.Graphics) => void]> = [
    [
      'sign-narrows',
      0xf2c230,
      (g) => {
        // two lines converging
        g.lineStyle(2, 0x111111);
        g.lineBetween(9, 6, 12, 18);
        g.lineBetween(19, 6, 16, 18);
      },
    ],
    [
      'sign-fork',
      0xf2c230,
      (g) => {
        // Y shape
        g.lineStyle(2, 0x111111);
        g.lineBetween(14, 19, 14, 13);
        g.lineBetween(14, 13, 9, 7);
        g.lineBetween(14, 13, 19, 7);
      },
    ],
    [
      'sign-bridge',
      0xf2c230,
      (g) => {
        // deck over waves
        g.fillStyle(0x111111);
        g.fillRect(8, 9, 12, 2);
        g.lineStyle(1.5, 0x111111);
        g.lineBetween(8, 15, 11, 13);
        g.lineBetween(11, 13, 14, 15);
        g.lineBetween(14, 15, 17, 13);
        g.lineBetween(17, 13, 20, 15);
      },
    ],
    [
      'sign-work',
      0xff8a1f,
      (g) => {
        // striped bar
        g.fillStyle(0x111111);
        g.fillRect(8, 11, 12, 5);
        g.fillStyle(0xffffff);
        g.fillRect(10, 11, 2, 5);
        g.fillRect(14, 11, 2, 5);
        g.fillRect(18, 11, 2, 5);
      },
    ],
  ];

  for (const [key, color, symbol] of kinds) {
    const g = make(scene);
    // post
    g.fillStyle(0x6b6f75);
    g.fillRect(13, 24, 2, 10);
    // diamond with dark border
    g.fillStyle(0x111111);
    g.fillPoints([new Phaser.Math.Vector2(14, 0), new Phaser.Math.Vector2(28, 13), new Phaser.Math.Vector2(14, 26), new Phaser.Math.Vector2(0, 13)], true);
    g.fillStyle(color);
    g.fillPoints([new Phaser.Math.Vector2(14, 2), new Phaser.Math.Vector2(26, 13), new Phaser.Math.Vector2(14, 24), new Phaser.Math.Vector2(2, 13)], true);
    symbol(g);
    g.generateTexture(key, 28, 34);
    g.destroy();
  }
}

/** Orange/white striped construction barrier block. */
function barrier(scene: Phaser.Scene): void {
  const g = make(scene);
  g.fillStyle(0x000000, 0.3);
  g.fillRect(2, 4, 26, 12);
  g.fillStyle(0xff7a1a);
  g.fillRect(0, 0, 26, 12);
  g.fillStyle(0xffffff);
  for (let x = 2; x < 26; x += 8) g.fillRect(x, 0, 4, 12);
  g.fillStyle(0xfff36b);
  g.fillRect(1, 1, 3, 3);
  g.fillRect(22, 1, 3, 3);
  g.generateTexture('barrier', 28, 16);
  g.destroy();
}

/** Glossy oil slick. */
function oil(scene: Phaser.Scene): void {
  const g = make(scene);
  g.fillStyle(0x07080a, 0.85);
  g.fillEllipse(18, 13, 34, 22);
  g.fillEllipse(28, 18, 14, 10);
  g.fillStyle(0x2a2346, 0.7);
  g.fillEllipse(14, 10, 12, 6);
  g.fillStyle(0x3d5a6e, 0.6);
  g.fillEllipse(22, 15, 8, 4);
  g.generateTexture('oil', 38, 26);
  g.destroy();
}

function make(scene: Phaser.Scene): Phaser.GameObjects.Graphics {
  return scene.make.graphics({ x: 0, y: 0 }, false);
}

/** The Shadow Runner interceptor: matte graphite body, cyan accent lines. */
function playerCar(scene: Phaser.Scene): void {
  const g = make(scene);
  const w = 28;
  const h = 52;

  // tyres
  g.fillStyle(0x0b0b0d);
  g.fillRect(0, 8, 4, 12);
  g.fillRect(w - 4, 8, 4, 12);
  g.fillRect(0, 34, 4, 13);
  g.fillRect(w - 4, 34, 4, 13);

  // body
  g.fillStyle(0x3a3f4b);
  g.fillRoundedRect(3, 2, w - 6, h - 4, 6);
  // darker side panels
  g.fillStyle(0x2a2e37);
  g.fillRect(3, 14, 3, 26);
  g.fillRect(w - 6, 14, 3, 26);

  // windshield + rear glass
  g.fillStyle(0x1a6c86);
  g.fillRoundedRect(7, 14, w - 14, 9, 2);
  g.fillStyle(0x15485a);
  g.fillRoundedRect(8, 34, w - 16, 6, 2);
  // roof
  g.fillStyle(0x30343e);
  g.fillRect(8, 23, w - 16, 11);

  // cyan accent stripes
  g.fillStyle(0x3fe0ff);
  g.fillRect(6, 4, 2, 9);
  g.fillRect(w - 8, 4, 2, 9);
  g.fillRect(9, 42, w - 18, 2);

  // headlights + tail lights
  g.fillStyle(0xfff6c8);
  g.fillRect(6, 2, 4, 2);
  g.fillRect(w - 10, 2, 4, 2);
  g.fillStyle(0xff3344);
  g.fillRect(6, h - 4, 4, 2);
  g.fillRect(w - 10, h - 4, 4, 2);

  g.generateTexture('player-car', w, h);
  g.destroy();
}

/**
 * Upgraded interceptors (same 28x52 footprint so handling is unchanged).
 * Mk II: bolted armor plates, push bar, amber accents.
 * Mk III: heavy plating, rear wing, twin exhaust glow, gold accents.
 */
function playerCarMk(scene: Phaser.Scene, mark: 2 | 3): void {
  const g = make(scene);
  const w = 28;
  const h = 52;
  const accent = mark === 3 ? 0xffd23f : 0xffb13b;

  // tyres (wider on the Mk III)
  g.fillStyle(0x0b0b0d);
  const tw = mark === 3 ? 5 : 4;
  g.fillRect(0, 8, tw, 12);
  g.fillRect(w - tw, 8, tw, 12);
  g.fillRect(0, 34, tw, 13);
  g.fillRect(w - tw, 34, tw, 13);

  // body
  g.fillStyle(mark === 3 ? 0x2c3038 : 0x3a3f4b);
  g.fillRoundedRect(3, 2, w - 6, h - 4, 6);
  // armor plates down the sides, with rivets
  g.fillStyle(mark === 3 ? 0x6a7282 : 0x565d6c);
  g.fillRect(3, 12, 4, 30);
  g.fillRect(w - 7, 12, 4, 30);
  g.fillStyle(0x9aa3b4);
  for (let y = 15; y < 42; y += 8) {
    g.fillRect(4, y, 2, 2);
    g.fillRect(w - 6, y, 2, 2);
  }
  // front push bar
  g.fillStyle(0x777f8e);
  g.fillRect(4, 0, w - 8, 3);
  g.fillStyle(0x2a2e37);
  for (let x = 7; x < w - 7; x += 4) g.fillRect(x, 0, 2, 3);

  // windshield + rear glass (armored slit on the Mk III)
  g.fillStyle(0x1a6c86);
  if (mark === 3) g.fillRoundedRect(8, 15, w - 16, 6, 2);
  else g.fillRoundedRect(7, 14, w - 14, 9, 2);
  g.fillStyle(0x15485a);
  g.fillRoundedRect(9, 34, w - 18, 5, 2);
  // roof with a centre stripe
  g.fillStyle(mark === 3 ? 0x24272e : 0x30343e);
  g.fillRect(8, 22, w - 16, 12);
  g.fillStyle(accent);
  g.fillRect(w / 2 - 1, 4, 2, 9);
  g.fillRect(w / 2 - 1, 23, 2, 10);

  // headlights
  g.fillStyle(0xfff6c8);
  g.fillRect(6, 3, 4, 2);
  g.fillRect(w - 10, 3, 4, 2);

  if (mark === 3) {
    // rear wing
    g.fillStyle(0x15171c);
    g.fillRect(1, h - 9, w - 2, 4);
    g.fillStyle(accent);
    g.fillRect(1, h - 9, w - 2, 1);
    // twin exhaust glow
    g.fillStyle(0xff7a20);
    g.fillRect(8, h - 3, 3, 3);
    g.fillRect(w - 11, h - 3, 3, 3);
    g.fillStyle(0xffe08a);
    g.fillRect(9, h - 2, 1, 2);
    g.fillRect(w - 10, h - 2, 1, 2);
  } else {
    g.fillStyle(accent);
    g.fillRect(9, 42, w - 18, 2);
    g.fillStyle(0xff3344);
    g.fillRect(6, h - 4, 4, 2);
    g.fillRect(w - 10, h - 4, 4, 2);
  }

  g.generateTexture(mark === 3 ? 'player-car-mk3' : 'player-car-mk2', w, h);
  g.destroy();
}

function pixel(scene: Phaser.Scene): void {
  const g = make(scene);
  g.fillStyle(0xffffff);
  g.fillRect(0, 0, 4, 4);
  g.generateTexture('pixel', 4, 4);
  g.destroy();
}

function spark(scene: Phaser.Scene): void {
  const g = make(scene);
  g.fillStyle(0xffffff, 0.35);
  g.fillCircle(8, 8, 8);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(8, 8, 4);
  g.generateTexture('spark', 16, 16);
  g.destroy();
}

function tree(scene: Phaser.Scene): void {
  const g = make(scene);
  // shadow
  g.fillStyle(0x000000, 0.25);
  g.fillCircle(20, 22, 15);
  // canopy
  g.fillStyle(0x0f3519);
  g.fillCircle(16, 16, 15);
  g.fillStyle(0x17502a);
  g.fillCircle(14, 14, 11);
  g.fillStyle(0x23683a);
  g.fillCircle(11, 11, 5);
  g.generateTexture('tree', 36, 38);
  g.destroy();
}

function bush(scene: Phaser.Scene): void {
  const g = make(scene);
  g.fillStyle(0x163d22);
  g.fillCircle(7, 9, 6);
  g.fillCircle(14, 8, 7);
  g.fillStyle(0x24603a);
  g.fillCircle(12, 6, 3);
  g.generateTexture('bush', 22, 16);
  g.destroy();
}

function rock(scene: Phaser.Scene): void {
  const g = make(scene);
  g.fillStyle(0x555b63);
  g.fillRoundedRect(0, 2, 16, 11, 4);
  g.fillStyle(0x737a83);
  g.fillRoundedRect(2, 2, 9, 6, 3);
  g.generateTexture('rock', 16, 14);
  g.destroy();
}
