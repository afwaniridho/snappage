import { describe, expect, it } from 'vitest';
import {
  buildExportFilename,
  formatBytes,
  getHostname,
  truncateMiddle,
} from '../src/lib/domUtils';
import { getStoreReviewUrl, isCapturableUrl } from '../src/shared/browser';
import { RATING_MILESTONE, shouldShowRatingPrompt } from '../src/shared/storage';

describe('domUtils', () => {
  it('formats byte sizes across B, KB, and MB ranges', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(25600)).toBe('25 KB');
    expect(formatBytes(1_572_864)).toBe('1.50 MB');
  });

  it('extracts hostnames and falls back gracefully on invalid URLs', () => {
    expect(getHostname('https://example.com/docs/intro')).toBe('example.com');
    expect(getHostname('not-a-valid-url')).toBe('not-a-valid-url');
    expect(getHostname('')).toBe('Untitled page');
  });

  it('builds sanitized export filenames with target extension', () => {
    const pngName = buildExportFilename('https://www.example.com/pricing?plan=pro', 'png');
    expect(pngName).toMatch(/^snappage-example\.com-pricing-\d{8}-\d{6}\.png$/);

    const pdfName = buildExportFilename('invalid', 'pdf');
    expect(pdfName).toMatch(/^snappage-snappage-\d{8}-\d{6}\.pdf$/);
  });

  it('truncates long strings from the middle', () => {
    expect(truncateMiddle('short', 10)).toBe('short');
    const out = truncateMiddle('abcdefghijklmnopqrstuvwxyz', 11);
    expect(out.length).toBeLessThanOrEqual(11);
    expect(out).toContain('…');
  });
});

describe('isCapturableUrl', () => {
  it('allows standard http, https, and file URLs', () => {
    expect(isCapturableUrl('https://github.com/afwaniridho/snappage')).toBe(true);
    expect(isCapturableUrl('http://localhost:5173/dashboard')).toBe(true);
    expect(isCapturableUrl('file:///Users/test/report.html')).toBe(true);
    expect(isCapturableUrl('https://chrome.google.com/about')).toBe(true);
  });

  it('blocks browser internal schemes and extension stores', () => {
    expect(isCapturableUrl(undefined)).toBe(false);
    expect(isCapturableUrl('')).toBe(false);
    expect(isCapturableUrl('chrome://extensions')).toBe(false);
    expect(isCapturableUrl('chrome-extension://abcdef/popup.html')).toBe(false);
    expect(isCapturableUrl('edge://settings')).toBe(false);
    expect(isCapturableUrl('about:debugging')).toBe(false);
    expect(isCapturableUrl('devtools://devtools/bundled/inspector.html')).toBe(false);
    expect(isCapturableUrl('https://chromewebstore.google.com/detail/foo/bar')).toBe(false);
    expect(isCapturableUrl('https://chrome.google.com/webstore/category/extensions')).toBe(false);
    expect(isCapturableUrl('https://addons.mozilla.org/en-US/firefox/')).toBe(false);
  });
});

describe('rating prompt & review url helpers', () => {
  it('resolves Chrome Web Store, Firefox AMO, and GitHub fallback review URLs', () => {
    const validChromeId = 'abcdefghijklmnopabcdefghijklmnop';
    expect(getStoreReviewUrl(validChromeId, 'Mozilla/5.0 Chrome/131.0.0.0')).toBe(
      `https://chromewebstore.google.com/detail/${validChromeId}/reviews`,
    );
    expect(getStoreReviewUrl('snappage@local.extension', 'Mozilla/5.0 Firefox/133.0')).toBe(
      'https://addons.mozilla.org/firefox/addon/snappage/reviews/',
    );
    expect(getStoreReviewUrl('invalid-dev-id', 'Mozilla/5.0 Chrome/131.0.0.0')).toBe(
      'https://github.com/afwaniridho/snappage',
    );
  });

  it('shows rating prompt only after reaching milestone and before dismiss or rate', () => {
    expect(shouldShowRatingPrompt({ exportCount: RATING_MILESTONE - 1, dismissed: false, rated: false })).toBe(
      false,
    );
    expect(shouldShowRatingPrompt({ exportCount: RATING_MILESTONE, dismissed: false, rated: false })).toBe(
      true,
    );
    expect(shouldShowRatingPrompt({ exportCount: RATING_MILESTONE + 2, dismissed: true, rated: false })).toBe(
      false,
    );
    expect(shouldShowRatingPrompt({ exportCount: RATING_MILESTONE + 2, dismissed: false, rated: true })).toBe(
      false,
    );
  });
});
