# Contributing to SnapPage

Thank you for helping make **SnapPage** better! Bug fixes, sticky-header edge-case improvements, editor tools, accessibility refinements, tests, and documentation improvements are warmly welcome.

## Development Setup

### Prerequisites
- **Node.js** `22+`
- **pnpm** `10+`
- Chrome/Chromium/Edge/Brave or Firefox for testing unpacked builds

### Install & Run
```bash
git clone https://github.com/afwaniridho/snappage.git
cd snappage
pnpm install
pnpm run dev           # Vite + CRXJS HMR dev build -> dist/
pnpm run build:firefox # Firefox MV3 build -> dist-firefox/
```

To load unpacked in Chrome:
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select `snappage/dist`.

To load temporarily in Firefox:
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and select `snappage/dist-firefox/manifest.json`.

## Architecture Overview

- `manifest.config.ts` & `vite.config.ts` — Dual Chromium/Firefox Manifest V3 configuration and Vite + CRXJS build setup.
- `src/background/service-worker.ts` — Rate-limited capture coordinator, state lock, command handler, and offscreen/fallback router.
- `src/content/` — Scroll capture & sticky/fixed suppression (`capture.ts`), area selector Shadow DOM overlay (`area-select.ts`), and `MAIN`-world console error collector (`console-hook.ts`).
- `src/offscreen/` — Dedicated MV3 Offscreen canvas stitcher (`offscreen.ts`) avoiding service worker memory/time limits.
- `src/lib/` — Pure stitcher (`stitcher.ts`), PNG/PDF/blur exporter (`canvasExport.ts`), IndexedDB vault (`captureStore.ts`), and utilities (`domUtils.ts`).
- `src/popup/` & `src/editor/` — Monochrome OKLCH React 19 UIs.
- `tests/` — Vitest unit test suite.

## Quality Checks

Run all checks locally before opening a pull request:

```bash
pnpm run typecheck
pnpm test
pnpm run build
pnpm run build:firefox
```

## Pull Request Guidelines

1. Keep changes focused and add unit tests in `tests/` for pure utility, URL-guard, or stitching math changes.
2. Never add external network calls, analytics, telemetry, or `<all_urls>` host permissions. SnapPage is strictly 100% local.
3. Ensure `pnpm run typecheck`, `pnpm test`, `pnpm run build`, and `pnpm run build:firefox` pass cleanly.
