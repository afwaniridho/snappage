import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clearAllCaptures,
  deleteCapture,
  deletePendingSession,
  getCapture,
  getLatestCapture,
  getPendingSession,
  listCaptures,
} from '../lib/captureStore';
import {
  copyCanvasToClipboard,
  exportCanvasToPdf,
  renderEditedCanvas,
  triggerBlobDownload,
  canvasToPngBlob,
} from '../lib/canvasExport';
import { buildExportFilename, generateId } from '../lib/domUtils';
import { stitchFrames } from '../lib/stitcher';
import {
  DEFAULT_RATING_STATE,
  dismissRatingPrompt,
  getRatingPromptState,
  getThemePreference,
  incrementExportCount,
  markRatingSubmitted,
  setThemePreference,
  shouldShowRatingPrompt,
} from '../shared/storage';
import type {
  Annotation,
  CaptureRecord,
  CropRect,
  EditorTool,
  NewAnnotation,
  PdfLayout,
  RatingPromptState,
  ThemePreference,
} from '../shared/types';
import { EditorCanvas } from './components/EditorCanvas';
import { HistoryDrawer } from './components/HistoryDrawer';
import { RatingBanner } from './components/RatingBanner';
import { ANNOTATION_COLORS, ToolDock } from './components/ToolDock';
import { TopBar } from './components/TopBar';
import { ZoomBar } from './components/ZoomBar';
import { useEditorHistory } from './hooks/useEditorHistory';

function applyThemeWithSuppression(theme: ThemePreference): void {
  const root = document.documentElement;
  root.classList.add('theme-switching');
  if (theme === 'system') {
    root.removeAttribute('data-theme');
  } else {
    root.setAttribute('data-theme', theme);
  }
  void root.offsetHeight;
  requestAnimationFrame(() => {
    root.classList.remove('theme-switching');
  });
}

export function EditorApp() {
  const [capture, setCapture] = useState<CaptureRecord | null>(null);
  const [capturesList, setCapturesList] = useState<CaptureRecord[]>([]);
  const [imageUrl, setImageUrl] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTool, setActiveTool] = useState<EditorTool>('select');
  const [strokeColor, setStrokeColor] = useState<string>(ANNOTATION_COLORS[0].value);
  const [strokeWidth, setStrokeWidth] = useState<number>(4);
  const [blurRadius, setBlurRadius] = useState<number>(16);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftCrop, setDraftCrop] = useState<CropRect | null>(null);

  const [zoom, setZoom] = useState<number>(1);
  const [isFit, setIsFit] = useState<boolean>(true);
  const [theme, setTheme] = useState<ThemePreference>('system');
  const [copied, setCopied] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);
  const [historyOpen, setHistoryOpen] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [ratingState, setRatingState] = useState<RatingPromptState>(DEFAULT_RATING_STATE);

  const { state: docState, canUndo, canRedo, hasEdits, commit, undo, redo, reset } =
    useEditorHistory();
  const workingAnnotationsRef = useRef<Annotation[] | null>(null);
  const [transientAnnotations, setTransientAnnotations] = useState<Annotation[] | null>(null);

  const displayedAnnotations = transientAnnotations ?? docState.annotations;

  const computeFitZoom = useCallback((widthPx: number) => {
    const availW = Math.max(320, window.innerWidth - 96);
    return Math.min(1, Math.max(0.15, availW / widthPx));
  }, []);

  const loadCaptureRecord = useCallback(
    async (record: CaptureRecord) => {
      setCapture(record);
      reset();
      setSelectedId(null);
      setActiveTool('select');
      setDraftCrop(null);
      setZoom(computeFitZoom(record.width));
      setIsFit(true);

      const url = URL.createObjectURL(record.blob);
      setImageUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
    },
    [computeFitZoom, reset],
  );

  useEffect(() => {
    let active = true;

    const bootstrap = async () => {
      try {
        const [savedTheme, savedRating] = await Promise.all([
          getThemePreference(),
          getRatingPromptState(),
        ]);
        if (active) {
          setTheme(savedTheme);
          setRatingState(savedRating);
          if (savedTheme !== 'system') {
            document.documentElement.setAttribute('data-theme', savedTheme);
          }
        }

        const params = new URLSearchParams(window.location.search);
        const requestedId = params.get('id');
        const needsStitch = params.get('stitch') === '1';

        if (requestedId && needsStitch) {
          const pending = await getPendingSession(requestedId);
          if (pending) {
            await stitchFrames(
              {
                id: pending.id,
                url: pending.url,
                title: pending.title,
                mode: pending.mode,
                totalWidthCss: pending.totalWidthCss,
                totalHeightCss: pending.totalHeightCss,
                dpr: pending.dpr,
                cropRect: pending.cropRect,
                devContext: pending.devContext,
              },
              pending.frames,
            );
            await deletePendingSession(pending.id);
            const nextUrl = new URL(window.location.href);
            nextUrl.searchParams.delete('stitch');
            window.history.replaceState({}, '', nextUrl.toString());
          }
        }

        const all = await listCaptures();
        if (!active) return;
        setCapturesList(all);

        const target = requestedId ? await getCapture(requestedId) : await getLatestCapture();
        if (!active) return;

        if (target) {
          await loadCaptureRecord(target);
        }
      } catch (err) {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load capture');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void bootstrap();

    return () => {
      active = false;
    };
  }, [loadCaptureRecord]);

  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [imageUrl]);

  useEffect(() => {
    if (!isFit || !capture) return;
    const w = activeTool !== 'crop' && docState.crop ? docState.crop.width : capture.width;
    const onResize = () => setZoom(computeFitZoom(w));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [activeTool, capture, computeFitZoom, docState.crop, isFit]);

  const handleSelectTool = useCallback(
    (tool: EditorTool) => {
      setActiveTool(tool);
      if (tool === 'crop' && capture) {
        setSelectedId(null);
        setDraftCrop(
          docState.crop ?? {
            x: 0,
            y: 0,
            width: capture.width,
            height: capture.height,
          },
        );
      } else if (tool !== 'select') {
        setSelectedId(null);
      }
    },
    [capture, docState.crop],
  );

  const handleApplyCrop = useCallback(() => {
    if (!draftCrop) return;
    commit((prev) => ({ ...prev, crop: draftCrop }));
    setActiveTool('select');
    setIsFit(true);
    setZoom(computeFitZoom(draftCrop.width));
    setStatusMessage(`Cropped image to ${Math.round(draftCrop.width)} by ${Math.round(draftCrop.height)} pixels`);
  }, [computeFitZoom, commit, draftCrop]);

  const handleCancelCrop = useCallback(() => {
    setDraftCrop(null);
    setActiveTool('select');
  }, []);

  const handleAddAnnotation = useCallback(
    (ann: NewAnnotation) => {
      const id = generateId();
      const created = { ...ann, id } as Annotation;
      commit((prev) => ({
        ...prev,
        annotations: [...prev.annotations, created],
      }));
      if (ann.type === 'blur') {
        setStatusMessage('Redaction blur applied');
      }
    },
    [commit],
  );

  const handleUpdateAnnotation = useCallback((updated: Annotation) => {
    setTransientAnnotations((prev) => {
      const base = prev ?? docState.annotations;
      const next = base.map((item) => (item.id === updated.id ? updated : item));
      workingAnnotationsRef.current = next;
      return next;
    });
  }, [docState.annotations]);

  const handleCommitAnnotationMove = useCallback(() => {
    const moved = workingAnnotationsRef.current;
    workingAnnotationsRef.current = null;
    setTransientAnnotations(null);
    if (!moved) return;
    commit((prev) => ({ ...prev, annotations: moved }));
  }, [commit]);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    commit((prev) => ({
      ...prev,
      annotations: prev.annotations.filter((a) => a.id !== selectedId),
    }));
    setSelectedId(null);
    setStatusMessage('Annotation deleted');
  }, [commit, selectedId]);

  const handleCycleTheme = useCallback(async () => {
    const order: ThemePreference[] = ['system', 'light', 'dark'];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
    applyThemeWithSuppression(next);
    await setThemePreference(next);
    setStatusMessage(`Theme set to ${next}`);
  }, [theme]);

  const renderExportCanvas = useCallback(async () => {
    if (!capture) throw new Error('No active capture');
    const bitmap = await createImageBitmap(capture.blob);
    try {
      return renderEditedCanvas(bitmap, docState.crop, docState.annotations);
    } finally {
      bitmap.close();
    }
  }, [capture, docState.annotations, docState.crop]);

  const recordSuccessfulExport = useCallback(async () => {
    const next = await incrementExportCount();
    setRatingState(next);
  }, []);

  const handleDismissRating = useCallback(async () => {
    const next = await dismissRatingPrompt();
    setRatingState(next);
  }, []);

  const handleRateSnapPage = useCallback(async () => {
    const next = await markRatingSubmitted();
    setRatingState(next);
  }, []);

  const handleCopyPng = useCallback(async () => {
    if (!capture || exporting) return;
    setExporting(true);
    try {
      const canvas = await renderExportCanvas();
      await copyCanvasToClipboard(canvas);
      setCopied(true);
      setStatusMessage('Screenshot copied to clipboard');
      void recordSuccessfulExport();
      setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to copy image');
    } finally {
      setExporting(false);
    }
  }, [capture, exporting, recordSuccessfulExport, renderExportCanvas]);

  const handleDownloadPng = useCallback(async () => {
    if (!capture || exporting) return;
    setExporting(true);
    try {
      const canvas = await renderExportCanvas();
      const blob = await canvasToPngBlob(canvas);
      triggerBlobDownload(blob, buildExportFilename(capture.url, 'png'));
      setStatusMessage('PNG exported');
      void recordSuccessfulExport();
    } finally {
      setExporting(false);
    }
  }, [capture, exporting, recordSuccessfulExport, renderExportCanvas]);

  const handleDownloadPdf = useCallback(
    async (layout: PdfLayout) => {
      if (!capture || exporting) return;
      setExporting(true);
      try {
        const canvas = await renderExportCanvas();
        exportCanvasToPdf(canvas, buildExportFilename(capture.url, 'pdf'), layout);
        setStatusMessage(`PDF exported (${layout})`);
        void recordSuccessfulExport();
      } finally {
        setExporting(false);
      }
    },
    [capture, exporting, recordSuccessfulExport, renderExportCanvas],
  );

  const handleSelectCaptureFromHistory = useCallback(
    async (id: string) => {
      const rec = await getCapture(id);
      if (rec) {
        await loadCaptureRecord(rec);
        const url = new URL(window.location.href);
        url.searchParams.set('id', id);
        window.history.replaceState({}, '', url.toString());
      }
    },
    [loadCaptureRecord],
  );

  const handleDeleteCapture = useCallback(
    async (id: string) => {
      await deleteCapture(id);
      const updated = await listCaptures();
      setCapturesList(updated);
      if (capture?.id === id) {
        if (updated[0]) {
          await loadCaptureRecord(updated[0]);
        } else {
          setCapture(null);
          setImageUrl('');
        }
      }
    },
    [capture?.id, loadCaptureRecord],
  );

  const handleClearAll = useCallback(async () => {
    await clearAllCaptures();
    setCapturesList([]);
    setCapture(null);
    setImageUrl('');
    setHistoryOpen(false);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }

      if (mod) return;

      const key = e.key.toLowerCase();
      if (key === 'v') handleSelectTool('select');
      else if (key === 'c') handleSelectTool('crop');
      else if (key === 'r') handleSelectTool('rect');
      else if (key === 'a') handleSelectTool('arrow');
      else if (key === 'b') handleSelectTool('blur');
      else if ((key === 'delete' || key === 'backspace') && selectedId) {
        e.preventDefault();
        handleDeleteSelected();
      } else if (key === 'enter' && activeTool === 'crop') {
        e.preventDefault();
        handleApplyCrop();
      } else if (key === 'escape') {
        if (activeTool === 'crop') handleCancelCrop();
        else setSelectedId(null);
      } else if (e.key === '=' || e.key === '+') {
        setIsFit(false);
        setZoom((z) => Math.min(3, Number((z + 0.15).toFixed(2))));
      } else if (e.key === '-') {
        setIsFit(false);
        setZoom((z) => Math.max(0.15, Number((z - 0.15).toFixed(2))));
      } else if (e.key === '0') {
        setIsFit(false);
        setZoom(1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTool,
    handleApplyCrop,
    handleCancelCrop,
    handleDeleteSelected,
    handleSelectTool,
    redo,
    selectedId,
    undo,
  ]);

  const effectiveDims = useMemo(() => {
    if (!capture) return { w: 0, h: 0 };
    if (docState.crop) {
      return { w: Math.round(docState.crop.width), h: Math.round(docState.crop.height) };
    }
    return { w: capture.width, h: capture.height };
  }, [capture, docState.crop]);

  return (
    <div className="h-full w-full flex flex-col bg-[var(--surface-0)] text-[var(--ink-primary)] overflow-hidden">
      <TopBar
        capture={capture}
        effectiveWidth={effectiveDims.w}
        effectiveHeight={effectiveDims.h}
        canUndo={canUndo}
        canRedo={canRedo}
        hasEdits={hasEdits}
        theme={theme}
        copied={copied}
        exporting={exporting}
        historyCount={capturesList.length}
        onUndo={undo}
        onRedo={redo}
        onReset={() => {
          reset();
          setSelectedId(null);
          setDraftCrop(null);
          setActiveTool('select');
          if (capture) setZoom(computeFitZoom(capture.width));
          setIsFit(true);
        }}
        onCycleTheme={() => void handleCycleTheme()}
        onCopyPng={() => void handleCopyPng()}
        onDownloadPng={() => void handleDownloadPng()}
        onDownloadPdf={(layout) => void handleDownloadPdf(layout)}
        onOpenHistory={() => setHistoryOpen(true)}
      />

      {capture && (
        <ToolDock
          activeTool={activeTool}
          strokeColor={strokeColor}
          strokeWidth={strokeWidth}
          blurRadius={blurRadius}
          draftCrop={draftCrop}
          selectedAnnotationId={selectedId}
          statusMessage={statusMessage}
          onSelectTool={handleSelectTool}
          onChangeColor={setStrokeColor}
          onChangeStrokeWidth={setStrokeWidth}
          onChangeBlurRadius={setBlurRadius}
          onApplyCrop={handleApplyCrop}
          onCancelCrop={handleCancelCrop}
          onDeleteSelected={handleDeleteSelected}
        />
      )}

      {loading ? (
        <div className="flex-1 flex items-center justify-center text-[13px] text-[var(--ink-muted)]">
          Loading capture…
        </div>
      ) : loadError ? (
        <div className="flex-1 flex items-center justify-center p-6 text-center">
          <p className="text-[13px] text-[var(--danger-ink)]">{loadError}</p>
        </div>
      ) : !capture || !imageUrl ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-2">
          <p className="text-[14px] font-medium text-[var(--ink-primary)]">
            No screenshot loaded
          </p>
          <p className="text-[12.5px] text-[var(--ink-muted)] max-w-sm">
            Click the SnapPage toolbar icon on any webpage to capture a full-page screenshot, or
            choose a saved capture from History.
          </p>
        </div>
      ) : (
        <>
          <EditorCanvas
            imageUrl={imageUrl}
            imageWidth={capture.width}
            imageHeight={capture.height}
            zoom={zoom}
            activeTool={activeTool}
            strokeColor={strokeColor}
            strokeWidth={strokeWidth}
            blurRadius={blurRadius}
            appliedCrop={docState.crop}
            draftCrop={draftCrop}
            annotations={displayedAnnotations}
            selectedId={selectedId}
            onSelectAnnotation={setSelectedId}
            onAddAnnotation={handleAddAnnotation}
            onUpdateAnnotation={handleUpdateAnnotation}
            onCommitAnnotationMove={handleCommitAnnotationMove}
            onChangeDraftCrop={setDraftCrop}
          />

          {shouldShowRatingPrompt(ratingState) && (
            <RatingBanner
              onRate={() => void handleRateSnapPage()}
              onDismiss={() => void handleDismissRating()}
            />
          )}

          <ZoomBar
            zoom={zoom}
            isFit={isFit}
            onZoomIn={() => {
              setIsFit(false);
              setZoom((z) => Math.min(3, Number((z + 0.15).toFixed(2))));
            }}
            onZoomOut={() => {
              setIsFit(false);
              setZoom((z) => Math.max(0.15, Number((z - 0.15).toFixed(2))));
            }}
            onZoomReset={() => {
              setIsFit(false);
              setZoom(1);
            }}
            onFit={() => {
              setIsFit(true);
              setZoom(computeFitZoom(effectiveDims.w || capture.width));
            }}
          />
        </>
      )}

      <HistoryDrawer
        open={historyOpen}
        captures={capturesList}
        activeId={capture?.id ?? null}
        onClose={() => setHistoryOpen(false)}
        onSelect={(id) => void handleSelectCaptureFromHistory(id)}
        onDelete={(id) => void handleDeleteCapture(id)}
        onClearAll={() => void handleClearAll()}
      />
    </div>
  );
}
