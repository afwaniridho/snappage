# Security Policy

## Local-First Security Architecture

SnapPage runs **100% locally inside your browser**:
- Zero external API calls, zero telemetry, and zero remotely hosted code.
- Minimal Manifest V3 permissions (`activeTab`, `scripting`, `offscreen`, `storage`) with no `<all_urls>` host permission.
- Captured screenshots, console snapshots, and pixel-level blur redactions never leave IndexedDB or your local export downloads.
- All UI surfaces run inside isolated extension contexts with strict MV3 CSP enforcement.

## Reporting a Vulnerability

If you discover a security or privacy issue (such as unsafe DOM injection, redaction leakage in exported PNG/PDF output, or unintended permission exposure), please **do not** open a public issue with exploit details.

Instead, email **zikrurridhoafwani@outlook.com** or submit a private GitHub Security Advisory with:
- A clear description of the vulnerability and affected files
- Steps to reproduce or a minimal proof of concept
- Suggested mitigation (if known)

We will acknowledge reports within 72 hours and coordinate a fix prior to public disclosure.
