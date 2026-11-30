import { Maximize2, Minus, Plus } from 'lucide-react';

interface ZoomBarProps {
  zoom: number;
  isFit: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
  onFit: () => void;
}

export function ZoomBar({
  zoom,
  isFit,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  onFit,
}: ZoomBarProps) {
  const pct = Math.round(zoom * 100);

  return (
    <div
      className="sp-card-border fixed bottom-4 right-4 z-20 flex items-center gap-1 p-1 rounded-[10px] bg-[var(--surface-elevated)]/95 backdrop-blur-md border border-[var(--border-subtle)] shadow-md select-none"
      role="group"
      aria-label="Canvas zoom controls"
    >
      <button
        type="button"
        aria-label="Zoom out"
        title="Zoom out (-)"
        onClick={onZoomOut}
        className="sp-btn sp-surface-hover p-1.5 rounded-[7px] text-[var(--ink-secondary)]"
      >
        <Minus className="w-3.5 h-3.5" strokeWidth={1.75} />
      </button>

      <button
        type="button"
        title="Reset to 100% (0)"
        onClick={onZoomReset}
        className="sp-btn sp-surface-hover px-2 py-1 rounded-[7px] text-[11.5px] font-mono tabular-nums text-[var(--ink-primary)] min-w-[48px] text-center"
      >
        {pct}%
      </button>

      <button
        type="button"
        aria-label="Zoom in"
        title="Zoom in (+)"
        onClick={onZoomIn}
        className="sp-btn sp-surface-hover p-1.5 rounded-[7px] text-[var(--ink-secondary)]"
      >
        <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
      </button>

      <span className="h-4 w-px bg-[var(--border-subtle)] mx-0.5" aria-hidden="true" />

      <button
        type="button"
        aria-pressed={isFit}
        onClick={onFit}
        className="sp-btn sp-surface-hover inline-flex items-center gap-1 px-2 py-1 rounded-[7px] text-[11.5px] font-medium text-[var(--ink-secondary)] aria-[pressed=true]:bg-[var(--accent-solid)] aria-[pressed=true]:text-[var(--accent-solid-fg)]"
        title="Fit image to workspace width"
      >
        <Maximize2 className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
        Fit
      </button>
    </div>
  );
}
