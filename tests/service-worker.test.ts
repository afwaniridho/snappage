import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureOptions, ExtensionMessage } from '../src/shared/types';

vi.mock('../src/content/area-select?script', () => ({
  default: 'assets/area-select.js',
}));

vi.mock('../src/content/capture?script', () => ({
  default: 'assets/capture.js',
}));

const savePendingSessionMock = vi.fn().mockResolvedValue(undefined);

vi.mock('../src/lib/captureStore', () => ({
  savePendingSession: savePendingSessionMock,
}));

type MessageListener = (
  message: ExtensionMessage,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void,
) => boolean | undefined;

type InstalledListener = (details: chrome.runtime.InstalledDetails) => void;

interface ChromeMockEnv {
  listener: MessageListener;
  installedListener: InstalledListener | null;
  runtimeSendMessage: ReturnType<typeof vi.fn>;
  tabsCreate: ReturnType<typeof vi.fn>;
  offscreenCreateDocument: ReturnType<typeof vi.fn>;
  offscreenCloseDocument: ReturnType<typeof vi.fn>;
}

const DEFAULT_OPTIONS: CaptureOptions = {
  includeDevContext: false,
  hideStickyElements: true,
};

function createStorageArea() {
  const store = new Map<string, unknown>();
  return {
    get: vi.fn(async (key?: string | string[] | null) => {
      if (!key) {
        return Object.fromEntries(store.entries());
      }
      if (typeof key === 'string') {
        return store.has(key) ? { [key]: store.get(key) } : {};
      }
      const out: Record<string, unknown> = {};
      for (const k of key) {
        if (store.has(k)) out[k] = store.get(k);
      }
      return out;
    }),
    set: vi.fn(async (items: Record<string, unknown>) => {
      for (const [k, v] of Object.entries(items)) {
        store.set(k, v);
      }
    }),
    remove: vi.fn(async (keys: string | string[]) => {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) {
        store.delete(k);
      }
    }),
  };
}

async function setupServiceWorker(options?: { withOffscreen?: boolean }): Promise<ChromeMockEnv> {
  vi.resetModules();
  savePendingSessionMock.mockClear();

  const withOffscreen = options?.withOffscreen ?? true;
  let registeredListener: MessageListener | null = null;
  let registeredInstalledListener: InstalledListener | null = null;
  let activeCaptureId = 'missing-id';

  const sessionStorage = createStorageArea();
  const localStorage = createStorageArea();

  const tabsCreate = vi.fn(async () => ({ id: 99 }));
  const offscreenCreateDocument = vi.fn(async () => undefined);
  const offscreenCloseDocument = vi.fn(async () => undefined);

  const runtimeSendMessage = vi.fn(async (message: ExtensionMessage) => {
    if (message.type === 'OFFSCREEN_INIT') {
      activeCaptureId = message.id;
      return { ok: true };
    }
    if (message.type === 'OFFSCREEN_ADD_FRAME' || message.type === 'OFFSCREEN_ABORT') {
      return { ok: true };
    }
    if (message.type === 'OFFSCREEN_FINALIZE') {
      return {
        ok: true,
        result: {
          captureId: activeCaptureId,
          width: 100,
          height: 100,
          byteSize: 10,
          wasScaled: false,
        },
      };
    }
    return { ok: true };
  });

  const sampleTab: chrome.tabs.Tab = {
    id: 42,
    windowId: 7,
    index: 0,
    highlighted: true,
    active: true,
    pinned: false,
    incognito: false,
    selected: true,
    discarded: false,
    autoDiscardable: true,
    groupId: -1,
    url: 'https://example.com/page',
    title: 'Example Page',
  };

  const chromeMock: Record<string, unknown> = {
    runtime: {
      onMessage: {
        addListener: vi.fn((fn: MessageListener) => {
          registeredListener = fn;
        }),
      },
      onInstalled: {
        addListener: vi.fn((fn: InstalledListener) => {
          registeredInstalledListener = fn;
        }),
      },
      sendMessage: runtimeSendMessage,
      getURL: vi.fn((path: string) => `chrome-extension://test-ext-id/${path}`),
      getContexts: vi.fn(async () => []),
    },
    tabs: {
      get: vi.fn(async () => sampleTab),
      query: vi.fn(async () => [sampleTab]),
      create: tabsCreate,
      captureVisibleTab: vi.fn(async () => 'data:image/png;base64,iVBORw0KGgo='),
      sendMessage: vi.fn(async (_tabId: number, msg: ExtensionMessage) => {
        if (msg.type === 'PREPARE_CAPTURE') {
          return {
            ok: true,
            result: {
              totalWidth: 1280,
              totalHeight: 800,
              viewportWidth: 1280,
              viewportHeight: 800,
              dpr: 2,
              scrollPositions: [0],
            },
          };
        }
        return { ok: true };
      }),
    },
    scripting: {
      executeScript: vi.fn(async () => [
        {
          result: {
            w: 1280,
            h: 800,
            dpr: 2,
            scrollX: 0,
            scrollY: 0,
          },
        },
      ]),
    },
    storage: {
      session: sessionStorage,
      local: localStorage,
    },
    action: {
      setBadgeText: vi.fn(async () => undefined),
      setBadgeBackgroundColor: vi.fn(async () => undefined),
    },
    commands: {
      onCommand: {
        addListener: vi.fn(),
      },
    },
  };

  if (withOffscreen) {
    chromeMock.offscreen = {
      createDocument: offscreenCreateDocument,
      closeDocument: offscreenCloseDocument,
      Reason: { BLOBS: 'BLOBS' },
    };
  }

  vi.stubGlobal('chrome', chromeMock);
  await import('../src/background/service-worker');

  if (!registeredListener) {
    throw new Error('Service worker did not register a runtime.onMessage listener');
  }

  return {
    listener: registeredListener,
    installedListener: registeredInstalledListener,
    runtimeSendMessage,
    tabsCreate,
    offscreenCreateDocument,
    offscreenCloseDocument,
  };
}

function dispatchMessage(
  listener: MessageListener,
  message: ExtensionMessage,
  sender: chrome.runtime.MessageSender = {},
): Promise<unknown> {
  return new Promise((resolve) => {
    const keepOpen = listener(message, sender, (response) => {
      resolve(response);
    });
    if (!keepOpen) {
      resolve(undefined);
    }
  });
}

describe('service-worker capture completion', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens the editor and notifies completion for visible-area capture', async () => {
    const env = await setupServiceWorker({ withOffscreen: true });

    const response = await dispatchMessage(env.listener, {
      type: 'START_CAPTURE',
      mode: 'visible',
      options: DEFAULT_OPTIONS,
      tabId: 42,
    });
    expect(response).toEqual({ ok: true });

    await vi.waitFor(() => {
      expect(env.tabsCreate).toHaveBeenCalledTimes(1);
    });

    const initCall = env.runtimeSendMessage.mock.calls.find(
      ([msg]) => (msg as ExtensionMessage).type === 'OFFSCREEN_INIT',
    )?.[0] as Extract<ExtensionMessage, { type: 'OFFSCREEN_INIT' }> | undefined;
    expect(initCall).toBeDefined();
    expect(initCall?.mode).toBe('visible');

    expect(env.tabsCreate).toHaveBeenCalledWith({
      url: `chrome-extension://test-ext-id/src/editor/index.html?id=${initCall!.id}`,
    });
    expect(env.offscreenCloseDocument).toHaveBeenCalledTimes(1);
    expect(env.runtimeSendMessage).toHaveBeenCalledWith({
      type: 'CAPTURE_COMPLETE',
      captureId: initCall!.id,
    });
  });

  it('opens the editor and passes cropRect for selected-area capture', async () => {
    const env = await setupServiceWorker({ withOffscreen: true });

    const startResp = await dispatchMessage(env.listener, {
      type: 'START_CAPTURE',
      mode: 'area',
      options: DEFAULT_OPTIONS,
      tabId: 42,
    });
    expect(startResp).toEqual({ ok: true, pendingArea: true });

    const cropRect = { x: 100, y: 120, width: 320, height: 240, dpr: 2 };
    const areaResp = await dispatchMessage(
      env.listener,
      {
        type: 'AREA_SELECTED',
        rect: cropRect,
      },
      {
        tab: {
          id: 42,
          windowId: 7,
          index: 0,
          highlighted: true,
          active: true,
          pinned: false,
          incognito: false,
          selected: true,
          discarded: false,
          autoDiscardable: true,
          groupId: -1,
          url: 'https://example.com/page',
          title: 'Example Page',
        },
      },
    );
    expect(areaResp).toEqual({ ok: true });

    const initCall = env.runtimeSendMessage.mock.calls.find(
      ([msg]) => (msg as ExtensionMessage).type === 'OFFSCREEN_INIT',
    )?.[0] as Extract<ExtensionMessage, { type: 'OFFSCREEN_INIT' }> | undefined;
    expect(initCall).toBeDefined();
    expect(initCall?.mode).toBe('area');
    expect(initCall?.cropRect).toEqual(cropRect);

    expect(env.tabsCreate).toHaveBeenCalledWith({
      url: `chrome-extension://test-ext-id/src/editor/index.html?id=${initCall!.id}`,
    });
    expect(env.offscreenCloseDocument).toHaveBeenCalledTimes(1);
    expect(env.runtimeSendMessage).toHaveBeenCalledWith({
      type: 'CAPTURE_COMPLETE',
      captureId: initCall!.id,
    });
  });

  it('opens the editor and notifies completion for full-page capture', async () => {
    const env = await setupServiceWorker({ withOffscreen: true });

    const response = await dispatchMessage(env.listener, {
      type: 'START_CAPTURE',
      mode: 'full',
      options: DEFAULT_OPTIONS,
      tabId: 42,
    });
    expect(response).toEqual({ ok: true });

    await vi.waitFor(() => {
      expect(env.tabsCreate).toHaveBeenCalledTimes(1);
    });

    const initCall = env.runtimeSendMessage.mock.calls.find(
      ([msg]) => (msg as ExtensionMessage).type === 'OFFSCREEN_INIT',
    )?.[0] as Extract<ExtensionMessage, { type: 'OFFSCREEN_INIT' }> | undefined;
    expect(initCall).toBeDefined();
    expect(initCall?.mode).toBe('full');

    expect(env.tabsCreate).toHaveBeenCalledWith({
      url: `chrome-extension://test-ext-id/src/editor/index.html?id=${initCall!.id}`,
    });
    expect(env.runtimeSendMessage).toHaveBeenCalledWith({
      type: 'CAPTURE_COMPLETE',
      captureId: initCall!.id,
    });
  });

  it('saves pending session and opens editor with stitch=1 when offscreen API is unavailable', async () => {
    const env = await setupServiceWorker({ withOffscreen: false });

    const response = await dispatchMessage(env.listener, {
      type: 'START_CAPTURE',
      mode: 'visible',
      options: DEFAULT_OPTIONS,
      tabId: 42,
    });
    expect(response).toEqual({ ok: true });

    await vi.waitFor(() => {
      expect(env.tabsCreate).toHaveBeenCalledTimes(1);
    });

    expect(savePendingSessionMock).toHaveBeenCalledTimes(1);
    const savedSession = savePendingSessionMock.mock.calls[0][0] as { id: string; mode: string };
    expect(savedSession.mode).toBe('visible');

    expect(env.tabsCreate).toHaveBeenCalledWith({
      url: `chrome-extension://test-ext-id/src/editor/index.html?id=${savedSession.id}&stitch=1`,
    });
    expect(env.runtimeSendMessage).toHaveBeenCalledWith({
      type: 'CAPTURE_COMPLETE',
      captureId: savedSession.id,
    });
  });

  it('opens the welcome guide only on fresh install', async () => {
    const env = await setupServiceWorker({ withOffscreen: true });
    expect(env.installedListener).not.toBeNull();

    env.installedListener!({ reason: 'update' as chrome.runtime.OnInstalledReason });
    expect(env.tabsCreate).not.toHaveBeenCalled();

    env.installedListener!({ reason: 'install' as chrome.runtime.OnInstalledReason });
    expect(env.tabsCreate).toHaveBeenCalledTimes(1);
    expect(env.tabsCreate).toHaveBeenCalledWith({
      url: 'chrome-extension://test-ext-id/src/welcome/index.html',
    });
  });
});
