import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const STORE_DIR = path.join(ROOT, 'store-assets');
const DOCS_ASSETS_DIR = path.join(ROOT, 'docs', 'assets');
const ICON_SRC = path.join(ROOT, 'public', 'icons', 'icon-128.png');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

function findChrome() {
  for (const candidate of CHROME_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('Google Chrome executable not found. Set CHROME_PATH env var.');
}

// Pure Node PNG RGBA -> 24-bit RGB converter (Chrome Web Store forbids alpha on screenshots/promos)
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

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function convertPngToRgb24(inputPath, outputPath) {
  const buf = fs.readFileSync(inputPath);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!buf.subarray(0, 8).equals(sig)) {
    throw new Error(`Invalid PNG signature: ${inputPath}`);
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];

  let offset = 8;
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buf.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
    throw new Error(`Unsupported PNG format (${bitDepth}-bit, colorType=${colorType})`);
  }

  if (colorType === 2) {
    fs.copyFileSync(inputPath, outputPath);
    return;
  }

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const bpp = 4;
  const srcStride = width * bpp + 1;
  const dstStride = width * 3 + 1;
  const outRaw = Buffer.alloc(height * dstStride);
  const prevRow = Buffer.alloc(width * bpp);
  const currRow = Buffer.alloc(width * bpp);

  for (let y = 0; y < height; y++) {
    const rowStart = y * srcStride;
    const filter = raw[rowStart];

    for (let x = 0; x < width * bpp; x++) {
      const val = raw[rowStart + 1 + x];
      const a = x >= bpp ? currRow[x - bpp] : 0;
      const b = prevRow[x];
      const c = x >= bpp ? prevRow[x - bpp] : 0;

      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paethPredictor(a, b, c)) & 0xff;
      currRow[x] = recon;
    }

    const outRowStart = y * dstStride;
    outRaw[outRowStart] = 0;
    for (let px = 0; px < width; px++) {
      const sIdx = px * 4;
      const dIdx = outRowStart + 1 + px * 3;
      const alpha = currRow[sIdx + 3] / 255;
      // Composite onto solid white if partial alpha exists
      outRaw[dIdx] = Math.round(currRow[sIdx] * alpha + 255 * (1 - alpha));
      outRaw[dIdx + 1] = Math.round(currRow[sIdx + 1] * alpha + 255 * (1 - alpha));
      outRaw[dIdx + 2] = Math.round(currRow[sIdx + 2] * alpha + 255 * (1 - alpha));
    }

    currRow.copy(prevRow);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // 24-bit RGB, no alpha
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(outRaw, { level: 9 });
  const outPng = Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(outputPath, outPng);
}

const BRAND_MARK_SVG = `
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
  <path d="M4 8V6a2 2 0 0 1 2-2h2" />
  <path d="M4 16v2a2 2 0 0 0 2 2h2" />
  <path d="M16 4h2a2 2 0 0 1 2 2v2" />
  <path d="M16 20h2a2 2 0 0 0 2-2v-2" />
  <rect x="8.5" y="7.5" width="7" height="9" rx="1.25" fill="currentColor" fill-opacity="0.14" />
</svg>`;

const BASE_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
    overflow: hidden;
  }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
  .tabular { font-variant-numeric: tabular-nums; }
`;

function wrapHtml(bodyHtml, extraCss = '') {
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>${BASE_CSS}${extraCss}</style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

function sceneEditorAnnotate() {
  return wrapHtml(
    `
    <div class="frame-outer">
      <div class="callout-bar">
        <span class="callout-pill">BUILT-IN LOCAL EDITOR</span>
        <span class="callout-text">Crop, highlight with boxes &amp; arrows, and permanently blur sensitive data.</span>
      </div>
      <div class="shell">
      <header class="topbar">
        <div class="brand-group">
          <div class="logo-box">${BRAND_MARK_SVG}</div>
          <div>
            <div class="title-row">
              <strong>Acme Cloud — Billing &amp; API Keys</strong>
              <span class="pill">100% Local</span>
            </div>
            <div class="meta tabular">app.acmecloud.dev · 1440 × 3840 px · 1.62 MB</div>
          </div>
          <div class="cap-btn">Captures <span class="muted">4</span></div>
        </div>
        <div class="actions-group">
          <div class="icon-chip">↶</div>
          <div class="icon-chip">↷</div>
          <div class="icon-chip muted">↺</div>
          <div class="sep"></div>
          <div class="icon-chip">☀</div>
          <div class="sep"></div>
          <div class="btn-sec">Copy</div>
          <div class="btn-pri">↓ Export PNG</div>
          <div class="btn-sec">PDF ▾</div>
        </div>
      </header>

      <div class="tooldock">
        <div class="tool">Select <kbd>V</kbd></div>
        <div class="tool">Crop <kbd>C</kbd></div>
        <div class="tool">Box <kbd>R</kbd></div>
        <div class="tool">Arrow <kbd>A</kbd></div>
        <div class="tool active">Redact Blur <kbd>B</kbd></div>
        <div class="sep"></div>
        <div class="pill-opt">Subtle</div>
        <div class="pill-opt active">Medium</div>
        <div class="pill-opt">Strong</div>
        <span class="hint">Click or drag over sensitive data</span>
      </div>

      <main class="workspace">
        <div class="page-frame">
          <div class="page-nav">
            <div class="page-logo">ACME CLOUD</div>
            <div class="nav-links">
              <span>Overview</span>
              <span class="active-link">Billing &amp; Keys</span>
              <span>Team</span>
              <span>Audit Log</span>
            </div>
            <div class="avatar-pill">Account Settings</div>
          </div>

          <div class="page-body">
            <div class="page-head">
              <div>
                <h2>Workspace Billing &amp; Production Keys</h2>
                <p>Manage invoices, payment methods, and production API credentials.</p>
              </div>
              <div class="plan-badge">Pro Team · Active</div>
            </div>

            <div class="cards-2">
              <div class="card highlight-target">
                <div class="card-label">CURRENT CYCLE TOTAL</div>
                <div class="card-val tabular">$428.00 USD</div>
                <div class="card-sub">Next invoice scheduled for Dec 01, 2026</div>
                <div class="red-box"></div>
              </div>

              <div class="card">
                <div class="card-label">BILLING CONTACT</div>
                <div class="row-line">
                  <span>Primary Email</span>
                  <span class="sensitive redact-wrap">
                    finance-ops@acmecloud.dev
                    <span class="blur-patch blur-inline-selected"></span>
                  </span>
                </div>
                <div class="row-line">
                  <span>Card on File</span>
                  <span class="mono">•••• •••• •••• 4242</span>
                </div>
              </div>
            </div>

            <div class="card keys-card">
              <div class="keys-header">
                <div>
                  <div class="card-label">PRODUCTION API CREDENTIALS</div>
                  <div class="card-sub">Tokens blurred permanently before sharing with QA or support</div>
                </div>
                <div class="btn-mini">+ Rotate Secret</div>
              </div>

              <div class="key-row">
                <div>
                  <strong>Live Secret Token</strong>
                  <div class="mono key-val redact-wrap">
                    acme_key_98f7a6d5c4b3a2910e8f77d6c5b4a321
                    <span class="blur-patch blur-inline"></span>
                  </div>
                </div>
                <span class="status-ok">Active</span>
              </div>

              <div class="key-row">
                <div>
                  <strong>Webhook Signing Secret</strong>
                  <div class="mono key-val">acme_sig_41a9c0e8b2d7f631509a44b1e8c7d209</div>
                </div>
                <span class="status-ok">Verified</span>
              </div>
            </div>

            <svg class="vector-overlay" viewBox="0 0 980 500">
              <line x1="650" y1="92" x2="510" y2="116" stroke="#dc2626" stroke-width="4" stroke-linecap="round" />
              <polygon points="496,118 518,106 520,124" fill="#dc2626" />
              <rect x="655" y="70" width="210" height="36" rx="8" fill="#18181b" />
              <text x="760" y="93" text-anchor="middle" fill="#fafafa" font-size="13" font-weight="600">Check cycle invoice line</text>
            </svg>
          </div>
        </div>

        <div class="zoombar tabular">
          <span>−</span><strong>74%</strong><span>+</span><span class="zsep"></span><span class="fit-btn">Fit</span>
        </div>
      </main>
      </div>
    </div>
    `,
    `
    .frame-outer { width: 1280px; height: 800px; display: flex; flex-direction: column; background: #141414; }
    .callout-bar {
      height: 52px; padding: 0 28px; background: #141414; color: #fafafa;
      display: flex; align-items: center; justify-content: center; gap: 12px;
      border-bottom: 1px solid #2b2b2b; flex-shrink: 0;
    }
    .callout-pill { font-size: 10.5px; font-weight: 700; letter-spacing: 0.08em; padding: 3px 9px; border-radius: 999px; background: #fafafa; color: #141414; }
    .callout-text { font-size: 15px; font-weight: 600; letter-spacing: -0.01em; color: #f5f5f5; }
    .shell { width: 1280px; flex: 1; display: flex; flex-direction: column; background: #f5f5f5; color: #171717; overflow: hidden; }
    .topbar { height: 50px; padding: 0 16px; background: #fafafa; border-bottom: 1px solid #e2e2e2; display: flex; align-items: center; justify-content: space-between; }
    .brand-group { display: flex; align-items: center; gap: 10px; }
    .logo-box { width: 30px; height: 30px; border-radius: 8px; background: #171717; color: #fafafa; display: flex; align-items: center; justify-content: center; padding: 6px; }
    .title-row { display: flex; align-items: center; gap: 8px; font-size: 13px; }
    .pill { font-size: 10.5px; padding: 2px 7px; border-radius: 999px; background: #ebebeb; border: 1px solid #d4d4d4; color: #404040; font-weight: 500; }
    .meta { font-size: 11px; color: #737373; margin-top: 1px; }
    .cap-btn { margin-left: 8px; font-size: 12px; font-weight: 500; padding: 6px 10px; border-radius: 8px; background: #f0f0f0; border: 1px solid #dfdfdf; color: #404040; }
    .muted { color: #8c8c8c; }
    .actions-group { display: flex; align-items: center; gap: 6px; }
    .icon-chip { width: 30px; height: 30px; display: flex; align-items: center; justify-content: center; border-radius: 7px; font-size: 14px; color: #404040; }
    .sep { width: 1px; height: 18px; background: #e0e0e0; margin: 0 4px; }
    .btn-sec { padding: 6px 11px; border-radius: 8px; font-size: 12px; font-weight: 500; background: #f2f2f2; border: 1px solid #dcdcdc; color: #171717; }
    .btn-pri { padding: 6px 12px; border-radius: 8px; font-size: 12px; font-weight: 600; background: #171717; color: #fafafa; }

    .tooldock { height: 44px; background: #fafafa; border-bottom: 1px solid #e2e2e2; display: flex; align-items: center; justify-content: center; gap: 6px; }
    .tool { padding: 5px 10px; border-radius: 8px; font-size: 12px; font-weight: 500; color: #525252; display: flex; align-items: center; gap: 6px; }
    .tool.active { background: #171717; color: #fafafa; }
    .tool kbd { font-family: ui-monospace, monospace; font-size: 10px; opacity: 0.65; }
    .pill-opt { padding: 4px 10px; border-radius: 7px; font-size: 11.5px; font-weight: 500; border: 1px solid #dcdcdc; background: #f4f4f4; color: #525252; }
    .pill-opt.active { background: #171717; color: #fafafa; border-color: #171717; }
    .hint { font-size: 11px; color: #737373; margin-left: 6px; }

    .workspace {
      position: relative; flex: 1; padding: 20px 48px 0; display: flex; justify-content: center;
      background-color: #ededed;
      background-image: radial-gradient(#d4d4d4 1px, transparent 1px);
      background-size: 18px 18px;
    }
    .page-frame {
      width: 980px; height: 634px; background: #ffffff; border-radius: 10px 10px 0 0;
      outline: 1px solid rgba(0, 0, 0, 0.1);
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.12);
      overflow: hidden; position: relative;
    }
    .page-nav { height: 52px; padding: 0 32px; border-bottom: 1px solid #ececec; display: flex; align-items: center; justify-content: space-between; }
    .page-logo { font-weight: 700; font-size: 13px; letter-spacing: 0.08em; }
    .nav-links { display: flex; gap: 24px; font-size: 13px; color: #737373; }
    .active-link { color: #171717; font-weight: 600; }
    .avatar-pill { font-size: 12px; padding: 5px 12px; border-radius: 999px; background: #f4f4f4; border: 1px solid #e5e5e5; }

    .page-body { padding: 24px 36px; position: relative; }
    .page-head { display: flex; align-items: flex-start; justify-content: space-between; margin-bottom: 20px; }
    .page-head h2 { font-size: 21px; font-weight: 700; letter-spacing: -0.02em; }
    .page-head p { font-size: 13px; color: #666; margin-top: 3px; }
    .plan-badge { font-size: 12px; font-weight: 600; padding: 6px 12px; border-radius: 8px; background: #171717; color: #fff; }

    .cards-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-bottom: 18px; }
    .card { position: relative; border: 1px solid #e5e5e5; border-radius: 12px; padding: 18px; background: #fcfcfc; }
    .card-label { font-size: 11px; font-weight: 600; letter-spacing: 0.06em; color: #737373; margin-bottom: 8px; }
    .card-val { font-size: 27px; font-weight: 700; letter-spacing: -0.02em; }
    .card-sub { font-size: 12.5px; color: #737373; margin-top: 4px; }
    .red-box { position: absolute; inset: 9px; border: 3.5px solid #dc2626; border-radius: 8px; pointer-events: none; }

    .row-line { display: flex; justify-content: space-between; align-items: center; padding: 8px 0; font-size: 13px; border-bottom: 1px solid #efefef; }
    .row-line:last-of-type { border-bottom: none; }
    .sensitive { font-weight: 600; color: #171717; }
    .redact-wrap { position: relative; display: inline-block; }
    .blur-patch {
      position: absolute; border-radius: 4px;
      backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
      background: rgba(120, 120, 120, 0.16);
    }
    .blur-inline-selected {
      inset: -4px -7px;
      outline: 2px solid #ffffff;
      box-shadow: 0 0 0 3px rgba(23, 23, 23, 0.55);
    }
    .blur-inline {
      inset: -3px -6px;
      outline: 1.5px dashed rgba(60, 60, 60, 0.48);
    }

    .keys-card { padding: 20px; }
    .keys-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; }
    .btn-mini { font-size: 12px; font-weight: 600; padding: 7px 12px; border-radius: 8px; border: 1px solid #d4d4d4; background: #fff; }
    .key-row { position: relative; display: flex; justify-content: space-between; align-items: center; padding: 14px 16px; border: 1px solid #e8e8e8; border-radius: 10px; background: #fff; margin-bottom: 10px; }
    .key-row strong { font-size: 13px; display: block; margin-bottom: 6px; }
    .key-val { font-size: 12.5px; color: #404040; }
    .status-ok { font-size: 11.5px; font-weight: 600; padding: 3px 9px; border-radius: 999px; background: #f0f0f0; color: #262626; }

    .vector-overlay { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }

    .zoombar {
      position: absolute; right: 20px; bottom: 18px;
      display: flex; align-items: center; gap: 10px;
      padding: 7px 12px; border-radius: 10px;
      background: rgba(255, 255, 255, 0.95); border: 1px solid #d4d4d4;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
      font-size: 12px; color: #262626;
    }
    .zsep { width: 1px; height: 14px; background: #d4d4d4; }
    .fit-btn { padding: 3px 8px; border-radius: 6px; background: #171717; color: #fff; font-weight: 600; font-size: 11px; }
    `,
  );
}

function scenePopupCapture() {
  return wrapHtml(
    `
    <div class="canvas">
      <div class="browser-win">
        <div class="browser-bar">
          <div class="dots"><span></span><span></span><span></span></div>
          <div class="omnibox">https://docs.example.dev/architecture/overview</div>
          <div class="ext-icon">${BRAND_MARK_SVG}</div>
        </div>

        <div class="browser-content">
          <div class="doc-left">
            <div class="doc-kicker">SYSTEM REFERENCE · FULL-PAGE CAPTURE</div>
            <h1>Clean scrolling captures without repeating sticky headers.</h1>
            <p class="lead">SnapPage automatically suppresses fixed navigation bars after frame 0, stitches every viewport locally, and optionally appends console error context for instant bug reports.</p>
            <div class="feature-grid">
              <div class="fcard"><strong>Zero Cloud</strong><span>100% offline browser stitching &amp; private local history</span></div>
              <div class="fcard"><strong>Sticky Header Fix</strong><span>Fixed &amp; sticky navbars never repeat mid-page</span></div>
              <div class="fcard"><strong>QA Dev Context</strong><span>URL, timestamp &amp; console error footer</span></div>
              <div class="fcard"><strong>PNG &amp; PDF Export</strong><span>Paginated A4 or single continuous PDF sheet</span></div>
            </div>
          </div>

          <div class="popup-anchor">
            <div class="popup">
              <div class="p-head">
                <div class="p-brand">
                  <div class="p-logo">${BRAND_MARK_SVG}</div>
                  <div>
                    <div class="p-title">SnapPage</div>
                    <div class="p-sub">Full-page capture</div>
                  </div>
                </div>
                <span class="p-local">✓ 100% Local</span>
              </div>

              <div class="p-primary">
                <span>Capture Full Page</span>
                <kbd>⌥⇧P</kbd>
              </div>

              <div class="p-row2">
                <div class="p-sec">Visible Area</div>
                <div class="p-sec">Select Area</div>
              </div>

              <div class="p-card">
                <div class="p-opt">
                  <div>
                    <div class="p-opt-title">Include Dev Context <span class="err-pill tabular">2 err</span></div>
                    <div class="p-opt-sub">Appends URL, timestamp &amp; console.error footer</div>
                  </div>
                  <div class="sw on"><span></span></div>
                </div>
                <div class="p-opt border-top">
                  <div>
                    <div class="p-opt-title">Hide Sticky Headers</div>
                    <div class="p-opt-sub">Prevents fixed navbars from repeating in frames</div>
                  </div>
                  <div class="sw on"><span></span></div>
                </div>
              </div>

              <div class="p-foot">
                <span class="tabular">4 local captures</span>
                <span class="p-open">Open Editor</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    `,
    `
    .canvas {
      width: 1280px; height: 800px; padding: 36px 48px;
      background: linear-gradient(180deg, #ececec 0%, #e0e0e0 100%);
      display: flex; align-items: center; justify-content: center;
    }
    .browser-win {
      width: 100%; height: 100%; border-radius: 16px; background: #ffffff;
      border: 1px solid rgba(0,0,0,0.12);
      box-shadow: 0 28px 70px rgba(0,0,0,0.16);
      display: flex; flex-direction: column; overflow: hidden;
    }
    .browser-bar {
      height: 52px; padding: 0 18px; background: #f6f6f6; border-bottom: 1px solid #e5e5e5;
      display: flex; align-items: center; gap: 16px;
    }
    .dots { display: flex; gap: 7px; }
    .dots span { width: 11px; height: 11px; border-radius: 50%; background: #d4d4d4; }
    .omnibox {
      flex: 1; height: 32px; border-radius: 8px; background: #ffffff; border: 1px solid #e0e0e0;
      display: flex; align-items: center; padding: 0 14px; font-size: 12.5px; color: #525252;
    }
    .ext-icon {
      width: 30px; height: 30px; border-radius: 8px; background: #171717; color: #fafafa;
      padding: 6px; box-shadow: 0 0 0 3px rgba(23,23,23,0.14);
    }
    .browser-content {
      flex: 1; padding: 48px 54px; display: grid; grid-template-columns: 1.35fr 360px; gap: 40px; align-items: start;
      background: #fafafa;
    }
    .doc-kicker { font-size: 11px; font-weight: 700; letter-spacing: 0.09em; color: #737373; margin-bottom: 14px; }
    .doc-left h1 { font-size: 40px; line-height: 1.12; letter-spacing: -0.03em; color: #141414; margin-bottom: 16px; }
    .lead { font-size: 16px; line-height: 1.55; color: #525252; margin-bottom: 32px; max-width: 580px; }
    .feature-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    .fcard { background: #ffffff; border: 1px solid #e5e5e5; border-radius: 12px; padding: 16px 18px; display: flex; flex-direction: column; gap: 4px; }
    .fcard strong { font-size: 13.5px; color: #171717; }
    .fcard span { font-size: 12.5px; color: #666666; line-height: 1.4; }

    .popup-anchor { display: flex; justify-content: flex-end; margin-top: -16px; }
    .popup {
      width: 344px; background: #fafafa; border: 1px solid #d4d4d4; border-radius: 14px;
      padding: 16px; box-shadow: 0 22px 54px rgba(0,0,0,0.18);
      display: flex; flex-direction: column; gap: 12px;
    }
    .p-head { display: flex; justify-content: space-between; align-items: center; }
    .p-brand { display: flex; align-items: center; gap: 9px; }
    .p-logo { width: 28px; height: 28px; border-radius: 8px; background: #171717; color: #fafafa; padding: 5px; }
    .p-title { font-size: 14px; font-weight: 700; }
    .p-sub { font-size: 11px; color: #737373; }
    .p-local { font-size: 10.5px; font-weight: 600; padding: 3px 8px; border-radius: 999px; background: #efefef; border: 1px solid #dedede; color: #404040; }

    .p-primary {
      padding: 11px 14px; border-radius: 10px; background: #171717; color: #fafafa;
      font-size: 13px; font-weight: 600; display: flex; justify-content: space-between; align-items: center;
    }
    .p-primary kbd { font-family: ui-monospace, monospace; font-size: 10.5px; background: rgba(255,255,255,0.15); padding: 2px 6px; border-radius: 5px; }
    .p-row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .p-sec { text-align: center; padding: 9px 10px; border-radius: 9px; background: #f2f2f2; border: 1px solid #dedede; font-size: 12px; font-weight: 500; }

    .p-card { border-radius: 12px; background: #f3f3f3; border: 1px solid #e0e0e0; overflow: hidden; }
    .p-opt { padding: 12px; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .border-top { border-top: 1px solid #e2e2e2; }
    .p-opt-title { font-size: 12.5px; font-weight: 600; display: flex; align-items: center; gap: 6px; }
    .p-opt-sub { font-size: 11px; color: #737373; margin-top: 2px; }
    .err-pill { font-family: ui-monospace, monospace; font-size: 10px; padding: 1px 6px; border-radius: 999px; background: #e5e5e5; border: 1px solid #d4d4d4; color: #404040; }
    .sw { width: 34px; height: 20px; border-radius: 999px; background: #171717; padding: 2px; display: flex; justify-content: flex-end; flex-shrink: 0; }
    .sw span { width: 16px; height: 16px; border-radius: 50%; background: #fafafa; }

    .p-foot { padding-top: 8px; border-top: 1px solid #e5e5e5; display: flex; justify-content: space-between; align-items: center; font-size: 11.5px; color: #737373; }
    .p-open { font-weight: 600; color: #171717; }
    `,
  );
}

function sceneDevContextDark() {
  return wrapHtml(
    `
    <div class="frame-outer">
      <div class="callout-bar">
        <span class="callout-pill">QA &amp; DEVELOPER CONTEXT</span>
        <span class="callout-text">Auto-attach URL, viewport &amp; console errors to screenshots for instant bug reports.</span>
      </div>
      <div class="shell">
      <header class="topbar">
        <div class="brand-group">
          <div class="logo-box">${BRAND_MARK_SVG}</div>
          <div>
            <div class="title-row"><strong>Checkout Flow — Staging QA</strong></div>
            <div class="meta tabular">staging.shop.dev/checkout · 1440 × 3120 px · 1.48 MB</div>
          </div>
          <div class="cap-btn">Captures <span class="muted">4</span></div>
        </div>
        <div class="actions-group">
          <div class="icon-chip">↶</div>
          <div class="icon-chip">↷</div>
          <div class="sep"></div>
          <div class="icon-chip">☾</div>
          <div class="sep"></div>
          <div class="btn-sec">Copy</div>
          <div class="btn-pri">↓ Export PNG</div>
          <div class="btn-sec active-pdf">PDF ▾</div>
        </div>
      </header>

      <div class="pdf-menu">
        <div class="menu-item active-item">
          <strong>Paginated A4 PDF</strong>
          <span>Cleanly splits tall pages for printing</span>
        </div>
        <div class="menu-item">
          <strong>Single Continuous Page</strong>
          <span>One uninterrupted PDF sheet</span>
        </div>
      </div>

      <main class="workspace">
        <div class="page-frame">
          <div class="page-top">
            <div class="order-summary">
              <div class="pill-tag">ORDER CONFIRMATION · STAGING</div>
              <h3>Order #8492 — Payment Verification</h3>
              <div class="summary-grid">
                <div><span>Subtotal</span><strong>$149.00</strong></div>
                <div><span>Tax</span><strong>$11.92</strong></div>
                <div><span>Total</span><strong>$160.92</strong></div>
              </div>
            </div>
          </div>

          <div class="dev-footer">
            <div class="df-head">
              <span class="df-title">SNAPPAGE DEV CONTEXT</span>
              <span class="df-badge">2 CONSOLE ERRORS</span>
            </div>
            <div class="df-meta mono">
              <div><span class="lbl">URL</span> https://staging.shop.dev/checkout?step=payment</div>
              <div><span class="lbl">CAPTURED</span> Nov 29, 2026, 20:14:22   ·   1440×900 @ 2x</div>
            </div>
            <div class="df-box mono">
              <div class="df-box-hdr">RECENT ERRORS (SHOWING 2 OF 2)</div>
              <div class="err-line">[ERROR] POST https://api.staging.shop.dev/v1/intent 502 (Bad Gateway)</div>
              <div class="err-line">[UNHANDLED] TypeError: Cannot read properties of undefined (reading 'clientSecret')</div>
            </div>
          </div>
        </div>
      </main>
      </div>
    </div>
    `,
    `
    .frame-outer { width: 1280px; height: 800px; display: flex; flex-direction: column; background: #101010; }
    .callout-bar {
      height: 52px; padding: 0 28px; background: #0f0f0f; color: #fafafa;
      display: flex; align-items: center; justify-content: center; gap: 12px;
      border-bottom: 1px solid #262626; flex-shrink: 0;
    }
    .callout-pill { font-size: 10.5px; font-weight: 700; letter-spacing: 0.08em; padding: 3px 9px; border-radius: 999px; background: #fafafa; color: #121212; }
    .callout-text { font-size: 15px; font-weight: 600; letter-spacing: -0.01em; color: #f5f5f5; }
    .shell { width: 1280px; flex: 1; display: flex; flex-direction: column; background: #1c1c1c; color: #f5f5f5; position: relative; overflow: hidden; }
    .topbar { height: 52px; padding: 0 16px; background: #161616; border-bottom: 1px solid #2e2e2e; display: flex; align-items: center; justify-content: space-between; }
    .brand-group { display: flex; align-items: center; gap: 10px; }
    .logo-box { width: 30px; height: 30px; border-radius: 8px; background: #f2f2f2; color: #161616; padding: 6px; }
    .title-row { font-size: 13px; }
    .meta { font-size: 11px; color: #8c8c8c; }
    .cap-btn { margin-left: 8px; font-size: 12px; padding: 6px 10px; border-radius: 8px; background: #222222; border: 1px solid #333333; color: #d4d4d4; }
    .muted { color: #737373; }
    .actions-group { display: flex; align-items: center; gap: 6px; }
    .icon-chip { width: 30px; height: 30px; display: flex; align-items: center; justify-content: center; border-radius: 7px; font-size: 14px; color: #b5b5b5; }
    .sep { width: 1px; height: 18px; background: #303030; margin: 0 4px; }
    .btn-sec { padding: 6px 11px; border-radius: 8px; font-size: 12px; font-weight: 500; background: #242424; border: 1px solid #383838; color: #f5f5f5; }
    .active-pdf { border-color: #737373; background: #2d2d2d; }
    .btn-pri { padding: 6px 12px; border-radius: 8px; font-size: 12px; font-weight: 600; background: #f4f4f4; color: #161616; }

    .pdf-menu {
      position: absolute; top: 56px; right: 16px; width: 230px; padding: 6px;
      border-radius: 10px; background: #242424; border: 1px solid #3d3d3d;
      box-shadow: 0 18px 40px rgba(0,0,0,0.45); z-index: 10;
    }
    .menu-item { padding: 9px 10px; border-radius: 7px; display: flex; flex-direction: column; gap: 2px; }
    .active-item { background: #303030; }
    .menu-item strong { font-size: 12px; color: #f5f5f5; }
    .menu-item span { font-size: 10.5px; color: #a3a3a3; }

    .workspace {
      flex: 1; padding: 36px 56px; display: flex; justify-content: center; align-items: center;
      background-color: #1f1f1f;
      background-image: radial-gradient(#303030 1px, transparent 1px);
      background-size: 18px 18px;
    }
    .page-frame {
      width: 960px; border-radius: 12px; overflow: hidden;
      outline: 1px solid rgba(255,255,255,0.12);
      box-shadow: 0 28px 64px rgba(0,0,0,0.5);
    }
    .page-top { background: #ffffff; color: #171717; padding: 34px 36px; }
    .pill-tag { display: inline-block; font-size: 10.5px; font-weight: 700; letter-spacing: 0.08em; padding: 4px 8px; border-radius: 6px; background: #f0f0f0; color: #525252; margin-bottom: 10px; }
    .order-summary h3 { font-size: 22px; font-weight: 700; margin-bottom: 18px; }
    .summary-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; padding: 16px; border-radius: 10px; background: #fafafa; border: 1px solid #e5e5e5; }
    .summary-grid span { display: block; font-size: 11px; color: #737373; margin-bottom: 4px; }
    .summary-grid strong { font-size: 18px; }

    .dev-footer { background: #121212; border-top: 1px solid #2e2e2e; padding: 26px 32px; }
    .df-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
    .df-title { font-size: 13px; font-weight: 700; letter-spacing: 0.04em; color: #f5f5f5; }
    .df-badge { font-family: ui-monospace, monospace; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 6px; background: #3f1717; border: 1px solid #991b1b; color: #fca5a5; }
    .df-meta { font-size: 12.5px; color: #e5e5e5; display: flex; flex-direction: column; gap: 6px; margin-bottom: 16px; }
    .lbl { display: inline-block; width: 92px; color: #8c8c8c; font-size: 11px; }
    .df-box { background: #191919; border: 1px solid #2a2a2a; border-radius: 8px; padding: 14px 16px; }
    .df-box-hdr { font-size: 10.5px; font-weight: 700; color: #a3a3a3; margin-bottom: 10px; }
    .err-line { font-size: 12px; color: #fca5a5; line-height: 1.65; }
    `,
  );
}

function sceneStickyComparison() {
  return wrapHtml(
    `
    <div class="wrap">
      <div class="header">
        <div class="badge">FULL-PAGE SCROLLING SCREENSHOT · FREE &amp; 100% LOCAL</div>
        <h1>Zero repeating sticky headers or floating widgets.</h1>
      </div>

      <div class="cols">
        <div class="col">
          <div class="col-label bad">✕ Typical Full-Page Captures</div>
          <div class="mock-page">
            <div class="sticky-nav">ACME · Features · Pricing · Sign In</div>
            <div class="content-block">Hero Section — Product Overview</div>
            <div class="sticky-nav repeated">ACME · Features · Pricing · Sign In <span>Repeated!</span></div>
            <div class="content-block">Pricing Tier Breakdown</div>
            <div class="sticky-nav repeated">ACME · Features · Pricing · Sign In <span>Repeated!</span></div>
            <div class="content-block">Customer Case Studies</div>
          </div>
        </div>

        <div class="col">
          <div class="col-label good">✓ SnapPage Clean Stitch</div>
          <div class="mock-page clean">
            <div class="sticky-nav">ACME · Features · Pricing · Sign In</div>
            <div class="content-block">Hero Section — Product Overview</div>
            <div class="content-block">Interactive Architecture Diagram</div>
            <div class="content-block">Pricing Tier Breakdown</div>
            <div class="content-block">Security &amp; Compliance Matrix</div>
            <div class="content-block">Customer Case Studies</div>
          </div>
        </div>
      </div>
    </div>
    `,
    `
    .wrap { width: 1280px; height: 800px; padding: 48px 64px; background: #f4f4f4; color: #171717; display: flex; flex-direction: column; gap: 30px; }
    .header { text-align: center; }
    .badge { display: inline-block; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; padding: 4px 10px; border-radius: 999px; background: #171717; color: #fafafa; margin-bottom: 10px; }
    .header h1 { font-size: 32px; letter-spacing: -0.025em; }
    .cols { flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 36px; }
    .col { display: flex; flex-direction: column; gap: 12px; }
    .col-label { font-size: 14px; font-weight: 700; padding: 8px 14px; border-radius: 9px; text-align: center; }
    .col-label.bad { background: #fee2e2; color: #991b1b; border: 1px solid #fecaca; }
    .col-label.good { background: #171717; color: #fafafa; }
    .mock-page {
      flex: 1; background: #ffffff; border-radius: 12px; border: 1px solid #d4d4d4;
      padding: 18px; display: flex; flex-direction: column; gap: 12px;
      box-shadow: 0 14px 36px rgba(0,0,0,0.08);
    }
    .sticky-nav {
      padding: 12px 16px; border-radius: 8px; background: #171717; color: #fafafa;
      font-size: 12.5px; font-weight: 600; display: flex; justify-content: space-between; align-items: center;
    }
    .sticky-nav.repeated { background: #dc2626; }
    .sticky-nav.repeated span { font-size: 10.5px; background: rgba(255,255,255,0.22); padding: 2px 7px; border-radius: 4px; }
    .content-block {
      flex: 1; border-radius: 8px; background: #f6f6f6; border: 1px solid #e5e5e5;
      display: flex; align-items: center; padding: 0 18px; font-size: 13.5px; font-weight: 500; color: #404040;
    }
    `,
  );
}

function sceneExportsPrivacy() {
  return wrapHtml(
    `
    <div class="wrap">
      <div class="header">
        <div class="badge">FLEXIBLE LOCAL EXPORTS · ZERO CLOUD</div>
        <h1>Save webpages as PNG or PDF — 100% offline.</h1>
        <p class="sub">No accounts, no watermarks, no tracking, and no broad website permissions.</p>
      </div>

      <div class="grid">
        <div class="card">
          <div class="card-tag">CLIPBOARD</div>
          <h2>One-Click Copy</h2>
          <p>Paste crisp full-resolution screenshots directly into Slack, Jira, Linear, GitHub issues, or docs.</p>
          <div class="preview-chip mono">Copied · 1440 × 3840 px</div>
        </div>

        <div class="card">
          <div class="card-tag">LOSSLESS IMAGE</div>
          <h2>Download PNG</h2>
          <p>Export pixel-accurate PNG files with permanent Gaussian blur redactions and clean vector annotations.</p>
          <div class="preview-chip mono">snappage-billing-2026.png</div>
        </div>

        <div class="card">
          <div class="card-tag">PRINT READY</div>
          <h2>Paginated A4 PDF</h2>
          <p>Automatically splits tall web captures across standard A4 pages for invoices, receipts, and reports.</p>
          <div class="preview-chip mono">A4 Multi-Page · Print Ready</div>
        </div>

        <div class="card">
          <div class="card-tag">UNINTERRUPTED</div>
          <h2>Single Continuous PDF</h2>
          <p>Keep entire landing pages or documentation threads on one seamless vertical PDF sheet with zero page breaks.</p>
          <div class="preview-chip mono">1 Continuous Sheet · Full Width</div>
        </div>
      </div>

      <div class="trust-bar">
        <div class="trust-item"><strong>✓ Free Forever</strong><span>No paywalled PDF or blur tools</span></div>
        <div class="trust-sep"></div>
        <div class="trust-item"><strong>✓ Zero Uploads</strong><span>Every pixel stays in your browser</span></div>
        <div class="trust-sep"></div>
        <div class="trust-item"><strong>✓ No Login Required</strong><span>Install and capture in one click</span></div>
        <div class="trust-sep"></div>
        <div class="trust-item"><strong>✓ Minimal Permissions</strong><span>Only active tab on click</span></div>
      </div>
    </div>
    `,
    `
    .wrap {
      width: 1280px; height: 800px; padding: 52px 68px;
      background: linear-gradient(180deg, #f6f6f6 0%, #ececec 100%);
      color: #171717; display: flex; flex-direction: column; justify-content: space-between;
    }
    .header { text-align: center; }
    .badge {
      display: inline-block; font-size: 11px; font-weight: 700; letter-spacing: 0.08em;
      padding: 4px 11px; border-radius: 999px; background: #171717; color: #fafafa; margin-bottom: 12px;
    }
    .header h1 { font-size: 36px; letter-spacing: -0.03em; margin-bottom: 8px; }
    .sub { font-size: 16px; color: #525252; }

    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 22px; margin: 24px 0; flex: 1; }
    .card {
      background: #ffffff; border: 1px solid #dedede; border-radius: 16px;
      padding: 26px 28px; display: flex; flex-direction: column; justify-content: space-between;
      box-shadow: 0 12px 30px rgba(0,0,0,0.05);
    }
    .card-tag {
      display: inline-block; align-self: flex-start;
      font-size: 10.5px; font-weight: 700; letter-spacing: 0.08em;
      padding: 4px 9px; border-radius: 6px; background: #f2f2f2; color: #525252;
      border: 1px solid #e5e5e5; margin-bottom: 10px;
    }
    .card h2 { font-size: 21px; font-weight: 700; letter-spacing: -0.02em; margin-bottom: 8px; }
    .card p { font-size: 14px; line-height: 1.5; color: #525252; margin-bottom: 16px; }
    .preview-chip {
      align-self: flex-start; font-size: 12px; padding: 6px 11px; border-radius: 8px;
      background: #171717; color: #fafafa;
    }

    .trust-bar {
      background: #141414; color: #fafafa; border-radius: 14px; padding: 18px 28px;
      display: flex; align-items: center; justify-content: space-between; gap: 18px;
    }
    .trust-item { display: flex; flex-direction: column; gap: 2px; }
    .trust-item strong { font-size: 13.5px; color: #fafafa; }
    .trust-item span { font-size: 12px; color: #a3a3a3; }
    .trust-sep { width: 1px; height: 30px; background: #2e2e2e; }
    `,
  );
}

function scenePromoSmall() {
  return wrapHtml(
    `
    <div class="tile">
      <div class="top">
        <div class="icon">${BRAND_MARK_SVG}</div>
        <span class="tag">FREE · 100% LOCAL</span>
      </div>
      <div class="text">
        <h1>SnapPage</h1>
        <p>Clean full-page screenshots, blur &amp; PDF — offline.</p>
      </div>
      <div class="chips">
        <span>No Sticky Repeats</span>
        <span>QA Context</span>
        <span>PNG / PDF</span>
      </div>
    </div>
    `,
    `
    .tile {
      width: 440px; height: 280px; padding: 28px;
      background: linear-gradient(145deg, #121212 0%, #242424 100%);
      color: #fafafa; display: flex; flex-direction: column; justify-content: space-between;
    }
    .top { display: flex; justify-content: space-between; align-items: center; }
    .icon { width: 42px; height: 42px; border-radius: 11px; background: #fafafa; color: #121212; padding: 8px; }
    .tag { font-size: 10.5px; font-weight: 700; letter-spacing: 0.08em; padding: 4px 9px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.22); color: #e5e5e5; }
    h1 { font-size: 32px; font-weight: 700; letter-spacing: -0.03em; margin-bottom: 6px; }
    p { font-size: 14px; color: #b5b5b5; line-height: 1.4; }
    .chips { display: flex; gap: 7px; flex-wrap: wrap; }
    .chips span { font-size: 11px; padding: 4px 9px; border-radius: 6px; background: rgba(255,255,255,0.09); border: 1px solid rgba(255,255,255,0.14); color: #e5e5e5; }
    `,
  );
}

function scenePromoMarquee() {
  return wrapHtml(
    `
    <div class="marquee">
      <div class="left">
        <div class="brand">
          <div class="icon">${BRAND_MARK_SVG}</div>
          <span>SNAPPAGE · FREE &amp; 100% LOCAL</span>
        </div>
        <h1>Full-page screenshots,<br/>without the clutter.</h1>
        <p>Clean scrolling screen capture that hides repeating sticky headers, attaches QA console errors, blurs sensitive data, and saves PNG or PDF offline.</p>
        <div class="pills">
          <span>No Sticky Repeats</span>
          <span>Blur Redaction</span>
          <span>QA Dev Context</span>
          <span>Zero Cloud Tracking</span>
        </div>
      </div>

      <div class="right">
        <div class="mock-card">
          <div class="mc-top">
            <div class="mc-tools">
              <span class="mc-dot"></span>
              <strong>SnapPage Editor</strong>
              <span class="mc-tool">Crop</span>
              <span class="mc-tool">Box</span>
              <span class="mc-tool active">Blur</span>
            </div>
            <span class="mc-exports">Copy · PNG · PDF</span>
          </div>
          <div class="mc-canvas">
            <div class="mc-page">
              <div class="mc-nav">
                <span class="mc-brand">ACME CLOUD</span>
                <span class="mc-nav-pill">Billing &amp; Keys</span>
              </div>
              <div class="mc-grid">
                <div class="mc-stat">
                  <div class="mc-lbl">CYCLE TOTAL</div>
                  <div class="mc-val tabular">$428.00</div>
                  <div class="mc-redbox"></div>
                </div>
                <div class="mc-stat">
                  <div class="mc-lbl">PRIMARY EMAIL</div>
                  <div class="mc-redact-wrap">
                    <span class="mc-val-sm">ops@acme.dev</span>
                    <span class="mc-blur-patch"></span>
                  </div>
                </div>
              </div>
              <div class="mc-keyrow">
                <div>
                  <div class="mc-lbl">LIVE API KEY</div>
                  <div class="mc-redact-wrap">
                    <span class="mono mc-key">acme_key_98f7a6d5c4b3a2910e8f</span>
                    <span class="mc-blur-patch"></span>
                  </div>
                </div>
                <span class="mc-ok">Active</span>
              </div>
            </div>
            <div class="mc-footer mono">
              <div class="mc-foot-row">
                <span class="mc-foot-title">SNAPPAGE DEV CONTEXT</span>
                <span class="mc-err-badge">2 CONSOLE ERRORS</span>
              </div>
              <div class="mc-err-text">[ERROR] POST /v1/intent 502 (Bad Gateway)</div>
            </div>
          </div>
        </div>
      </div>
    </div>
    `,
    `
    .marquee {
      width: 1400px; height: 560px; padding: 52px 68px;
      background: linear-gradient(135deg, #101010 0%, #222222 100%);
      color: #fafafa; display: grid; grid-template-columns: 1.08fr 0.92fr; gap: 48px; align-items: center;
    }
    .brand { display: flex; align-items: center; gap: 12px; margin-bottom: 20px; font-size: 12px; font-weight: 700; letter-spacing: 0.1em; color: #b5b5b5; }
    .icon { width: 38px; height: 38px; border-radius: 10px; background: #fafafa; color: #101010; padding: 7px; }
    h1 { font-size: 52px; line-height: 1.08; letter-spacing: -0.03em; margin-bottom: 18px; }
    p { font-size: 17px; line-height: 1.55; color: #c4c4c4; max-width: 580px; margin-bottom: 26px; }
    .pills { display: flex; flex-wrap: wrap; gap: 10px; }
    .pills span { font-size: 12.5px; font-weight: 500; padding: 7px 13px; border-radius: 8px; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.16); color: #f5f5f5; }

    .mock-card {
      background: #181818; border: 1px solid rgba(255,255,255,0.16); border-radius: 16px;
      padding: 14px; box-shadow: 0 30px 70px rgba(0,0,0,0.55);
    }
    .mc-top { display: flex; justify-content: space-between; align-items: center; font-size: 11.5px; color: #d4d4d4; padding-bottom: 11px; border-bottom: 1px solid rgba(255,255,255,0.1); margin-bottom: 12px; }
    .mc-tools { display: flex; align-items: center; gap: 7px; }
    .mc-dot { width: 8px; height: 8px; border-radius: 50%; background: #fafafa; }
    .mc-tool { font-size: 10.5px; padding: 2px 7px; border-radius: 5px; background: #262626; color: #a3a3a3; }
    .mc-tool.active { background: #fafafa; color: #141414; font-weight: 600; }
    .mc-exports { font-size: 11px; color: #a3a3a3; }

    .mc-canvas { background: #ffffff; border-radius: 10px; overflow: hidden; display: flex; flex-direction: column; color: #171717; }
    .mc-page { padding: 16px 18px 18px; display: flex; flex-direction: column; gap: 12px; }
    .mc-nav { display: flex; justify-content: space-between; align-items: center; padding-bottom: 10px; border-bottom: 1px solid #ececec; }
    .mc-brand { font-size: 11px; font-weight: 700; letter-spacing: 0.08em; color: #171717; }
    .mc-nav-pill { font-size: 10.5px; font-weight: 600; padding: 3px 9px; border-radius: 999px; background: #f2f2f2; color: #404040; }

    .mc-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .mc-stat { position: relative; background: #fafafa; border: 1px solid #e5e5e5; border-radius: 9px; padding: 12px 14px; }
    .mc-lbl { font-size: 9.5px; font-weight: 700; letter-spacing: 0.06em; color: #737373; margin-bottom: 5px; }
    .mc-val { font-size: 21px; font-weight: 700; color: #171717; }
    .mc-val-sm { font-size: 13px; font-weight: 600; color: #171717; }
    .mc-redbox { position: absolute; inset: 5px; border: 3px solid #dc2626; border-radius: 6px; }

    .mc-redact-wrap { position: relative; display: inline-block; }
    .mc-blur-patch {
      position: absolute; inset: -3px -5px; border-radius: 4px;
      backdrop-filter: blur(7px); -webkit-backdrop-filter: blur(7px);
      background: rgba(110, 110, 110, 0.22);
      outline: 1.5px solid rgba(23, 23, 23, 0.45);
    }

    .mc-keyrow { display: flex; justify-content: space-between; align-items: center; padding: 11px 14px; border-radius: 9px; border: 1px solid #e5e5e5; background: #fcfcfc; }
    .mc-key { font-size: 11.5px; color: #404040; }
    .mc-ok { font-size: 10.5px; font-weight: 600; padding: 3px 8px; border-radius: 999px; background: #efefef; color: #262626; }

    .mc-footer { background: #121212; color: #d4d4d4; padding: 13px 18px; border-top: 1px solid #2b2b2b; display: flex; flex-direction: column; gap: 6px; }
    .mc-foot-row { display: flex; justify-content: space-between; align-items: center; }
    .mc-foot-title { font-size: 10.5px; font-weight: 700; letter-spacing: 0.05em; color: #f5f5f5; }
    .mc-err-badge { font-size: 9.5px; font-weight: 700; padding: 2px 7px; border-radius: 4px; background: #3f1717; border: 1px solid #991b1b; color: #fca5a5; }
    .mc-err-text { font-size: 11px; color: #fca5a5; }
    `,
  );
}

const ASSETS = [
  {
    name: 'screenshot-1-sticky-headers.png',
    width: 1280,
    height: 800,
    html: sceneStickyComparison(),
    docsName: 'sticky-comparison.png',
  },
  {
    name: 'screenshot-2-editor-annotate.png',
    width: 1280,
    height: 800,
    html: sceneEditorAnnotate(),
    docsName: 'editor-light.png',
  },
  {
    name: 'screenshot-3-dev-context-qa.png',
    width: 1280,
    height: 800,
    html: sceneDevContextDark(),
    docsName: 'editor-dark.png',
  },
  {
    name: 'screenshot-4-popup-capture.png',
    width: 1280,
    height: 800,
    html: scenePopupCapture(),
    docsName: 'popup-light.png',
  },
  {
    name: 'screenshot-5-exports-privacy.png',
    width: 1280,
    height: 800,
    html: sceneExportsPrivacy(),
    docsName: 'exports-privacy.png',
  },
  {
    name: 'promo-small-440x280.png',
    width: 440,
    height: 280,
    html: scenePromoSmall(),
  },
  {
    name: 'promo-marquee-1400x560.png',
    width: 1400,
    height: 560,
    html: scenePromoMarquee(),
  },
];

function main() {
  const chrome = findChrome();
  fs.mkdirSync(STORE_DIR, { recursive: true });
  fs.mkdirSync(DOCS_ASSETS_DIR, { recursive: true });

  for (const existing of fs.readdirSync(STORE_DIR)) {
    if (existing.endsWith('.png')) {
      fs.rmSync(path.join(STORE_DIR, existing));
    }
  }

  if (!fs.existsSync(ICON_SRC)) {
    throw new Error(`Missing source icon at ${ICON_SRC}`);
  }
  fs.copyFileSync(ICON_SRC, path.join(STORE_DIR, 'store-icon-128x128.png'));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'snappage-assets-'));
  try {
    for (const asset of ASSETS) {
      const htmlPath = path.join(tmpDir, `${asset.name}.html`);
      const rawPngPath = path.join(tmpDir, `raw-${asset.name}`);
      const outPath = path.join(STORE_DIR, asset.name);

      fs.writeFileSync(htmlPath, asset.html, 'utf8');
      execFileSync(
        chrome,
        [
          '--headless=new',
          '--disable-gpu',
          '--hide-scrollbars',
          '--no-first-run',
          '--no-default-browser-check',
          '--force-device-scale-factor=1',
          `--window-size=${asset.width},${asset.height}`,
          `--screenshot=${rawPngPath}`,
          `file://${htmlPath}`,
        ],
        { stdio: 'pipe' },
      );

      convertPngToRgb24(rawPngPath, outPath);
      if (asset.docsName) {
        fs.copyFileSync(outPath, path.join(DOCS_ASSETS_DIR, asset.docsName));
      }
      console.log(`Generated ${asset.name} (${asset.width}x${asset.height}, 24-bit RGB)`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
