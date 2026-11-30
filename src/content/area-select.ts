import type { AreaSelectionRect } from '../shared/types';

const HOST_ID = 'snappage-area-selector-host';

function nextTwoFrames(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

function launchAreaSelector(): void {
  const existing = document.getElementById(HOST_ID);
  if (existing) existing.remove();

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;margin:0;padding:0;pointer-events:auto;';

  const shadow = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = `
    :host {
      all: initial;
    }
    .overlay {
      position: fixed;
      inset: 0;
      cursor: crosshair;
      background: oklch(0.1 0 0 / 0.36);
      user-select: none;
      touch-action: none;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .hint {
      position: fixed;
      top: 16px;
      left: 50%;
      transform: translateX(-50%);
      padding: 8px 14px;
      border-radius: 999px;
      background: oklch(0.14 0 0 / 0.92);
      color: oklch(0.96 0 0);
      border: 1px solid oklch(1 0 0 / 0.16);
      font-size: 12px;
      font-weight: 500;
      letter-spacing: 0.01em;
      box-shadow: 0 8px 24px oklch(0 0 0 / 0.35);
      pointer-events: none;
      white-space: nowrap;
    }
    .selection {
      position: fixed;
      display: none;
      border: 1.5px solid oklch(0.98 0 0);
      box-shadow:
        0 0 0 1px oklch(0.1 0 0 / 0.7),
        0 0 0 9999px oklch(0.08 0 0 / 0.52);
      background: transparent;
      pointer-events: none;
    }
    .dims {
      position: fixed;
      display: none;
      padding: 3px 8px;
      border-radius: 6px;
      background: oklch(0.14 0 0 / 0.94);
      color: oklch(0.97 0 0);
      border: 1px solid oklch(1 0 0 / 0.16);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
      white-space: nowrap;
    }
  `;

  const overlay = document.createElement('div');
  overlay.className = 'overlay';

  const hint = document.createElement('div');
  hint.className = 'hint';
  hint.textContent = 'Drag to select capture area  ·  Press Esc to cancel';

  const selection = document.createElement('div');
  selection.className = 'selection';

  const dims = document.createElement('div');
  dims.className = 'dims';

  overlay.append(selection, dims, hint);
  shadow.append(style, overlay);
  document.documentElement.append(host);

  let isDragging = false;
  let startX = 0;
  let startY = 0;
  let currentRect = { x: 0, y: 0, width: 0, height: 0 };

  const cleanup = () => {
    window.removeEventListener('keydown', onKeyDown, true);
    host.remove();
  };

  const cancel = async () => {
    cleanup();
    await nextTwoFrames();
    void chrome.runtime.sendMessage({ type: 'AREA_CANCELLED' });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      void cancel();
    }
  };

  const updateBox = (clientX: number, clientY: number) => {
    const clampedX = Math.max(0, Math.min(window.innerWidth, clientX));
    const clampedY = Math.max(0, Math.min(window.innerHeight, clientY));
    const x = Math.min(startX, clampedX);
    const y = Math.min(startY, clampedY);
    const width = Math.abs(clampedX - startX);
    const height = Math.abs(clampedY - startY);
    currentRect = { x, y, width, height };

    selection.style.display = 'block';
    selection.style.left = `${x}px`;
    selection.style.top = `${y}px`;
    selection.style.width = `${width}px`;
    selection.style.height = `${height}px`;

    // Switch overlay scrim off once selection box-shadow covers surroundings
    overlay.style.background = 'transparent';

    dims.style.display = 'block';
    dims.textContent = `${Math.round(width)} × ${Math.round(height)}`;
    const dimsTop = y + height + 8 + 24 < window.innerHeight ? y + height + 8 : Math.max(8, y - 28);
    const dimsLeft = Math.min(window.innerWidth - 110, Math.max(8, x));
    dims.style.top = `${dimsTop}px`;
    dims.style.left = `${dimsLeft}px`;
  };

  overlay.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) {
      void cancel();
      return;
    }
    e.preventDefault();
    isDragging = true;
    startX = e.clientX;
    startY = e.clientY;
    overlay.setPointerCapture(e.pointerId);
    updateBox(e.clientX, e.clientY);
  });

  overlay.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
    updateBox(e.clientX, e.clientY);
  });

  overlay.addEventListener('pointerup', async (e) => {
    if (!isDragging) return;
    isDragging = false;
    updateBox(e.clientX, e.clientY);

    if (currentRect.width < 8 || currentRect.height < 8) {
      await cancel();
      return;
    }

    const rect: AreaSelectionRect = {
      x: Math.round(currentRect.x),
      y: Math.round(currentRect.y),
      width: Math.round(currentRect.width),
      height: Math.round(currentRect.height),
      dpr: window.devicePixelRatio || 1,
    };

    cleanup();
    await nextTwoFrames();
    void chrome.runtime.sendMessage({ type: 'AREA_SELECTED', rect });
  });

  overlay.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    void cancel();
  });

  window.addEventListener('keydown', onKeyDown, true);
}

launchAreaSelector();
