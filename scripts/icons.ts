// Draws the app icons: the device in miniature (a lens, a lamp, a screen with three rows).
// No image file is kept in the repository: build.ts calls drawIcon and writes the PNGs.
import { deflateSync } from "node:zlib";

type Rgb = [number, number, number];
type Inside = (x: number, y: number) => boolean;
type Paint = Rgb | ((x: number, y: number) => Rgb);

const rgb = (hex: string): Rgb => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;
// The colours of src/app.css in sRGB. The shell is also the theme colour of the manifest.
export const SHELL = "#006348"; // --viridian
const SHEET = rgb("#fcfefd");
const BEZEL = rgb("#0f1b16");
const LCD = rgb("#e7f0e0");
const INK_SOFT = rgb("#4b5952");
const BRASS = rgb("#e4c062");
const GLASS: Rgb[] = [rgb("#f4fefe"), rgb("#a5d5d7"), rgb("#2f5f71")]; // highlight, body, rim

const circle = (cx: number, cy: number, r: number): Inside => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
// A rounded rectangle; cut > 0 also slices its bottom right corner at 45 degrees, as on the device's right screen.
function plate(x0: number, y0: number, x1: number, y1: number, radius: number, cut = 0): Inside {
  return (x, y) => {
    if (x < x0 || x > x1 || y < y0 || y > y1 || x1 - x + (y1 - y) < cut) return false;
    const nearX = Math.min(Math.max(x, x0 + radius), x1 - radius);
    const nearY = Math.min(Math.max(y, y0 + radius), y1 - radius);
    return (x - nearX) ** 2 + (y - nearY) ** 2 <= radius * radius;
  };
}
const mix = (from: Rgb, to: Rgb, t: number): Rgb => from.map((channel, index) => channel + (to[index] - channel) * t) as Rgb;
// The glass of the lens: lit from the upper left, darker towards the rim.
function glass(cx: number, cy: number, r: number): Paint {
  return (x, y) => {
    const t = Math.min(1, Math.hypot(x - (cx - 0.3 * r), y - (cy - 0.36 * r)) / (1.45 * r));
    return t < 0.3 ? mix(GLASS[0], GLASS[1], t / 0.3) : mix(GLASS[1], GLASS[2], (t - 0.3) / 0.7);
  };
}

// The motif on a unit square, back to front.
const MOTIF: [Inside, Paint][] = [
  [circle(0.27, 0.24, 0.125), SHEET],
  [circle(0.27, 0.24, 0.092), glass(0.27, 0.24, 0.092)],
  [circle(0.475, 0.24, 0.036), BRASS],
  [plate(0.14, 0.42, 0.86, 0.86, 0.06, 0.13), BEZEL],
  [plate(0.185, 0.465, 0.815, 0.815, 0.022, 0.09), LCD],
  [plate(0.215, 0.495, 0.785, 0.59, 0.012), rgb(SHELL)],
  [plate(0.245, 0.528, 0.275, 0.558, 0), LCD],
  [plate(0.305, 0.531, 0.6, 0.555, 0), LCD],
  [plate(0.245, 0.638, 0.275, 0.668, 0), INK_SOFT],
  [plate(0.305, 0.641, 0.66, 0.665, 0), INK_SOFT],
  [plate(0.245, 0.722, 0.275, 0.752, 0), INK_SOFT],
  [plate(0.305, 0.725, 0.54, 0.749, 0), INK_SOFT],
];

function crcChunk(type: string, data: Uint8Array): Uint8Array {
  const body = new Uint8Array(4 + data.length);
  body.set(new TextEncoder().encode(type));
  body.set(data, 4);
  const chunk = new Uint8Array(12 + data.length);
  const bytes = new DataView(chunk.buffer);
  bytes.setUint32(0, data.length);
  chunk.set(body, 4);
  bytes.setUint32(8 + data.length, Bun.hash.crc32(body));
  return chunk;
}

// bleed: the shell fills the whole square (maskable and touch icons); otherwise it is a rounded tile on transparency.
// scale: how much of the square the motif takes; a maskable icon keeps it inside the safe zone.
export function drawIcon(size: number, { bleed, scale }: { bleed: boolean; scale: number }): Uint8Array {
  const SAMPLES = 4; // per axis, for smooth edges
  const shell = rgb(SHELL);
  const tile = bleed ? () => true : plate(0, 0, 1, 1, 0.22);
  const rows = new Uint8Array(size * (1 + size * 4));
  for (let py = 0; py < size; py++) {
    const row = py * (1 + size * 4); // each row starts with its filter byte, 0
    for (let px = 0; px < size; px++) {
      let red = 0;
      let green = 0;
      let blue = 0;
      let covered = 0;
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const x = (px + (sx + 0.5) / SAMPLES) / size;
          const y = (py + (sy + 0.5) / SAMPLES) / size;
          if (!tile(x, y)) continue;
          const mx = 0.5 + (x - 0.5) / scale;
          const my = 0.5 + (y - 0.5) / scale;
          let paint: Paint = shell;
          for (let layer = MOTIF.length - 1; layer >= 0; layer--) {
            if (MOTIF[layer][0](mx, my)) {
              paint = MOTIF[layer][1];
              break;
            }
          }
          const colour = typeof paint === "function" ? paint(mx, my) : paint;
          red += colour[0];
          green += colour[1];
          blue += colour[2];
          covered++;
        }
      }
      const at = row + 1 + px * 4;
      if (covered) {
        rows[at] = Math.round(red / covered);
        rows[at + 1] = Math.round(green / covered);
        rows[at + 2] = Math.round(blue / covered);
        rows[at + 3] = Math.round((255 * covered) / SAMPLES ** 2);
      }
    }
  }
  const header = new Uint8Array(13);
  const fields = new DataView(header.buffer);
  fields.setUint32(0, size);
  fields.setUint32(4, size);
  header.set([8, 6, 0, 0, 0], 8); // 8 bits per channel, RGBA
  const signature = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
  return Buffer.concat([signature, crcChunk("IHDR", header), crcChunk("IDAT", deflateSync(rows, { level: 9 })), crcChunk("IEND", new Uint8Array(0))]);
}

// The files of an installable app, by name.
export const ICONS: Record<string, { size: number; bleed: boolean; scale: number }> = {
  "icon-192.png": { size: 192, bleed: false, scale: 1 },
  "icon-512.png": { size: 512, bleed: false, scale: 1 },
  "icon-maskable-192.png": { size: 192, bleed: true, scale: 0.76 },
  "icon-maskable-512.png": { size: 512, bleed: true, scale: 0.76 },
  "apple-touch-icon.png": { size: 180, bleed: true, scale: 0.9 },
};
