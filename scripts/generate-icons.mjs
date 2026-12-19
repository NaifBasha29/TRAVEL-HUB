// One-off PNG icon generator using only Node.js built-ins (node:fs, node:zlib).
// Generates 192x192, 512x512, 512x512 maskable, and 180x180 Apple touch icons
// matching public/favicon.svg with 4x4 supersampled anti-aliasing.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.resolve(process.cwd(), 'public', 'icons');
fs.mkdirSync(OUT_DIR, { recursive: true });

// CRC32 table for valid PNG chunks.
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOffset = y * (width * 4 + 1);
    raw[rowOffset] = 0; // filter type 0 (None)
    rgba.copy(raw, rowOffset + 1, y * width * 4, (y + 1) * width * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// Precompute polyline samples for SVG path: M25 40 c10 -6 6 -14 14 -18
function buildBezierSamples(steps = 120) {
  const p0 = { x: 25, y: 40 };
  const p1 = { x: 35, y: 34 };
  const p2 = { x: 31, y: 26 };
  const p3 = { x: 39, y: 22 };
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    pts.push({
      x: mt ** 3 * p0.x + 3 * mt ** 2 * t * p1.x + 3 * mt * t ** 2 * p2.x + t ** 3 * p3.x,
      y: mt ** 3 * p0.y + 3 * mt ** 2 * t * p1.y + 3 * mt * t ** 2 * p2.y + t ** 3 * p3.y,
    });
  }
  return pts;
}

const CURVE_PTS = buildBezierSamples();

function distToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

function insideRoundedRect(x, y, size, radius) {
  const cx = Math.max(radius, Math.min(size - radius, x));
  const cy = Math.max(radius, Math.min(size - radius, y));
  return Math.hypot(x - cx, y - cy) <= radius;
}

function isWhiteMark(u, v) {
  // Ring centered at (20, 44), radius 6, stroke width 5 -> radial band [3.5, 8.5]
  const dRing = Math.hypot(u - 20, v - 44);
  if (dRing >= 3.5 && dRing <= 8.5) {
    return true;
  }
  // Solid circle centered at (44, 20), radius 6 (visual match with ring outer feel: 7.5)
  const dDot = Math.hypot(u - 44, v - 20);
  if (dDot <= 6.2) {
    return true;
  }
  // Cubic Bézier path with stroke width 5 (half-width 2.5, round caps)
  for (let i = 0; i < CURVE_PTS.length - 1; i++) {
    const a = CURVE_PTS[i];
    const b = CURVE_PTS[i + 1];
    if (distToSegment(u, v, a.x, a.y, b.x, b.y) <= 2.5) {
      return true;
    }
  }
  return false;
}

function renderIcon({ filename, size, rounded, markScale }) {
  const bg = [0x3b, 0x82, 0xf6]; // #3b82f6
  const fg = [0xff, 0xff, 0xff];
  const samples = 4;
  const invSamples = 1 / samples;
  const totalSamples = samples * samples;
  const radius = rounded ? size * (14 / 64) : 0;
  const rgba = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const px = x + (sx + 0.5) * invSamples;
          const py = y + (sy + 0.5) * invSamples;

          if (rounded && !insideRoundedRect(px, py, size, radius)) {
            continue;
          }

          // Map [0..size] into icon viewBox [0..64], scaled around center (32, 32).
          const u = ((px / size) * 64 - 32) / markScale + 32;
          const v = ((py / size) * 64 - 32) / markScale + 32;

          if (isWhiteMark(u, v)) {
            rAcc += fg[0];
            gAcc += fg[1];
            bAcc += fg[2];
          } else {
            rAcc += bg[0];
            gAcc += bg[1];
            bAcc += bg[2];
          }
          aAcc += 1;
        }
      }

      const idx = (y * size + x) * 4;
      if (aAcc === 0) {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
      } else {
        rgba[idx] = Math.round(rAcc / aAcc);
        rgba[idx + 1] = Math.round(gAcc / aAcc);
        rgba[idx + 2] = Math.round(bAcc / aAcc);
        rgba[idx + 3] = Math.round((aAcc / totalSamples) * 255);
      }
    }
  }

  const outPath = path.join(OUT_DIR, filename);
  fs.writeFileSync(outPath, encodePng(size, size, rgba));
  const stats = fs.statSync(outPath);
  console.log(`Generated ${filename} (${size}x${size}): ${stats.size} bytes`);
}

renderIcon({ filename: 'icon-192.png', size: 192, rounded: true, markScale: 1.0 });
renderIcon({ filename: 'icon-512.png', size: 512, rounded: true, markScale: 1.0 });
// Maskable: full-bleed background, mark scaled to 68% so it stays comfortably inside the 80% safe zone.
renderIcon({ filename: 'icon-maskable-512.png', size: 512, rounded: false, markScale: 0.68 });
// Apple touch icon: full-bleed square (iOS applies its own corner mask).
renderIcon({ filename: 'apple-touch-icon-180.png', size: 180, rounded: false, markScale: 0.86 });
