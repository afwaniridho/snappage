import { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { formatBytes, formatTimestamp, getHostname } from '../../lib/domUtils';
import type { CaptureRecord } from '../../shared/types';

interface HistoryDrawerProps {
  open: boolean;
  captures: CaptureRecord[];
  activeId: string | null;
  onClose: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

function CaptureThumb({ blob, title }: { blob: Blob; title: string }) {
  const [url, setUrl] = useState<string>('');

  useEffect(() => {
    const objUrl = URL.createObjectURL(blob);
    setUrl(objUrl);
    return () => URL.revokeObjectURL(objUrl);
  }, [blob]);

  if (!url) {
    return <div className="w-14 h-16 rounded-[6px] bg-[var(--surface-2)] shrink-0" />;
  }

  return (
    <img
      src={url}
      alt={title}
      className="img-frame-outline w-14 h-16 object-cover object-top rounded-[6px] bg-[var(--surface-2)] shrink-0"
    />
  );
}

export function HistoryDrawer({
  open,
  captures,
  activeId,
  onClose,
  onSelect,
  onDelete,
  onClearAll,
}: HistoryDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex">
      <div
        className="fixed inset-0 bg-black/35 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Local captures history"
        className="relative z-50 w-80 max-w-[85vw] h-full bg-[var(--surface-0)] border-r border-[var(--border-subtle)] shadow-2xl flex flex-col"
      >
        <div className="h-13 px-4 flex items-center justify-between border-b border-[var(--border-subtle)] shrink-0">
          <div>
            <h2 className="text-[13px] font-semibold">Local Captures</h2>
            <p className="tabular-nums text-[11px] text-[var(--ink-muted)]">
              Stored privately in IndexedDB
            </p>
          </div>
          <button
            type="button"
            aria-label="Close captures panel"
            onClick={onClose}
            className="sp-btn sp-surface-hover p-1.5 rounded-[7px] text-[var(--ink-secondary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-2">
          {captures.length === 0 ? (
            <p className="text-[12px] text-[var(--ink-muted)] text-center py-10">
              No local captures saved.
            </p>
          ) : (
            captures.map((item) => {
              const isActive = item.id === activeId;
              return (
                <div
                  key={item.id}
                  className={`group flex items-center gap-2.5 p-2 rounded-[10px] border transition-[background-color,border-color] duration-150 ${
                    isActive
                      ? 'bg-[var(--surface-2)] border-[var(--border-strong)]'
                      : 'bg-[var(--surface-1)] border-[var(--border-subtle)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(item.id);
                      onClose();
                    }}
                    className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
                  >
                    <CaptureThumb
                      blob={item.thumbnailBlob || item.blob}
                      title={item.title || 'Capture thumbnail'}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-medium truncate text-[var(--ink-primary)]">
                        {item.title || getHostname(item.url)}
                      </p>
                      <p className="text-[10.5px] text-[var(--ink-muted)] truncate">
                        {getHostname(item.url)}
                      </p>
                      <p className="tabular-nums text-[10.5px] text-[var(--ink-secondary)] mt-0.5">
                        {item.width}×{item.height} · {formatBytes(item.byteSize)}
                      </p>
                      <p className="text-[10px] text-[var(--ink-muted)]">
                        {formatTimestamp(item.createdAt)}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    aria-label={`Delete ${item.title || 'capture'}`}
                    onClick={() => onDelete(item.id)}
                    className="sp-btn p-1.5 rounded-[7px] text-[var(--ink-muted)] hover:text-[var(--danger-ink)] hover:bg-[var(--danger-surface)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {captures.length > 0 && (
          <div className="p-3 border-t border-[var(--border-subtle)] shrink-0">
            <button
              type="button"
              onClick={onClearAll}
              className="sp-btn w-full py-2 px-3 rounded-[8px] text-[12px] font-medium bg-[var(--danger-surface)] text-[var(--danger-ink)]"
            >
              Clear All Local Captures
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
