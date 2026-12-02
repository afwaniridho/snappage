declare const browser: typeof chrome | undefined;

export const ext: typeof chrome =
  typeof browser !== 'undefined' && browser?.runtime
    ? browser
    : typeof chrome !== 'undefined'
      ? chrome
      : (undefined as unknown as typeof chrome);

export function hasOffscreenApi(): boolean {
  return Boolean(
    typeof ext !== 'undefined' &&
      ext.offscreen &&
      typeof ext.offscreen.createDocument === 'function',
  );
}

const RESTRICTED_PREFIXES = [
  'chrome://',
  'chrome-extension://',
  'edge://',
  'about:',
  'devtools://',
  'view-source:',
  'moz-extension://',
  'safari-extension://',
];

const RESTRICTED_HOSTS = new Set([
  'chromewebstore.google.com',
  'chrome.google.com',
  'addons.mozilla.org',
]);

export function isCapturableUrl(url?: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  if (RESTRICTED_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return false;
  }
  try {
    const parsed = new URL(url);
    if (RESTRICTED_HOSTS.has(parsed.hostname)) {
      // Allow regular google.com pages except webstore paths
      if (parsed.hostname === 'chrome.google.com' && !parsed.pathname.startsWith('/webstore')) {
        return true;
      }
      return false;
    }
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'file:';
  } catch {
    return false;
  }
}

export async function sendTabMessage<T = unknown>(tabId: number, message: unknown): Promise<T | null> {
  try {
    return (await ext.tabs.sendMessage(tabId, message)) as T;
  } catch {
    return null;
  }
}

export async function setBadgeProgress(text: string): Promise<void> {
  if (!ext.action) return;
  try {
    await ext.action.setBadgeText({ text });
    if (text) {
      await ext.action.setBadgeBackgroundColor({ color: '#18181b' });
    }
  } catch {
    // Ignore badge updates if action API is unavailable
  }
}

const CHROME_EXT_ID_PATTERN = /^[a-p]{32}$/;

export function getStoreReviewUrl(runtimeId?: string, userAgent?: string): string {
  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  if (ua.includes('Firefox')) {
    return 'https://addons.mozilla.org/firefox/addon/snappage/reviews/';
  }
  const id = runtimeId ?? (typeof ext !== 'undefined' ? ext.runtime?.id : undefined);
  if (id && CHROME_EXT_ID_PATTERN.test(id)) {
    return `https://chromewebstore.google.com/detail/${id}/reviews`;
  }
  return 'https://github.com/afwaniridho/snappage';
}
