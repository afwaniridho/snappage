# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.2] - 2026-12-03

### Added
- Bundled 10-language store metadata under `public/_locales/` (`en`, `es`, `pt_BR`, `de`, `fr`, `ja`, `ko`, `zh_CN`, `id`, `tr`) with automated character-limit validation during packaging.
- Added a first-install quick-start Welcome guide (`src/welcome/index.html`) covering toolbar pinning, keyboard shortcuts, and restricted browser pages.
- Added an optional, dismissible rating prompt in the local editor after 5 successful exports/copies with automatic Chrome Web Store and Firefox AMO review URL resolution.
- Added a 5th Chrome Web Store screenshot highlighting local Clipboard, PNG, Paginated A4 PDF, and Single Continuous PDF exports.

### Changed
- Upgraded store title (`SnapPage - Full Page Screenshot, Screen Capture & PDF`) and summary for stronger Chrome Web Store SEO.
- Fixed blur redaction label overlap on the editor store screenshot, upgraded the marquee promo graphic with a realistic editor preview, and lifted icon rim contrast for dark browser toolbars.
- Updated landing page metadata and links to point to the live Chrome Web Store listing.

## [1.0.1] - 2026-12-02

### Fixed
- Fixed an issue where **Visible Area** and **Select Area** captures completed without opening the editor tab.
- Clamped area-crop source bounds near viewport edges to prevent non-positive source dimensions.

### Changed
- Synced `manifest.config.ts` version directly with `package.json` as the single source of truth.
- Simplified the extension title to `SnapPage - Full Page Screenshot & Local Editor`.

## [1.0.0] - 2026-11-30

### Added
- Initial Chromium and Firefox MV3 release with full-page, visible-area, and custom area capture, automatic sticky/fixed header suppression, QA Dev Context footer, local annotation/crop/blur-redaction editor, and PNG/PDF export.

[1.0.2]: https://github.com/afwaniridho/snappage/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/afwaniridho/snappage/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/afwaniridho/snappage/releases/tag/v1.0.0
