import Phaser from 'phaser';

/**
 * Phase 6 art: boats (every vehicle has a water form), river hazards, the
 * river sign, zone scenery and the soft light shapes used at night.
 * Boat textures match their car's size so collisions don't change.
 */
export function generateEnvironmentTextures(scene: Phaser.Scene): void {
  boats(scene);
  mine(scene);
  riverSign(scene);
  zoneProps(scene);
  lights(scene);
}

function make(scene: Phaser.Scene): Phaser.GameObjects.Graphics {
  return scene.make.graphics({ x: 0, y: 0 }, false);
}

const V = (x: number, y: number) => new Phaser.Math.Vector2(x, y);

/** Pointed-bow hull, bow at the top. */
function hull(g: Phaser.GameObjects.Graphics, w: number, h: number, color: number, rim: number): void {
  const bow = h * 0.3;
  g.fillStyle(rim);
  g.fillPoints([V(w / 2, 0), V(w - 1, bow), V(w - 1, h - 4), V(w - 4, h - 1), V(4, h - 1), V(1, h - 4), V(1, bow)], true);
  g.fillStyle(color);
  g.fillPoints([V(w / 2, 3), V(w - 3, bow + 1), V(w - 3, h - 5), V(w - 5, h - 3), V(5, h - 3), V(3, h - 5), V(3, bow + 1)], true);
}

/** Outboard motor hanging off the stern. */
function motor(g: Phaser.GameObjects.Graphics, w: number, h: number): void {
  g.fillStyle(0x16171b);
  g.fillRect(w / 2 - 4, h - 4, 8, 4);
}

function boats(scene: Phaser.Scene): void {
  // Player interceptor boat: graphite hull, cyan trim (matches the car).
  {
    const w = 28;
    const h = 52;
    const g = make(scene);
    hull(g, w, h, 0x3a3f4b, 0x23262e);
    g.fillStyle(0x3fe0ff);
    g.fillRect(5, 18, 2, 22);
    g.fillRect(w - 7, 18, 2, 22);
    g.fillStyle(0x1a6c86);
    g.fillRoundedRect(7, 17, w - 14, 8, 2); // windshield
    g.fillStyle(0x30343e);
    g.fillRect(8, 25, w - 16, 12); // cockpit
    g.fillStyle(0xfff6c8);
    g.fillRect(w / 2 - 1, 6, 2, 3); // bow light
    motor(g, w, h);
    g.generateTexture('player-boat', w, h);
    g.destroy();
  }

  // Civilian runabouts: light hulls so they can be tinted like the cars.
  for (const [key, w, h] of [
    ['boat-civ', 26, 46],
    ['boat-civ-big', 28, 56],
  ] as Array<[string, number, number]>) {
    const g = make(scene);
    hull(g, w, h, 0xf2f2f2, 0xbdbdbd);
    g.fillStyle(0x5a8db0);
    g.fillRoundedRect(6, h * 0.36, w - 12, 6, 2);
    g.fillStyle(0xdedede);
    g.fillRect(6, h * 0.36 + 7, w - 12, h * 0.3);
    motor(g, w, h);
    g.generateTexture(key, w, h);
    g.destroy();
  }

  // Bruiser ram-boat: rust hull with a steel ram plate on the bow.
  {
    const w = 30;
    const h = 52;
    const g = make(scene);
    hull(g, w, h, 0x8a2f22, 0x4e1a13);
    g.fillStyle(0x9aa1ab);
    g.fillPoints([V(w / 2, 0), V(w - 2, 15), V(2, 15)], true);
    g.fillStyle(0x2a1210);
    g.fillRect(8, 22, w - 16, 14);
    g.fillStyle(0xffb13b);
    g.fillRect(10, 24, w - 20, 3);
    motor(g, w, h);
    g.generateTexture('boat-rammer', w, h);
    g.destroy();
  }

  // Thresher hull: wide armoured olive boat.
  {
    const w = 34;
    const h = 58;
    const g = make(scene);
    hull(g, w, h, 0x4b5a32, 0x2a3320);
    g.fillStyle(0x3a4626);
    g.fillRect(6, 20, w - 12, 26);
    g.fillStyle(0xc9d14a);
    for (let y = 22; y < 44; y += 6) g.fillRect(8, y, w - 16, 2);
    motor(g, w, h);
    g.generateTexture('boat-spiker', w, h);
    g.destroy();
  }

  // Viper gunboat: purple with a rear-facing turret.
  {
    const w = 28;
    const h = 52;
    const g = make(scene);
    hull(g, w, h, 0x5b2a7a, 0x34184a);
    g.fillStyle(0x23102f);
    g.fillRoundedRect(7, 16, w - 14, 10, 2);
    g.fillStyle(0x2d2d33);
    g.fillCircle(w / 2, 36, 7);
    g.fillStyle(0x9aa1ab);
    g.fillRect(w / 2 - 1.5, 38, 3, 12);
    motor(g, w, h);
    g.generateTexture('boat-gunner', w, h);
    g.destroy();
  }

  // Supply barge, closed and with the loading ramp lowered off the stern.
  for (const open of [false, true]) {
    const w = 34;
    const h = 84;
    const H = open ? h + 14 : h;
    const g = make(scene);
    g.fillStyle(0x2f3a30);
    g.fillRoundedRect(0, 0, w, h, 8);
    g.fillStyle(0x4a5a4a);
    g.fillRoundedRect(2, 2, w - 4, h - 4, 7);
    g.fillStyle(0x2a5d8a);
    g.fillRect(5, 8, w - 10, 14); // wheelhouse roof
    g.fillStyle(0xd9a441);
    g.fillRect(5, 26, w - 10, 18);
    g.fillStyle(0x3fa36a);
    g.fillRect(5, 46, w - 10, 18);
    g.fillStyle(0x000000, 0.25);
    g.fillRect(5, 34, w - 10, 2);
    g.fillRect(5, 54, w - 10, 2);
    if (open) {
      g.fillStyle(0x6b7280);
      g.fillRect(4, h - 2, w - 8, 16);
      g.fillStyle(0x3fff8a);
      g.fillRect(4, h + 10, 3, 3);
      g.fillRect(w - 7, h + 10, 3, 3);
    }
    g.generateTexture(open ? 'boat-barge-open' : 'boat-barge', w, H);
    g.destroy();
  }
}

/** Floating contact mine. */
function mine(scene: Phaser.Scene): void {
  const g = make(scene);
  g.fillStyle(0x000000, 0.3);
  g.fillCircle(12, 13, 9);
  g.fillStyle(0x2b2e35);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.fillCircle(11 + Math.cos(a) * 9, 11 + Math.sin(a) * 9, 2);
  }
  g.fillStyle(0x3d424c);
  g.fillCircle(11, 11, 8);
  g.fillStyle(0x5d636c);
  g.fillCircle(9, 9, 3);
  g.fillStyle(0xff3344);
  g.fillCircle(11, 11, 2);
  g.generateTexture('mine', 24, 24);
  g.destroy();
}

/** Blue diamond warning: boats ahead. */
function riverSign(scene: Phaser.Scene): void {
  const g = make(scene);
  g.fillStyle(0x6b6f75);
  g.fillRect(13, 24, 2, 10);
  g.fillStyle(0x111111);
  g.fillPoints([V(14, 0), V(28, 13), V(14, 26), V(0, 13)], true);
  g.fillStyle(0x3a8fe0);
  g.fillPoints([V(14, 2), V(26, 13), V(14, 24), V(2, 13)], true);
  // little boat over waves
  g.fillStyle(0xffffff);
  g.fillPoints([V(8, 10), V(20, 10), V(17, 14), V(11, 14)], true);
  g.lineStyle(1.5, 0xffffff);
  g.lineBetween(8, 17, 11, 15.5);
  g.lineBetween(11, 15.5, 14, 17);
  g.lineBetween(14, 17, 17, 15.5);
  g.lineBetween(17, 15.5, 20, 17);
  g.generateTexture('sign-river', 28, 34);
  g.destroy();
}

/** Iron Harbor (final stage): shipping containers, crates, drums, bollards and floodlight masts. */
function harborProps(scene: Phaser.Scene): void {
  // Shipping containers in three colours, seen from above: ribbed roofs.
  for (const [key, body, rib] of [
    ['container-red', 0x9a3328, 0x7a251d],
    ['container-blue', 0x24508f, 0x1a3b6b],
    ['container-green', 0x2f6e46, 0x225233],
  ] as const) {
    const g = make(scene);
    g.fillStyle(0x000000, 0.3);
    g.fillRect(3, 3, 24, 56);
    g.fillStyle(body);
    g.fillRect(0, 0, 24, 56);
    g.fillStyle(rib);
    for (let y = 3; y < 54; y += 5) g.fillRect(2, y, 20, 2);
    g.fillStyle(0xd8d8d8, 0.6);
    g.fillRect(0, 0, 24, 2);
    g.fillRect(0, 54, 24, 2);
    g.generateTexture(key, 28, 60);
    g.destroy();
  }
  {
    const g = make(scene);
    g.fillStyle(0x000000, 0.28);
    g.fillRect(3, 3, 16, 16);
    g.fillStyle(0x8a6334);
    g.fillRect(0, 0, 16, 16);
    g.lineStyle(2, 0x5e4222);
    g.strokeRect(1, 1, 14, 14);
    g.lineBetween(2, 2, 14, 14);
    g.generateTexture('crate', 20, 20);
    g.destroy();
  }
  {
    const g = make(scene);
    g.fillStyle(0x000000, 0.28);
    g.fillCircle(9, 9, 7);
    g.fillStyle(0x2f63a8);
    g.fillCircle(7, 7, 7);
    g.fillStyle(0x4a82c8);
    g.fillCircle(7, 7, 4);
    g.fillStyle(0x1d3f6e);
    g.fillCircle(8, 6, 1.5);
    g.generateTexture('drum', 17, 17);
    g.destroy();
  }
  {
    const g = make(scene);
    g.fillStyle(0x000000, 0.3);
    g.fillCircle(7, 7, 5);
    g.fillStyle(0xf2c230);
    g.fillCircle(5, 5, 5);
    g.fillStyle(0x222222);
    g.fillCircle(5, 5, 2);
    g.generateTexture('bollard', 12, 12);
    g.destroy();
  }
  {
    // Floodlight mast seen from above: a lamp head on a long shadow.
    const g = make(scene);
    g.fillStyle(0x000000, 0.25);
    g.fillRect(10, 8, 4, 22);
    g.fillStyle(0x4a505c);
    g.fillRect(4, 2, 16, 8);
    g.fillStyle(0xfff1b0);
    g.fillRect(6, 4, 12, 4);
    g.generateTexture('floodlight', 24, 32);
    g.destroy();
  }
}

function zoneProps(scene: Phaser.Scene): void {
  harborProps(scene);
  // ---- Red Mesa (desert) ----
  {
    const g = make(scene);
    g.fillStyle(0x000000, 0.22);
    g.fillEllipse(15, 20, 22, 12);
    g.fillStyle(0x2f6b3a);
    g.fillRoundedRect(8, 3, 8, 22, 4); // trunk seen from above at an angle
    g.fillRoundedRect(1, 9, 8, 5, 2);
    g.fillRoundedRect(1, 4, 4, 9, 2);
    g.fillRoundedRect(15, 12, 7, 5, 2);
    g.fillRoundedRect(18, 7, 4, 9, 2);
    g.fillStyle(0x4c8f52);
    g.fillRect(10, 5, 2, 18);
    g.generateTexture('cactus', 24, 28);
    g.destroy();
  }
  {
    const g = make(scene);
    g.fillStyle(0x000000, 0.22);
    g.fillEllipse(14, 13, 26, 12);
    g.fillStyle(0x7a3a22);
    g.fillRoundedRect(0, 2, 24, 13, 4);
    g.fillStyle(0xa8532f);
    g.fillRoundedRect(2, 2, 14, 7, 3);
    g.fillStyle(0xc46a3c);
    g.fillRect(4, 3, 6, 2);
    g.generateTexture('red-rock', 28, 18);
    g.destroy();
  }
  {
    const g = make(scene);
    g.lineStyle(1, 0x8a6a3e);
    g.strokeCircle(8, 8, 6);
    g.strokeCircle(8, 8, 3.5);
    g.lineBetween(3, 5, 13, 11);
    g.lineBetween(4, 12, 12, 4);
    g.generateTexture('tumbleweed', 16, 16);
    g.destroy();
  }

  // ---- Frostline Pass (snow) ----
  {
    const g = make(scene);
    g.fillStyle(0x000000, 0.2);
    g.fillCircle(19, 21, 14);
    g.fillStyle(0x15382a);
    // star-like spruce from above
    const pts: Phaser.Math.Vector2[] = [];
    for (let i = 0; i < 16; i++) {
      const r = i % 2 === 0 ? 15 : 9;
      const a = (i / 16) * Math.PI * 2;
      pts.push(V(16 + Math.cos(a) * r, 16 + Math.sin(a) * r));
    }
    g.fillPoints(pts, true);
    g.fillStyle(0x1f4d38);
    g.fillCircle(16, 16, 8);
    g.fillStyle(0xeef4fa);
    g.fillCircle(12, 11, 4);
    g.fillCircle(20, 18, 3);
    g.fillCircle(11, 21, 2.5);
    g.generateTexture('pine', 36, 36);
    g.destroy();
  }
  {
    const g = make(scene);
    g.fillStyle(0x5d636c);
    g.fillRoundedRect(0, 3, 18, 11, 4);
    g.fillStyle(0xf2f6fa);
    g.fillRoundedRect(1, 2, 13, 6, 3);
    g.generateTexture('snow-rock', 18, 15);
    g.destroy();
  }
  {
    const g = make(scene);
    g.fillStyle(0xc9d6e3);
    g.fillEllipse(14, 8, 26, 12);
    g.fillStyle(0xf4f8fc);
    g.fillEllipse(12, 6, 20, 8);
    g.generateTexture('snowdrift', 28, 16);
    g.destroy();
  }
  // Reeds on river banks.
  {
    const g = make(scene);
    g.fillStyle(0x3d6b2e);
    for (let i = 0; i < 6; i++) g.fillRect(2 + i * 3, 2 + (i % 3) * 2, 2, 12 - (i % 3) * 2);
    g.fillStyle(0x8a5a2e);
    g.fillRect(5, 1, 2, 4);
    g.fillRect(14, 2, 2, 4);
    g.generateTexture('reeds', 22, 16);
    g.destroy();
  }
}

/**
 * Soft light shapes stamped (with the ERASE blend) into the night overlay.
 * Drawn on a canvas so the gradients are smooth.
 */
function lights(scene: Phaser.Scene): void {
  // Headlight cone pointing up; the car's nose sits at the bottom centre.
  {
    const w = 200;
    const h = 300;
    const tex = scene.textures.createCanvas('light-cone', w, h);
    if (tex) {
      const ctx = tex.getContext();
      const grad = ctx.createRadialGradient(w / 2, h, 10, w / 2, h, h);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.55, 'rgba(255,255,255,0.75)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(w / 2 - 14, h);
      ctx.lineTo(0, 0);
      ctx.lineTo(w, 0);
      ctx.lineTo(w / 2 + 14, h);
      ctx.closePath();
      ctx.fill();
      tex.refresh();
    }
  }
  // Round glow.
  {
    const s = 128;
    const tex = scene.textures.createCanvas('light-glow', s, s);
    if (tex) {
      const ctx = tex.getContext();
      const grad = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.4, 'rgba(255,255,255,0.6)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
      tex.refresh();
    }
  }
}
