import type { ExtensionMessage, PrepareCaptureResult } from '../shared/types';

interface SavedStyleState {
  el: HTMLElement;
  kind: 'fixed' | 'sticky';
  isTopFixed: boolean;
  prevPosition: string;
  prevPositionPriority: string;
  prevVisibility: string;
  prevVisibilityPriority: string;
  prevOpacity: string;
  prevOpacityPriority: string;
  prevPointerEvents: string;
  prevPointerEventsPriority: string;
  hiddenApplied: boolean;
}

interface CaptureSessionState {
  scrollTarget: Element | null;
  isWindowScroll: boolean;
  originalScrollX: number;
  originalScrollY: number;
  styleTag: HTMLStyleElement | null;
  savedElements: SavedStyleState[];
}

const MAX_CAPTURE_FRAMES = 60;
const STYLE_ATTR = 'data-snappage-capture';

const g = window as unknown as {
  __snappageCaptureListener?: (
    msg: ExtensionMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (res: unknown) => void,
  ) => boolean | void;
  __snappageSession?: CaptureSessionState | null;
};

function nextFrames(count = 2): Promise<void> {
  return new Promise((resolve) => {
    let remaining = count;
    const step = () => {
      remaining -= 1;
      if (remaining <= 0) {
        resolve();
      } else {
        requestAnimationFrame(step);
      }
    };
    requestAnimationFrame(step);
  });
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function applyBatched<T>(items: T[], fn: (item: T) => void): Promise<void> {
  const BATCH = 40;
  for (let i = 0; i < items.length; i += BATCH) {
    const slice = items.slice(i, i + BATCH);
    await new Promise<void>((resolve) => {
      let ran = false;
      const runBatch = () => {
        if (ran) return;
        ran = true;
        for (const item of slice) {
          fn(item);
        }
        resolve();
      };
      if (document.hidden) {
        setTimeout(runBatch, 0);
      } else {
        requestAnimationFrame(runBatch);
        // Fallback if the tab is backgrounded before the next animation frame
        setTimeout(runBatch, 50);
      }
    });
  }
}

function findScrollContainer(): { target: Element; isWindow: boolean } {
  const docEl = document.scrollingElement || document.documentElement;
  const viewportH = window.innerHeight;
  const viewportW = window.innerWidth;

  if (docEl.scrollHeight > viewportH + 16) {
    return { target: docEl, isWindow: true };
  }

  // Fallback for app-shell layouts with a dominant inner scroll pane
  let bestEl: Element | null = null;
  let bestScore = 0;
  const candidates = document.querySelectorAll('main, [role="main"], div, section');

  for (let i = 0; i < candidates.length && i < 600; i++) {
    const el = candidates[i];
    if (el.scrollHeight <= el.clientHeight + 50) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < viewportW * 0.55 || rect.height < viewportH * 0.55) continue;

    const cs = getComputedStyle(el);
    if (cs.overflowY !== 'auto' && cs.overflowY !== 'scroll' && cs.overflowY !== 'overlay') {
      continue;
    }

    const score = el.scrollHeight * rect.width;
    if (score > bestScore) {
      bestScore = score;
      bestEl = el;
    }
  }

  if (bestEl) {
    return { target: bestEl, isWindow: false };
  }
  return { target: docEl, isWindow: true };
}

function getScrollY(session: CaptureSessionState): number {
  if (session.isWindowScroll) {
    return window.scrollY ?? document.documentElement.scrollTop ?? 0;
  }
  return session.scrollTarget ? session.scrollTarget.scrollTop : 0;
}

function setScrollPosition(session: CaptureSessionState, x: number, y: number): void {
  if (session.isWindowScroll) {
    window.scrollTo({ left: x, top: y, behavior: 'instant' as ScrollBehavior });
  } else if (session.scrollTarget) {
    session.scrollTarget.scrollTop = y;
    session.scrollTarget.scrollLeft = x;
  }
}

function collectPinnedElements(): SavedStyleState[] {
  const results: SavedStyleState[] = [];
  const all = document.body ? document.body.querySelectorAll('*') : [];
  const viewportH = window.innerHeight;

  for (let i = 0; i < all.length; i++) {
    const node = all[i];
    if (!(node instanceof HTMLElement)) continue;
    if (node.id === 'snappage-area-selector-host') continue;

    const cs = getComputedStyle(node);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;

    if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;

    const rect = node.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;

    const isTopFixed = cs.position === 'fixed' && rect.top < viewportH * 0.35;

    results.push({
      el: node,
      kind: cs.position,
      isTopFixed,
      prevPosition: node.style.getPropertyValue('position'),
      prevPositionPriority: node.style.getPropertyPriority('position'),
      prevVisibility: node.style.getPropertyValue('visibility'),
      prevVisibilityPriority: node.style.getPropertyPriority('visibility'),
      prevOpacity: node.style.getPropertyValue('opacity'),
      prevOpacityPriority: node.style.getPropertyPriority('opacity'),
      prevPointerEvents: node.style.getPropertyValue('pointer-events'),
      prevPointerEventsPriority: node.style.getPropertyPriority('pointer-events'),
      hiddenApplied: false,
    });
  }

  return results;
}

function suppressPinnedElement(entry: SavedStyleState): void {
  if (entry.hiddenApplied) return;
  entry.hiddenApplied = true;
  if (entry.kind === 'sticky') {
    entry.el.style.setProperty('position', 'relative', 'important');
  } else {
    entry.el.style.setProperty('visibility', 'hidden', 'important');
    entry.el.style.setProperty('opacity', '0', 'important');
    entry.el.style.setProperty('pointer-events', 'none', 'important');
  }
}

async function restoreSession(): Promise<void> {
  const session = g.__snappageSession;
  if (!session) return;
  g.__snappageSession = null;

  await applyBatched(session.savedElements, (entry) => {
    if (!entry.hiddenApplied) return;
    if (entry.prevPosition) {
      entry.el.style.setProperty('position', entry.prevPosition, entry.prevPositionPriority);
    } else {
      entry.el.style.removeProperty('position');
    }
    if (entry.prevVisibility) {
      entry.el.style.setProperty('visibility', entry.prevVisibility, entry.prevVisibilityPriority);
    } else {
      entry.el.style.removeProperty('visibility');
    }
    if (entry.prevOpacity) {
      entry.el.style.setProperty('opacity', entry.prevOpacity, entry.prevOpacityPriority);
    } else {
      entry.el.style.removeProperty('opacity');
    }
    if (entry.prevPointerEvents) {
      entry.el.style.setProperty(
        'pointer-events',
        entry.prevPointerEvents,
        entry.prevPointerEventsPriority,
      );
    } else {
      entry.el.style.removeProperty('pointer-events');
    }
  });

  if (session.styleTag) {
    session.styleTag.remove();
  }

  setScrollPosition(session, session.originalScrollX, session.originalScrollY);
}

function injectCaptureStyleTag(): HTMLStyleElement {
  const existing = document.querySelector(`style[${STYLE_ATTR}]`);
  if (existing) existing.remove();

  const style = document.createElement('style');
  style.setAttribute(STYLE_ATTR, 'true');
  style.textContent = `
    html, body, * {
      scroll-behavior: auto !important;
    }
    html::-webkit-scrollbar, body::-webkit-scrollbar, *::-webkit-scrollbar {
      display: none !important;
      width: 0 !important;
      height: 0 !important;
    }
    html, body, * {
      scrollbar-width: none !important;
    }
  `;
  (document.head || document.documentElement).append(style);
  return style;
}

async function prepareCapture(hideStickyElements: boolean): Promise<PrepareCaptureResult> {
  await restoreSession();

  const { target, isWindow } = findScrollContainer();
  const originalScrollX = isWindow ? window.scrollX : target.scrollLeft;
  const originalScrollY = isWindow ? window.scrollY : target.scrollTop;

  const styleTag = injectCaptureStyleTag();
  const session: CaptureSessionState = {
    scrollTarget: target,
    isWindowScroll: isWindow,
    originalScrollX,
    originalScrollY,
    styleTag,
    savedElements: [],
  };
  g.__snappageSession = session;

  setScrollPosition(session, 0, 0);
  await nextFrames(2);

  if (hideStickyElements) {
    session.savedElements = collectPinnedElements();
    // Hide bottom-floating fixed bars before frame 0 while keeping top headers on frame 0
    const nonTopFixed = session.savedElements.filter(
      (item) => item.kind === 'fixed' && !item.isTopFixed,
    );
    await applyBatched(nonTopFixed, suppressPinnedElement);
    await nextFrames(2);
  }

  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const totalWidth = isWindow
    ? Math.max(viewportWidth, document.documentElement.scrollWidth)
    : Math.max(viewportWidth, target.scrollWidth);
  const rawTotalHeight = isWindow
    ? Math.max(viewportHeight, document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0)
    : Math.max(viewportHeight, target.scrollHeight);

  const maxScrollY = Math.max(0, rawTotalHeight - viewportHeight);
  const scrollPositions: number[] = [0];

  if (maxScrollY > 0) {
    let cursor = viewportHeight;
    while (cursor < maxScrollY && scrollPositions.length < MAX_CAPTURE_FRAMES - 1) {
      scrollPositions.push(cursor);
      cursor += viewportHeight;
    }
    if (scrollPositions[scrollPositions.length - 1] !== maxScrollY) {
      scrollPositions.push(maxScrollY);
    }
  }

  const effectiveTotalHeight =
    scrollPositions.length >= MAX_CAPTURE_FRAMES
      ? scrollPositions[scrollPositions.length - 1] + viewportHeight
      : rawTotalHeight;

  return {
    totalWidth,
    totalHeight: effectiveTotalHeight,
    viewportWidth,
    viewportHeight,
    dpr: window.devicePixelRatio || 1,
    scrollPositions,
  };
}

async function scrollToFrame(
  y: number,
  index: number,
  hideStickyElements: boolean,
): Promise<{ actualScrollY: number; scrollHeight: number }> {
  const session = g.__snappageSession;
  if (!session) {
    return { actualScrollY: window.scrollY, scrollHeight: document.documentElement.scrollHeight };
  }

  if (hideStickyElements && index >= 1) {
    const pending = session.savedElements.filter((item) => !item.hiddenApplied);
    if (pending.length > 0) {
      await applyBatched(pending, suppressPinnedElement);
    }
  }

  setScrollPosition(session, 0, y);
  await nextFrames(2);
  await waitMs(100);

  const actualScrollY = getScrollY(session);
  const scrollHeight = session.isWindowScroll
    ? Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0)
    : session.scrollTarget?.scrollHeight ?? document.documentElement.scrollHeight;

  return { actualScrollY, scrollHeight };
}

if (g.__snappageCaptureListener) {
  chrome.runtime.onMessage.removeListener(g.__snappageCaptureListener);
}

g.__snappageCaptureListener = (
  message: ExtensionMessage,
  _sender: chrome.runtime.MessageSender,
  sendResponse: (res: unknown) => void,
) => {
  if (message.type === 'PREPARE_CAPTURE') {
    (async () => {
      try {
        const result = await prepareCapture(message.hideStickyElements);
        sendResponse({ ok: true, result });
      } catch (err) {
        await restoreSession();
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to prepare page',
        });
      }
    })();
    return true;
  }

  if (message.type === 'SCROLL_TO') {
    (async () => {
      try {
        const result = await scrollToFrame(
          message.y,
          message.index,
          message.hideStickyElements,
        );
        sendResponse({ ok: true, ...result });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to scroll page',
        });
      }
    })();
    return true;
  }

  if (message.type === 'RESTORE_PAGE') {
    (async () => {
      await restoreSession();
      sendResponse({ ok: true });
    })();
    return true;
  }

  return undefined;
};

chrome.runtime.onMessage.addListener(g.__snappageCaptureListener);
window.addEventListener('pagehide', () => {
  void restoreSession();
});
