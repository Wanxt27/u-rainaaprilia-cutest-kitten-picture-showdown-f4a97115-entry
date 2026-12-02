// Cutest Kitten Picture Showdown — "Blanket Peek"
// A tiny silver-grey kitten with huge round blue eyes peeking out of a soft
// knitted blanket, a small butterfly resting on one ear, warm morning light
// on a soft cream background.
//
// Painted pixel by pixel with signed-distance shapes and hand-encoded as a
// PNG with node:zlib. Node 22 stdlib only. Deterministic: same bytes every run.
//
// Run:  node main.ts            (writes /output/entry.png)
//       OUTPUT_DIR=/tmp/out node main.ts
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------- helpers
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
// Deterministic 0..1 hash from integer lattice coords (texture variation).
const hash2 = (ix, iy) => {
  let h = (ix * 374761393 + iy * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) % 100000) / 100000;
};
const dist = (x0, y0, x1, y1) => Math.hypot(x0 - x1, y0 - y1);

// Signed distance to a circle (negative inside).
const sdCircle = (x, y, cx, cy, r) => dist(x, y, cx, cy) - r;
// Ellipse, approximate SDF (good enough for soft shapes).
const sdEllipse = (x, y, cx, cy, rx, ry) => {
  const dx = (x - cx) / rx;
  const dy = (y - cy) / ry;
  return (Math.hypot(dx, dy) - 1) * Math.min(rx, ry);
};
// Rounded box centred at (cx, cy) with half extents (hx, hy), corner radius r.
const sdRoundBox = (x, y, cx, cy, hx, hy, r) => {
  const qx = Math.abs(x - cx) - (hx - r);
  const qy = Math.abs(y - cy) - (hy - r);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
};
// Triangle SDF: negative inside, positive outside (distance to nearest edge).
const sdTriangle = (x, y, ax, ay, bx, by, cx, cy) => {
  const d = (px, py, qx, qy) => {
    const ex = qx - px;
    const ey = qy - py;
    const wx = x - px;
    const wy = y - py;
    const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1);
    const dx = wx - ex * t;
    const dy = wy - ey * t;
    return dx * dx + dy * dy;
  };
  const minD = Math.sqrt(
    Math.min(d(ax, ay, bx, by), d(bx, by, cx, cy), d(cx, cy, ax, ay))
  );
  // Inside test: the point must sit on the same side of every edge.
  const s1 = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  const s2 = (cx - bx) * (y - by) - (cy - by) * (x - bx);
  const s3 = (ax - cx) * (y - cy) - (ay - cy) * (x - cx);
  const inside =
    (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
  return inside ? -minD : minD;
};
// Distance from point to segment.
const sdSeg = (x, y, ax, ay, bx, by) => {
  const ex = bx - ax;
  const ey = by - ay;
  const t = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey), 0, 1);
  return dist(x, y, ax + ex * t, ay + ey * t);
};
// Distance to a quadratic bezier, sampled.
const sdBezier = (x, y, ax, ay, bx, by, cx, cy) => {
  let best = Infinity;
  let px = ax;
  let py = ay;
  for (let i = 1; i <= 14; i++) {
    const t = i / 14;
    const u = 1 - t;
    const qx = u * u * ax + 2 * u * t * bx + t * t * cx;
    const qy = u * u * ay + 2 * u * t * by + t * t * cy;
    best = Math.min(best, sdSeg(x, y, px, py, qx, qy));
    px = qx;
    py = qy;
  }
  return best;
};

// Paint helper: blend colour c over base with coverage a (0..1).
const over = (base, c, a) => [
  lerp(base[0], c[0], a),
  lerp(base[1], c[1], a),
  lerp(base[2], c[2], a),
];
// Anti-aliased coverage of an SDF: 1 inside, 0 outside, soft 1.5px edge.
const cov = (d) => 1 - sstep(-1.5, 1.5, d);

// ---------------------------------------------------------------- palette
const CREAM_TOP = [253, 244, 224];
const CREAM_BOT = [246, 222, 186];
const SUN_GLOW = [255, 226, 170];
const BLANKET = [232, 164, 148];
const BLANKET_DARK = [214, 138, 122];
const BLANKET_LIGHT = [244, 190, 172];
const STITCH = [198, 118, 102];
const FUR = [196, 198, 205];
const FUR_LIGHT = [226, 228, 233];
const FUR_DARK = [158, 161, 172];
const FUR_SHADOW = [138, 141, 154];
const PINK_INNER = [245, 178, 188];
const PINK_NOSE = [238, 130, 148];
const BLUE_DEEP = [24, 78, 150];
const BLUE_MID = [64, 140, 214];
const BLUE_LIGHT = [140, 196, 240];
const BUTTERFLY = [242, 165, 65];
const BUTTERFLY_DARK = [176, 96, 32];
const INK = [52, 48, 52];

// ---------------------------------------------------------------- scene
// Head geometry (shared by several passes).
const HEAD = { cx: 512, cy: 486, rx: 208, ry: 182 };
const EYE_L = { cx: 428, cy: 478, r: 57 };
const EYE_R = { cx: 596, cy: 478, r: 57 };
const NOSE = { cx: 512, cy: 566 };

// Blanket top edge: gentle scallops across the width.
const blanketTop = (x) =>
  668 - 16 * Math.cos((x / 1024) * Math.PI * 7) - 6 * Math.sin((x / 1024) * Math.PI * 3);

function shade(x, y) {
  // --- 1. Cream background, warm vertical gradient + morning glow.
  let col = [
    lerp(CREAM_TOP[0], CREAM_BOT[0], y / H),
    lerp(CREAM_TOP[1], CREAM_BOT[1], y / H),
    lerp(CREAM_TOP[2], CREAM_BOT[2], y / H),
  ];
  // Warm glow from the upper-left sun.
  const gd = dist(x, y, 170, 120) / 430;
  const glow = Math.exp(-gd * gd);
  col = over(col, SUN_GLOW, glow * 0.55);
  // Soft diagonal sunbeams.
  const beam = Math.sin((x * 0.7 - y) * 0.012) * 0.5 + 0.5;
  col = over(col, [255, 240, 205], beam * beam * 0.10 * sstep(900, 300, y));
  // Sleepy bokeh dots, deterministic placement.
  for (let i = 0; i < 9; i++) {
    const bx = 60 + hash2(i, 7) * 900;
    const by = 60 + hash2(i, 21) * 480;
    const br = 14 + hash2(i, 33) * 30;
    const d = sdCircle(x, y, bx, by, br);
    col = over(col, [255, 246, 222], cov(d) * 0.16);
  }

  // --- 2. Knitted blanket (bottom of frame, scalloped top edge).
  const bt = blanketTop(x);
  const inBlanket = sstep(bt - 2, bt + 2, y);
  if (inBlanket > 0) {
    let bcol = BLANKET.slice();
    // Subtle vertical shading: deeper toward the bottom.
    const shadeT = clamp((y - bt) / 320, 0, 1);
    bcol = over(bcol, BLANKET_DARK, shadeT * 0.35);
    // Knit stitches: grid of little "V" loops.
    const cellW = 36;
    const cellH = 30;
    const gx = Math.floor(x / cellW);
    const gy = Math.floor((y - bt) / cellH);
    const lx = x - gx * cellW;
    const ly = y - bt - gy * cellH;
    const jitter = (hash2(gx, gy) - 0.5) * 4;
    const v1 = sdSeg(x, y, gx * cellW + 8 + jitter, gy * cellH + bt + 7, gx * cellW + 18 + jitter, gy * cellH + bt + 20);
    const v2 = sdSeg(x, y, gx * cellW + 28 + jitter, gy * cellH + bt + 7, gx * cellW + 18 + jitter, gy * cellH + bt + 20);
    const stitch = 1 - sstep(1.2, 3.4, Math.min(v1, v2));
    // Alternate row tint so the knit reads as rows.
    const rowTint = gy % 2 === 0 ? 0.10 : -0.06;
    bcol = over(bcol, STITCH, stitch * 0.55);
    bcol = over(bcol, BLANKET_LIGHT, clamp(rowTint, 0, 1) * 0.5);
    bcol = over(bcol, BLANKET_DARK, clamp(-rowTint, 0, 1) * 0.5);
    // Scallop rim highlight along the top edge.
    const rim = 1 - sstep(0, 7, Math.abs(y - bt));
    bcol = over(bcol, BLANKET_LIGHT, rim * 0.55);
    col = over(col, bcol, inBlanket);
  }

  // --- 3. Soft shadow of the kitten on the blanket.
  const shadow = sdEllipse(x, y, 512, 700, 260, 46);
  col = over(col, [120, 70, 60], cov(shadow) * 0.16);

  // --- 4. Ears (behind the head).
  // Left ear.
  const earL = sdTriangle(x, y, 330, 420, 372, 248, 452, 392);
  col = over(col, FUR_DARK, cov(earL));
  const innerL = sdTriangle(x, y, 358, 396, 380, 290, 424, 376);
  col = over(col, PINK_INNER, cov(innerL));
  // Right ear.
  const earR = sdTriangle(x, y, 572, 392, 652, 248, 694, 420);
  col = over(col, FUR_DARK, cov(earR));
  const innerR = sdTriangle(x, y, 600, 376, 644, 290, 666, 396);
  col = over(col, PINK_INNER, cov(innerR));

  // --- 5. Head: silver-grey, lighter on top where the sun hits.
  const hd = sdEllipse(x, y, HEAD.cx, HEAD.cy, HEAD.rx, HEAD.ry);
  if (hd < 4) {
    let fcol = FUR.slice();
    const topLight = sstep(HEAD.cy + 120, HEAD.cy - 170, y);
    fcol = over(fcol, FUR_LIGHT, topLight * 0.75);
    // Cheek shading low on the face.
    const cheek = sstep(HEAD.cy + 60, HEAD.cy + 175, y);
    fcol = over(fcol, [178, 180, 188], cheek * 0.25);
    // Thin darker rim so the head reads against the cream.
    const rim = sstep(-1.5, 2.5, hd) * (1 - sstep(2.5, 7, hd));
    fcol = over(fcol, FUR_SHADOW, rim * 0.8);
    col = over(col, fcol, cov(hd));
    // Forehead stripes: three short soft strokes.
    for (let i = -1; i <= 1; i++) {
      const sx = HEAD.cx + i * 34;
      const st = sdSeg(x, y, sx - 8, 330 + Math.abs(i) * 8, sx + 8, 352 + Math.abs(i) * 8);
      col = over(col, FUR_DARK, (1 - sstep(2, 6, st)) * 0.55);
    }
    // Cheek fur tufts.
    const tuftL = sdTriangle(x, y, 316, 520, 340, 500, 336, 552);
    col = over(col, FUR_LIGHT, cov(tuftL) * 0.8);
    const tuftR = sdTriangle(x, y, 708, 520, 684, 500, 688, 552);
    col = over(col, FUR_LIGHT, cov(tuftR) * 0.8);
  }

  // --- 6. Huge round blue eyes.
  for (const e of [EYE_L, EYE_R]) {
    const dEye = sdCircle(x, y, e.cx, e.cy, e.r);
    if (dEye < 3) {
      let ecol = [250, 248, 244]; // eye white, barely visible at this size
      const iris = sdCircle(x, y, e.cx, e.cy, 46);
      if (iris < 2) {
        const t = clamp(dist(x, y, e.cx, e.cy) / 46, 0, 1);
        let icol = over(BLUE_DEEP, BLUE_MID, sstep(0.55, 0.15, t));
        icol = over(icol, BLUE_LIGHT, sstep(0.45, 0.0, t) * 0.7);
        // Radial striations in the iris.
        const ang = Math.atan2(y - e.cy, x - e.cx);
        const stri = 0.5 + 0.5 * Math.sin(ang * 18 + t * 9);
        icol = over(icol, BLUE_DEEP, stri * 0.18 * sstep(0.9, 0.2, t));
        ecol = over(ecol, icol, cov(iris));
        // Pupil.
        const pupil = sdCircle(x, y, e.cx, e.cy, 21);
        ecol = over(ecol, [16, 14, 20], cov(pupil));
        // Big catchlight, upper-left; tiny second sparkle, lower-right.
        const hl = sdCircle(x, y, e.cx - 15, e.cy - 17, 12);
        ecol = over(ecol, [255, 255, 255], cov(hl) * 0.95);
        const hl2 = sdCircle(x, y, e.cx + 13, e.cy + 12, 4.5);
        ecol = over(ecol, [255, 255, 255], cov(hl2) * 0.9);
      }
      // Upper lid shadow.
      const lid = sstep(e.cy - e.r - 4, e.cy - e.r + 26, y);
      ecol = over(ecol, [120, 110, 118], lid * 0.18);
      col = over(col, ecol, cov(dEye));
      // Dark lash rim around the eye.
      const rim = sstep(-1, 2.5, dEye) * (1 - sstep(2.5, 6.5, dEye));
      col = over(col, [70, 64, 70], rim * 0.85);
    }
  }

  // --- 7. Pink nose, mouth, blush, whiskers.
  const nose = sdTriangle(x, y, NOSE.cx - 20, NOSE.cy - 9, NOSE.cx + 20, NOSE.cy - 9, NOSE.cx, NOSE.cy + 17);
  col = over(col, PINK_NOSE, cov(nose));
  const noseHi = sdCircle(x, y, NOSE.cx - 5, NOSE.cy - 3, 4);
  col = over(col, [255, 205, 212], cov(noseHi) * 0.8);
  // Little "w" mouth under the nose.
  const mL = sdBezier(x, y, NOSE.cx, NOSE.cy + 16, NOSE.cx - 8, NOSE.cy + 30, NOSE.cx - 20, NOSE.cy + 26);
  const mR = sdBezier(x, y, NOSE.cx, NOSE.cy + 16, NOSE.cx + 8, NOSE.cy + 30, NOSE.cx + 20, NOSE.cy + 26);
  const mouth = 1 - sstep(1, 3, Math.min(mL, mR));
  col = over(col, [150, 90, 95], mouth * 0.85);
  // Blush.
  const blL = sdEllipse(x, y, 396, 566, 30, 16);
  col = over(col, [244, 170, 175], cov(blL) * 0.45);
  const blR = sdEllipse(x, y, 628, 566, 30, 16);
  col = over(col, [244, 170, 175], cov(blR) * 0.45);
  // Whiskers: three fine curves per cheek.
  const whiskers = [
    [372, 540, 300, 528, 236, 500],
    [374, 556, 302, 556, 240, 540],
    [376, 572, 306, 584, 246, 582],
    [652, 540, 724, 528, 788, 500],
    [650, 556, 722, 556, 784, 540],
    [648, 572, 718, 584, 778, 582],
  ];
  for (const w of whiskers) {
    const d = sdBezier(x, y, w[0], w[1], w[2], w[3], w[4], w[5]);
    col = over(col, [235, 232, 228], (1 - sstep(1.0, 2.6, d)) * 0.95);
  }

  // --- 8. Butterfly resting on the right ear tip.
  const bx = 652;
  const by = 268;
  // Wings: two tilted ellipses, amber with a dark rim and white dots.
  // Rotate the wing ellipses by hand: recompute in rotated frames.
  const rot = (px, py, cx, cy, a) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const dx = px - cx;
    const dy = py - cy;
    return [cx + dx * c - dy * s, cy + dx * s + dy * c];
  };
  const [lx2, ly2] = rot(x, y, bx - 24, by - 16, 0.5);
  const [rx2, ry2] = rot(x, y, bx + 22, by - 18, -0.55);
  const wL = sdEllipse(lx2, ly2, bx - 24, by - 16, 30, 19);
  const wR = sdEllipse(rx2, ry2, bx + 22, by - 18, 27, 18);
  for (const w of [wL, wR]) {
    col = over(col, BUTTERFLY, cov(w));
    const rim = sstep(-1, 2.5, w) * (1 - sstep(2.5, 7, w));
    col = over(col, BUTTERFLY_DARK, rim * 0.8);
  }
  // White dots on the wings.
  const dots = [
    [bx - 34, by - 24, 4],
    [bx - 16, by - 30, 3],
    [bx + 30, by - 28, 3.5],
    [bx + 12, by - 26, 2.5],
  ];
  for (const [dx, dy, dr] of dots) {
    const dd = sdCircle(x, y, dx, dy, dr);
    col = over(col, [255, 250, 240], cov(dd) * 0.9);
  }
  // Body + antennae.
  const body = sdRoundBox(x, y, bx, by + 2, 4, 15, 4);
  col = over(col, [58, 44, 40], cov(body));
  const aL = sdBezier(x, y, bx - 2, by - 12, bx - 12, by - 30, bx - 20, by - 38);
  const aR = sdBezier(x, y, bx + 2, by - 12, bx + 12, by - 30, bx + 20, by - 38);
  const ant = 1 - sstep(0.7, 2, Math.min(aL, aR));
  col = over(col, [58, 44, 40], ant * 0.9);

  // --- 9. Tiny paws resting on the blanket rim, under the chin.
  const pawL = sdEllipse(x, y, 452, 668, 52, 26);
  const pawR = sdEllipse(x, y, 572, 668, 52, 26);
  for (const p of [pawL, pawR]) {
    if (p < 3) {
      let pcol = FUR.slice();
      pcol = over(pcol, FUR_LIGHT, 0.4);
      const rim = sstep(-1, 2.5, p) * (1 - sstep(2.5, 7, p));
      pcol = over(pcol, FUR_SHADOW, rim * 0.7);
      col = over(col, pcol, cov(p));
    }
  }
  // Toe lines on the paws.
  for (const px of [438, 452, 466, 558, 572, 586]) {
    const toe = sdSeg(x, y, px, 656, px, 676);
    col = over(col, FUR_DARK, (1 - sstep(1, 2.6, toe)) * 0.6);
  }

  // --- 10. Gentle vignette to hold the picture together.
  const vd = dist(x, y, 512, 512) / 720;
  const vig = Math.exp(-vd * vd);
  col = over(col, [120, 90, 60], (1 - vig) * 0.10);

  return col;
}

// ---------------------------------------------------------------- PNG encode
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
};

function encodePng(rgb) {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    rgb.copy(raw, y * (1 + W * 3) + 1, y * W * 3, (y + 1) * W * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- main
function main() {
  const outDir = process.env.OUTPUT_DIR || "/output";
  const outPath = path.join(outDir, "entry.png");
  fs.mkdirSync(outDir, { recursive: true });

  const rgb = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const [r, g, b] = shade(x, y);
      const i = (y * W + x) * 3;
      rgb[i] = clamp(Math.round(r), 0, 255);
      rgb[i + 1] = clamp(Math.round(g), 0, 255);
      rgb[i + 2] = clamp(Math.round(b), 0, 255);
    }
  }
  const png = encodePng(rgb);
  fs.writeFileSync(outPath, png);
  console.log(`wrote ${outPath} (${png.length} bytes, ${W}x${H})`);
}

main();
