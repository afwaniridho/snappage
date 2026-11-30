import { StreamingStitcher } from '../lib/stitcher';
import type { ExtensionMessage } from '../shared/types';

let activeStitcher: StreamingStitcher | null = null;

chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, _sender, sendResponse) => {
    if (message.type === 'OFFSCREEN_INIT') {
      (async () => {
        try {
          if (activeStitcher) {
            activeStitcher.dispose();
            activeStitcher = null;
          }
          activeStitcher = new StreamingStitcher({
            id: message.id,
            url: message.url,
            title: message.title,
            mode: message.mode,
            totalWidthCss: message.totalWidthCss,
            totalHeightCss: message.totalHeightCss,
            dpr: message.dpr,
            cropRect: message.cropRect,
            devContext: message.devContext,
          });
          sendResponse({ ok: true });
        } catch (err) {
          activeStitcher?.dispose();
          activeStitcher = null;
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : 'Offscreen init failed',
          });
        }
      })();
      return true;
    }

    if (message.type === 'OFFSCREEN_ADD_FRAME') {
      (async () => {
        try {
          if (!activeStitcher) {
            throw new Error('Offscreen stitcher not initialized');
          }
          await activeStitcher.addFrame(message.frame);
          sendResponse({ ok: true });
        } catch (err) {
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to add frame',
          });
        }
      })();
      return true;
    }

    if (message.type === 'OFFSCREEN_FINALIZE') {
      (async () => {
        try {
          if (!activeStitcher) {
            throw new Error('Offscreen stitcher not initialized');
          }
          const result = await activeStitcher.finalize();
          activeStitcher = null;
          sendResponse({ ok: true, result });
        } catch (err) {
          activeStitcher?.dispose();
          activeStitcher = null;
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to finalize screenshot',
          });
        }
      })();
      return true;
    }

    if (message.type === 'OFFSCREEN_ABORT') {
      activeStitcher?.dispose();
      activeStitcher = null;
      sendResponse({ ok: true });
      return false;
    }

    return undefined;
  },
);
