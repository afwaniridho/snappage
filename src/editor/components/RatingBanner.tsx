import { Star, X } from 'lucide-react';
import { getStoreReviewUrl } from '../../shared/browser';

interface RatingBannerProps {
  onRate: () => void;
  onDismiss: () => void;
}

export function RatingBanner({ onRate, onDismiss }: RatingBannerProps) {
  const reviewUrl = getStoreReviewUrl();

  return (
    <aside
      aria-label="Rate SnapPage"
      className="sp-card-border fixed bottom-4 left-4 z-20 flex items-center gap-2.5 pl-3 pr-2 py-2 rounded-[10px] bg-[var(--surface-elevated)]/95 backdrop-blur-md border border-[var(--border-subtle)] shadow-md text-[12px] text-[var(--ink-secondary)] max-w-[calc(100vw-220px)] select-none"
    >
      <Star
        className="w-3.5 h-3.5 shrink-0 text-[var(--ink-primary)]"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span className="leading-snug truncate">
        Enjoying SnapPage? A quick rating helps others find it.
      </span>
      <a
        href={reviewUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onRate}
        className="sp-btn sp-primary-hover shrink-0 px-2.5 py-1 rounded-[7px] bg-[var(--accent-solid)] text-[var(--accent-solid-fg)] font-medium text-[11.5px]"
      >
        Rate SnapPage
      </a>
      <button
        type="button"
        aria-label="Dismiss rating prompt"
        onClick={onDismiss}
        className="sp-btn sp-surface-hover shrink-0 p-1 rounded-[7px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
      >
        <X className="w-3.5 h-3.5" strokeWidth={1.75} />
      </button>
    </aside>
  );
}
