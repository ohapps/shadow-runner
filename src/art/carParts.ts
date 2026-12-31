import Phaser from 'phaser';
import type { UpgradeLevels } from '../systems/Upgrades';

/** Car canvas size; handling and collision don't depend on it. */
export const CAR_W = 28;
export const CAR_H = 52;

/**
 * Draw the Shadow Runner interceptor with its installed upgrades, nose up.
 * Each upgrade level adds a visible part, so every build looks different.
 */
export function drawCar(g: Phaser.GameObjects.Graphics, u: UpgradeLevels): void {
  const w = CAR_W;
  const h = CAR_H;

  // ---- tyres (wider and chunkier with Pursuit Tires) ----
  const tw = 4 + (u.tires >= 1 ? 1 : 0) + (u.tires >= 3 ? 1 : 0);
  const tyre = (x: number, y: number, th: number) => {
    g.fillStyle(0x0b0b0d);
    g.fillRect(x, y, tw, th);
    if (u.tires >= 3) {
      g.fillStyle(0x3a3a40); // tread blocks
      for (let ty = y + 1; ty < y + th - 1; ty += 3) g.fillRect(x, ty, tw, 1);
    }
    if (u.tires >= 2) {
      g.fillStyle(0x9aa3b4); // rim highlight
      g.fillRect(x + (x < w / 2 ? tw - 2 : 1), y + Math.floor(th / 2) - 1, 1, 3);
    }
  };
  tyre(0, 8, 12);
  tyre(w - tw, 8, 12);
  tyre(0, 34, 13);
  tyre(w - tw, 34, 13);

  // ---- body ----
  g.fillStyle(0x3a3f4b);
  g.fillRoundedRect(3, 2, w - 6, h - 4, 6);
  g.fillStyle(0x2a2e37);
  g.fillRect(3, 14, 3, 26);
  g.fillRect(w - 6, 14, 3, 26);
  // windshield, rear glass, roof
  g.fillStyle(0x1a6c86);
  g.fillRoundedRect(7, 14, w - 14, 9, 2);
  g.fillStyle(0x15485a);
  g.fillRoundedRect(8, 34, w - 16, 6, 2);
  g.fillStyle(0x30343e);
  g.fillRect(8, 23, w - 16, 11);
  // cyan accent stripes
  g.fillStyle(0x3fe0ff);
  g.fillRect(6, 4, 2, 9);
  g.fillRect(w - 8, 4, 2, 9);
  g.fillRect(9, 42, w - 18, 2);

  // ---- armor plates down the sides ----
  if (u.armor > 0) {
    const top = [0, 16, 11, 7][u.armor];
    const bot = [0, 36, 42, 46][u.armor];
    const pw = u.armor >= 3 ? 5 : 4;
    g.fillStyle(u.armor >= 3 ? 0x737b8c : 0x5d6474);
    g.fillRect(2, top, pw, bot - top);
    g.fillRect(w - 2 - pw, top, pw, bot - top);
    g.fillStyle(0xa7b0c0);
    for (let y = top + 3; y < bot - 1; y += 7) {
      g.fillRect(3, y, 2, 2);
      g.fillRect(w - 5, y, 2, 2);
    }
    if (u.armor >= 2) {
      // corner plates front and back
      g.fillStyle(0x5d6474);
      g.fillRect(5, 2, 5, 2);
      g.fillRect(w - 10, 2, 5, 2);
      g.fillRect(5, h - 4, 5, 2);
      g.fillRect(w - 10, h - 4, 5, 2);
    }
  }

  // ---- engine: hood scoop, exhausts, afterburner glow ----
  if (u.engine > 0) {
    const sw = u.engine >= 3 ? 8 : 6;
    g.fillStyle(u.engine >= 3 ? 0xb8bec8 : 0x262a32);
    g.fillRect(w / 2 - sw / 2, 5, sw, 8);
    g.fillStyle(0x0b0b0d);
    g.fillRect(w / 2 - sw / 2 + 1, 5, sw - 2, 3);
  }
  if (u.engine >= 2) {
    g.fillStyle(0x8a8f98);
    g.fillRect(8, h - 3, 3, 3);
    g.fillRect(w - 11, h - 3, 3, 3);
  }
  if (u.engine >= 3) {
    g.fillStyle(0xff7a20);
    g.fillRect(8, h - 1, 3, 1);
    g.fillRect(w - 11, h - 1, 3, 1);
  }

  // ---- cargo: trunk box, roof pods, crate with straps ----
  if (u.cargo > 0) {
    g.fillStyle(0x6a4f2a);
    const cw = u.cargo >= 3 ? 14 : 10;
    g.fillRect(w / 2 - cw / 2, 40, cw, 7);
    g.fillStyle(0x8a6a3a);
    g.fillRect(w / 2 - cw / 2, 40, cw, 2);
    if (u.cargo >= 3) {
      g.fillStyle(0xc58aff);
      g.fillRect(w / 2 - 4, 40, 1, 7);
      g.fillRect(w / 2 + 3, 40, 1, 7);
    }
  }
  if (u.cargo >= 2) {
    g.fillStyle(0x1f232b);
    g.fillRect(8, 24, 3, 9);
    g.fillRect(w - 11, 24, 3, 9);
    g.fillStyle(0xc58aff);
    g.fillRect(8, 24, 3, 1);
    g.fillRect(w - 11, 24, 3, 1);
  }

  // ---- ram plating at the nose ----
  if (u.ram > 0) {
    g.fillStyle(0x8a919e);
    g.fillRect(3, 0, w - 6, u.ram >= 3 ? 4 : 2);
    if (u.ram >= 2) {
      g.fillStyle(0xd8dde6);
      for (const x of [6, w / 2 - 1, w - 8]) g.fillRect(x, 0, 2, 1);
    }
    if (u.ram >= 3) {
      for (let x = 3, n = 0; x < w - 3; x += 4, n++) {
        g.fillStyle(n % 2 === 0 ? 0xf2c230 : 0x111111);
        g.fillRect(x, 2, 4, 2);
      }
    }
  }

  // ---- guns: twin barrels, longer cooled barrels, roof turret ----
  if (u.guns > 0) {
    const len = u.guns >= 2 ? 10 : 7;
    g.fillStyle(0x1a1c22);
    g.fillRect(6, 0, 2, len);
    g.fillRect(w - 8, 0, 2, len);
    if (u.guns >= 2) {
      g.fillStyle(0xff5a3c);
      g.fillRect(6, 3, 2, 1);
      g.fillRect(w - 8, 3, 2, 1);
    }
  }
  if (u.guns >= 3) {
    g.fillStyle(0x1a1c22);
    g.fillCircle(w / 2, 28, 4);
    g.fillRect(w / 2 - 1, 15, 2, 11);
    g.fillStyle(0xff5a3c);
    g.fillCircle(w / 2, 28, 1.5);
  }

  // ---- lights ----
  g.fillStyle(0xfff6c8);
  g.fillRect(6, 2, 4, 2);
  g.fillRect(w - 10, 2, 4, 2);
  g.fillStyle(0xff3344);
  g.fillRect(6, h - 4, 4, 2);
  g.fillRect(w - 10, h - 4, 4, 2);
}

/** Generate (or replace) a texture of the car with these upgrades. */
export function buildCarTexture(scene: Phaser.Scene, key: string, u: UpgradeLevels): string {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  drawCar(g, u);
  g.generateTexture(key, CAR_W, CAR_H);
  g.destroy();
  return key;
}
