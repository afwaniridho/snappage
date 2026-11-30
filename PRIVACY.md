# Privacy Policy for SnapPage

**Last Updated:** 2026-11-29

SnapPage ("the extension") is built with a strict **100% local-first** privacy architecture. Every screenshot, annotation, redaction, and export is processed entirely on your device.

## What Data Is Stored Locally

When you actively capture or edit a webpage with SnapPage, the following data is stored **only on your device** in local browser storage (`IndexedDB` and `chrome.storage.local` / `chrome.storage.session`):

- **Captured Screenshots:** Stitched PNG image blobs, preview thumbnails, page title, page URL, viewport dimensions, device pixel ratio, and timestamp (up to the most recent 20 local captures).
- **Optional QA / Dev Context:** When you explicitly toggle **Include Dev Context** on, SnapPage captures a snapshot of recent `console.error`, uncaught `error`, and `unhandledrejection` messages from the active tab during capture and renders them into the footer of your local screenshot.
- **Preferences:** Your toggle states (**Include Dev Context**, **Hide Sticky Headers**) and editor theme preference (`System`, `Light`, or `Dark`).

## How Data Is Processed

- SnapPage activates **only** when you click the toolbar icon, start a capture from the popup, or press the capture keyboard shortcut (`Alt+Shift+P`).
- All scrolling, sticky-header suppression, canvas stitching, blur redaction, and PNG/PDF file generation occur completely offline inside your browser.
- SnapPage does **not** use `chrome.storage.sync`, so none of your screenshots, URLs, or settings are synced to Google or Mozilla servers.

## Third-Party Services & Data Sharing

- SnapPage does **not** collect personal data, analytics, telemetry, tracking cookies, or crash reports.
- SnapPage does **not** make any external network requests or communicate with any developer-operated or third-party servers.
- SnapPage does **not** sell, rent, or share any user data with third parties.

## Data Retention & Your Controls

Your local captures and preferences remain on your device until you remove them. At any time, you can:

- **Delete individual captures** inside the Editor's **Captures** drawer.
- **Erase all stored screenshots** via **Captures → Clear All Local Captures**.
- **Uninstall** SnapPage to permanently remove all extension data and IndexedDB storage from your browser.

## Changes to This Policy

If SnapPage's data practices ever change, this policy will be updated with a revised "Last Updated" date before any corresponding extension update is published.

## Contact

Questions about this privacy policy? Email **zikrurridhoafwani@outlook.com** or open an issue at https://github.com/afwaniridho/snappage/issues.
