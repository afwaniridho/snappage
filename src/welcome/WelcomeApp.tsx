import { useEffect } from 'react';
import {
  Camera,
  ExternalLink,
  FolderOpen,
  Keyboard,
  Lock,
  Pin,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { BrandMark } from '../shared/BrandMark';
import { ext } from '../shared/browser';
import { getThemePreference } from '../shared/storage';

const DEMO_TEST_URL = 'https://afwaniridho.github.io/snappage/';

export function WelcomeApp() {
  useEffect(() => {
    void getThemePreference().then((theme) => {
      if (theme === 'light' || theme === 'dark') {
        document.documentElement.setAttribute('data-theme', theme);
      }
    });
  }, []);

  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
  const shortcutLabel = isMac ? '⌥⇧P' : 'Alt+Shift+P';

  const openEditor = () => {
    const url = ext.runtime.getURL('src/editor/index.html');
    void ext.tabs.create({ url });
  };

  return (
    <div className="min-h-screen bg-[var(--surface-0)] text-[var(--ink-primary)] flex flex-col">
      <div className="w-full max-w-[820px] mx-auto px-6 py-8 flex-1 flex flex-col gap-6">
        {/* Header */}
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-[10px] bg-[var(--accent-solid)] text-[var(--accent-solid-fg)] flex items-center justify-center shadow-sm">
              <BrandMark className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[15px] font-semibold tracking-tight">SnapPage</div>
              <div className="text-[12px] text-[var(--ink-muted)]">
                Full-Page Screenshot &amp; Local Editor
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-medium bg-[var(--surface-1)] text-[var(--ink-secondary)] border border-[var(--border-subtle)]">
            <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            100% Local · Zero Tracking
          </span>
        </header>

        {/* Hero */}
        <section className="flex flex-col gap-3">
          <h1 className="text-[32px] sm:text-[36px] font-bold tracking-tight leading-[1.12]">
            You&apos;re ready to capture cleaner screenshots.
          </h1>
          <p className="text-[15px] text-[var(--ink-secondary)] leading-relaxed max-w-[640px]">
            SnapPage captures full scrolling webpages without repeating sticky headers, lets you
            annotate and permanently blur sensitive data, optionally attaches QA console errors, and
            exports PNG or PDF — completely offline inside your browser.
          </p>
        </section>

        {/* 3-step onboarding grid */}
        <section aria-label="Quick start steps" className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <article className="sp-card-border flex flex-col gap-3 p-5 rounded-[14px] bg-[var(--surface-1)] border border-[var(--border-subtle)]">
            <div className="flex items-center justify-between">
              <span className="w-8 h-8 rounded-[9px] bg-[var(--surface-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--ink-primary)]">
                <Pin className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <span className="text-[11px] font-mono text-[var(--ink-muted)]">STEP 1</span>
            </div>
            <div className="flex flex-col gap-1.5">
              <h2 className="text-[14.5px] font-semibold">Pin to your toolbar</h2>
              <p className="text-[12.5px] text-[var(--ink-secondary)] leading-relaxed">
                Click the Extensions puzzle icon at the top-right of your browser and click the pin
                icon next to <strong>SnapPage</strong> for one-click access.
              </p>
            </div>
          </article>

          <article className="sp-card-border flex flex-col gap-3 p-5 rounded-[14px] bg-[var(--surface-1)] border border-[var(--border-subtle)]">
            <div className="flex items-center justify-between">
              <span className="w-8 h-8 rounded-[9px] bg-[var(--surface-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--ink-primary)]">
                <Camera className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <span className="text-[11px] font-mono text-[var(--ink-muted)]">STEP 2</span>
            </div>
            <div className="flex flex-col gap-1.5">
              <h2 className="text-[14.5px] font-semibold">Capture any webpage</h2>
              <p className="text-[12.5px] text-[var(--ink-secondary)] leading-relaxed">
                Open any regular website and click the SnapPage icon — or press{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-[var(--surface-elevated)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)]">
                  {shortcutLabel}
                </kbd>{' '}
                for an instant full-page scrolling capture.
              </p>
            </div>
          </article>

          <article className="sp-card-border flex flex-col gap-3 p-5 rounded-[14px] bg-[var(--surface-1)] border border-[var(--border-subtle)]">
            <div className="flex items-center justify-between">
              <span className="w-8 h-8 rounded-[9px] bg-[var(--surface-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--ink-primary)]">
                <Sparkles className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <span className="text-[11px] font-mono text-[var(--ink-muted)]">STEP 3</span>
            </div>
            <div className="flex flex-col gap-1.5">
              <h2 className="text-[14.5px] font-semibold">Annotate, blur &amp; export</h2>
              <p className="text-[12.5px] text-[var(--ink-secondary)] leading-relaxed">
                Your capture opens automatically in the local editor. Crop, draw boxes or arrows,
                blur sensitive fields, and copy or export PNG and PDF files.
              </p>
            </div>
          </article>
        </section>

        {/* Browser restriction notice */}
        <section className="sp-card-border flex items-start gap-3 p-4 rounded-[12px] bg-[var(--surface-1)] border border-[var(--border-subtle)]">
          <Lock
            className="w-4 h-4 shrink-0 mt-0.5 text-[var(--ink-primary)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div className="text-[13px] text-[var(--ink-secondary)] leading-relaxed">
            <strong className="text-[var(--ink-primary)]">Good to know:</strong> Browsers block
            extensions from capturing internal system tabs (such as{' '}
            <code className="font-mono text-[12px]">chrome://</code> pages, this welcome tab, and
            extension store pages). Switch to any regular website — or open our demo page below —
            to try your first capture.
          </div>
        </section>

        {/* Actions */}
        <section className="flex flex-wrap items-center gap-3">
          <a
            href={DEMO_TEST_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="sp-btn sp-primary-hover inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] bg-[var(--accent-solid)] text-[var(--accent-solid-fg)] text-[13.5px] font-medium shadow-sm"
          >
            <ExternalLink className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
            Try SnapPage on a live page
          </a>
          <button
            type="button"
            onClick={openEditor}
            className="sp-btn sp-surface-hover inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] bg-[var(--surface-1)] border border-[var(--border-subtle)] text-[var(--ink-primary)] text-[13.5px] font-medium"
          >
            <FolderOpen className="w-4 h-4 text-[var(--ink-secondary)]" strokeWidth={1.75} aria-hidden="true" />
            Open Local Editor
          </button>
          <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--ink-muted)] ml-auto">
            <Keyboard className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            Shortcut: <kbd className="font-mono text-[11.5px] text-[var(--ink-secondary)]">{shortcutLabel}</kbd>
          </span>
        </section>

        {/* Footer */}
        <footer className="mt-auto pt-5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 text-[12px] text-[var(--ink-muted)]">
          <span>Free &amp; open-source · No accounts · No cloud uploads</span>
          <a
            href="https://github.com/afwaniridho/snappage/issues"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[var(--ink-primary)] underline underline-offset-4"
          >
            Report a bug or request a feature
          </a>
        </footer>
      </div>
    </div>
  );
}
