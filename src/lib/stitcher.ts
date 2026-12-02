import { saveCapture } from './captureStore';
import { formatTimestamp } from './domUtils';
import type {
  AreaSelectionRect,
  CaptureFrame,
  CaptureMode,
  CaptureRecord,
  DevContextData,
} from '../shared/types';

const MAX_CANVAS_DIM = 32000;
const MAX_CANVAS_AREA = 180_000_000;

export interface StitchInitOptions {
  id: string;
  url: string;
  title: string;
  mode: CaptureMode;
  totalWidthCss: number;
  totalHeightCss: number;
  dpr: number;
  cropRect?: AreaSelectionRect;
  devContext?: DevContextData;
}

export interface StitchResult {
  captureId: string;
  width: number;
  height: number;
  byteSize: number;
  wasScaled: boolean;
}

interface FooterLayout {
  heightPx: number;
  wrappedErrors: string[][];
  uiScale: number;
}

async function decodeFrameBitmap(dataUrl: string): Promise<ImageBitmap> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return createImageBitmap(blob);
}

function wrapMonospaceText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  if (!text) return [''];
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\n') {
      lines.push(current);
      current = '';
      if (lines.length >= maxLines) break;
      continue;
    }
    const candidate = current + ch;
    if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines) break;
    } else {
      current = candidate;
    }
  }

  if (lines.length < maxLines && current.length > 0) {
    lines.push(current);
  } else if (lines.length === maxLines && current.length > 0) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length > 3 ? `${last.slice(0, -1)}…` : '…';
  }

  return lines;
}

function measureDevFooter(
  canvasWidthPx: number,
  dpr: number,
  renderScale: number,
  devContext?: DevContextData,
): FooterLayout {
  if (!devContext) {
    return { heightPx: 0, wrappedErrors: [], uiScale: dpr * renderScale };
  }

  const uiScale = Math.max(1, dpr * renderScale);
  const padX = Math.round(28 * uiScale);
  const padY = Math.round(24 * uiScale);
  const metaHeaderH = Math.round(92 * uiScale);

  const measureCanvas = document.createElement('canvas');
  const ctx = measureCanvas.getContext('2d');
  const contentWidth = Math.max(240, canvasWidthPx - padX * 2);

  const errors = devContext.consoleErrors.slice(-10);
  const wrappedErrors: string[][] = [];
  let errorBlockH = Math.round(42 * uiScale);

  if (ctx && errors.length > 0) {
    const fontSize = Math.round(12 * uiScale);
    ctx.font = `400 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
    const innerWidth = Math.max(160, contentWidth - Math.round(28 * uiScale));
    let totalLines = 0;

    for (const entry of errors) {
      const prefix = `[${entry.level === 'unhandledrejection' ? 'UNHANDLED' : 'ERROR'}] `;
      const lines = wrapMonospaceText(ctx, `${prefix}${entry.message}`, innerWidth, 3);
      wrappedErrors.push(lines);
      totalLines += lines.length;
    }

    const lineHeight = Math.round(18 * uiScale);
    const entryGap = Math.round(8 * uiScale);
    errorBlockH =
      Math.round(36 * uiScale) +
      totalLines * lineHeight +
      Math.max(0, errors.length - 1) * entryGap +
      Math.round(16 * uiScale);
  }

  const totalHeight = padY * 2 + metaHeaderH + errorBlockH;
  return {
    heightPx: totalHeight,
    wrappedErrors,
    uiScale,
  };
}

function drawDevFooter(
  ctx: CanvasRenderingContext2D,
  canvasWidthPx: number,
  startY: number,
  layout: FooterLayout,
  devContext: DevContextData,
): void {
  const s = layout.uiScale;
  const padX = Math.round(28 * s);
  const padY = Math.round(24 * s);
  const contentW = canvasWidthPx - padX * 2;

  // Footer surface
  ctx.save();
  ctx.fillStyle = '#121212';
  ctx.fillRect(0, startY, canvasWidthPx, layout.heightPx);

  // Crisp top hairline
  ctx.fillStyle = '#2e2e2e';
  ctx.fillRect(0, startY, canvasWidthPx, Math.max(1, Math.round(s)));

  // Header badge & label
  let cursorY = startY + padY;
  ctx.fillStyle = '#f5f5f5';
  ctx.font = `600 ${Math.round(13 * s)}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textBaseline = 'top';
  ctx.fillText('SNAPPAGE DEV CONTEXT', padX, cursorY);

  const errCount = devContext.consoleErrors.length;
  const badgeText =
    errCount === 0
      ? '0 CONSOLE ERRORS'
      : `${errCount} CONSOLE ${errCount === 1 ? 'ERROR' : 'ERRORS'}`;
  ctx.font = `600 ${Math.round(11 * s)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const badgeMetrics = ctx.measureText(badgeText);
  const badgePadX = Math.round(10 * s);
  const badgeH = Math.round(22 * s);
  const badgeW = badgeMetrics.width + badgePadX * 2;
  const badgeX = Math.max(padX + Math.round(190 * s), canvasWidthPx - padX - badgeW);

  if (badgeX + badgeW <= canvasWidthPx - padX + 2) {
    ctx.fillStyle = errCount > 0 ? '#3f1717' : '#222222';
    ctx.beginPath();
    ctx.roundRect(badgeX, cursorY - Math.round(2 * s), badgeW, badgeH, Math.round(5 * s));
    ctx.fill();
    ctx.strokeStyle = errCount > 0 ? '#991b1b' : '#3a3a3a';
    ctx.lineWidth = Math.max(1, Math.round(s));
    ctx.stroke();

    ctx.fillStyle = errCount > 0 ? '#fca5a5' : '#d4d4d4';
    ctx.fillText(badgeText, badgeX + badgePadX, cursorY + Math.round(3 * s));
  }

  cursorY += Math.round(28 * s);

  // Metadata rows
  const labelFont = `500 ${Math.round(11 * s)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const valueFont = `400 ${Math.round(12 * s)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const labelWidth = Math.round(92 * s);

  const metaRows: Array<[string, string]> = [
    ['URL', devContext.url],
    [
      'CAPTURED',
      `${formatTimestamp(devContext.capturedAt)}   ·   ${devContext.viewportWidth}×${devContext.viewportHeight} @ ${devContext.dpr}x`,
    ],
  ];

  for (const [label, value] of metaRows) {
    ctx.font = labelFont;
    ctx.fillStyle = '#8c8c8c';
    ctx.fillText(label, padX, cursorY);

    ctx.font = valueFont;
    ctx.fillStyle = '#e5e5e5';
    const [fitted] = wrapMonospaceText(ctx, value, Math.max(100, contentW - labelWidth), 1);
    ctx.fillText(fitted, padX + labelWidth, cursorY);
    cursorY += Math.round(21 * s);
  }

  cursorY += Math.round(12 * s);

  // Console errors box
  const boxH = startY + layout.heightPx - padY - cursorY;
  ctx.fillStyle = '#191919';
  ctx.beginPath();
  ctx.roundRect(padX, cursorY, contentW, Math.max(Math.round(36 * s), boxH), Math.round(8 * s));
  ctx.fill();
  ctx.strokeStyle = '#2a2a2a';
  ctx.lineWidth = Math.max(1, Math.round(s));
  ctx.stroke();

  const innerPadX = padX + Math.round(14 * s);
  let errY = cursorY + Math.round(12 * s);

  if (errCount === 0) {
    ctx.font = valueFont;
    ctx.fillStyle = '#8c8c8c';
    ctx.fillText('No console.error or uncaught runtime errors recorded.', innerPadX, errY);
  } else {
    ctx.font = `600 ${Math.round(10 * s)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = '#a3a3a3';
    ctx.fillText(
      `RECENT ERRORS (SHOWING ${layout.wrappedErrors.length} OF ${errCount})`,
      innerPadX,
      errY,
    );
    errY += Math.round(20 * s);

    ctx.font = `400 ${Math.round(12 * s)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    const lineHeight = Math.round(18 * s);
    const entryGap = Math.round(8 * s);

    for (const lines of layout.wrappedErrors) {
      for (const line of lines) {
        ctx.fillStyle = '#fca5a5';
        ctx.fillText(line, innerPadX, errY);
        errY += lineHeight;
      }
      errY += entryGap;
    }
  }

  ctx.restore();
}

function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png'): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Canvas encoding returned an empty blob'));
      }
    }, type);
  });
}

async function createThumbnailBlob(sourceCanvas: HTMLCanvasElement): Promise<Blob> {
  const targetWidth = Math.min(360, sourceCanvas.width);
  const scale = targetWidth / sourceCanvas.width;
  const maxCropHeight = Math.min(sourceCanvas.height, Math.round(sourceCanvas.width * 1.4));
  const targetHeight = Math.max(1, Math.round(maxCropHeight * scale));

  const thumb = document.createElement('canvas');
  thumb.width = targetWidth;
  thumb.height = targetHeight;
  const ctx = thumb.getContext('2d');
  if (!ctx) {
    return canvasToBlob(sourceCanvas);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    sourceCanvas,
    0,
    0,
    sourceCanvas.width,
    maxCropHeight,
    0,
    0,
    targetWidth,
    targetHeight,
  );
  return canvasToBlob(thumb, 'image/png');
}

export class StreamingStitcher {
  private readonly options: StitchInitOptions;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly renderScale: number;
  private readonly wasScaled: boolean;
  private readonly contentWidthPx: number;
  private readonly contentHeightPx: number;
  private readonly footerLayout: FooterLayout;

  constructor(options: StitchInitOptions) {
    this.options = options;

    const baseWidthCss =
      options.mode === 'area' && options.cropRect ? options.cropRect.width : options.totalWidthCss;
    const baseHeightCss =
      options.mode === 'area' && options.cropRect
        ? options.cropRect.height
        : options.totalHeightCss;

    const rawWidthPx = Math.max(1, Math.round(baseWidthCss * options.dpr));
    const rawContentHeightPx = Math.max(1, Math.round(baseHeightCss * options.dpr));

    // Estimate footer with scale=1 first to include it in area/dimension guard
    const probeFooter = measureDevFooter(rawWidthPx, options.dpr, 1, options.devContext);
    const rawTotalHeightPx = rawContentHeightPx + probeFooter.heightPx;

    let scale = 1;
    if (rawWidthPx > MAX_CANVAS_DIM) {
      scale = Math.min(scale, MAX_CANVAS_DIM / rawWidthPx);
    }
    if (rawTotalHeightPx > MAX_CANVAS_DIM) {
      scale = Math.min(scale, MAX_CANVAS_DIM / rawTotalHeightPx);
    }
    if (rawWidthPx * rawTotalHeightPx > MAX_CANVAS_AREA) {
      scale = Math.min(scale, Math.sqrt(MAX_CANVAS_AREA / (rawWidthPx * rawTotalHeightPx)));
    }

    this.renderScale = scale;
    this.wasScaled = scale < 0.999;

    this.contentWidthPx = Math.max(1, Math.round(rawWidthPx * scale));
    this.contentHeightPx = Math.max(1, Math.round(rawContentHeightPx * scale));
    this.footerLayout = measureDevFooter(
      this.contentWidthPx,
      options.dpr,
      this.renderScale,
      options.devContext,
    );

    this.canvas = document.createElement('canvas');
    this.canvas.width = this.contentWidthPx;
    this.canvas.height = Math.max(1, this.contentHeightPx + this.footerLayout.heightPx);

    const ctx = this.canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = ctx;
    this.ctx.fillStyle = '#ffffff';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
  }

  async addFrame(frame: CaptureFrame): Promise<void> {
    const bitmap = await decodeFrameBitmap(frame.dataUrl);
    try {
      const scale = this.renderScale;

      if (this.options.mode === 'area' && this.options.cropRect) {
        const crop = this.options.cropRect;
        const sx = Math.min(Math.max(0, bitmap.width - 1), Math.max(0, Math.round(crop.x * frame.dpr)));
        const sy = Math.min(Math.max(0, bitmap.height - 1), Math.max(0, Math.round(crop.y * frame.dpr)));
        const sw = Math.max(1, Math.min(bitmap.width - sx, Math.round(crop.width * frame.dpr)));
        const sh = Math.max(1, Math.min(bitmap.height - sy, Math.round(crop.height * frame.dpr)));
        this.ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, this.contentWidthPx, this.contentHeightPx);
        return;
      }

      if (this.options.mode === 'visible') {
        this.ctx.drawImage(
          bitmap,
          0,
          0,
          bitmap.width,
          bitmap.height,
          0,
          0,
          this.contentWidthPx,
          this.contentHeightPx,
        );
        return;
      }

      const cropTopPx = Math.max(0, Math.round(frame.cropTopCss * frame.dpr));
      const srcH = Math.max(1, bitmap.height - cropTopPx);
      const srcW = Math.min(bitmap.width, Math.round(this.options.totalWidthCss * frame.dpr));
      const destY = Math.round((frame.scrollY + frame.cropTopCss) * frame.dpr * scale);
      const destW = Math.min(this.contentWidthPx, Math.round(srcW * scale));
      const destH = Math.min(
        Math.max(1, this.contentHeightPx - destY),
        Math.round(srcH * scale),
      );

      if (destY < this.contentHeightPx && destH > 0 && srcW > 0) {
        this.ctx.drawImage(bitmap, 0, cropTopPx, srcW, srcH, 0, destY, destW, destH);
      }
    } finally {
      bitmap.close();
    }
  }

  async finalize(): Promise<StitchResult> {
    if (this.options.devContext && this.footerLayout.heightPx > 0) {
      drawDevFooter(
        this.ctx,
        this.contentWidthPx,
        this.contentHeightPx,
        this.footerLayout,
        this.options.devContext,
      );
    }

    const blob = await canvasToBlob(this.canvas, 'image/png');
    const thumbnailBlob = await createThumbnailBlob(this.canvas);

    const record: CaptureRecord = {
      id: this.options.id,
      blob,
      thumbnailBlob,
      url: this.options.url,
      title: this.options.title,
      createdAt: Date.now(),
      width: this.canvas.width,
      height: this.canvas.height,
      dpr: this.options.dpr,
      byteSize: blob.size,
      mode: this.options.mode,
      wasScaled: this.wasScaled,
      devContext: this.options.devContext,
    };

    await saveCapture(record);

    const result: StitchResult = {
      captureId: record.id,
      width: record.width,
      height: record.height,
      byteSize: record.byteSize,
      wasScaled: record.wasScaled,
    };

    this.dispose();
    return result;
  }

  dispose(): void {
    this.canvas.width = 0;
    this.canvas.height = 0;
  }
}

export async function stitchFrames(
  options: StitchInitOptions,
  frames: CaptureFrame[],
): Promise<StitchResult> {
  const stitcher = new StreamingStitcher(options);
  try {
    for (const frame of frames) {
      await stitcher.addFrame(frame);
    }
    return await stitcher.finalize();
  } catch (err) {
    stitcher.dispose();
    throw err;
  }
}
