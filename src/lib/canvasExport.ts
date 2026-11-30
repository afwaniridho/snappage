import { jsPDF } from 'jspdf';
import type { Annotation, BlurAnnotation, CropRect, PdfLayout } from '../shared/types';

function drawBlurRedaction(
  targetCtx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement,
  ann: BlurAnnotation,
  offsetX: number,
  offsetY: number,
): void {
  const rx = Math.round(ann.x - offsetX);
  const ry = Math.round(ann.y - offsetY);
  const rw = Math.max(4, Math.round(ann.width));
  const rh = Math.max(4, Math.round(ann.height));

  if (rx + rw <= 0 || ry + rh <= 0 || rx >= sourceCanvas.width || ry >= sourceCanvas.height) {
    return;
  }

  const radius = Math.max(4, Math.min(48, ann.blurRadius));
  const pad = Math.ceil(radius * 2.5);
  const tempW = rw + pad * 2;
  const tempH = rh + pad * 2;

  // Sample surrounding pixels into an expanded buffer to prevent edge transparency bleed
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = tempW;
  sampleCanvas.height = tempH;
  const sampleCtx = sampleCanvas.getContext('2d');
  if (!sampleCtx) return;

  const srcLeft = Math.max(0, rx - pad);
  const srcTop = Math.max(0, ry - pad);
  const srcRight = Math.min(sourceCanvas.width, rx + rw + pad);
  const srcBottom = Math.min(sourceCanvas.height, ry + rh + pad);
  const srcW = Math.max(1, srcRight - srcLeft);
  const srcH = Math.max(1, srcBottom - srcTop);

  const dstLeft = srcLeft - (rx - pad);
  const dstTop = srcTop - (ry - pad);

  // Fill neutral base then paint sampled area and clamp borders for clean edge blur
  sampleCtx.fillStyle = '#808080';
  sampleCtx.fillRect(0, 0, tempW, tempH);
  sampleCtx.drawImage(sourceCanvas, srcLeft, srcTop, srcW, srcH, dstLeft, dstTop, srcW, srcH);

  // Extend edge columns/rows if the blur box touches image boundaries
  if (dstLeft > 0) {
    sampleCtx.drawImage(sourceCanvas, srcLeft, srcTop, 1, srcH, 0, dstTop, dstLeft, srcH);
  }
  if (dstLeft + srcW < tempW) {
    sampleCtx.drawImage(
      sourceCanvas,
      srcLeft + srcW - 1,
      srcTop,
      1,
      srcH,
      dstLeft + srcW,
      dstTop,
      tempW - (dstLeft + srcW),
      srcH,
    );
  }
  if (dstTop > 0) {
    sampleCtx.drawImage(sampleCanvas, 0, dstTop, tempW, 1, 0, 0, tempW, dstTop);
  }
  if (dstTop + srcH < tempH) {
    sampleCtx.drawImage(
      sampleCanvas,
      0,
      dstTop + srcH - 1,
      tempW,
      1,
      0,
      dstTop + srcH,
      tempW,
      tempH - (dstTop + srcH),
    );
  }

  const blurredCanvas = document.createElement('canvas');
  blurredCanvas.width = tempW;
  blurredCanvas.height = tempH;
  const blurredCtx = blurredCanvas.getContext('2d');
  if (!blurredCtx) return;

  blurredCtx.filter = `blur(${radius}px)`;
  blurredCtx.drawImage(sampleCanvas, 0, 0);
  blurredCtx.filter = 'none';

  targetCtx.save();
  targetCtx.beginPath();
  targetCtx.rect(rx, ry, rw, rh);
  targetCtx.clip();
  targetCtx.drawImage(blurredCanvas, pad, pad, rw, rh, rx, ry, rw, rh);
  targetCtx.restore();
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  strokeWidth: number,
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 2) return;

  const angle = Math.atan2(dy, dx);
  const headLength = Math.min(len * 0.65, Math.max(14, strokeWidth * 4.2));
  const headAngle = Math.PI / 6.5;

  const shaftEndX = x2 - Math.cos(angle) * (headLength * 0.72);
  const shaftEndY = y2 - Math.sin(angle) * (headLength * 0.72);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(shaftEndX, shaftEndY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLength * Math.cos(angle - headAngle),
    y2 - headLength * Math.sin(angle - headAngle),
  );
  ctx.lineTo(
    x2 - headLength * Math.cos(angle + headAngle),
    y2 - headLength * Math.sin(angle + headAngle),
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function renderEditedCanvas(
  source: HTMLImageElement | ImageBitmap,
  crop: CropRect | null,
  annotations: Annotation[],
): HTMLCanvasElement {
  const srcWidth = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const srcHeight = source instanceof HTMLImageElement ? source.naturalHeight : source.height;

  const cropX = crop ? Math.max(0, Math.round(crop.x)) : 0;
  const cropY = crop ? Math.max(0, Math.round(crop.y)) : 0;
  const cropW = crop
    ? Math.max(1, Math.min(srcWidth - cropX, Math.round(crop.width)))
    : srcWidth;
  const cropH = crop
    ? Math.max(1, Math.min(srcHeight - cropY, Math.round(crop.height)))
    : srcHeight;

  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = cropW;
  baseCanvas.height = cropH;
  const baseCtx = baseCanvas.getContext('2d');
  if (!baseCtx) {
    throw new Error('Failed to create export canvas context');
  }
  baseCtx.drawImage(source, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

  // Clone unblurred pixels before applying irreversible blur patches
  const hasBlur = annotations.some((a) => a.type === 'blur');
  let cleanReference: HTMLCanvasElement | null = null;
  if (hasBlur) {
    cleanReference = document.createElement('canvas');
    cleanReference.width = cropW;
    cleanReference.height = cropH;
    cleanReference.getContext('2d')?.drawImage(baseCanvas, 0, 0);
  }

  for (const ann of annotations) {
    if (ann.type === 'blur' && cleanReference) {
      drawBlurRedaction(baseCtx, cleanReference, ann, cropX, cropY);
    }
  }

  for (const ann of annotations) {
    if (ann.type === 'rect') {
      baseCtx.save();
      baseCtx.strokeStyle = ann.color;
      baseCtx.lineWidth = ann.strokeWidth;
      baseCtx.lineJoin = 'round';
      baseCtx.strokeRect(
        ann.x - cropX,
        ann.y - cropY,
        ann.width,
        ann.height,
      );
      baseCtx.restore();
    } else if (ann.type === 'arrow') {
      drawArrow(
        baseCtx,
        ann.x1 - cropX,
        ann.y1 - cropY,
        ann.x2 - cropX,
        ann.y2 - cropY,
        ann.color,
        ann.strokeWidth,
      );
    }
  }

  return baseCanvas;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode PNG'));
    }, 'image/png');
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyCanvasToClipboard(canvas: HTMLCanvasElement): Promise<void> {
  const blob = await canvasToPngBlob(canvas);
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    throw new Error('Clipboard image copy is not supported in this browser');
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}

export function exportCanvasToPdf(
  canvas: HTMLCanvasElement,
  filename: string,
  layout: PdfLayout,
): void {
  if (layout === 'single') {
    // Fit width to 210mm and cap height below PDF 14,400pt (~5080mm) limit
    let pageW = 210;
    let pageH = (canvas.height / canvas.width) * pageW;
    const maxMm = 4800;
    if (pageH > maxMm) {
      const ratio = maxMm / pageH;
      pageH = maxMm;
      pageW = Math.max(40, pageW * ratio);
    }

    const orientation = pageW > pageH ? 'landscape' : 'portrait';
    const doc = new jsPDF({
      orientation,
      unit: 'mm',
      format: [pageW, pageH],
      compress: true,
    });
    const dataUrl = canvas.toDataURL('image/png');
    doc.addImage(dataUrl, 'PNG', 0, 0, pageW, pageH, undefined, 'FAST');
    doc.save(filename);
    return;
  }

  // Paginated A4 portrait
  const pageW = 210;
  const pageH = 297;
  const margin = 10;
  const footerH = 7;
  const contentW = pageW - margin * 2;
  const contentH = pageH - margin * 2 - footerH;

  const pxPerMm = canvas.width / contentW;
  const sliceHeightPx = Math.max(1, Math.floor(contentH * pxPerMm));
  const totalPages = Math.max(1, Math.ceil(canvas.height / sliceHeightPx));

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const sliceCanvas = document.createElement('canvas');
  sliceCanvas.width = canvas.width;
  const sliceCtx = sliceCanvas.getContext('2d');
  if (!sliceCtx) {
    throw new Error('Failed to allocate PDF page slice canvas');
  }

  for (let pageIndex = 0; pageIndex < totalPages; pageIndex++) {
    if (pageIndex > 0) {
      doc.addPage('a4', 'portrait');
    }
    const sy = pageIndex * sliceHeightPx;
    const sh = Math.min(sliceHeightPx, canvas.height - sy);
    sliceCanvas.height = sh;
    sliceCtx.fillStyle = '#ffffff';
    sliceCtx.fillRect(0, 0, sliceCanvas.width, sh);
    sliceCtx.drawImage(canvas, 0, sy, canvas.width, sh, 0, 0, canvas.width, sh);

    const drawH = (sh / canvas.width) * contentW;
    const sliceUrl = sliceCanvas.toDataURL('image/png');
    doc.addImage(sliceUrl, 'PNG', margin, margin, contentW, drawH, undefined, 'FAST');

    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(
      `Page ${pageIndex + 1} of ${totalPages}`,
      pageW / 2,
      pageH - 6,
      { align: 'center' },
    );
  }

  doc.save(filename);
}
