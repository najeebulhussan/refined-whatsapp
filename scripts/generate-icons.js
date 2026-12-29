'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// Pure-Node PNG encoder (RGBA, 8-bit, no dependencies)
const CRC_TABLE = (() => {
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

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter: none
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  const dx = Math.max(qx, 0);
  const dy = Math.max(qy, 0);
  return Math.hypot(dx, dy) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = clamp01((pax * bax + pay * bay) / (bax * bax + bay * bay));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function blendPixel(buf, idx, r, g, b, a) {
  const sa = clamp01(a);
  if (sa <= 0) return;
  const da = buf[idx + 3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * sa + buf[idx] * da * (1 - sa)) / outA);
  buf[idx + 1] = Math.round((g * sa + buf[idx + 1] * da * (1 - sa)) / outA);
  buf[idx + 2] = Math.round((b * sa + buf[idx + 2] * da * (1 - sa)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function drawIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const aa = 1.25 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Normalized coords in [-1, 1]
      const px = ((x + 0.5) / size) * 2 - 1;
      const py = ((y + 0.5) / size) * 2 - 1;
      const idx = (y * size + x) * 4;

      // Outer rounded square badge
      const dBadge = sdRoundedBox(px, py, 0.9, 0.9, 0.42);
      const badgeAlpha = clamp01(0.5 - dBadge / aa);

      if (badgeAlpha > 0) {
        // Dark slate outer rim with vibrant emerald diagonal gradient inside
        const gradT = clamp01((px + py + 2) / 4);
        const bgR = lerp(0, 11, gradT * 0.4);
        const bgG = lerp(182, 138, gradT);
        const bgB = lerp(138, 108, gradT);
        blendPixel(rgba, idx, bgR, bgG, bgB, badgeAlpha);

        // Subtle inner dark ring for depth on larger icons
        const dInner = sdRoundedBox(px, py, 0.78, 0.78, 0.34);
        const rimAlpha = clamp01(1 - Math.abs(dInner) / (0.04 + aa)) * (size >= 32 ? 0.2 : 0);
        if (rimAlpha > 0) {
          blendPixel(rgba, idx, 11, 20, 26, rimAlpha);
        }

        // Radar concentric arcs (top-right subtle glow rings)
        const distCenter = Math.hypot(px, py);
        const ring1 = Math.abs(distCenter - 0.54);
        const ring2 = Math.abs(distCenter - 0.34);
        const rAlpha1 = clamp01(0.5 - (ring1 - 0.032) / aa) * 0.32;
        const rAlpha2 = clamp01(0.5 - (ring2 - 0.032) / aa) * 0.48;
        if (rAlpha1 > 0) blendPixel(rgba, idx, 255, 255, 255, rAlpha1);
        if (rAlpha2 > 0) blendPixel(rgba, idx, 255, 255, 255, rAlpha2);

        // Crisp white heartbeat / smart signal pulse line
        const s1 = sdSegment(px, py, -0.62, 0.06, -0.30, 0.06);
        const s2 = sdSegment(px, py, -0.30, 0.06, -0.14, -0.36);
        const s3 = sdSegment(px, py, -0.14, -0.36, 0.08, 0.40);
        const s4 = sdSegment(px, py, 0.08, 0.40, 0.26, -0.12);
        const s5 = sdSegment(px, py, 0.26, -0.12, 0.38, 0.06);
        const s6 = sdSegment(px, py, 0.38, 0.06, 0.62, 0.06);
        const dPulse = Math.min(s1, s2, s3, s4, s5, s6);
        const stroke = size <= 16 ? 0.115 : 0.085;
        const pulseAlpha = clamp01(0.5 - (dPulse - stroke) / aa);

        // Subtle drop shadow behind pulse for legibility
        const dShadow = Math.min(
          sdSegment(px, py - 0.06, -0.62, 0.06, -0.30, 0.06),
          sdSegment(px, py - 0.06, -0.30, 0.06, -0.14, -0.36),
          sdSegment(px, py - 0.06, -0.14, -0.36, 0.08, 0.40),
          sdSegment(px, py - 0.06, 0.08, 0.40, 0.26, -0.12),
          sdSegment(px, py - 0.06, 0.26, -0.12, 0.38, 0.06),
          sdSegment(px, py - 0.06, 0.38, 0.06, 0.62, 0.06)
        );
        const shadowAlpha = clamp01(0.5 - (dShadow - stroke) / aa) * 0.28;
        if (shadowAlpha > 0) blendPixel(rgba, idx, 11, 20, 26, shadowAlpha);
        if (pulseAlpha > 0) blendPixel(rgba, idx, 255, 255, 255, pulseAlpha);

        // Amber alert dot (top-right radar ping)
        const dDot = Math.hypot(px - 0.46, py + 0.44) - (size <= 16 ? 0.18 : 0.145);
        const dotRing = clamp01(0.5 - (dDot - 0.045) / aa);
        const dotFill = clamp01(0.5 - dDot / aa);
        if (dotRing > 0) blendPixel(rgba, idx, 11, 20, 26, dotRing * 0.9);
        if (dotFill > 0) blendPixel(rgba, idx, 251, 191, 36, dotFill);
      }
    }
  }

  return encodePNG(size, size, rgba);
}

const outDir = path.join(__dirname, '..', 'extension', 'icons');
fs.mkdirSync(outDir, { recursive: true });

for (const size of [16, 32, 48, 128]) {
  const png = drawIcon(size);
  const outPath = path.join(outDir, `icon${size}.png`);
  fs.writeFileSync(outPath, png);
  console.log(`Generated ${outPath} (${png.length} bytes)`);
}
