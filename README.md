<div align="center">
  <img src="public/icons/icon-128.png" alt="SnapPage full-page screenshot extension logo" width="88" height="88" />
  <h1>SnapPage</h1>
  <p><strong>Privacy-first full-page screenshot &amp; local annotation extension — zero repeating sticky headers, built-in blur redaction, QA console context &amp; PNG/PDF export.</strong></p>

  <p>
    <a href="https://github.com/afwaniridho/snappage/actions/workflows/ci.yml">
      <img src="https://img.shields.io/github/actions/workflow/status/afwaniridho/snappage/ci.yml?branch=main&label=CI&style=flat-square" alt="CI Status" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/license-MIT-171717.svg?style=flat-square" alt="MIT License" />
    </a>
    <img src="https://img.shields.io/badge/Manifest-V3-262626.svg?style=flat-square" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/Privacy-100%25%20Local-171717.svg?style=flat-square" alt="100% Local Privacy" />
    <img src="https://img.shields.io/badge/Browsers-Chrome%20%7C%20Edge%20%7C%20Brave%20%7C%20Arc%20%7C%20Firefox-404040.svg?style=flat-square" alt="Supported Browsers" />
  </p>

  <p>
    <a href="https://afwaniridho.github.io/snappage/">Website</a> &middot;
    <a href="#quick-start">Quick Start</a> &middot;
    <a href="#why-snappage">Why SnapPage</a> &middot;
    <a href="#how-it-works">Architecture</a> &middot;
    <a href="PRIVACY.md">Privacy Policy</a>
  </p>
</div>

---

**SnapPage** is an open-source, 100% local-first Manifest V3 browser extension for **full-page screenshots, QA bug capture, redaction, and clean PNG/PDF exports**. Built with **React 19, TypeScript, Vite 8, CRXJS, and Tailwind CSS v4**, it replaces bloated, tracking-heavy screenshot tools with automatic sticky-header suppression, an optional QA Dev Context footer, irreversible pixel-level blur redaction, and cross-browser Chromium + Firefox builds.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/editor-dark.png" />
    <img src="docs/assets/editor-light.png" alt="SnapPage Local Editor showing highlight box, arrow, blur redaction, and export toolbar" width="100%" />
  </picture>
</p>

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/popup-light.png" alt="SnapPage Popup — Full Page, Visible Area, Select Area, and Include Dev Context" />
      <br />
      <sub><strong>Capture Popup:</strong> Full Page (<code>⌥⇧P</code>), Visible, or Custom Area with Dev Context &amp; Sticky Header controls</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/sticky-comparison.png" alt="SnapPage Sticky Header Suppression Comparison" />
      <br />
      <sub><strong>Sticky Header Fix:</strong> Keeps top navbars on frame 0 only instead of repeating across every stitched frame</sub>
    </td>
  </tr>
</table>

---

## Why SnapPage?

Most full-page screenshot extensions clutter tall captures with repeated sticky headers, omit debugging context for QA/engineering workflows, lock basic annotations or PDF export behind paywalls, or send telemetry off-device.

| Capability | Typical Screenshot Extensions | **SnapPage** |
| :--- | :--- | :--- |
| **Sticky &amp; Fixed Headers** | Repeat on every scrolled frame | **Suppressed automatically after frame 0 and restored cleanly** |
| **App-Shell Scroll Containers** | Fails when `body` isn't the scroller | **Detects dominant inner scroll panes automatically** |
| **QA / Dev Bug Context** | Screenshot only; separate log copy-paste | **Optional footer with URL, timestamp, DPR &amp; `console.error` logs** |
| **Sensitive Data Redaction** | Missing or paywalled | **Click or drag to apply CSS blur; baked permanently into exports** |
| **Annotations &amp; Crop** | Basic or subscription-gated | **Interactive 8-handle crop, boxes, arrows, undo/redo (`⌘/Ctrl+Z`)** |
| **PDF Export Layouts** | Cuts content awkwardly across pages | **Choose Paginated A4 PDF or Single Continuous Page** |
| **Permissions &amp; Privacy** | Broad host access or analytics | **Minimal MV3 permissions (`activeTab`), zero external requests** |
| **Cross-Browser** | Chrome-only | **Dedicated Chromium MV3 &amp; Firefox MV3 builds** |

---

## Key Features

- **Clean Full-Page, Visible &amp; Area Capture:** Auto-scrolls long pages (including single-page app inner scroll containers), captures the visible viewport, or launches a precision drag selector with live pixel dimensions (`Alt+Shift+P` shortcut for instant full-page capture).
- **Automatic Sticky &amp; Fixed Element Handling:** Identifies `position: fixed` and `position: sticky` elements, hides bottom-floating overlays immediately, keeps top headers on frame 0 only, and restores every element's original inline styles after capture.
- **Offscreen Canvas Stitching + IndexedDB Vault:** Streams frames sequentially to a dedicated MV3 Offscreen document on Chromium (avoiding service-worker limits) with automatic large-canvas safety scaling and an in-editor fallback for Firefox.
- **QA &amp; Developer Context Footer:** Enable **Include Dev Context** to attach an error-collector hook in the active tab and append a crisp monochrome footer showing the URL, timestamp, viewport/DPR, and captured `console.error` / `unhandledrejection` logs.
- **Local Monochrome Editor:** Preview at full resolution, zoom or fit to width, crop with rule-of-thirds guides, draw customizable boxes and arrows, click or drag to blur-redact sensitive text, browse your last 20 local captures, and switch between `System`, `Light`, and `Dark` themes.
- **Lossless Clipboard, PNG &amp; PDF Exports:** Copy directly to clipboard, download timestamped PNGs, or export via `jsPDF` as either a **Paginated A4 PDF** or a **Single Continuous PDF**.

### Editor Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Alt+Shift+P` | Capture full page from any tab |
| `V` / `C` / `R` / `A` / `B` | Select / Crop / Box / Arrow / Redact Blur |
| `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z` | Undo / Redo |
| `Delete` or `Backspace` | Delete selected annotation |
| `Enter` / `Esc` | Apply crop / Cancel or deselect |
| `+` / `-` / `0` | Zoom in / Zoom out / Reset to 100% |

---

## Quick Start

### Install from Releases (Easiest)
Download the latest Chromium or Firefox archive from [GitHub Releases](https://github.com/afwaniridho/snappage/releases), extract it, and load it using the browser steps below.

### Build from Source

**Prerequisites:** [Node.js 22+](https://nodejs.org/) and [pnpm 10+](https://pnpm.io/)

```bash
git clone https://github.com/afwaniridho/snappage.git
cd snappage
pnpm install
pnpm run build          # Builds Chromium MV3 -> dist/
pnpm run build:firefox  # Builds Firefox MV3  -> dist-firefox/
```

#### Chrome / Edge / Brave / Arc
1. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `snappage/dist`.
4. Pin **SnapPage** to your toolbar and click it on any webpage (or press `Alt+Shift+P`).

#### Firefox
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and select `snappage/dist-firefox/manifest.json`.

---

## How It Works

```mermaid
flowchart TD
    Popup["Popup UI / Shortcut (Alt+Shift+P)"] --> SW["MV3 Service Worker (State Lock + Rate-Limited captureVisibleTab)"]
    SW -->|"Inject & Scroll + Sticky Fix"| Content["Content Script (capture.ts / area-select.ts)"]
    SW -->|"Optional MAIN-World Hook"| Hook["Console Error Collector (console-hook.ts)"]
    SW -->|"Stream Frames (Chromium)"| Offscreen["MV3 Offscreen Stitcher (offscreen.ts)"]
    SW -.->|"Fallback (Firefox)"| Editor
    Offscreen -->|"Save PNG + Thumbnail"| IDB["Local IndexedDB Vault (snappage-db)"]
    IDB --> Editor["Local React Editor (Crop, Box, Arrow, Blur Redact, PNG/PDF)"]
```

### Project Structure

```text
snappage/
├── manifest.config.ts          # Dual Chromium & Firefox MV3 manifest definition
├── vite.config.ts              # Vite 8 + CRXJS + Tailwind v4 + CSS polyfill inline plugin
├── src/
│   ├── background/
│   │   └── service-worker.ts   # Rate-limited capture coordinator & offscreen lifecycle
│   ├── content/
│   │   ├── capture.ts          # Scroll container detection & sticky/fixed suppression
│   │   ├── area-select.ts      # Closed Shadow DOM custom area selector
│   │   └── console-hook.ts     # Self-contained MAIN-world console.error collector
│   ├── offscreen/              # MV3 Offscreen canvas stitching document
│   ├── lib/
│   │   ├── stitcher.ts         # StreamingStitcher & monochrome Dev Context footer
│   │   ├── canvasExport.ts     # Irreversible blur redaction, PNG & jsPDF export
│   │   ├── captureStore.ts     # IndexedDB persistence (capped at 20 local captures)
│   │   └── domUtils.ts         # Formatting & filename utilities
│   ├── popup/                  # 336px capture popup UI
│   ├── editor/                 # Full-tab React annotation, crop & export workspace
│   └── styles/theme.css        # Monochrome OKLCH light/dark design system
├── docs/                       # GitHub Pages SEO site, privacy.html & screenshots
├── store-assets/               # Chrome Web Store 24-bit RGB screenshots & promo tiles
├── scripts/                    # Icon, store-asset & ZIP packaging scripts
└── tests/                      # Vitest unit test suite
```

---

## Privacy & Permissions

SnapPage makes **zero external network requests** and contains **zero analytics or telemetry**.

| Permission | Why It Is Requested |
| :--- | :--- |
| `activeTab` | Grants temporary access to the active tab **only** when you click SnapPage or press `Alt+Shift+P` (no broad `<all_urls>` access). |
| `scripting` | Injects the scroll/sticky-header helper, area selector overlay, and optional error collector on user action. |
| `offscreen` | Runs canvas frame stitching in an offscreen document on Chromium so background memory stays minimal. |
| `storage` | Stores your toggle states, theme preference, and transient capture progress locally on your device. |

See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md) for full details.

---

## FAQ

<details>
<summary><strong>Does SnapPage work on internal dashboards with nested scrollbars?</strong></summary>

Yes. When `document.scrollingElement` does not scroll, SnapPage automatically scans for the dominant scrollable `main` or container pane covering the viewport and scrolls that container cleanly.
</details>

<details>
<summary><strong>Is blur redaction safe for sharing sensitive screenshots?</strong></summary>

Yes. Inside the live editor, blur boxes remain editable overlays; when you click **Copy**, **Export PNG**, or **PDF**, SnapPage crops, blurs, and bakes the redacted pixels permanently into the exported file.
</details>

<details>
<summary><strong>How do I clear all screenshots stored by SnapPage?</strong></summary>

Open the Editor, click **Captures** in the top bar, and choose **Clear All Local Captures** (or uninstall the extension to erase IndexedDB completely).
</details>

---

## Development & Packaging Scripts

```bash
pnpm run typecheck     # Strict TypeScript check
pnpm test              # Run Vitest unit tests
pnpm run build         # Build Chromium MV3 -> dist/
pnpm run build:firefox # Build Firefox MV3  -> dist-firefox/
pnpm run zip           # Build & package Chrome Web Store ZIP -> dist-packages/
pnpm run zip:firefox   # Build & package Firefox Add-ons ZIP  -> dist-packages/
pnpm run store-assets  # Regenerate 24-bit RGB store graphics & README screenshots
```

---

## Roadmap

- **v1.0 (Current):** Full-page/visible/area capture, sticky & fixed suppression, Offscreen canvas stitching, QA Dev Context footer, crop, boxes/arrows, click-or-drag blur redaction, Paginated A4 & Continuous PDF export, Chromium & Firefox MV3 builds.
- **v1.1:** Element-picker capture (hover any DOM block to capture just that component) and custom watermark/browser-frame export presets.
- **v1.2:** Text callout annotations and numbered step badges for bug reports & documentation.

---

## Contributing & License

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md) before opening a pull request.

Released under the [MIT License](LICENSE).
