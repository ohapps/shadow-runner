import Phaser from 'phaser';

/**
 * The Juggernaut: an armored mobile command truck seen from above, nose up
 * (it drives up the screen ahead of the player). The weak points are
 * separate textures laid over the hull so they can turn, open and break.
 */

export const BOSS_W = 150;
export const BOSS_H = 224;

const V = (x: number, y: number) => new Phaser.Math.Vector2(x, y);

export function generateBossTextures(scene: Phaser.Scene): void {
  hull(scene);
  turret(scene, 'boss-turret', false);
  turret(scene, 'boss-turret-wreck', true);
  door(scene);
  core(scene);
  barrel(scene);
}

function make(scene: Phaser.Scene): Phaser.GameObjects.Graphics {
  return scene.make.graphics({ x: 0, y: 0 }, false);
}

function hull(scene: Phaser.Scene): void {
  const g = make(scene);
  const W = BOSS_W;
  const H = BOSS_H;
  // Shadow.
  g.fillStyle(0x000000, 0.35);
  g.fillRoundedRect(10, 12, W - 12, H - 10, 14);
  // Wheels: six heavy tyres a side, sticking out past the armor.
  g.fillStyle(0x121317);
  for (let i = 0; i < 6; i++) {
    const y = 26 + i * 32;
    g.fillRoundedRect(0, y, 14, 24, 4);
    g.fillRoundedRect(W - 14, y, 14, 24, 4);
  }
  g.fillStyle(0x2a2c32);
  for (let i = 0; i < 6; i++) {
    const y = 26 + i * 32;
    for (let k = 0; k < 4; k++) {
      g.fillRect(1, y + 3 + k * 6, 12, 2);
      g.fillRect(W - 13, y + 3 + k * 6, 12, 2);
    }
  }
  // Main armored body.
  g.fillStyle(0x23272e);
  g.fillPoints([V(30, 0), V(W - 30, 0), V(W - 10, 22), V(W - 10, H - 6), V(10, H - 6), V(10, 22)], true);
  g.fillStyle(0x363c46);
  g.fillPoints([V(34, 4), V(W - 34, 4), V(W - 14, 24), V(W - 14, H - 10), V(14, H - 10), V(14, 24)], true);
  // Cab at the front: angled windshield slits and a ram plow.
  g.fillStyle(0x4a515c);
  g.fillRect(30, 10, W - 60, 40);
  g.fillStyle(0x0d1a26);
  g.fillRect(40, 16, W - 80, 6);
  g.fillStyle(0x3fe0ff, 0.5);
  g.fillRect(42, 17, W - 84, 2);
  g.fillStyle(0xf2c230);
  for (let x = 30; x < W - 30; x += 12) g.fillRect(x, 0, 6, 5);
  // Spine with vents and rivets down the middle.
  g.fillStyle(0x2a2f37);
  g.fillRect(W / 2 - 16, 54, 32, 92);
  g.fillStyle(0x1a1d22);
  for (let y = 60; y < 140; y += 10) g.fillRect(W / 2 - 12, y, 24, 4);
  // Side armor plates with rivets.
  g.fillStyle(0x2c3139);
  g.fillRect(18, 56, 30, 86);
  g.fillRect(W - 48, 56, 30, 86);
  g.fillStyle(0x59616d);
  for (let y = 60; y < 140; y += 14) {
    g.fillRect(21, y, 3, 3);
    g.fillRect(42, y, 3, 3);
    g.fillRect(W - 45, y, 3, 3);
    g.fillRect(W - 24, y, 3, 3);
  }
  // Red command markings.
  g.fillStyle(0xb0242c);
  g.fillRect(22, 30, 8, 18);
  g.fillRect(W - 30, 30, 8, 18);
  // Rear deck (turrets and the hangar sit here) with hazard edging.
  g.fillStyle(0x2f343c);
  g.fillRect(16, 150, W - 32, H - 162);
  g.fillStyle(0x1b1e24);
  g.fillRect(W / 2 - 28, 168, 56, 44);
  for (let x = 16; x < W - 16; x += 10) {
    g.fillStyle(((x - 16) / 10) % 2 === 0 ? 0xf2c230 : 0x111111);
    g.fillRect(x, H - 12, 10, 6);
  }
  // Tail lights.
  g.fillStyle(0xff3344);
  g.fillRect(18, H - 18, 10, 4);
  g.fillRect(W - 28, H - 18, 10, 4);
  g.generateTexture('boss-hull', W, H);
  g.destroy();
}

/** Twin-barrel turret, barrels pointing down the screen (angle 0 = down). */
function turret(scene: Phaser.Scene, key: string, wrecked: boolean): void {
  const g = make(scene);
  const c = 18;
  if (wrecked) {
    g.fillStyle(0x15171b);
    g.fillCircle(c, c, 14);
    g.fillStyle(0x2c2f35);
    g.fillPoints([V(c - 10, c - 6), V(c + 4, c - 12), V(c + 12, c + 2), V(c, c + 10), V(c - 12, c + 6)], true);
    g.fillStyle(0xff7a1a, 0.7);
    g.fillCircle(c + 2, c, 3);
  } else {
    g.fillStyle(0x15171b);
    g.fillRect(c - 7, c + 4, 4, 16);
    g.fillRect(c + 3, c + 4, 4, 16);
    g.fillStyle(0xb0242c);
    g.fillCircle(c, c, 14);
    g.fillStyle(0x4d545f);
    g.fillCircle(c, c, 11);
    g.fillStyle(0x6b7380);
    g.fillCircle(c - 3, c - 3, 7);
    g.fillStyle(0xb0242c);
    g.fillCircle(c, c, 3);
  }
  g.generateTexture(key, c * 2, c * 2 + 4);
  g.destroy();
}

/** Hangar door over the launch bay (scaled shut / open in code). */
function door(scene: Phaser.Scene): void {
  const g = make(scene);
  const w = 52;
  const h = 40;
  g.fillStyle(0x3a3f48);
  g.fillRect(0, 0, w, h);
  for (let x = -h; x < w; x += 10) {
    g.fillStyle(0xf2c230);
    g.fillPoints([V(x, h), V(x + 5, h), V(x + 5 + h, 0), V(x + h, 0)], true);
  }
  g.fillStyle(0x3a3f48);
  g.fillRect(4, 4, w - 8, h - 8);
  g.fillStyle(0x2a2e35);
  g.fillRect(w / 2 - 1, 4, 2, h - 8);
  g.generateTexture('boss-door', w, h);
  g.destroy();
}

/** Exposed engine core: a glowing reactor in a cage. */
function core(scene: Phaser.Scene): void {
  const g = make(scene);
  const w = 52;
  const h = 40;
  g.fillStyle(0x120a06);
  g.fillRect(0, 0, w, h);
  g.fillStyle(0xff5a1a);
  g.fillRoundedRect(8, 6, w - 16, h - 12, 8);
  g.fillStyle(0xffb13b);
  g.fillRoundedRect(14, 10, w - 28, h - 20, 6);
  g.fillStyle(0xfff1b0);
  g.fillRoundedRect(20, 15, w - 40, h - 30, 3);
  g.lineStyle(2, 0x2a2e35);
  for (let x = 10; x < w - 6; x += 8) g.lineBetween(x, 2, x, h - 2);
  g.generateTexture('boss-core', w, h);
  g.destroy();
}

/** Red explosive drum the Juggernaut rolls off its deck. */
function barrel(scene: Phaser.Scene): void {
  const g = make(scene);
  g.fillStyle(0x000000, 0.3);
  g.fillCircle(11, 11, 9);
  g.fillStyle(0x9a1f1f);
  g.fillCircle(9, 9, 9);
  g.fillStyle(0xc83a2a);
  g.fillCircle(9, 9, 6);
  g.fillStyle(0xf2c230);
  g.fillRect(6, 8, 6, 2);
  g.fillStyle(0x5a1010);
  g.fillCircle(11, 6, 1.5);
  g.generateTexture('barrel', 20, 20);
  g.destroy();
}
