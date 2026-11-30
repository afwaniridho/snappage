import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Crop,
  FolderOpen,
  Lock,
  Monitor,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import { listCaptures } from '../lib/captureStore';
import { BrandMark } from '../shared/BrandMark';
import { ext, isCapturableUrl } from '../shared/browser';
import {
  DEFAULT_CAPTURE_OPTIONS,
  getCaptureOptions,
  getThemePreference,
  IDLE_CAPTURE_STATUS,
  setCaptureOptions,
} from '../shared/storage';
import type { CaptureMode, CaptureOptions, CaptureStatus, ExtensionMessage } from '../shared/types';

export function PopupApp() {
  const [options, setOptions] = useState<CaptureOptions>(DEFAULT_CAPTURE_OPTIONS);
  const [status, setStatus] = useState<CaptureStatus>(IDLE_CAPTURE_STATUS);
  const [activeTab, setActiveTab] = useState<chrome.tabs.Tab | null>(null);
  const [capturable, setCapturable] = useState<boolean>(true);
  const [captureCount, setCaptureCount] = useState<number>(0);
  const [consoleErrorCount, setConsoleErrorCount] = useState<number | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const init = async () => {
      const [savedOptions, theme, tabs, captures, statusRes] = await Promise.all([
        getCaptureOptions(),
        getThemePreference(),
        ext.tabs.query({ active: true, currentWindow: true }),
        listCaptures().catch(() => []),
        ext.runtime
          .sendMessage({ type: 'GET_CAPTURE_STATUS' } satisfies ExtensionMessage)
          .catch(() => null),
      ]);

      if (!mounted) return;

      if (theme === 'light' || theme === 'dark') {
        document.documentElement.setAttribute('data-theme', theme);
      }

      setOptions(savedOptions);
      setCaptureCount(captures.length);

      const tab = tabs[0] ?? null;
      setActiveTab(tab);
      const canCapture = isCapturableUrl(tab?.url);
      setCapturable(canCapture);

      const currentStatus = (statusRes as { status?: CaptureStatus } | null)?.status;
      if (currentStatus) {
        setStatus(currentStatus);
      }

      if (savedOptions.includeDevContext && canCapture && tab?.id !== undefined) {
        const hookRes = (await ext.runtime
          .sendMessage({
            type: 'ATTACH_CONSOLE_HOOK',
            tabId: tab.id,
          } satisfies ExtensionMessage)
          .catch(() => null)) as { ok?: boolean; count?: number } | null;
        if (mounted && hookRes?.ok && typeof hookRes.count === 'number') {
          setConsoleErrorCount(hookRes.count);
        }
      }
    };

    void init();

    const onMessage = (message: ExtensionMessage) => {
      if (message.type === 'CAPTURE_PROGRESS') {
        setStatus(message.status);
        if (message.status.lastError) {
          setErrorText(message.status.lastError);
        }
      } else if (message.type === 'CAPTURE_ERROR') {
        setErrorText(message.error);
        setStatus(IDLE_CAPTURE_STATUS);
      } else if (message.type === 'CAPTURE_COMPLETE') {
        setStatus(IDLE_CAPTURE_STATUS);
        void listCaptures().then((items) => setCaptureCount(items.length));
      }
    };

    ext.runtime.onMessage.addListener(onMessage);
    return () => {
      mounted = false;
      ext.runtime.onMessage.removeListener(onMessage);
    };
  }, []);

  const handleToggleDevContext = useCallback(
    async (checked: boolean) => {
      const updated = await setCaptureOptions({ includeDevContext: checked });
      setOptions(updated);
      if (checked && capturable && activeTab?.id !== undefined) {
        const res = (await ext.runtime
          .sendMessage({
            type: 'ATTACH_CONSOLE_HOOK',
            tabId: activeTab.id,
          } satisfies ExtensionMessage)
          .catch(() => null)) as { ok?: boolean; count?: number } | null;
        if (res?.ok && typeof res.count === 'number') {
          setConsoleErrorCount(res.count);
        }
      } else if (!checked) {
        setConsoleErrorCount(null);
      }
    },
    [activeTab?.id, capturable],
  );

  const handleToggleSticky = useCallback(async (checked: boolean) => {
    const updated = await setCaptureOptions({ hideStickyElements: checked });
    setOptions(updated);
  }, []);

  const startCapture = useCallback(
    async (mode: CaptureMode) => {
      if (!capturable || activeTab?.id === undefined) return;
      setErrorText(null);

      const response = (await ext.runtime
        .sendMessage({
          type: 'START_CAPTURE',
          mode,
          options,
          tabId: activeTab.id,
        } satisfies ExtensionMessage)
        .catch((err) => ({
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to reach extension worker',
        }))) as { ok?: boolean; pendingArea?: boolean; error?: string } | null;

      if (response && !response.ok) {
        setErrorText(response.error ?? 'Failed to start capture');
        return;
      }

      if (mode === 'area') {
        window.close();
      }
    },
    [activeTab?.id, capturable, options],
  );

  const handleCancel = useCallback(async () => {
    await ext.runtime.sendMessage({ type: 'CANCEL_CAPTURE' } satisfies ExtensionMessage);
    setStatus(IDLE_CAPTURE_STATUS);
  }, []);

  const openEditor = useCallback(async () => {
    const url = ext.runtime.getURL('src/editor/index.html');
    await ext.tabs.create({ url });
    window.close();
  }, []);

  const isBusy = status.phase !== 'idle';
  const progressPct =
    status.totalFrames > 0
      ? Math.min(100, Math.round((status.currentFrame / status.totalFrames) * 100))
      : 0;

  return (
    <div className="flex flex-col bg-[var(--surface-0)] text-[var(--ink-primary)] p-3.5 gap-3 select-none">
      {/* Header */}
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-[8px] bg-[var(--accent-solid)] text-[var(--accent-solid-fg)] flex items-center justify-center">
            <BrandMark className="w-4 h-4" />
          </div>
          <div className="leading-tight">
            <h1 className="text-[13.5px] font-semibold tracking-tight">SnapPage</h1>
            <p className="text-[11px] text-[var(--ink-muted)]">Full-page capture</p>
          </div>
        </div>
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-[var(--surface-1)] text-[var(--ink-secondary)] border border-[var(--border-subtle)]"
          title="All stitching, redaction, and exports run locally in your browser"
        >
          <ShieldCheck className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
          100% Local
        </span>
      </header>

      {/* Restricted page notice */}
      {!capturable && (
        <div
          role="alert"
          className="sp-card-border flex items-start gap-2.5 p-2.5 rounded-[10px] bg-[var(--surface-1)] border border-[var(--border-subtle)] text-[12px] text-[var(--ink-secondary)]"
        >
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[var(--ink-primary)]" strokeWidth={1.75} />
          <p className="leading-snug">
            Browser system pages and extension stores block screen capture. Switch to a regular web
            page to capture.
          </p>
        </div>
      )}

      {/* Error banner */}
      {errorText && (
        <div
          role="alert"
          className="flex items-start gap-2 p-2.5 rounded-[10px] bg-[var(--danger-surface)] border border-[var(--danger-ink)]/30 text-[12px] text-[var(--danger-ink)]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
          <span className="flex-1 leading-snug">{errorText}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setErrorText(null)}
            className="sp-btn p-0.5 rounded hover:opacity-75"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Active capture progress */}
      {isBusy ? (
        <section
          aria-live="polite"
          className="sp-card-border flex flex-col gap-3 p-3 rounded-[12px] bg-[var(--surface-1)] border border-[var(--border-subtle)]"
        >
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="font-medium text-[var(--ink-primary)]">
              {status.stepLabel || 'Capturing page…'}
            </span>
            <span className="tabular-nums font-mono text-[11.5px] text-[var(--ink-secondary)]">
              {progressPct}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[var(--surface-2)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--accent-solid)] transition-[width] duration-150 ease-out"
              style={{ width: `${Math.max(8, progressPct)}%` }}
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="tabular-nums text-[11px] text-[var(--ink-muted)]">
              {status.totalFrames > 1
                ? `Frame ${status.currentFrame} of ${status.totalFrames}`
                : 'Processing frame'}
            </span>
            <button
              type="button"
              onClick={handleCancel}
              className="sp-btn sp-surface-hover px-2.5 py-1 rounded-[7px] text-[11.5px] font-medium border border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--ink-primary)]"
            >
              Cancel
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Capture actions */}
          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={!capturable}
              onClick={() => void startCapture('full')}
              className="sp-btn sp-primary-hover w-full flex items-center justify-between px-3.5 py-2.5 rounded-[10px] bg-[var(--accent-solid)] text-[var(--accent-solid-fg)] font-medium text-[13px] disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
            >
              <span className="flex items-center gap-2">
                <Camera className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                Capture Full Page
              </span>
              <kbd className="text-[10.5px] font-mono opacity-75 px-1.5 py-0.5 rounded bg-[var(--accent-solid-fg)]/12">
                ⌥⇧P
              </kbd>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!capturable}
                onClick={() => void startCapture('visible')}
                className="sp-btn sp-surface-hover flex items-center justify-center gap-1.5 px-3 py-2 rounded-[9px] bg-[var(--surface-1)] border border-[var(--border-subtle)] text-[12px] font-medium text-[var(--ink-primary)] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Monitor className="w-3.5 h-3.5 text-[var(--ink-secondary)]" strokeWidth={1.75} />
                Visible Area
              </button>
              <button
                type="button"
                disabled={!capturable}
                onClick={() => void startCapture('area')}
                className="sp-btn sp-surface-hover flex items-center justify-center gap-1.5 px-3 py-2 rounded-[9px] bg-[var(--surface-1)] border border-[var(--border-subtle)] text-[12px] font-medium text-[var(--ink-primary)] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Crop className="w-3.5 h-3.5 text-[var(--ink-secondary)]" strokeWidth={1.75} />
                Select Area
              </button>
            </div>
          </div>

          {/* Options card */}
          <div className="sp-card-border flex flex-col divide-y divide-[var(--border-subtle)] rounded-[12px] bg-[var(--surface-1)] border border-[var(--border-subtle)]">
            <label className="flex items-center justify-between gap-3 p-3 cursor-pointer">
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--ink-primary)]">
                  <Terminal className="w-3.5 h-3.5 text-[var(--ink-secondary)]" strokeWidth={1.75} />
                  Include Dev Context
                  {options.includeDevContext && consoleErrorCount !== null && (
                    <span className="tabular-nums px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-[var(--surface-2)] text-[var(--ink-secondary)] border border-[var(--border-subtle)]">
                      {consoleErrorCount} err
                    </span>
                  )}
                </span>
                <span className="text-[11px] text-[var(--ink-muted)] leading-snug">
                  Appends URL, timestamp & console.error footer
                </span>
              </div>
              <input
                type="checkbox"
                switch
                checked={options.includeDevContext}
                onChange={(e) => void handleToggleDevContext(e.target.checked)}
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3 cursor-pointer">
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[12.5px] font-medium text-[var(--ink-primary)]">
                  Hide Sticky Headers
                </span>
                <span className="text-[11px] text-[var(--ink-muted)] leading-snug">
                  Prevents fixed navbars from repeating in frames
                </span>
              </div>
              <input
                type="checkbox"
                switch
                checked={options.hideStickyElements}
                onChange={(e) => void handleToggleSticky(e.target.checked)}
              />
            </label>
          </div>
        </>
      )}

      {/* Footer */}
      <footer className="flex items-center justify-between pt-1 border-t border-[var(--border-subtle)] text-[11.5px] text-[var(--ink-muted)]">
        <span className="tabular-nums">
          {captureCount === 0
            ? 'No saved captures yet'
            : `${captureCount} local ${captureCount === 1 ? 'capture' : 'captures'}`}
        </span>
        {captureCount > 0 && (
          <button
            type="button"
            onClick={() => void openEditor()}
            className="sp-btn sp-surface-hover inline-flex items-center gap-1 px-2 py-1 rounded-[7px] text-[11.5px] font-medium text-[var(--ink-primary)]"
          >
            <FolderOpen className="w-3.5 h-3.5" strokeWidth={1.75} />
            Open Editor
          </button>
        )}
      </footer>
    </div>
  );
}
