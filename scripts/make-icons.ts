// Draws the app icon (a tiny prerequisite graph) and writes the PNGs the installed app needs into public/.
// Run once: npx tsx scripts/make-icons.ts   (no image library needed: a minimal PNG encoder is below)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

type RGB = [number, number, number];
const hex = (h: string): RGB => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) as RGB;
const BG = hex('#1f2a44'), EDGE = hex('#8fb0ff');
const NODES: [number, number, number, RGB][] = [
  [0.28, 0.34, 0.085, hex('#5fd49a')], // done (green)
  [0.28, 0.66, 0.085, hex('#5fd49a')],
  [0.52, 0.5, 0.095, hex('#ffc857')], // available (amber)
  [0.76, 0.5, 0.085, hex('#8fb0ff')], // locked (blue)
];
const EDGES: [number, number, number, number][] = [[0.28, 0.34, 0.52, 0.5], [0.28, 0.66, 0.52, 0.5], [0.52, 0.5, 0.76, 0.5]];

function segDist(px: number, py: number, [ax, ay, bx, by]: [number, number, number, number]) {
  const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  return Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay));
}

/** Colour at unit point (x, y), or null for transparent. `scale` shrinks the drawing (maskable safe zone). */
function shade(x: number, y: number, rounded: boolean, scale: number): RGB | null {
  if (rounded) {
    const r = 0.2, cx = Math.min(Math.max(x, r), 1 - r), cy = Math.min(Math.max(y, r), 1 - r);
    if (Math.hypot(x - cx, y - cy) > r) return null;
  }
  const u = (x - 0.5) / scale + 0.5, v = (y - 0.5) / scale + 0.5;
  for (const [nx, ny, nr, c] of NODES) if (Math.hypot(u - nx, v - ny) <= nr) return c;
  for (const e of EDGES) if (segDist(u, v, e) <= 0.022) return EDGE;
  return BG;
}

function png(size: number, rounded: boolean, scale: number): Buffer {
  const SS = 4; // 4x4 supersampling for smooth edges
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const c = shade((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size, rounded, scale);
        if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
      }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = a ? r / a : 0; raw[o + 1] = a ? g / a : 0; raw[o + 2] = a ? b / a : 0; raw[o + 3] = (a / (SS * SS)) * 255;
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf: Buffer) => { let c = 0xffffffff; for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const out = path.join(import.meta.dirname, '..', 'public');
fs.mkdirSync(out, { recursive: true });
const files: [string, number, boolean, number][] = [
  ['icon-192.png', 192, true, 1],
  ['icon-512.png', 512, true, 1],
  ['icon-maskable-512.png', 512, false, 0.78], // full-bleed square; phones crop it to their own shape
  ['apple-touch-icon.png', 180, false, 0.9],
  ['favicon-32.png', 32, true, 1],
];
for (const [name, size, rounded, scale] of files) fs.writeFileSync(path.join(out, name), png(size, rounded, scale));
console.log(`Wrote ${files.map(f => f[0]).join(', ')} to public/`);
