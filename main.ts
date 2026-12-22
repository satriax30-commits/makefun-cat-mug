// The Cat Clearly Did Not Knock Over That Mug
// Code-drawn 1024x1024 PNG, Node 22 stdlib only, fully deterministic.
// One big orange tabby sits calmly IN the coffee puddle, one paw still
// touching the tipped mug, wet paw prints behind him, coffee dripping off
// his whiskers — wearing a deadpan half-lidded "wasn't me" stare straight
// at the viewer. No text, no speech bubble: the staging tells the gag.
// No network, no wall-clock, no unseeded randomness: every pixel comes
// from a fixed-seed PRNG and fixed geometry.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const W = 1024;
const H = 1024;
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const OUT_PATH = path.join(OUT_DIR, "entry.png");

// ---- deterministic PRNG (mulberry32, fixed seed) ----
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function (): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(0xca7f00d);

// ---- pixel buffer (float RGB, alpha compositing) ----
const buf = new Float32Array(W * H * 3);

function blend(x: number, y: number, r: number, g: number, b: number, a: number): void {
  if (x < 0 || x >= W || y < 0 || y >= H || a <= 0) return;
  const i = (y * W + x) * 3;
  const ia = 1 - a;
  buf[i] = buf[i] * ia + r * a;
  buf[i + 1] = buf[i + 1] * ia + g * a;
  buf[i + 2] = buf[i + 2] * ia + b * a;
}

function rect(x0: number, y0: number, x1: number, y1: number, r: number, g: number, b: number, a = 1): void {
  const xa = Math.max(0, Math.floor(x0));
  const xb = Math.min(W - 1, Math.ceil(x1));
  const ya = Math.max(0, Math.floor(y0));
  const yb = Math.min(H - 1, Math.ceil(y1));
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) blend(x, y, r, g, b, a);
  }
}

function disc(cx: number, cy: number, rad: number, r: number, g: number, b: number, a = 1, soft = 0): void {
  const x0 = Math.max(0, Math.floor(cx - rad - soft - 1));
  const x1 = Math.min(W - 1, Math.ceil(cx + rad + soft + 1));
  const y0 = Math.max(0, Math.floor(cy - rad - soft - 1));
  const y1 = Math.min(H - 1, Math.ceil(cy + rad + soft + 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > rad + soft) continue;
      let al = a;
      if (d > rad && soft > 0) al = a * (1 - (d - rad) / soft);
      blend(x, y, r, g, b, al);
    }
  }
}

function ellipse(cx: number, cy: number, rx: number, ry: number, r: number, g: number, b: number, a = 1, soft = 0): void {
  const x0 = Math.max(0, Math.floor(cx - rx - soft - 1));
  const x1 = Math.min(W - 1, Math.ceil(cx + rx + soft + 1));
  const y0 = Math.max(0, Math.floor(cy - ry - soft - 1));
  const y1 = Math.min(H - 1, Math.ceil(cy + ry + soft + 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 1 + soft / Math.max(rx, ry)) continue;
      let al = a;
      if (d > 1 && soft > 0) al = a * Math.max(0, 1 - (d - 1) / (soft / Math.max(rx, ry)));
      blend(x, y, r, g, b, al);
    }
  }
}

function tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, r: number, g: number, b: number, a = 1): void {
  const xa = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
  const xb = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
  const ya = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
  const yb = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
  const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
  if (den === 0) return;
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      const w0 = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / den;
      const w1 = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / den;
      const w2 = 1 - w0 - w1;
      if (w0 >= 0 && w1 >= 0 && w2 >= 0) blend(x, y, r, g, b, a);
    }
  }
}

function segDist(px: number, py: number, x0: number, y0: number, x1: number, y1: number): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - x0) * dx + (py - y0) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = x0 + t * dx;
  const cy = y0 + t * dy;
  return Math.sqrt((px - cx) * (px - cx) + (py - cy) * (py - cy));
}

function line(x0: number, y0: number, x1: number, y1: number, w: number, r: number, g: number, b: number, a = 1): void {
  const hw = w / 2;
  const xa = Math.max(0, Math.floor(Math.min(x0, x1) - hw - 1));
  const xb = Math.min(W - 1, Math.ceil(Math.max(x0, x1) + hw + 1));
  const ya = Math.max(0, Math.floor(Math.min(y0, y1) - hw - 1));
  const yb = Math.min(H - 1, Math.ceil(Math.max(y0, y1) + hw + 1));
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      const d = segDist(x + 0.5, y + 0.5, x0, y0, x1, y1);
      if (d <= hw) blend(x, y, r, g, b, a * (1 - (d / (hw + 1)) * 0.25));
    }
  }
}

function arc(cx: number, cy: number, rad: number, a0: number, a1: number, w: number, r: number, g: number, b: number, a = 1): void {
  const steps = Math.max(8, Math.floor(Math.abs(a1 - a0) * rad / 4));
  let px = cx + rad * Math.cos(a0);
  let py = cy + rad * Math.sin(a0);
  for (let i = 1; i <= steps; i++) {
    const t = a0 + (a1 - a0) * (i / steps);
    const nx = cx + rad * Math.cos(t);
    const ny = cy + rad * Math.sin(t);
    line(px, py, nx, ny, w, r, g, b, a);
    px = nx;
    py = ny;
  }
}

function vgrad(x0: number, y0: number, x1: number, y1: number, top: number[], bot: number[]): void {
  for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
    const t = Math.max(0, Math.min(1, (y - y0) / (y1 - y0)));
    const r = top[0] + (bot[0] - top[0]) * t;
    const g = top[1] + (bot[1] - top[1]) * t;
    const b = top[2] + (bot[2] - top[2]) * t;
    for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) blend(x, y, r, g, b, 1);
  }
}

function glow(cx: number, cy: number, rad: number, r: number, g: number, b: number, strength: number): void {
  const x0 = Math.max(0, Math.floor(cx - rad));
  const x1 = Math.min(W - 1, Math.ceil(cx + rad));
  const y0 = Math.max(0, Math.floor(cy - rad));
  const y1 = Math.min(H - 1, Math.ceil(cy + rad));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.sqrt(dx * dx + dy * dy) / rad;
      if (d >= 1) continue;
      const al = strength * (1 - d) * (1 - d);
      blend(x, y, r, g, b, al);
    }
  }
}

// ---- palette ----
const ORANGE: number[] = [232, 138, 58];
const ORANGE_DK: number[] = [196, 104, 36];
const ORANGE_LT: number[] = [246, 186, 118];
const CREAM: number[] = [250, 228, 196];
const COFFEE: number[] = [74, 44, 22];
const COFFEE_LT: number[] = [104, 64, 32];
const MUG_RED: number[] = [186, 58, 44];
const MUG_RED_DK: number[] = [150, 40, 32];

// ---- scene ----
function drawScene(): void {
  // 1. Warm kitchen wall
  vgrad(0, 0, W, 660, [250, 228, 196], [236, 202, 162]);
  // subtle wall texture speckles
  for (let i = 0; i < 900; i++) {
    const sx = rand() * W;
    const sy = rand() * 620;
    blend(sx, sy, 220, 190, 150, 0.25);
  }

  // 2. Morning window, upper left
  vgrad(64, 72, 384, 424, [170, 206, 234], [252, 222, 172]);
  disc(300, 150, 36, 255, 240, 180, 1, 6); // morning sun
  glow(300, 150, 120, 255, 236, 170, 0.35);
  ellipse(140, 130, 52, 16, 255, 255, 255, 0.85, 6); // cloud
  ellipse(180, 142, 38, 12, 255, 255, 255, 0.8, 6);
  ellipse(300, 250, 60, 18, 255, 255, 255, 0.7, 6);
  // distant rooftops + trees outside
  tri(90, 424, 150, 350, 210, 424, 120, 96, 84, 1);
  tri(200, 424, 270, 330, 340, 424, 110, 88, 78, 1);
  disc(330, 400, 26, 96, 128, 84, 1, 4);
  disc(120, 410, 22, 104, 134, 88, 1, 4);
  // window frame
  rect(56, 64, 392, 78, 122, 88, 60, 1);
  rect(56, 410, 392, 424, 122, 88, 60, 1);
  rect(56, 64, 70, 424, 122, 88, 60, 1);
  rect(378, 64, 392, 424, 122, 88, 60, 1);
  line(224, 72, 224, 416, 10, 122, 88, 60, 1);
  line(64, 244, 384, 244, 10, 122, 88, 60, 1);
  rect(48, 424, 400, 438, 140, 104, 70, 1); // sill
  // small potted herb on the sill
  disc(330, 412, 16, 178, 84, 52, 1);
  rect(316, 396, 344, 414, 178, 84, 52, 1);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i - 2) * 0.35;
    line(330, 398, 330 + Math.cos(a) * 34, 398 + Math.sin(a) * 34, 4, 84, 130, 70, 1);
    disc(330 + Math.cos(a) * 36, 398 + Math.sin(a) * 36, 5, 96, 142, 78, 1);
  }

  // 3. Wall clock, upper right (morning, ~7:05)
  disc(872, 168, 64, 250, 242, 226, 1, 3);
  disc(872, 168, 64, 96, 66, 44, 0.0);
  arc(872, 168, 62, 0, Math.PI * 2, 7, 96, 66, 44, 1);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r0 = i % 3 === 0 ? 48 : 54;
    line(872 + Math.cos(a) * r0, 168 + Math.sin(a) * r0, 872 + Math.cos(a) * 58, 168 + Math.sin(a) * 58, i % 3 === 0 ? 4 : 2, 96, 66, 44, 1);
  }
  line(872, 168, 872 + 26, 168 - 20, 5, 60, 44, 34, 1); // hour hand
  line(872, 168, 872 + 40, 168 - 8, 4, 60, 44, 34, 1); // minute hand
  disc(872, 168, 6, 60, 44, 34, 1);

  // 4. Wooden table (lower half)
  vgrad(0, 640, W, H, [172, 120, 74], [126, 84, 48]);
  rect(0, 640, W, 650, 196, 146, 92, 1); // table edge highlight
  for (let p = 0; p < 5; p++) {
    const y = 706 + p * 66;
    line(0, y, W, y, 3, 96, 62, 34, 0.8);
    for (let gline = 0; gline < 34; gline++) {
      const gx = rand() * W;
      const gy = y + 8 + rand() * 52;
      const gl = 40 + rand() * 160;
      line(gx, gy, gx + gl, gy + (rand() - 0.5) * 5, 2, 146, 98, 58, 0.5);
    }
    // knots
    for (let k = 0; k < 3; k++) {
      const kx = 60 + rand() * (W - 120);
      const ky = y + 12 + rand() * 44;
      ellipse(kx, ky, 12 + rand() * 8, 5 + rand() * 3, 104, 68, 38, 0.55);
      ellipse(kx, ky, 5, 2.5, 84, 54, 30, 0.6);
    }
  }
  // small sugar bowl + spoon, far right — quiet props, never competing
  disc(906, 700, 30, 240, 234, 220, 1);
  rect(880, 668, 932, 700, 240, 234, 220, 1);
  ellipse(906, 670, 26, 8, 255, 255, 255, 1);
  line(906, 640, 906, 668, 3, 120, 120, 120, 0.8);
  line(950, 760, 990, 700, 5, 180, 180, 182, 1); // spoon
  disc(990, 694, 9, 180, 180, 182, 1);

  // 5. THE BIG COFFEE PUDDLE — glossy, spreading under the cat
  ellipse(520, 892, 352, 102, COFFEE[0], COFFEE[1], COFFEE[2], 0.96, 4);
  ellipse(520, 892, 320, 88, COFFEE_LT[0], COFFEE_LT[1], COFFEE_LT[2], 0.85, 6);
  ellipse(500, 884, 250, 62, 88, 54, 26, 0.8, 8);
  // glossy specular streaks (window light on coffee)
  ellipse(420, 852, 120, 16, 255, 244, 220, 0.28, 10);
  ellipse(640, 912, 150, 14, 255, 244, 220, 0.2, 10);
  ellipse(300, 900, 70, 10, 255, 244, 220, 0.22, 8);
  // coffee reflection of the cat's orange body, smeared in the puddle
  ellipse(580, 910, 150, 30, 200, 120, 50, 0.35, 10);
  ellipse(310, 900, 60, 18, 170, 60, 44, 0.3, 8);
  // ripple rings where drips landed
  arc(700, 930, 26, 0, Math.PI * 2, 3, 200, 160, 110, 0.5);
  arc(700, 930, 38, 0, Math.PI * 2, 2, 200, 160, 110, 0.35);
  arc(380, 940, 20, 0, Math.PI * 2, 3, 200, 160, 110, 0.45);
  // splatter droplets around the puddle rim
  for (let i = 0; i < 26; i++) {
    const a = rand() * Math.PI * 2;
    const d = 330 + rand() * 70;
    const dx = 520 + Math.cos(a) * d;
    const dy = 892 + Math.sin(a) * d * 0.32;
    disc(dx, dy, 2 + rand() * 5, COFFEE[0], COFFEE[1], COFFEE[2], 0.9);
  }

  // 6. THE TIPPED MUG — lying on its side, mouth pouring coffee
  // coffee stream pouring from the mouth into the puddle
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const sx = 236 - t * 46 + Math.sin(t * 9) * 6;
    const sy = 806 + t * 62;
    disc(sx, sy, 9 - t * 3, COFFEE[0], COFFEE[1], COFFEE[2], 0.95);
  }
  disc(188, 872, 12, COFFEE[0], COFFEE[1], COFFEE[2], 0.95);
  disc(172, 880, 7, COFFEE[0], COFFEE[1], COFFEE[2], 0.9);
  // mug body on its side
  ellipse(310, 800, 88, 56, MUG_RED[0], MUG_RED[1], MUG_RED[2], 1, 3);
  ellipse(310, 800, 88, 56, MUG_RED_DK[0], MUG_RED_DK[1], MUG_RED_DK[2], 0.0);
  // lower shading + top highlight
  ellipse(318, 824, 76, 34, MUG_RED_DK[0], MUG_RED_DK[1], MUG_RED_DK[2], 0.55, 6);
  ellipse(300, 770, 60, 22, 226, 96, 78, 0.8, 8);
  // cream band around the body
  ellipse(310, 800, 88, 56, 240, 228, 205, 0.0);
  arc(310, 800, 60, 0.35, Math.PI - 0.35, 16, 240, 228, 205, 0.95);
  // mouth: dark open ellipse at the left end, coffee inside
  ellipse(228, 800, 20, 50, 52, 30, 16, 1);
  ellipse(228, 800, 14, 42, COFFEE[0], COFFEE[1], COFFEE[2], 1);
  disc(228, 806, 6, 120, 82, 48, 0.9);
  // handle, sticking up on the right end
  arc(392, 800, 30, -1.25, 1.25, 13, MUG_RED[0], MUG_RED[1], MUG_RED[2], 1);
  arc(392, 800, 30, -1.25, 1.25, 6, MUG_RED_DK[0], MUG_RED_DK[1], MUG_RED_DK[2], 0.7);
  // mug shadow on the table
  ellipse(320, 862, 96, 14, 60, 38, 20, 0.3, 6);

  // 7. THE CAT — big, calm, sitting IN the puddle
  // soft ground shadow
  ellipse(580, 936, 268, 42, 60, 38, 20, 0.28, 10);
  // tail curling around the base, tip dipped in coffee
  arc(700, 880, 96, -0.4, 2.4, 36, ORANGE[0], ORANGE[1], ORANGE[2], 1);
  arc(700, 880, 96, -0.4, 2.4, 20, ORANGE_LT[0], ORANGE_LT[1], ORANGE_LT[2], 0.5);
  for (let i = 0; i < 4; i++) {
    const a = 0.1 + i * 0.55;
    line(700 + Math.cos(a) * 84, 880 + Math.sin(a) * 84, 700 + Math.cos(a) * 108, 880 + Math.sin(a) * 108, 7, ORANGE_DK[0], ORANGE_DK[1], ORANGE_DK[2], 0.9);
  }
  disc(788, 836, 22, ORANGE[0], ORANGE[1], ORANGE[2], 1);
  disc(788, 850, 14, COFFEE[0], COFFEE[1], COFFEE[2], 0.85); // coffee-wet tail tip
  disc(788, 862, 5, COFFEE[0], COFFEE[1], COFFEE[2], 0.95); // drip hanging off the tail
  disc(788, 872, 3, COFFEE[0], COFFEE[1], COFFEE[2], 0.9);

  // body: big sitting loaf, haunches wide
  ellipse(580, 716, 216, 238, ORANGE[0], ORANGE[1], ORANGE[2], 1, 4);
  // right-side shade + top-left light
  ellipse(660, 740, 130, 200, ORANGE_DK[0], ORANGE_DK[1], ORANGE_DK[2], 0.4, 12);
  ellipse(500, 620, 120, 150, ORANGE_LT[0], ORANGE_LT[1], ORANGE_LT[2], 0.45, 12);
  // chest / belly, pale cream
  ellipse(580, 780, 138, 178, ORANGE_LT[0], ORANGE_LT[1], ORANGE_LT[2], 0.9, 8);
  ellipse(580, 800, 100, 140, CREAM[0], CREAM[1], CREAM[2], 0.85, 8);
  // tabby stripes: short broken dashes on the back and shoulders only —
  // never across the pale chest (full arcs there read as a ribcage)
  for (let i = 0; i < 4; i++) {
    const y = 540 + i * 36;
    arc(580, y, 132 - i * 6, 0.6, 1.5, 11, ORANGE_DK[0], ORANGE_DK[1], ORANGE_DK[2], 0.75);
    arc(580, y, 132 - i * 6, Math.PI - 1.5, Math.PI - 0.6, 11, ORANGE_DK[0], ORANGE_DK[1], ORANGE_DK[2], 0.75);
  }
  for (let i = 0; i < 3; i++) {
    const y = 580 + i * 52;
    arc(580, y, 168, 0.7, 1.2, 7, ORANGE_DK[0], ORANGE_DK[1], ORANGE_DK[2], 0.5);
    arc(580, y, 168, Math.PI - 1.2, Math.PI - 0.7, 7, ORANGE_DK[0], ORANGE_DK[1], ORANGE_DK[2], 0.5);
  }
  // haunches
  ellipse(468, 884, 92, 72, ORANGE[0], ORANGE[1], ORANGE[2], 1, 4);
  ellipse(692, 884, 92, 72, ORANGE[0], ORANGE[1], ORANGE[2], 1, 4);
  ellipse(468, 884, 60, 44, ORANGE_LT[0], ORANGE_LT[1], ORANGE_LT[2], 0.5, 6);
  ellipse(692, 884, 60, 44, ORANGE_LT[0], ORANGE_LT[1], ORANGE_LT[2], 0.5, 6);

  // front legs: right leg planted IN the puddle, left leg reaching to the mug
  // right front leg (viewer's right), paw planted in coffee — wide and
  // rounded so it reads as a leg, not a stick
  rect(614, 700, 672, 892, ORANGE[0], ORANGE[1], ORANGE[2], 1);
  ellipse(643, 700, 30, 14, ORANGE[0], ORANGE[1], ORANGE[2], 1);
  ellipse(643, 886, 30, 20, ORANGE[0], ORANGE[1], ORANGE[2], 1);
  disc(643, 900, 30, ORANGE[0], ORANGE[1], ORANGE[2], 1);
  line(622, 720, 622, 880, 6, ORANGE_DK[0], ORANGE_DK[1], ORANGE_DK[2], 0.45);
  disc(643, 908, 22, COFFEE[0], COFFEE[1], COFFEE[2], 0.55); // wet paw, coffee-stained
  disc(643, 916, 12, COFFEE_LT[0], COFFEE_LT[1], COFFEE_LT[2], 0.4);
  // left front leg stretched out, paw STILL TOUCHING the fallen mug
  line(520, 760, 448, 838, 46, ORANGE[0], ORANGE[1], ORANGE[2], 1);
  line(520, 748, 448, 826, 20, ORANGE_LT[0], ORANGE_LT[1], ORANGE_LT[2], 0.5);
  disc(442, 846, 32, ORANGE[0], ORANGE[1], ORANGE[2], 1);
  disc(442, 852, 20, COFFEE[0], COFFEE[1], COFFEE[2], 0.6); // paw dipped in the spill
  disc(424, 838, 8, COFFEE[0], COFFEE[1], COFFEE[2], 0.9); // toe beans in coffee
  disc(442, 834, 8, COFFEE[0], COFFEE[1], COFFEE[2], 0.9);
  disc(458, 840, 8, COFFEE[0], COFFEE[1], COFFEE[2], 0.9);
  // coffee drip hanging off the outstretched paw
  disc(442, 884, 6, COFFEE[0], COFFEE[1], COFFEE[2], 0.95);
  disc(442, 894, 3.5, COFFEE[0], COFFEE[1], COFFEE[2], 0.9);

  // 8. HEAD — the acting. Deadpan, half-lidded, smug, looking at YOU.
  // ears
  tri(452, 330, 500, 238, 536, 322, ORANGE[0], ORANGE[1], ORANGE[2], 1);
  tri(708, 330, 660, 238, 624, 322, ORANGE[0], ORANGE[1], ORANGE[2], 1);
  tri(470, 318, 498, 262, 520, 312, 226, 140, 138, 1);
  tri(690, 318, 662, 262, 640, 312, 226, 140, 138, 1);
  // head + cheeks
  disc(580, 428, 152, ORANGE[0], ORANGE[1], ORANGE[2], 1, 4);
  ellipse(500, 520, 60, 48, ORANGE_LT[0], ORANGE_LT[1], ORANGE_LT[2], 0.55, 8);
  ellipse(660, 520, 60, 48, ORANGE_LT[0], ORANGE_LT[1], ORANGE_LT[2], 0.55, 8);
  // forehead tabby stripes (the "M" mark)
  line(560, 300, 566, 348, 10, ORANGE_DK[0], ORANGE_DK[1], ORANGE_DK[2], 0.9);
  line(580, 294, 580, 344, 10, ORANGE_DK[0], ORANGE_DK[1], ORANGE_DK[2], 0.9);
  line(600, 300, 594, 348, 10, ORANGE_DK[0], ORANGE_DK[1], ORANGE_DK[2], 0.9);
  // fur texture: short strokes over head and body
  for (let i = 0; i < 420; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * 148;
    const fx = 580 + Math.cos(a) * d;
    const fy = 428 + Math.sin(a) * d * 0.95;
    const shade = rand();
    if (shade < 0.5) line(fx, fy, fx + (rand() - 0.5) * 10, fy + 4 + rand() * 6, 2, ORANGE_DK[0], ORANGE_DK[1], ORANGE_DK[2], 0.35);
    else line(fx, fy, fx + (rand() - 0.5) * 10, fy + 4 + rand() * 6, 2, ORANGE_LT[0], ORANGE_LT[1], ORANGE_LT[2], 0.35);
  }
  for (let i = 0; i < 700; i++) {
    const fx = 400 + rand() * 360;
    const fy = 520 + rand() * 380;
    const dx = (fx - 580) / 216;
    const dy = (fy - 716) / 238;
    if (dx * dx + dy * dy > 0.95) continue;
    const shade = rand();
    if (shade < 0.5) line(fx, fy, fx + (rand() - 0.5) * 12, fy + 5 + rand() * 7, 2, ORANGE_DK[0], ORANGE_DK[1], ORANGE_DK[2], 0.3);
    else line(fx, fy, fx + (rand() - 0.5) * 12, fy + 5 + rand() * 7, 2, ORANGE_LT[0], ORANGE_LT[1], ORANGE_LT[2], 0.3);
  }

  // EYES: wide, green, HALF-LIDDED — the smug deadpan stare
  for (const ex of [516, 644]) {
    ellipse(ex, 428, 36, 27, 252, 246, 232, 1); // eye white
    disc(ex, 434, 17, 96, 140, 70, 1); // green iris
    disc(ex, 434, 16, 120, 164, 88, 0.7);
    ellipse(ex + 2, 436, 6, 14, 28, 20, 14, 1); // vertical pupil
    disc(ex - 5, 426, 4, 255, 255, 255, 0.9); // catchlight
    // upper lid drawn OVER the eye: half-lidded, bored-innocent
    ellipse(ex, 402, 38, 22, ORANGE[0], ORANGE[1], ORANGE[2], 1, 3);
    line(ex - 30, 410, ex + 30, 406, 5, ORANGE_DK[0], ORANGE_DK[1], ORANGE_DK[2], 0.8); // lid line
  }
  // eyebrows: one raised, one flat — "who, me?"
  line(482, 384, 548, 372, 5, ORANGE_DK[0], ORANGE_DK[1], ORANGE_DK[2], 0.9);
  line(612, 380, 678, 384, 5, ORANGE_DK[0], ORANGE_DK[1], ORANGE_DK[2], 0.9);
  // nose + tiny smug smirk
  tri(566, 486, 594, 486, 580, 504, 226, 120, 118, 1);
  line(580, 504, 580, 518, 3, 150, 90, 70, 0.9);
  arc(580, 516, 22, 0.35, Math.PI - 0.75, 4, 150, 90, 70, 1); // smirk, lifted on one side
  line(600, 508, 614, 500, 3, 150, 90, 70, 0.9);
  // whiskers — one with coffee dripping off its tip
  for (const s of [-1, 1]) {
    line(520 + s * 40, 500, 520 + s * 40 + s * 110, 486, 2.5, 250, 240, 225, 0.85);
    line(520 + s * 40, 512, 520 + s * 40 + s * 112, 510, 2.5, 250, 240, 225, 0.85);
    line(520 + s * 40, 524, 520 + s * 40 + s * 108, 536, 2.5, 250, 240, 225, 0.85);
  }
  disc(398, 536, 7, COFFEE[0], COFFEE[1], COFFEE[2], 0.95); // coffee drop on whisker tip
  disc(398, 548, 4, COFFEE[0], COFFEE[1], COFFEE[2], 0.9);
  // coffee smear on the chin — he has clearly been in it
  ellipse(606, 540, 16, 8, COFFEE[0], COFFEE[1], COFFEE[2], 0.5, 4);

  // 9. WET PAW PRINTS trailing away through the puddle — the evidence
  drawPawPrint(700, 928, 0.3);
  drawPawPrint(768, 946, -0.2);
  drawPawPrint(838, 918, 0.5);
  drawPawPrint(330, 936, 0.15);

  // 10. Thin steam wisps off the fresh spill
  for (let s = 0; s < 3; s++) {
    const bx = 280 + s * 46;
    for (let i = 0; i < 10; i++) {
      const t = i / 9;
      const sx = bx + Math.sin(t * 6 + s * 2.2) * (5 + t * 9);
      const sy = 812 - t * 92;
      disc(sx, sy, 8 + t * 7, 255, 255, 255, 0.09 * (1 - t * 0.55), 5);
    }
  }

  // 11. Vignette to pull the eye to cat + mug + puddle
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const dx = (x - 540) / 640;
      const dy = (y - 620) / 620;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 0.88) {
        const al = Math.min(0.26, (d - 0.88) * 0.9);
        blend(x, y, 24, 18, 34, al);
        blend(x + 1, y, 24, 18, 34, al);
        blend(x, y + 1, 24, 18, 34, al);
        blend(x + 1, y + 1, 24, 18, 34, al);
      }
    }
  }

  // 12. Painterly grain (2x2 blocks — per-pixel grain would blow the 1 MiB gate)
  for (let by = 0; by < H; by += 2) {
    for (let bx = 0; bx < W; bx += 2) {
      const n = (rand() - 0.5) * 9;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const i = ((by + dy) * W + (bx + dx)) * 3;
          buf[i] = Math.max(0, Math.min(255, buf[i] + n));
          buf[i + 1] = Math.max(0, Math.min(255, buf[i + 1] + n));
          buf[i + 2] = Math.max(0, Math.min(255, buf[i + 2] + n));
        }
      }
    }
  }
}

// One wet paw print: pad + four toe beans, dark coffee.
function drawPawPrint(cx: number, cy: number, rot: number): void {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const put = (dx: number, dy: number, r: number) => {
    disc(cx + dx * c - dy * s, cy + dx * s + dy * c, r, COFFEE[0], COFFEE[1], COFFEE[2], 0.85);
  };
  put(0, 8, 11); // pad
  put(-13, -6, 5);
  put(-4, -11, 5);
  put(5, -11, 5);
  put(14, -6, 5);
}

// ---- PNG encoder (zlib deflate, per-row filter selection) ----
const CRC_TABLE: number[] = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function encodePNG(): Buffer {
  const rgb = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H * 3; i++) {
    const v = buf[i];
    rgb[i] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
  }
  const stride = W * 3;
  const raw = Buffer.alloc(H * (1 + stride));
  const prev = Buffer.alloc(stride);
  for (let y = 0; y < H; y++) {
    const row = rgb.subarray(y * stride, (y + 1) * stride);
    let bestType = 0;
    let bestScore = Infinity;
    let bestRow: Buffer | null = null;
    for (let type = 0; type < 5; type++) {
      const out = Buffer.alloc(stride);
      let score = 0;
      for (let i = 0; i < stride; i++) {
        const x = row[i];
        const a = i >= 3 ? row[i - 3] : 0;
        const b = prev[i];
        const c = i >= 3 ? prev[i - 3] : 0;
        let pred = 0;
        if (type === 1) pred = a;
        else if (type === 2) pred = b;
        else if (type === 3) pred = (a + b) >> 1;
        else if (type === 4) pred = paeth(a, b, c);
        const v = (x - pred) & 0xff;
        out[i] = v;
        score += v < 128 ? v : 256 - v;
      }
      if (score < bestScore) {
        bestScore = score;
        bestType = type;
        bestRow = out;
      }
    }
    raw[y * (1 + stride)] = bestType;
    (bestRow as Buffer).copy(raw, y * (1 + stride) + 1);
    row.copy(prev);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]);
}

function main(): void {
  drawScene();
  const png = encodePNG();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_PATH, png);
  console.log(`wrote ${OUT_PATH} (${png.length} bytes, ${W}x${H})`);
}

main();
