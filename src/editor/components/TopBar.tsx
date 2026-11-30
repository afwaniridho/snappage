import { useEffect, useId, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  FileText,
  History,
  Monitor,
  Moon,
  Redo2,
  RotateCcw,
  Sun,
  Undo2,
} from 'lucide-react';
import { formatBytes, getHostname } from '../../lib/domUtils';
import { BrandMark } from '../../shared/BrandMark';
import type { CaptureRecord, PdfLayout, ThemePreference } from '../../shared/types';

interface TopBarProps {
  capture: CaptureRecord | null;
  effectiveWidth: number;
  effectiveHeight: number;
  canUndo: boolean;
  canRedo: boolean;
  hasEdits: boolean;
  theme: ThemePreference;
  copied: boolean;
  exporting: boolean;
  historyCount: number;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  onCycleTheme: () => void;
  onCopyPng: () => void;
  onDownloadPng: () => void;
  onDownloadPdf: (layout: PdfLayout) => void;
  onOpenHistory: () => void;
}

export function TopBar({
  capture,
  effectiveWidth,
  effectiveHeight,
  canUndo,
  canRedo,
  hasEdits,
  theme,
  copied,
  exporting,
  historyCount,
  onUndo,
  onRedo,
  onReset,
  onCycleTheme,
  onCopyPng,
  onDownloadPng,
  onDownloadPdf,
  onOpenHistory,
}: TopBarProps) {
  const [pdfMenuOpen, setPdfMenuOpen] = useState(false);
  const pdfMenuRef = useRef<HTMLDivElement>(null);
  const pdfMenuId = useId();

  useEffect(() => {
    if (!pdfMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (pdfMenuRef.current && !pdfMenuRef.current.contains(e.target as Node)) {
        setPdfMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPdfMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pdfMenuOpen]);

  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;
  const themeLabel =
    theme === 'light' ? 'Theme: Light' : theme === 'dark' ? 'Theme: Dark' : 'Theme: System';

  return (
    <header className="h-13 shrink-0 px-3.5 flex items-center justify-between gap-3 bg-[var(--surface-0)] border-b border-[var(--border-subtle)] select-none z-20">
      {/* Left: brand + capture metadata */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-7 h-7 rounded-[8px] bg-[var(--accent-solid)] text-[var(--accent-solid-fg)] flex items-center justify-center shrink-0">
          <BrandMark className="w-4 h-4" />
        </div>

        {capture ? (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h1 className="text-[13px] font-semibold truncate max-w-[240px]">
                  {capture.title || getHostname(capture.url)}
                </h1>
                {capture.wasScaled && (
                  <span
                    className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-[var(--surface-2)] text-[var(--ink-secondary)] border border-[var(--border-subtle)] shrink-0"
                    title="Page exceeded maximum browser canvas bounds and was proportionally scaled"
                  >
                    Scaled
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--ink-muted)] truncate max-w-[340px] tabular-nums">
                {getHostname(capture.url)} · {effectiveWidth} × {effectiveHeight} px ·{' '}
                {formatBytes(capture.byteSize)}
              </p>
            </div>
          </div>
        ) : (
          <h1 className="text-[13px] font-semibold">SnapPage Editor</h1>
        )}

        <button
          type="button"
          onClick={onOpenHistory}
          className="sp-btn sp-surface-hover ml-1 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-[12px] font-medium bg-[var(--surface-1)] border border-[var(--border-subtle)] text-[var(--ink-secondary)]"
          title="Browse locally saved captures"
        >
          <History className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span className="hidden sm:inline">Captures</span>
          <span className="tabular-nums text-[11px] text-[var(--ink-muted)]">{historyCount}</span>
        </button>
      </div>

      {/* Right: history actions, theme, export */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          aria-label="Undo"
          title="Undo (Ctrl/Cmd+Z)"
          aria-disabled={!canUndo}
          onClick={() => canUndo && onUndo()}
          className="sp-btn sp-surface-hover p-2 rounded-[8px] border border-transparent text-[var(--ink-secondary)] aria-disabled:opacity-35 aria-disabled:cursor-not-allowed"
        >
          <Undo2 className="w-4 h-4" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          aria-label="Redo"
          title="Redo (Ctrl/Cmd+Shift+Z)"
          aria-disabled={!canRedo}
          onClick={() => canRedo && onRedo()}
          className="sp-btn sp-surface-hover p-2 rounded-[8px] border border-transparent text-[var(--ink-secondary)] aria-disabled:opacity-35 aria-disabled:cursor-not-allowed"
        >
          <Redo2 className="w-4 h-4" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          aria-label="Reset edits"
          title="Reset all edits"
          aria-disabled={!hasEdits}
          onClick={() => hasEdits && onReset()}
          className="sp-btn sp-surface-hover p-2 rounded-[8px] border border-transparent text-[var(--ink-secondary)] aria-disabled:opacity-35 aria-disabled:cursor-not-allowed"
        >
          <RotateCcw className="w-4 h-4" strokeWidth={1.75} />
        </button>

        <span
          role="separator"
          aria-orientation="vertical"
          className="h-5 w-px mx-1 bg-[var(--border-subtle)]"
        />

        <button
          type="button"
          aria-label={themeLabel}
          title={themeLabel}
          onClick={onCycleTheme}
          className="sp-btn sp-surface-hover p-2 rounded-[8px] border border-transparent text-[var(--ink-secondary)]"
        >
          <ThemeIcon className="w-4 h-4" strokeWidth={1.75} />
        </button>

        <span
          role="separator"
          aria-orientation="vertical"
          className="h-5 w-px mx-1 bg-[var(--border-subtle)]"
        />

        <button
          type="button"
          disabled={!capture || exporting}
          onClick={onCopyPng}
          className="sp-btn sp-surface-hover inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-[12px] font-medium bg-[var(--surface-1)] border border-[var(--border-subtle)] text-[var(--ink-primary)] disabled:opacity-40 disabled:cursor-not-allowed"
          title="Copy edited PNG to clipboard"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
          ) : (
            <Copy className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          )}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>

        <button
          type="button"
          disabled={!capture || exporting}
          onClick={onDownloadPng}
          className="sp-btn sp-primary-hover inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[12px] font-medium bg-[var(--accent-solid)] text-[var(--accent-solid-fg)] disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Download className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
          <span>Export PNG</span>
        </button>

        <div className="relative" ref={pdfMenuRef}>
          <button
            type="button"
            disabled={!capture || exporting}
            aria-haspopup="menu"
            aria-expanded={pdfMenuOpen}
            aria-controls={pdfMenuId}
            onClick={() => setPdfMenuOpen((v) => !v)}
            className="sp-btn sp-surface-hover inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] text-[12px] font-medium bg-[var(--surface-1)] border border-[var(--border-subtle)] text-[var(--ink-primary)] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <FileText className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>PDF</span>
            <ChevronDown className="w-3 h-3 text-[var(--ink-muted)]" aria-hidden="true" />
          </button>

          {pdfMenuOpen && (
            <div
              id={pdfMenuId}
              role="menu"
              aria-label="PDF export layout"
              className="sp-card-border absolute right-0 mt-1.5 w-52 p-1 rounded-[10px] bg-[var(--surface-elevated)] border border-[var(--border-subtle)] shadow-lg z-50"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setPdfMenuOpen(false);
                  onDownloadPdf('paginated');
                }}
                className="sp-btn sp-surface-hover w-full text-left px-2.5 py-2 rounded-[7px] flex flex-col gap-0.5"
              >
                <span className="text-[12px] font-medium text-[var(--ink-primary)]">
                  Paginated A4 PDF
                </span>
                <span className="text-[10.5px] text-[var(--ink-muted)]">
                  Cleanly splits tall pages for printing
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setPdfMenuOpen(false);
                  onDownloadPdf('single');
                }}
                className="sp-btn sp-surface-hover w-full text-left px-2.5 py-2 rounded-[7px] flex flex-col gap-0.5"
              >
                <span className="text-[12px] font-medium text-[var(--ink-primary)]">
                  Single Continuous Page
                </span>
                <span className="text-[10.5px] text-[var(--ink-muted)]">
                  One uninterrupted PDF sheet
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
