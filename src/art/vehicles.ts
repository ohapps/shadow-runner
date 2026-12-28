import Phaser from 'phaser';

/**
 * Textures for traffic and enemies (Phase 3). Civilian bodies are drawn in
 * light neutral tones so they can be tinted into different paint colours.
 */
export function generateVehicleTextures(scene: Phaser.Scene): void {
  civSedan(scene);
  civVan(scene);
  rammer(scene);
  spiker(scene);
  spikerBlade(scene);
  gunner(scene);
  drone(scene);
  misc(scene);
  supplyTruck(scene);
  weapons(scene);
}

function make(scene: Phaser.Scene): Phaser.GameObjects.Graphics {
  return scene.make.graphics({ x: 0, y: 0 }, false);
}

function tyres(g: Phaser.GameObjects.Graphics, w: number, front: number, rear: number, len = 11, tw = 4): void {
  g.fillStyle(0x0b0b0d);
  g.fillRect(0, front, tw, len);
  g.fillRect(w - tw, front, tw, len);
  g.fillRect(0, rear, tw, len);
  g.fillRect(w - tw, rear, tw, len);
}

function lights(g: Phaser.GameObjects.Graphics, w: number, h: number, inset = 6): void {
  g.fillStyle(0xfff6c8);
  g.fillRect(inset, 1, 4, 2);
  g.fillRect(w - inset - 4, 1, 4, 2);
  g.fillStyle(0xff3344);
  g.fillRect(inset, h - 3, 4, 2);
  g.fillRect(w - inset - 4, h - 3, 4, 2);
}

/** Generic family sedan, white body for tinting. */
function civSedan(scene: Phaser.Scene): void {
  const g = make(scene);
  const w = 26;
  const h = 46;
  tyres(g, w, 7, 31, 10);
  g.fillStyle(0xf2f2f2);
  g.fillRoundedRect(3, 1, w - 6, h - 2, 7);
  g.fillStyle(0xcfcfcf);
  g.fillRect(3, 14, 2, 20);
  g.fillRect(w - 5, 14, 2, 20);
  // glass
  g.fillStyle(0x1d2a38);
  g.fillRoundedRect(6, 12, w - 12, 8, 2);
  g.fillRoundedRect(7, 31, w - 14, 6, 2);
  // roof
  g.fillStyle(0xe0e0e0);
  g.fillRect(7, 20, w - 14, 11);
  lights(g, w, h, 5);
  g.generateTexture('civ-sedan', w, h);
  g.destroy();
}

/** Box van, white body for tinting. */
function civVan(scene: Phaser.Scene): void {
  const g = make(scene);
  const w = 28;
  const h = 56;
  tyres(g, w, 6, 40, 11);
  g.fillStyle(0xf2f2f2);
  g.fillRoundedRect(3, 1, w - 6, h - 2, 4);
  // cab glass
  g.fillStyle(0x1d2a38);
  g.fillRoundedRect(6, 7, w - 12, 7, 2);
  // cargo box roof panels
  g.fillStyle(0xdadada);
  g.fillRect(5, 17, w - 10, h - 21);
  g.fillStyle(0xc4c4c4);
  for (let y = 22; y < h - 6; y += 8) g.fillRect(5, y, w - 10, 1);
  lights(g, w, h, 5);
  g.generateTexture('civ-van', w, h);
  g.destroy();
}

/** "Bruiser": muscle coupe with a heavy push bar. Rams you sideways. */
function rammer(scene: Phaser.Scene): void {
  const g = make(scene);
  const w = 30;
  const h = 52;
  tyres(g, w, 8, 35, 12, 5);
  g.fillStyle(0x8e1620);
  g.fillRoundedRect(3, 3, w - 6, h - 5, 5);
  // black hood stripes
  g.fillStyle(0x161616);
  g.fillRect(11, 3, 3, 12);
  g.fillRect(w - 14, 3, 3, 12);
  // glass and roof
  g.fillStyle(0x251214);
  g.fillRoundedRect(7, 16, w - 14, 8, 2);
  g.fillStyle(0x6f1018);
  g.fillRect(7, 24, w - 14, 12);
  g.fillStyle(0x251214);
  g.fillRoundedRect(8, 36, w - 16, 5, 2);
  // side push bars
  g.fillStyle(0x9aa1ab);
  g.fillRect(1, 20, 2, 12);
  g.fillRect(w - 3, 20, 2, 12);
  // front push bar
  g.fillStyle(0x9aa1ab);
  g.fillRect(2, 0, w - 4, 3);
  g.fillStyle(0x5d636c);
  g.fillRect(6, 0, 2, 3);
  g.fillRect(w - 8, 0, 2, 3);
  g.fillStyle(0xff3344);
  g.fillRect(6, h - 3, 5, 2);
  g.fillRect(w - 11, h - 3, 5, 2);
  g.generateTexture('enemy-rammer', w, h);
  g.destroy();
}

/** "Thresher": wide armoured car. Hubs extend blades when alongside you. */
function spiker(scene: Phaser.Scene): void {
  const g = make(scene);
  const w = 34;
  const h = 58;
  tyres(g, w, 8, 40, 13, 6);
  // hub caps (where the blades come out)
  g.fillStyle(0xb8bec6);
  g.fillRect(0, 13, 2, 3);
  g.fillRect(w - 2, 13, 2, 3);
  g.fillRect(0, 45, 2, 3);
  g.fillRect(w - 2, 45, 2, 3);
  // armoured body
  g.fillStyle(0x3b4232);
  g.fillRect(5, 2, w - 10, h - 4);
  g.fillStyle(0x2c3226);
  g.fillRect(5, 2, w - 10, 4);
  g.fillRect(5, h - 6, w - 10, 4);
  // rivets
  g.fillStyle(0x59604c);
  for (let y = 10; y < h - 8; y += 9) {
    g.fillRect(7, y, 2, 2);
    g.fillRect(w - 9, y, 2, 2);
  }
  // vision slit and hatch
  g.fillStyle(0x0d0f0a);
  g.fillRect(10, 14, w - 20, 3);
  g.fillStyle(0x4a5240);
  g.fillCircle(w / 2, 32, 6);
  g.fillStyle(0x2c3226);
  g.fillCircle(w / 2, 32, 3);
  // amber warning lamps
  g.fillStyle(0xffb020);
  g.fillRect(7, 2, 4, 2);
  g.fillRect(w - 11, 2, 4, 2);
  g.generateTexture('enemy-spiker', w, h);
  g.destroy();
}

/** A spinning hub blade, drawn pointing right; flipped for the left side. */
function spikerBlade(scene: Phaser.Scene): void {
  const g = make(scene);
  g.fillStyle(0xd7dde4);
  g.fillTriangle(0, 1, 14, 5, 0, 9);
  g.fillStyle(0x8b939c);
  g.fillTriangle(0, 4, 14, 5, 0, 6);
  g.generateTexture('spiker-blade', 14, 10);
  g.destroy();
}

/** "Viper": sleek car with a rear-facing turret. Sits ahead and shoots back. */
function gunner(scene: Phaser.Scene): void {
  const g = make(scene);
  const w = 28;
  const h = 52;
  tyres(g, w, 8, 35, 11);
  g.fillStyle(0x4b2a6e);
  g.fillRoundedRect(3, 2, w - 6, h - 4, 8);
  g.fillStyle(0x6c3fa0);
  g.fillRect(6, 4, 2, 10);
  g.fillRect(w - 8, 4, 2, 10);
  // glass
  g.fillStyle(0x140c1f);
  g.fillRoundedRect(7, 13, w - 14, 7, 2);
  // turret ring + barrel pointing backwards (down the screen)
  g.fillStyle(0x2a2a30);
  g.fillCircle(w / 2, 32, 7);
  g.fillStyle(0x45454f);
  g.fillCircle(w / 2, 32, 4);
  g.fillStyle(0x1a1a1f);
  g.fillRect(w / 2 - 1.5, 34, 3, 16);
  lights(g, w, h, 5);
  g.generateTexture('enemy-gunner', w, h);
  g.destroy();
}

/** "Hornet": quad-rotor bomber drone, plus its ground shadow. */
function drone(scene: Phaser.Scene): void {
  const s = 44;
  const c = s / 2;
  const g = make(scene);
  // arms
  g.lineStyle(4, 0x2b2f36);
  g.lineBetween(8, 8, s - 8, s - 8);
  g.lineBetween(s - 8, 8, 8, s - 8);
  // rotors
  for (const [x, y] of [
    [8, 8],
    [s - 8, 8],
    [8, s - 8],
    [s - 8, s - 8],
  ]) {
    g.fillStyle(0x9aa1ab, 0.35);
    g.fillCircle(x, y, 8);
    g.fillStyle(0x1b1e23);
    g.fillCircle(x, y, 2.5);
  }
  // body
  g.fillStyle(0xc9a227);
  g.fillRoundedRect(c - 8, c - 10, 16, 20, 5);
  g.fillStyle(0x1b1e23);
  g.fillRect(c - 8, c - 2, 16, 2);
  g.fillRect(c - 8, c + 4, 16, 2);
  g.fillStyle(0xff3344);
  g.fillCircle(c, c - 7, 2);
  g.generateTexture('enemy-drone', s, s);
  g.destroy();

  const sh = make(scene);
  sh.fillStyle(0x000000, 0.28);
  sh.fillEllipse(18, 12, 34, 22);
  sh.generateTexture('drone-shadow', 36, 24);
  sh.destroy();
}

function misc(scene: Phaser.Scene): void {
  // falling bomb
  let g = make(scene);
  g.fillStyle(0x1b1e23);
  g.fillEllipse(5, 7, 10, 13);
  g.fillStyle(0xc9a227);
  g.fillRect(2, 0, 6, 3);
  g.generateTexture('bomb', 10, 14);
  g.destroy();

  // bomb impact target ring
  g = make(scene);
  g.lineStyle(2, 0xff3b30, 0.9);
  g.strokeCircle(32, 32, 30);
  g.lineStyle(1, 0xff3b30, 0.6);
  g.strokeCircle(32, 32, 18);
  g.lineBetween(32, 20, 32, 44);
  g.lineBetween(20, 32, 44, 32);
  g.generateTexture('bomb-target', 64, 64);
  g.destroy();

  // enemy bullet
  g = make(scene);
  g.fillStyle(0xff8a1f, 0.45);
  g.fillCircle(5, 5, 5);
  g.fillStyle(0xfff2a8);
  g.fillCircle(5, 5, 2.5);
  g.generateTexture('enemy-bullet', 10, 10);
  g.destroy();

  // "incoming from behind" arrow
  g = make(scene);
  g.fillStyle(0xff3b30);
  g.fillTriangle(10, 0, 20, 14, 0, 14);
  g.fillStyle(0x000000, 0.5);
  g.fillRect(8, 5, 4, 5);
  g.fillRect(8, 11, 4, 2);
  g.generateTexture('warn-arrow', 20, 14);
  g.destroy();
}

/** Supply truck: long box trailer with a rear loading ramp (closed and open). */
function supplyTruck(scene: Phaser.Scene): void {
  const w = 34;
  const h = 84;
  for (const open of [false, true]) {
    const g = make(scene);
    const H = open ? h + 14 : h;
    tyres(g, w, 6, 50, 11, 5);
    g.fillStyle(0x0b0b0d);
    g.fillRect(0, 64, 5, 11);
    g.fillRect(w - 5, 64, 5, 11);
    // cab
    g.fillStyle(0x2f4f7a);
    g.fillRoundedRect(4, 0, w - 8, 18, 4);
    g.fillStyle(0x10161f);
    g.fillRect(7, 3, w - 14, 5);
    // trailer box
    g.fillStyle(0xd7dde4);
    g.fillRect(3, 20, w - 6, h - 22);
    g.fillStyle(0x3fe0ff);
    g.fillRect(3, 34, w - 6, 3);
    g.fillRect(3, 40, w - 6, 1);
    // roof chevrons
    g.fillStyle(0xb5bcc5);
    for (let y = 46; y < h - 8; y += 8) g.fillRect(6, y, w - 12, 2);
    if (open) {
      // lowered ramp with guide lights
      g.fillStyle(0x5d636c);
      g.fillRect(7, h - 2, w - 14, 16);
      g.fillStyle(0x9aa1ab);
      for (let y = h; y < H - 1; y += 4) g.fillRect(8, y, w - 16, 1);
      g.fillStyle(0x3fff8a);
      g.fillRect(5, h - 3, 2, 3);
      g.fillRect(w - 7, h - 3, 2, 3);
    } else {
      g.fillStyle(0x9aa1ab);
      g.fillRect(5, h - 4, w - 10, 3);
      g.fillStyle(0xff3344);
      g.fillRect(4, h - 2, 4, 2);
      g.fillRect(w - 8, h - 2, 4, 2);
    }
    g.generateTexture(open ? 'supply-truck-open' : 'supply-truck', w, H);
    g.destroy();
  }
}

/** Player projectiles and special-weapon art. */
function weapons(scene: Phaser.Scene): void {
  let g = make(scene);
  g.fillStyle(0x3fe0ff, 0.5);
  g.fillRect(0, 0, 4, 12);
  g.fillStyle(0xe6fbff);
  g.fillRect(1, 1, 2, 9);
  g.generateTexture('player-bullet', 4, 12);
  g.destroy();

  g = make(scene);
  g.fillStyle(0xe6e9ee);
  g.fillRect(2, 2, 4, 14);
  g.fillStyle(0xff3b30);
  g.fillTriangle(2, 2, 6, 2, 4, 0);
  g.fillStyle(0x5d636c);
  g.fillTriangle(0, 16, 2, 11, 2, 16);
  g.fillTriangle(8, 16, 6, 11, 6, 16);
  g.fillStyle(0xffb13b);
  g.fillRect(3, 16, 2, 3);
  g.generateTexture('missile', 8, 19);
  g.destroy();
}
