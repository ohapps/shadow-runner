import Phaser from 'phaser';

/**
 * All Phase 1 art is generated at runtime with Graphics so there are no
 * external assets yet. Each function bakes a texture into the cache.
 */
export function generateTextures(scene: Phaser.Scene): void {
  playerCar(scene);
  pixel(scene);
  spark(scene);
  tree(scene);
  bush(scene);
  rock(scene);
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
