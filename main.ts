// "Mochi in the Morning Sun" — an original illustration of a small orange tabby
// kitten playing with a red yarn ball in warm morning sunlight. Her tail curls
// around her side with a striped tip, and a yellow butterfly hovers nearby.
// Drawn entirely in code into a 1024x1024 RGB pixel buffer, then encoded
// as a PNG by hand (raw scanlines, deflate, IHDR/IDAT/IEND with CRC32).
// Node 22+ standard library only. Deterministic: no randomness, no time.

import { deflateSync } from "node:zlib";
import * as fs from "node:fs";
import * as path from "node:path";

const W = 1024;
const H = 1024;
const buf = Buffer.alloc(W * H * 3);

type RGB = [number, number, number];

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpColor(a: RGB, b: RGB, t: number): RGB {
  return [
    Math.round(lerp(a[0], b[0], t)),
    Math.round(lerp(a[1], b[1], t)),
    Math.round(lerp(a[2], b[2], t)),
  ];
}

function setPixel(x: number, y: number, c: RGB): void {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 3;
  buf[i] = c[0];
  buf[i + 1] = c[1];
  buf[i + 2] = c[2];
}

function blendPixel(x: number, y: number, c: RGB, a: number): void {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  if (a <= 0) return;
  if (a >= 1) {
    setPixel(x, y, c);
    return;
  }
  const i = (y * W + x) * 3;
  buf[i] = Math.round(buf[i] * (1 - a) + c[0] * a);
  buf[i + 1] = Math.round(buf[i + 1] * (1 - a) + c[1] * a);
  buf[i + 2] = Math.round(buf[i + 2] * (1 - a) + c[2] * a);
}

function fillRect(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) {
    for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
      setPixel(x, y, c);
    }
  }
}

function vGradRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  top: RGB,
  bottom: RGB,
): void {
  for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) {
    const t = (y - y0) / Math.max(1, y1 - y0);
    const c = lerpColor(top, bottom, clamp(t, 0, 1));
    for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
      setPixel(x, y, c);
    }
  }
}

function fillCircle(cx: number, cy: number, r: number, c: RGB, a = 1): void {
  const r2 = r * r;
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2) blendPixel(x, y, c, a);
    }
  }
}

function fillEllipse(cx: number, cy: number, rx: number, ry: number, c: RGB, a = 1): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    const ny = (y - cy) / ry;
    if (ny * ny > 1) continue;
    const hw = rx * Math.sqrt(1 - ny * ny);
    for (let x = Math.floor(cx - hw); x <= Math.ceil(cx + hw); x++) {
      blendPixel(x, y, c, a);
    }
  }
}

// Vertical gradient inside an ellipse: top colour at the top edge,
// bottom colour at the bottom edge.
function fillEllipseVGrad(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  top: RGB,
  bottom: RGB,
): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    const ny = (y - cy) / ry;
    if (ny * ny > 1) continue;
    const hw = rx * Math.sqrt(1 - ny * ny);
    const t = clamp((y - (cy - ry)) / (2 * ry), 0, 1);
    const c = lerpColor(top, bottom, t);
    for (let x = Math.floor(cx - hw); x <= Math.ceil(cx + hw); x++) {
      setPixel(x, y, c);
    }
  }
}

function fillTriangle(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  c: RGB,
  a = 1,
): void {
  const minX = Math.floor(Math.min(x0, x1, x2));
  const maxX = Math.ceil(Math.max(x0, x1, x2));
  const minY = Math.floor(Math.min(y0, y1, y2));
  const maxY = Math.ceil(Math.max(y0, y1, y2));
  const d = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
  if (d === 0) return;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const w0 = ((x1 - x) * (y2 - y) - (y1 - y) * (x2 - x)) / d;
      const w1 = ((x2 - x) * (y0 - y) - (y2 - y) * (x0 - x)) / d;
      const w2 = 1 - w0 - w1;
      if (w0 >= 0 && w1 >= 0 && w2 >= 0) blendPixel(x, y, c, a);
    }
  }
}

function fillQuad(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  c: RGB,
  a = 1,
): void {
  fillTriangle(x0, y0, x1, y1, x2, y2, c, a);
  fillTriangle(x0, y0, x2, y2, x3, y3, c, a);
}

// 1px line (Bresenham).
function line(x0: number, y0: number, x1: number, y1: number, c: RGB, a = 1): void {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    blendPixel(x, y, c, a);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

// Thick line drawn as a chain of filled circles.
function thickLine(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  w: number,
  c: RGB,
  a = 1,
): void {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(len / 2));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    fillCircle(lerp(x0, x1, t), lerp(y0, y1, t), w / 2, c, a);
  }
}

// Radial glow: inner colour fading to transparent at radius r.
function radialGlow(cx: number, cy: number, r: number, c: RGB, maxA: number): void {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const d = Math.hypot(x - cx, y - cy) / r;
      if (d >= 1) continue;
      blendPixel(x, y, c, maxA * (1 - d) * (1 - d));
    }
  }
}

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------
const WALL_TOP: RGB = [250, 235, 203];
const WALL_BOTTOM: RGB = [245, 220, 172];
const FLOOR: RGB = [221, 169, 94];
const FLOOR_LINE: RGB = [185, 131, 63];
const TEAL: RGB = [47, 126, 122];
const TEAL_DARK: RGB = [36, 100, 97];
const SKY_TOP: RGB = [168, 216, 234];
const SKY_BOTTOM: RGB = [227, 243, 248];
const SUN: RGB = [255, 246, 192];
const CLOUD: RGB = [255, 255, 255];
const RUG_A: RGB = [201, 111, 74];
const RUG_B: RGB = [226, 169, 130];
const RUG_C: RGB = [184, 92, 56];
const RUG_CENTER: RGB = [239, 195, 154];
const CAT_LIGHT: RGB = [249, 190, 110];
const CAT: RGB = [246, 172, 78];
const CAT_DARK: RGB = [217, 126, 43];
const CREAM: RGB = [253, 235, 200];
const PINK: RGB = [242, 160, 168];
const NOSE: RGB = [232, 106, 122];
const AMBER: RGB = [201, 122, 30];
const PUPIL: RGB = [58, 36, 16];
const WHITE: RGB = [255, 255, 255];
const COLLAR: RGB = [127, 179, 213];
const GOLD: RGB = [242, 193, 78];
const YARN: RGB = [217, 79, 61];
const YARN_DARK: RGB = [168, 58, 44];
const BUTTERFLY: RGB = [246, 215, 67];
const SHADOW: RGB = [90, 55, 25];

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------
function drawScene(): void {
  // Warm cream wall.
  vGradRect(0, 0, W, 664, WALL_TOP, WALL_BOTTOM);

  // Honey wooden floor with long boards.
  fillRect(0, 664, W, H, FLOOR);
  for (let y = 724; y < H; y += 62) {
    fillRect(0, y, W, y + 3, FLOOR_LINE);
  }
  // Staggered vertical board seams.
  const seams: Array<[number, number, number]> = [
    [180, 664, 724],
    [520, 664, 724],
    [860, 664, 724],
    [350, 724, 786],
    [690, 724, 786],
    [120, 786, 848],
    [470, 786, 848],
    [800, 786, 848],
    [260, 848, 910],
    [610, 848, 910],
    [950, 848, 910],
    [430, 910, 972],
    [760, 910, 972],
    [180, 972, 1024],
    [560, 972, 1024],
    [880, 972, 1024],
  ];
  for (const [x, y0, y1] of seams) {
    fillRect(x, y0, x + 3, y1, FLOOR_LINE);
  }
  // Baseboard.
  fillRect(0, 652, W, 666, [232, 200, 154]);

  // ---- Window on the left, with morning sky and sun glow ----
  fillRect(70, 70, 430, 560, TEAL); // frame
  vGradRect(88, 88, 412, 542, SKY_TOP, SKY_BOTTOM); // sky
  radialGlow(150, 150, 150, SUN, 0.85); // pale sun glow, top corner
  fillCircle(150, 150, 42, [255, 250, 205]);
  // Clouds.
  fillEllipse(215, 185, 52, 20, CLOUD, 0.95);
  fillEllipse(245, 172, 38, 18, CLOUD, 0.95);
  fillEllipse(330, 265, 46, 17, CLOUD, 0.9);
  fillEllipse(300, 252, 30, 14, CLOUD, 0.9);
  // Window cross bars.
  fillRect(242, 88, 260, 542, TEAL);
  fillRect(88, 300, 412, 318, TEAL);
  // Sill.
  fillRect(55, 560, 445, 586, [253, 246, 227]);
  fillRect(55, 586, 445, 592, [214, 190, 150]);

  // ---- Slanting sunbeams from the window ----
  fillQuad(400, 320, 470, 320, 900, 1024, 780, 1024, [255, 233, 168], 0.14);
  fillQuad(400, 430, 450, 430, 1024, 1000, 960, 1024, [255, 233, 168], 0.11);
  fillQuad(400, 210, 440, 210, 700, 1024, 620, 1024, [255, 233, 168], 0.09);
  // Warm pool of light on the floor.
  fillEllipse(640, 940, 330, 90, [255, 233, 168], 0.10);

  // ---- Dust motes sparkling in the light ----
  const motes: Array<[number, number, number]> = [
    [500, 400, 4],
    [560, 480, 3],
    [640, 560, 4],
    [700, 420, 3],
    [480, 620, 3],
    [760, 640, 4],
    [600, 360, 3],
  ];
  for (const [x, y, r] of motes) fillCircle(x, y, r, WHITE, 0.65);

  // ---- Round woven rug ----
  const rugCx = 570;
  const rugCy = 820;
  const rugRings: Array<[number, number, RGB]> = [
    [300, 112, RUG_A],
    [272, 102, RUG_B],
    [238, 90, RUG_C],
    [198, 76, RUG_B],
    [158, 60, RUG_A],
    [118, 46, RUG_B],
    [80, 30, RUG_CENTER],
  ];
  for (const [rx, ry, c] of rugRings) fillEllipse(rugCx, rugCy, rx, ry, c);
  // Woven ring stitches.
  for (let i = 0; i < 28; i++) {
    const ang = (i / 28) * Math.PI * 2;
    const x = rugCx + Math.cos(ang) * 255;
    const y = rugCy + Math.sin(ang) * 96;
    fillCircle(x, y, 4, RUG_C, 0.7);
  }

  // Soft shadow under the cat and the yarn ball.
  fillEllipse(560, 905, 195, 38, SHADOW, 0.18);
  fillEllipse(790, 908, 62, 14, SHADOW, 0.15);

  drawCat();
  drawYarnBall();
  drawButterfly();
}

function drawCat(): void {
  // ---- Tail curling around her side (drawn first, behind the body) ----
  // It sweeps out to the right of the body, dips low, then curls upward so
  // the striped tip shows clear of the yarn ball.
  const tailPath: Array<[number, number]> = [
    [688, 790],
    [722, 832],
    [758, 862],
    [798, 880],
    [838, 884],
    [866, 862],
    [874, 830],
    [862, 802],
  ];
  for (let i = 0; i < tailPath.length; i++) {
    const [x, y] = tailPath[i];
    // Striped tip: last three segments darker.
    const c = i >= tailPath.length - 3 ? CAT_DARK : CAT;
    fillCircle(x, y, 19, c);
    if (i > 0) {
      const [px, py] = tailPath[i - 1];
      thickLine(px, py, x, y, 36, i >= tailPath.length - 3 ? CAT_DARK : CAT);
    }
  }
  // Stripes across the tail near its base and mid-curl.
  thickLine(716, 818, 742, 848, 38, CAT_DARK, 0.9);
  thickLine(800, 866, 828, 884, 38, CAT_DARK, 0.9);

  // ---- Body, sitting upright ----
  fillEllipseVGrad(560, 690, 150, 185, CAT_LIGHT, CAT);
  // Cream belly and chest.
  fillEllipse(560, 735, 95, 140, CREAM);
  // Back stripes on the sides of the body.
  thickLine(428, 600, 462, 622, 12, CAT_DARK);
  thickLine(424, 660, 460, 678, 12, CAT_DARK);
  thickLine(692, 600, 658, 622, 12, CAT_DARK);
  thickLine(696, 660, 660, 678, 12, CAT_DARK);

  // ---- Hind paws tucked at the base ----
  fillEllipse(478, 862, 46, 26, CAT);
  fillEllipse(642, 862, 46, 26, CAT);
  line(478, 848, 478, 872, CAT_DARK);
  line(642, 848, 642, 872, CAT_DARK);

  // ---- Planted front paw (viewer left) ----
  fillEllipse(495, 800, 33, 78, CAT);
  fillCircle(495, 868, 34, CAT);
  line(485, 852, 485, 878, CAT_DARK);
  line(505, 852, 505, 878, CAT_DARK);

  // ---- Raised front paw reaching toward the yarn ball ----
  thickLine(618, 772, 700, 798, 56, CAT);
  fillCircle(712, 802, 33, CAT);
  line(700, 786, 722, 800, CAT_DARK);
  line(702, 806, 724, 814, CAT_DARK);

  // ---- Collar under the chin, with a gold bell ----
  fillEllipse(560, 612, 128, 30, COLLAR);
  fillEllipse(560, 606, 128, 24, [110, 165, 200]);
  fillCircle(560, 646, 17, GOLD);
  fillCircle(560, 646, 17, [200, 150, 40], 0.0); // keep outline simple below
  fillCircle(556, 641, 5, [255, 230, 140]);
  line(560, 630, 560, 632, [200, 150, 40]);

  // ---- Ears (behind the head) ----
  fillTriangle(438, 392, 452, 296, 524, 362, CAT);
  fillTriangle(682, 392, 668, 296, 596, 362, CAT);
  fillTriangle(462, 372, 468, 322, 508, 356, PINK);
  fillTriangle(658, 372, 652, 322, 612, 356, PINK);

  // ---- Head ----
  fillEllipseVGrad(560, 470, 148, 148, CAT_LIGHT, CAT);
  // Forehead stripes.
  thickLine(516, 348, 522, 388, 11, CAT_DARK);
  thickLine(560, 340, 560, 382, 11, CAT_DARK);
  thickLine(604, 348, 598, 388, 11, CAT_DARK);
  // Cheek stripes.
  thickLine(428, 470, 458, 482, 9, CAT_DARK);
  thickLine(430, 510, 458, 516, 9, CAT_DARK);
  thickLine(692, 470, 662, 482, 9, CAT_DARK);
  thickLine(690, 510, 662, 516, 9, CAT_DARK);

  // ---- Big round amber eyes with catchlights ----
  for (const ex of [498, 622]) {
    fillCircle(ex, 465, 38, PUPIL);
    fillCircle(ex, 465, 34, AMBER);
    fillCircle(ex, 465, 17, PUPIL);
    fillCircle(ex - 11, 452, 9, WHITE);
    fillCircle(ex + 8, 474, 4, WHITE, 0.9);
  }

  // ---- Blush, nose, mouth, whiskers ----
  fillEllipse(452, 545, 27, 16, PINK, 0.55);
  fillEllipse(668, 545, 27, 16, PINK, 0.55);
  fillTriangle(545, 520, 575, 520, 560, 542, NOSE);
  line(560, 542, 560, 556, NOSE);
  line(560, 556, 546, 566, NOSE);
  line(560, 556, 574, 566, NOSE);
  // Whiskers.
  line(472, 520, 382, 498, WHITE, 0.9);
  line(472, 545, 384, 545, WHITE, 0.9);
  line(472, 568, 392, 586, WHITE, 0.9);
  line(648, 520, 738, 498, WHITE, 0.9);
  line(648, 545, 736, 545, WHITE, 0.9);
  line(648, 568, 728, 586, WHITE, 0.9);
}

function drawYarnBall(): void {
  const cx = 790;
  const cy = 855;
  fillCircle(cx, cy, 52, YARN);
  fillCircle(cx - 14, cy - 16, 34, [232, 105, 84], 0.7);
  // Curved strands wrapped around the ball.
  const arcs: Array<Array<[number, number]>> = [
    [
      [742, 838],
      [760, 828],
      [786, 830],
      [812, 844],
      [828, 862],
    ],
    [
      [748, 872],
      [772, 884],
      [800, 882],
      [824, 866],
    ],
    [
      [758, 812],
      [786, 806],
      [814, 814],
      [832, 832],
    ],
  ];
  for (const pts of arcs) {
    for (let i = 1; i < pts.length; i++) {
      thickLine(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], 5, YARN_DARK);
    }
  }
  // One loose strand curling toward Mochi's raised paw.
  const strand: Array<[number, number]> = [
    [752, 828],
    [738, 816],
    [726, 806],
    [720, 800],
  ];
  for (let i = 1; i < strand.length; i++) {
    thickLine(strand[i - 1][0], strand[i - 1][1], strand[i][0], strand[i][1], 5, YARN);
  }
}

function drawButterfly(): void {
  // Small yellow butterfly hovering near the yarn ball.
  fillEllipse(838, 742, 15, 22, BUTTERFLY);
  fillEllipse(868, 742, 15, 22, BUTTERFLY);
  fillEllipse(842, 768, 11, 15, [240, 195, 60]);
  fillEllipse(864, 768, 11, 15, [240, 195, 60]);
  thickLine(853, 740, 853, 776, 5, [90, 60, 30]);
  line(850, 740, 842, 726, [90, 60, 30]);
  line(856, 740, 864, 726, [90, 60, 30]);
  fillCircle(842, 726, 3, [90, 60, 30]);
  fillCircle(864, 726, 3, [90, 60, 30]);
}

// ---------------------------------------------------------------------------
// PNG encoding (hand-rolled, deterministic)
// ---------------------------------------------------------------------------
const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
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

function encodePng(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter byte: none
    buf.copy(raw, y * (1 + W * 3) + 1, y * W * 3, (y + 1) * W * 3);
  }
  const idat = deflateSync(raw, { level: 9 });

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
function main(): void {
  drawScene();
  const png = encodePng();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "out";
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "entry.png");
  try {
    fs.rmSync(outPath, { force: true });
  } catch {
    // A stale entry.png that cannot be removed is left for the write to fail
    // loudly below rather than silently producing a stale file.
  }
  fs.writeFileSync(outPath, png);
}

main();
