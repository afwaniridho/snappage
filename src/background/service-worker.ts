import areaSelectScript from '../content/area-select?script';
import captureScript from '../content/capture?script';
import { installConsoleHook, readConsoleErrors } from '../content/console-hook';
import { savePendingSession } from '../lib/captureStore';
import { generateId } from '../lib/domUtils';
import type { StitchResult } from '../lib/stitcher';
import { ext, hasOffscreenApi, isCapturableUrl, sendTabMessage, setBadgeProgress } from '../shared/browser';
import {
  getCaptureOptions,
  getCaptureStatus,
  IDLE_CAPTURE_STATUS,
  setCaptureStatus,
} from '../shared/storage';
import type {
  AreaSelectionRect,
  CaptureFrame,
  CaptureMode,
  CaptureOptions,
  CaptureStatus,
  DevContextData,
  ExtensionMessage,
  PrepareCaptureResult,
} from '../shared/types';

const OFFSCREEN_PATH = 'src/offscreen/offscreen.html';
const MIN_CAPTURE_INTERVAL_MS = 560;
const PENDING_AREA_OPTIONS_KEY = 'snappage_pending_area';

let lastCaptureTimestamp = 0;
let activeCancelFlag = false;
let captureInFlight = false;
let offscreenCreatingPromise: Promise<void> | null = null;

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function broadcastStatus(status: CaptureStatus): Promise<void> {
  await setCaptureStatus(status);
  try {
    await ext.runtime.sendMessage({ type: 'CAPTURE_PROGRESS', status } satisfies ExtensionMessage);
  } catch {
    // Popup may be closed
  }
}

async function reconcileStatus(): Promise<CaptureStatus> {
  const status = await getCaptureStatus();
  if (!captureInFlight && status.phase !== 'idle') {
    await setBadgeProgress('');
    await setCaptureStatus({ ...IDLE_CAPTURE_STATUS });
    return { ...IDLE_CAPTURE_STATUS };
  }
  return status;
}

async function restorePageSafely(tabId: number): Promise<void> {
  try {
    await Promise.race([
      sendTabMessage(tabId, { type: 'RESTORE_PAGE' } satisfies ExtensionMessage),
      waitMs(1500),
    ]);
  } catch {
    // Ignore if tab closed or navigated
  }
}

async function ensureOffscreenDocument(): Promise<void> {
  if (!hasOffscreenApi()) return;

  const offscreenUrl = ext.runtime.getURL(OFFSCREEN_PATH);
  if (typeof ext.runtime.getContexts === 'function') {
    const contexts = await ext.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT' as chrome.runtime.ContextType],
      documentUrls: [offscreenUrl],
    });
    if (contexts.length > 0) return;
  }

  if (offscreenCreatingPromise) {
    await offscreenCreatingPromise;
    return;
  }

  offscreenCreatingPromise = ext.offscreen
    .createDocument({
      url: OFFSCREEN_PATH,
      reasons: [ext.offscreen.Reason.BLOBS],
      justification: 'Stitch full-page screenshot frames onto an HTML canvas and store PNG locally.',
    })
    .finally(() => {
      offscreenCreatingPromise = null;
    });

  await offscreenCreatingPromise;
}

async function closeOffscreenDocument(): Promise<void> {
  if (!hasOffscreenApi()) return;
  try {
    await ext.offscreen.closeDocument();
  } catch {
    // Document may already be closed
  }
}

async function captureVisibleTabWithRetry(windowId: number): Promise<string> {
  const maxAttempts = 4;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const elapsed = Date.now() - lastCaptureTimestamp;
    if (elapsed < MIN_CAPTURE_INTERVAL_MS) {
      await waitMs(MIN_CAPTURE_INTERVAL_MS - elapsed);
    }

    try {
      lastCaptureTimestamp = Date.now();
      return await ext.tabs.captureVisibleTab(windowId, { format: 'png' });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (
        attempt < maxAttempts &&
        (message.includes('MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND') ||
          message.includes('quota'))
      ) {
        await waitMs(650 * attempt);
        continue;
      }
      throw err;
    }
  }
  throw new Error('Exceeded visible tab capture retries');
}

async function ensureConsoleHook(tabId: number): Promise<number> {
  try {
    const results = await ext.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: installConsoleHook,
    });
    const count = results[0]?.result;
    return typeof count === 'number' ? count : 0;
  } catch {
    return 0;
  }
}

async function collectDevContext(
  tab: chrome.tabs.Tab,
  viewportWidth: number,
  viewportHeight: number,
  dpr: number,
): Promise<DevContextData> {
  let errors: DevContextData['consoleErrors'] = [];
  let title = tab.title || 'Untitled page';
  let url = tab.url || '';
  let userAgent = navigator.userAgent;

  if (tab.id !== undefined) {
    try {
      const results = await ext.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        func: readConsoleErrors,
      });
      const data = results[0]?.result;
      if (data) {
        errors = data.errors ?? [];
        title = data.title || title;
        url = data.url || url;
        userAgent = data.userAgent || userAgent;
      }
    } catch {
      // Fallback to tab metadata if MAIN world inspection fails
    }
  }

  return {
    url,
    title,
    capturedAt: new Date().toISOString(),
    viewportWidth,
    viewportHeight,
    dpr,
    userAgent,
    consoleErrors: errors,
  };
}

async function getActiveTab(explicitTabId?: number): Promise<chrome.tabs.Tab> {
  if (explicitTabId !== undefined) {
    return await ext.tabs.get(explicitTabId);
  }
  const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id === undefined) {
    throw new Error('No active browser tab found');
  }
  return tab;
}

async function openEditorTab(captureId: string, needsFallbackStitch = false): Promise<void> {
  const query = needsFallbackStitch ? `?id=${captureId}&stitch=1` : `?id=${captureId}`;
  const url = ext.runtime.getURL(`src/editor/index.html${query}`);
  await ext.tabs.create({ url });
}

async function runAreaSelection(tab: chrome.tabs.Tab, options: CaptureOptions): Promise<void> {
  if (tab.id === undefined) return;
  if (!isCapturableUrl(tab.url)) {
    throw new Error('This page cannot be captured due to browser security restrictions.');
  }

  const areaStorage = ext.storage.session ?? ext.storage.local;
  await areaStorage.set({
    [PENDING_AREA_OPTIONS_KEY]: {
      tabId: tab.id,
      options,
    },
  });

  if (options.includeDevContext) {
    await ensureConsoleHook(tab.id);
  }

  await ext.scripting.executeScript({
    target: { tabId: tab.id },
    files: [areaSelectScript],
  });
}

async function executeCapture(
  tab: chrome.tabs.Tab,
  mode: CaptureMode,
  options: CaptureOptions,
  areaRect?: AreaSelectionRect,
): Promise<void> {
  if (tab.id === undefined || tab.windowId === undefined) {
    throw new Error('Active tab is unavailable');
  }
  if (!isCapturableUrl(tab.url)) {
    throw new Error('This page cannot be captured due to browser security restrictions.');
  }

  const currentStatus = await reconcileStatus();
  if (captureInFlight || currentStatus.phase !== 'idle') {
    throw new Error('A capture is already in progress');
  }

  captureInFlight = true;
  activeCancelFlag = false;
  const captureId = generateId();
  const useOffscreen = hasOffscreenApi();
  let pagePrepared = false;
  let captureToOpen: { id: string; needsFallbackStitch: boolean } | null = null;

  try {
    await broadcastStatus({
      phase: 'capturing',
      mode,
      tabId: tab.id,
      currentFrame: 0,
      totalFrames: 1,
      stepLabel: 'Preparing page…',
    });
    await setBadgeProgress('…');

    if (options.includeDevContext) {
      await ensureConsoleHook(tab.id);
    }

    // Visible or area modes capture a single frame without scrolling
    if (mode === 'visible' || mode === 'area') {
      const metaRes = await ext.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => ({
          w: window.innerWidth,
          h: window.innerHeight,
          dpr: window.devicePixelRatio || 1,
          scrollX: window.scrollX,
          scrollY: window.scrollY,
        }),
      });
      const metrics = metaRes[0]?.result ?? {
        w: 1280,
        h: 800,
        dpr: 1,
        scrollX: 0,
        scrollY: 0,
      };

      await broadcastStatus({
        phase: 'capturing',
        mode,
        tabId: tab.id,
        currentFrame: 1,
        totalFrames: 1,
        stepLabel: 'Capturing viewport…',
      });

      const dataUrl = await captureVisibleTabWithRetry(tab.windowId);
      if (activeCancelFlag) return;

      const devContext = options.includeDevContext
        ? await collectDevContext(tab, metrics.w, metrics.h, metrics.dpr)
        : undefined;

      const frame: CaptureFrame = {
        index: 0,
        dataUrl,
        scrollY: 0,
        scrollX: 0,
        viewportWidth: metrics.w,
        viewportHeight: metrics.h,
        dpr: metrics.dpr,
        cropTopCss: 0,
        captureHeightCss: metrics.h,
      };

      await broadcastStatus({
        phase: 'stitching',
        mode,
        tabId: tab.id,
        currentFrame: 1,
        totalFrames: 1,
        stepLabel: 'Finalizing screenshot…',
      });

      if (useOffscreen) {
        await ensureOffscreenDocument();
        const initRes = (await ext.runtime.sendMessage({
          type: 'OFFSCREEN_INIT',
          id: captureId,
          url: tab.url || '',
          title: tab.title || 'Untitled page',
          mode,
          totalWidthCss: metrics.w,
          totalHeightCss: metrics.h,
          dpr: metrics.dpr,
          cropRect: areaRect,
          devContext,
        } satisfies ExtensionMessage)) as { ok: boolean; error?: string };
        if (!initRes?.ok) throw new Error(initRes?.error || 'Failed to initialize offscreen canvas');

        const addRes = (await ext.runtime.sendMessage({
          type: 'OFFSCREEN_ADD_FRAME',
          frame,
        } satisfies ExtensionMessage)) as { ok: boolean; error?: string };
        if (!addRes?.ok) throw new Error(addRes?.error || 'Failed to add frame');

        const finalRes = (await ext.runtime.sendMessage({
          type: 'OFFSCREEN_FINALIZE',
        } satisfies ExtensionMessage)) as { ok: boolean; result?: StitchResult; error?: string };
        if (!finalRes?.ok || !finalRes.result) {
          throw new Error(finalRes?.error || 'Failed to finalize image');
        }
        captureToOpen = { id: finalRes.result.captureId, needsFallbackStitch: false };
      } else {
        await savePendingSession({
          id: captureId,
          createdAt: Date.now(),
          url: tab.url || '',
          title: tab.title || 'Untitled page',
          mode,
          totalWidthCss: metrics.w,
          totalHeightCss: metrics.h,
          dpr: metrics.dpr,
          frames: [frame],
          cropRect: areaRect,
          devContext,
        });
        captureToOpen = { id: captureId, needsFallbackStitch: true };
      }
    } else {
      // Full-page capture flow
      await ext.scripting.executeScript({
        target: { tabId: tab.id },
        files: [captureScript],
      });

      const prepResp = await sendTabMessage<{ ok: boolean; result?: PrepareCaptureResult; error?: string }>(
        tab.id,
        { type: 'PREPARE_CAPTURE', hideStickyElements: options.hideStickyElements } satisfies ExtensionMessage,
      );

      if (!prepResp?.ok || !prepResp.result) {
        throw new Error(prepResp?.error || 'Could not prepare page for capture');
      }

      pagePrepared = true;
      const prep = prepResp.result;
      const totalFrames = prep.scrollPositions.length;

      const devContext = options.includeDevContext
        ? await collectDevContext(tab, prep.viewportWidth, prep.viewportHeight, prep.dpr)
        : undefined;

      const fallbackFrames: CaptureFrame[] = [];

      if (useOffscreen) {
        await ensureOffscreenDocument();
        const initRes = (await ext.runtime.sendMessage({
          type: 'OFFSCREEN_INIT',
          id: captureId,
          url: tab.url || '',
          title: tab.title || 'Untitled page',
          mode: 'full',
          totalWidthCss: prep.totalWidth,
          totalHeightCss: prep.totalHeight,
          dpr: prep.dpr,
          devContext,
        } satisfies ExtensionMessage)) as { ok: boolean; error?: string };

        if (!initRes?.ok) {
          throw new Error(initRes?.error || 'Failed to initialize offscreen canvas');
        }
      }

      let coveredBottomCss = 0;

      for (let index = 0; index < totalFrames; index++) {
        if (activeCancelFlag) {
          if (useOffscreen) {
            await ext.runtime.sendMessage({ type: 'OFFSCREEN_ABORT' } satisfies ExtensionMessage);
          }
          return;
        }

        const targetY = prep.scrollPositions[index];
        const pct = Math.round(((index + 1) / totalFrames) * 100);
        await setBadgeProgress(`${pct}%`);
        await broadcastStatus({
          phase: 'capturing',
          mode: 'full',
          tabId: tab.id,
          currentFrame: index + 1,
          totalFrames,
          stepLabel: `Capturing section ${index + 1} of ${totalFrames}…`,
        });

        let actualScrollY = targetY;
        if (index > 0) {
          const scrollRes = await sendTabMessage<{
            ok: boolean;
            actualScrollY?: number;
            error?: string;
          }>(tab.id, {
            type: 'SCROLL_TO',
            y: targetY,
            index,
            hideStickyElements: options.hideStickyElements,
          } satisfies ExtensionMessage);

          if (!scrollRes?.ok) {
            throw new Error(scrollRes?.error || 'Failed to scroll page');
          }
          actualScrollY = scrollRes.actualScrollY ?? targetY;
        }

        const dataUrl = await captureVisibleTabWithRetry(tab.windowId);
        if (activeCancelFlag) {
          if (useOffscreen) {
            await ext.runtime.sendMessage({ type: 'OFFSCREEN_ABORT' } satisfies ExtensionMessage);
          }
          return;
        }

        const cropTopCss = index === 0 ? 0 : Math.max(0, coveredBottomCss - actualScrollY);
        const captureHeightCss = Math.max(1, prep.viewportHeight - cropTopCss);
        coveredBottomCss = Math.max(coveredBottomCss, actualScrollY + prep.viewportHeight);

        const frame: CaptureFrame = {
          index,
          dataUrl,
          scrollY: actualScrollY,
          scrollX: 0,
          viewportWidth: prep.viewportWidth,
          viewportHeight: prep.viewportHeight,
          dpr: prep.dpr,
          cropTopCss,
          captureHeightCss,
        };

        if (useOffscreen) {
          const addRes = (await ext.runtime.sendMessage({
            type: 'OFFSCREEN_ADD_FRAME',
            frame,
          } satisfies ExtensionMessage)) as { ok: boolean; error?: string };
          if (!addRes?.ok) {
            throw new Error(addRes?.error || 'Offscreen stitching failed on frame');
          }
        } else {
          fallbackFrames.push(frame);
        }
      }

      if (pagePrepared && tab.id !== undefined) {
        await restorePageSafely(tab.id);
        pagePrepared = false;
      }

      await broadcastStatus({
        phase: 'stitching',
        mode: 'full',
        tabId: tab.id,
        currentFrame: totalFrames,
        totalFrames,
        stepLabel: 'Stitching full image…',
      });

      if (useOffscreen) {
        const finalRes = (await ext.runtime.sendMessage({
          type: 'OFFSCREEN_FINALIZE',
        } satisfies ExtensionMessage)) as { ok: boolean; result?: StitchResult; error?: string };
        if (!finalRes?.ok || !finalRes.result) {
          throw new Error(finalRes?.error || 'Failed to finalize stitched image');
        }
        captureToOpen = { id: finalRes.result.captureId, needsFallbackStitch: false };
      } else {
        await savePendingSession({
          id: captureId,
          createdAt: Date.now(),
          url: tab.url || '',
          title: tab.title || 'Untitled page',
          mode: 'full',
          totalWidthCss: prep.totalWidth,
          totalHeightCss: prep.totalHeight,
          dpr: prep.dpr,
          frames: fallbackFrames,
          devContext,
        });
        captureToOpen = { id: captureId, needsFallbackStitch: true };
      }
    }
  } finally {
    if (pagePrepared && tab.id !== undefined) {
      await restorePageSafely(tab.id);
    }
    if (useOffscreen) {
      await closeOffscreenDocument();
    }
    captureInFlight = false;
    await setBadgeProgress('');
    await broadcastStatus({ ...IDLE_CAPTURE_STATUS });
  }

  if (captureToOpen && !activeCancelFlag) {
    await openEditorTab(captureToOpen.id, captureToOpen.needsFallbackStitch);
    try {
      await ext.runtime.sendMessage({
        type: 'CAPTURE_COMPLETE',
        captureId: captureToOpen.id,
      } satisfies ExtensionMessage);
    } catch {
      // Ignore if popup closed
    }
  }
}

ext.runtime.onMessage.addListener(
  (message: ExtensionMessage, sender, sendResponse) => {
    if (message.type === 'GET_CAPTURE_STATUS') {
      (async () => {
        const status = await reconcileStatus();
        sendResponse({ ok: true, status });
      })();
      return true;
    }

    if (message.type === 'CANCEL_CAPTURE') {
      activeCancelFlag = true;
      captureInFlight = false;
      (async () => {
        await closeOffscreenDocument();
        await setBadgeProgress('');
        await broadcastStatus({ ...IDLE_CAPTURE_STATUS });
        sendResponse({ ok: true });
      })();
      return true;
    }

    if (message.type === 'ATTACH_CONSOLE_HOOK') {
      (async () => {
        try {
          const tab = await getActiveTab(message.tabId);
          if (tab.id === undefined || !isCapturableUrl(tab.url)) {
            sendResponse({ ok: false, count: 0 });
            return;
          }
          const count = await ensureConsoleHook(tab.id);
          sendResponse({ ok: true, count });
        } catch {
          sendResponse({ ok: false, count: 0 });
        }
      })();
      return true;
    }

    if (message.type === 'START_CAPTURE') {
      (async () => {
        try {
          const tab = await getActiveTab(message.tabId);
          if (message.mode === 'area') {
            await runAreaSelection(tab, message.options);
            sendResponse({ ok: true, pendingArea: true });
            return;
          }
          sendResponse({ ok: true });
          await executeCapture(tab, message.mode, message.options);
        } catch (err) {
          const errorMsg = err instanceof Error ? err.message : 'Capture failed';
          await broadcastStatus({ ...IDLE_CAPTURE_STATUS, lastError: errorMsg });
          try {
            await ext.runtime.sendMessage({
              type: 'CAPTURE_ERROR',
              error: errorMsg,
            } satisfies ExtensionMessage);
          } catch {
            // Popup closed
          }
          sendResponse({ ok: false, error: errorMsg });
        }
      })();
      return true;
    }

    if (message.type === 'AREA_SELECTED') {
      (async () => {
        try {
          const areaStorage = ext.storage.session ?? ext.storage.local;
          const stored = await areaStorage.get(PENDING_AREA_OPTIONS_KEY);
          const pending = stored[PENDING_AREA_OPTIONS_KEY] as
            | { tabId: number; options: CaptureOptions }
            | undefined;
          await areaStorage.remove(PENDING_AREA_OPTIONS_KEY);

          const tab = sender.tab?.id !== undefined
            ? sender.tab
            : await getActiveTab(pending?.tabId);
          const options = pending?.options ?? (await getCaptureOptions());
          await executeCapture(tab, 'area', options, message.rect);
          sendResponse({ ok: true });
        } catch (err) {
          const errorMsg = err instanceof Error ? err.message : 'Area capture failed';
          await broadcastStatus({ ...IDLE_CAPTURE_STATUS, lastError: errorMsg });
          sendResponse({ ok: false, error: errorMsg });
        }
      })();
      return true;
    }

    if (message.type === 'AREA_CANCELLED') {
      (async () => {
        const areaStorage = ext.storage.session ?? ext.storage.local;
        await areaStorage.remove(PENDING_AREA_OPTIONS_KEY);
        sendResponse({ ok: true });
      })();
      return true;
    }

    return undefined;
  },
);

ext.runtime.onInstalled?.addListener((details) => {
  if (details.reason !== 'install') return;
  const url = ext.runtime.getURL('src/welcome/index.html');
  void ext.tabs.create({ url }).catch(() => {
    // Ignore if browser rejects tab creation during startup
  });
});

ext.commands?.onCommand.addListener((command) => {
  if (command !== 'capture-full-page') return;
  (async () => {
    try {
      const tab = await getActiveTab();
      const options = await getCaptureOptions();
      await executeCapture(tab, 'full', options);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Shortcut capture failed';
      await broadcastStatus({ ...IDLE_CAPTURE_STATUS, lastError: errorMsg });
    }
  })();
});
