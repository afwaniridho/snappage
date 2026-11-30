import { useEffect, useRef } from 'react';
import {
  ArrowUpRight,
  Check,
  Crop,
  Droplet,
  MousePointer,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { CropRect, EditorTool } from '../../shared/types';

export const ANNOTATION_COLORS = [
  { label: 'Red', value: 'oklch(0.58 0.22 25)' },
  { label: 'Amber', value: 'oklch(0.72 0.16 65)' },
  { label: 'Obsidian', value: 'oklch(0.16 0 0)' },
  { label: 'White', value: 'oklch(0.98 0 0)' },
];

export const STROKE_WIDTHS = [2, 4, 6];
export const BLUR_LEVELS = [
  { label: 'Subtle', value: 8 },
  { label: 'Medium', value: 16 },
  { label: 'Strong', value: 28 },
];

interface ToolDockProps {
  activeTool: EditorTool;
  strokeColor: string;
  strokeWidth: number;
  blurRadius: number;
  draftCrop: CropRect | null;
  selectedAnnotationId: string | null;
  statusMessage: string;
  onSelectTool: (tool: EditorTool) => void;
  onChangeColor: (color: string) => void;
  onChangeStrokeWidth: (width: number) => void;
  onChangeBlurRadius: (radius: number) => void;
  onApplyCrop: () => void;
  onCancelCrop: () => void;
  onDeleteSelected: () => void;
}

const TOOLS: Array<{
  id: EditorTool;
  label: string;
  shortcut: string;
  Icon: typeof MousePointer;
}> = [
  { id: 'select', label: 'Select', shortcut: 'V', Icon: MousePointer },
  { id: 'crop', label: 'Crop', shortcut: 'C', Icon: Crop },
  { id: 'rect', label: 'Box', shortcut: 'R', Icon: Square },
  { id: 'arrow', label: 'Arrow', shortcut: 'A', Icon: ArrowUpRight },
  { id: 'blur', label: 'Redact Blur', shortcut: 'B', Icon: Droplet },
];

export function ToolDock({
  activeTool,
  strokeColor,
  strokeWidth,
  blurRadius,
  draftCrop,
  selectedAnnotationId,
  statusMessage,
  onSelectTool,
  onChangeColor,
  onChangeStrokeWidth,
  onChangeBlurRadius,
  onApplyCrop,
  onCancelCrop,
  onDeleteSelected,
}: ToolDockProps) {
  const toolbarRef = useRef<HTMLDivElement>(null);

  // Roving tabindex fallback when native focusgroup is unsupported
  useEffect(() => {
    const bar = toolbarRef.current;
    if (!bar || 'focusGroup' in HTMLElement.prototype) return;

    const getItems = () =>
      Array.from(bar.querySelectorAll<HTMLButtonElement>('button[data-toolbar-item]'));

    const items = getItems();
    items.forEach((btn, i) => {
      btn.tabIndex = i === 0 ? 0 : -1;
    });

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const list = getItems();
      if (target instanceof HTMLButtonElement && list.includes(target)) {
        list.forEach((btn) => {
          btn.tabIndex = btn === target ? 0 : -1;
        });
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const list = getItems();
      const idx = list.findIndex((b) => b === document.activeElement);
      if (idx === -1) return;

      const rtl = getComputedStyle(bar).direction === 'rtl';
      let delta = 0;
      if (e.key === 'ArrowRight') delta = rtl ? -1 : 1;
      else if (e.key === 'ArrowLeft') delta = rtl ? 1 : -1;
      else if (e.key === 'Home') {
        e.preventDefault();
        list[0]?.focus();
        return;
      } else if (e.key === 'End') {
        e.preventDefault();
        list[list.length - 1]?.focus();
        return;
      } else {
        return;
      }

      e.preventDefault();
      const nextIdx = (idx + delta + list.length) % list.length;
      list[nextIdx]?.focus();
    };

    bar.addEventListener('focusin', onFocusIn);
    bar.addEventListener('keydown', onKeyDown);
    return () => {
      bar.removeEventListener('focusin', onFocusIn);
      bar.removeEventListener('keydown', onKeyDown);
    };
  }, [activeTool, selectedAnnotationId]);

  const showShapeOptions = activeTool === 'rect' || activeTool === 'arrow';

  return (
    <div className="shrink-0 px-3.5 py-2 bg-[var(--surface-0)] border-b border-[var(--border-subtle)] flex items-center justify-center gap-3 flex-wrap select-none z-10">
      <div
        ref={toolbarRef}
        role="toolbar"
        focusgroup="toolbar wrap"
        aria-label="Screenshot annotation tools"
        aria-controls="snappage-editor-canvas"
        className="flex items-center flex-wrap gap-1.5"
      >
        <div role="group" aria-label="Primary tools" className="flex items-center gap-1">
          {TOOLS.map(({ id, label, shortcut, Icon }) => {
            const pressed = activeTool === id;
            return (
              <button
                key={id}
                type="button"
                data-toolbar-item
                aria-pressed={pressed}
                aria-label={`${label} (${shortcut})`}
                title={`${label} (${shortcut})`}
                onClick={() => onSelectTool(id)}
                className="sp-btn sp-surface-hover min-h-8 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-[12px] font-medium border border-transparent text-[var(--ink-secondary)]"
              >
                <Icon className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
                <span>{label}</span>
                <kbd className="text-[10px] font-mono opacity-60 hidden md:inline">{shortcut}</kbd>
              </button>
            );
          })}
        </div>

        {showShapeOptions && (
          <>
            <span
              role="separator"
              aria-orientation="vertical"
              className="h-5 w-px mx-1 bg-[var(--border-subtle)]"
            />
            <div role="group" aria-label="Annotation style" className="flex items-center gap-1.5">
              {ANNOTATION_COLORS.map((swatch) => {
                const selected = strokeColor === swatch.value;
                return (
                  <button
                    key={swatch.label}
                    type="button"
                    data-toolbar-item
                    aria-label={`${swatch.label} color`}
                    aria-pressed={selected}
                    title={swatch.label}
                    onClick={() => onChangeColor(swatch.value)}
                    className="sp-btn w-6 h-6 rounded-full flex items-center justify-center border border-[var(--border-strong)] p-0.5"
                    style={{ backgroundColor: 'var(--surface-elevated)' }}
                  >
                    <span
                      className="w-full h-full rounded-full border border-black/15"
                      style={{ backgroundColor: swatch.value }}
                    />
                  </button>
                );
              })}

              <div className="flex items-center gap-0.5 ml-1 bg-[var(--surface-1)] p-0.5 rounded-[7px] border border-[var(--border-subtle)]">
                {STROKE_WIDTHS.map((w) => (
                  <button
                    key={w}
                    type="button"
                    data-toolbar-item
                    aria-pressed={strokeWidth === w}
                    aria-label={`${w}px stroke`}
                    title={`${w}px stroke`}
                    onClick={() => onChangeStrokeWidth(w)}
                    className="sp-btn px-2 py-0.5 rounded-[5px] text-[11px] font-mono tabular-nums text-[var(--ink-secondary)]"
                  >
                    {w}px
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {activeTool === 'blur' && (
          <>
            <span
              role="separator"
              aria-orientation="vertical"
              className="h-5 w-px mx-1 bg-[var(--border-subtle)]"
            />
            <div role="group" aria-label="Blur intensity" className="flex items-center gap-1">
              {BLUR_LEVELS.map((lvl) => (
                <button
                  key={lvl.label}
                  type="button"
                  data-toolbar-item
                  aria-pressed={blurRadius === lvl.value}
                  onClick={() => onChangeBlurRadius(lvl.value)}
                  className="sp-btn sp-surface-hover px-2.5 py-1 rounded-[7px] text-[11.5px] font-medium border border-[var(--border-subtle)] text-[var(--ink-secondary)]"
                >
                  {lvl.label}
                </button>
              ))}
              <span className="text-[11px] text-[var(--ink-muted)] ml-1.5 hidden lg:inline">
                Click or drag over sensitive data
              </span>
            </div>
          </>
        )}

        {activeTool === 'crop' && draftCrop && (
          <>
            <span
              role="separator"
              aria-orientation="vertical"
              className="h-5 w-px mx-1 bg-[var(--border-subtle)]"
            />
            <div role="group" aria-label="Crop actions" className="flex items-center gap-1.5">
              <span className="tabular-nums font-mono text-[11.5px] text-[var(--ink-secondary)] px-1.5">
                {Math.round(draftCrop.width)} × {Math.round(draftCrop.height)}
              </span>
              <button
                type="button"
                data-toolbar-item
                onClick={onApplyCrop}
                className="sp-btn sp-primary-hover inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] text-[12px] font-medium bg-[var(--accent-solid)] text-[var(--accent-solid-fg)]"
              >
                <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                Apply
              </button>
              <button
                type="button"
                data-toolbar-item
                onClick={onCancelCrop}
                className="sp-btn sp-surface-hover inline-flex items-center gap-1 px-2 py-1 rounded-[7px] text-[12px] font-medium bg-[var(--surface-1)] border border-[var(--border-subtle)] text-[var(--ink-secondary)]"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                Cancel
              </button>
            </div>
          </>
        )}

        {selectedAnnotationId && activeTool !== 'crop' && (
          <>
            <span
              role="separator"
              aria-orientation="vertical"
              className="h-5 w-px mx-1 bg-[var(--border-subtle)]"
            />
            <button
              type="button"
              data-toolbar-item
              onClick={onDeleteSelected}
              className="sp-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] text-[12px] font-medium bg-[var(--danger-surface)] text-[var(--danger-ink)]"
              title="Delete selected item (Delete/Backspace)"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              Delete
            </button>
          </>
        )}
      </div>

      <p role="status" className="sr-only">
        {statusMessage}
      </p>
    </div>
  );
}
