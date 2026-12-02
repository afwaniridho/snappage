import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SIZES = [16, 32, 48, 128];
const OUT_DIR = path.resolve(process.cwd(), 'public', 'icons');

function buildCrcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = buildCrcTable();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const crcInput = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter: None
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function sdRoundedBox(px, py, cx, cy, halfW, halfH, r) {
  const qx = Math.abs(px - cx) - halfW + r;
  const qy = Math.abs(py - cy) - halfH + r;
  const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inDist = Math.min(Math.max(qx, qy), 0);
  return outDist + inDist - r;
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const s = size;
  const pad = s * 0.05;
  const half = s / 2 - pad;
  const cornerR = s * 0.22;

  const frameHalf = s * 0.27;
  const frameStroke = Math.max(1.25, s * 0.075);
  const gapHalf = s * 0.125;

  const docHalfW = s * 0.115;
  const docHalfH = s * 0.14;
  const docRadius = Math.max(0.8, s * 0.03);

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const cx = s / 2;
      const cy = s / 2;

      const bgDist = sdRoundedBox(px, py, cx, cy, half, half, cornerR);
      const bgAlpha = 1 - smoothstep(-0.7, 0.7, bgDist);

      // Base obsidian surface with subtle top highlight
      const grad = 1 - y / s;
      const bgVal = Math.round(18 + grad * 16);

      let r = bgVal;
      let g = bgVal;
      let b = bgVal;
      const a = Math.round(bgAlpha * 255);

      // Subtle crisp rim highlight for contrast on dark browser toolbars
      const borderWidth = Math.max(1.0, s * 0.025);
      const borderAlpha =
        smoothstep(-borderWidth - 0.8, -borderWidth * 0.5, bgDist) *
        (1 - smoothstep(-0.6, 0.3, bgDist)) *
        0.52;

      // Viewfinder corner brackets
      const outerBox = sdRoundedBox(px, py, cx, cy, frameHalf, frameHalf, s * 0.07);
      const innerBox = sdRoundedBox(
        px,
        py,
        cx,
        cy,
        frameHalf - frameStroke,
        frameHalf - frameStroke,
        Math.max(0.5, s * 0.07 - frameStroke * 0.6),
      );
      const ringMask = (1 - smoothstep(-0.6, 0.6, outerBox)) * smoothstep(-0.6, 0.6, innerBox);
      const inGapX = Math.abs(px - cx) < gapHalf;
      const inGapY = Math.abs(py - cy) < gapHalf;
      const bracketMask = inGapX || inGapY ? 0 : ringMask;

      // Center page glyph
      const docDist = sdRoundedBox(px, py, cx, cy, docHalfW, docHalfH, docRadius);
      const docMask = (1 - smoothstep(-0.6, 0.6, docDist)) * 0.92;

      const fgAlpha = Math.max(bracketMask, docMask);
      const highlight = fgAlpha * 246 + (1 - fgAlpha) * (bgVal + borderAlpha * 200);
      r = Math.min(255, Math.round(highlight));
      g = Math.min(255, Math.round(highlight));
      b = Math.min(255, Math.round(highlight));

      const idx = (y * s + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = a;
    }
  }

  return encodePng(s, s, rgba);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const size of SIZES) {
  const outPath = path.join(OUT_DIR, `icon-${size}.png`);
  fs.writeFileSync(outPath, renderIcon(size));
  console.log(`Generated ${outPath} (${size}x${size})`);
}
