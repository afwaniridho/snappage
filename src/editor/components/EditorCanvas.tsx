import { useRef, useState } from 'react';
import type { Annotation, BlurAnnotation, CropRect, EditorTool, NewAnnotation } from '../../shared/types';

type CropHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

type DragAction =
  | { kind: 'draw-rect'; startX: number; startY: number; curX: number; curY: number }
  | { kind: 'draw-arrow'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'draw-blur'; startX: number; startY: number; curX: number; curY: number }
  | { kind: 'move-ann'; id: string; startX: number; startY: number; orig: Annotation }
  | {
      kind: 'resize-box';
      id: string;
      handle: 'nw' | 'ne' | 'se' | 'sw';
      orig: Extract<Annotation, { type: 'rect' | 'blur' }>;
    }
  | {
      kind: 'move-arrow-pt';
      id: string;
      endpoint: 'start' | 'end';
      orig: Extract<Annotation, { type: 'arrow' }>;
    }
  | { kind: 'crop-draw'; startX: number; startY: number }
  | { kind: 'crop-move'; startX: number; startY: number; orig: CropRect }
  | { kind: 'crop-resize'; handle: CropHandle; startX: number; startY: number; orig: CropRect };

interface EditorCanvasProps {
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  zoom: number;
  activeTool: EditorTool;
  strokeColor: string;
  strokeWidth: number;
  blurRadius: number;
  appliedCrop: CropRect | null;
  draftCrop: CropRect | null;
  annotations: Annotation[];
  selectedId: string | null;
  onSelectAnnotation: (id: string | null) => void;
  onAddAnnotation: (ann: NewAnnotation) => void;
  onUpdateAnnotation: (ann: Annotation) => void;
  onCommitAnnotationMove: () => void;
  onChangeDraftCrop: (crop: CropRect) => void;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function normalizeBox(x1: number, y1: number, x2: number, y2: number) {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
}

function buildArrowGeometry(x1: number, y1: number, x2: number, y2: number, strokeWidth: number) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 2) return null;
  const angle = Math.atan2(dy, dx);
  const headLength = Math.min(len * 0.65, Math.max(14, strokeWidth * 4.2));
  const headAngle = Math.PI / 6.5;

  const shaftEndX = x2 - Math.cos(angle) * (headLength * 0.72);
  const shaftEndY = y2 - Math.sin(angle) * (headLength * 0.72);

  const p1x = x2 - headLength * Math.cos(angle - headAngle);
  const p1y = y2 - headLength * Math.sin(angle - headAngle);
  const p2x = x2 - headLength * Math.cos(angle + headAngle);
  const p2y = y2 - headLength * Math.sin(angle + headAngle);

  return {
    shaftEndX,
    shaftEndY,
    points: `${x2},${y2} ${p1x},${p1y} ${p2x},${p2y}`,
  };
}

export function EditorCanvas({
  imageUrl,
  imageWidth,
  imageHeight,
  zoom,
  activeTool,
  strokeColor,
  strokeWidth,
  blurRadius,
  appliedCrop,
  draftCrop,
  annotations,
  selectedId,
  onSelectAnnotation,
  onAddAnnotation,
  onUpdateAnnotation,
  onCommitAnnotationMove,
  onChangeDraftCrop,
}: EditorCanvasProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<DragAction | null>(null);

  const isCropping = activeTool === 'crop';
  const viewOffsetX = isCropping ? 0 : appliedCrop?.x ?? 0;
  const viewOffsetY = isCropping ? 0 : appliedCrop?.y ?? 0;
  const viewWidth = isCropping ? imageWidth : appliedCrop?.width ?? imageWidth;
  const viewHeight = isCropping ? imageHeight : appliedCrop?.height ?? imageHeight;

  const stageW = Math.max(1, Math.round(viewWidth * zoom));
  const stageH = Math.max(1, Math.round(viewHeight * zoom));

  const toImageCoords = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const x = clamp(viewOffsetX + (clientX - rect.left) / zoom, 0, imageWidth);
    const y = clamp(viewOffsetY + (clientY - rect.top) / zoom, 0, imageHeight);
    return { x, y };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const pt = toImageCoords(e.clientX, e.clientY);

    if (activeTool === 'rect') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ kind: 'draw-rect', startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
      return;
    }

    if (activeTool === 'arrow') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ kind: 'draw-arrow', x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
      return;
    }

    if (activeTool === 'blur') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ kind: 'draw-blur', startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
      return;
    }

    if (activeTool === 'crop') {
      e.currentTarget.setPointerCapture(e.pointerId);
      if (
        draftCrop &&
        pt.x >= draftCrop.x &&
        pt.x <= draftCrop.x + draftCrop.width &&
        pt.y >= draftCrop.y &&
        pt.y <= draftCrop.y + draftCrop.height
      ) {
        setDrag({ kind: 'crop-move', startX: pt.x, startY: pt.y, orig: draftCrop });
      } else {
        setDrag({ kind: 'crop-draw', startX: pt.x, startY: pt.y });
        onChangeDraftCrop({ x: pt.x, y: pt.y, width: 1, height: 1 });
      }
      return;
    }

    if (activeTool === 'select') {
      onSelectAnnotation(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const pt = toImageCoords(e.clientX, e.clientY);

    switch (drag.kind) {
      case 'draw-rect':
      case 'draw-blur':
        setDrag({ ...drag, curX: pt.x, curY: pt.y });
        break;
      case 'draw-arrow':
        setDrag({ ...drag, x2: pt.x, y2: pt.y });
        break;
      case 'move-ann': {
        const dx = pt.x - drag.startX;
        const dy = pt.y - drag.startY;
        const orig = drag.orig;
        if (orig.type === 'rect' || orig.type === 'blur') {
          onUpdateAnnotation({
            ...orig,
            x: clamp(orig.x + dx, 0, imageWidth - orig.width),
            y: clamp(orig.y + dy, 0, imageHeight - orig.height),
          });
        } else {
          onUpdateAnnotation({
            ...orig,
            x1: clamp(orig.x1 + dx, 0, imageWidth),
            y1: clamp(orig.y1 + dy, 0, imageHeight),
            x2: clamp(orig.x2 + dx, 0, imageWidth),
            y2: clamp(orig.y2 + dy, 0, imageHeight),
          });
        }
        break;
      }
      case 'resize-box': {
        const { orig, handle } = drag;
        let left = orig.x;
        let top = orig.y;
        let right = orig.x + orig.width;
        let bottom = orig.y + orig.height;
        const minSize = 12;

        if (handle.includes('w')) left = Math.min(pt.x, right - minSize);
        if (handle.includes('e')) right = Math.max(pt.x, left + minSize);
        if (handle.includes('n')) top = Math.min(pt.y, bottom - minSize);
        if (handle.includes('s')) bottom = Math.max(pt.y, top + minSize);

        onUpdateAnnotation({
          ...orig,
          x: left,
          y: top,
          width: right - left,
          height: bottom - top,
        });
        break;
      }
      case 'move-arrow-pt': {
        const { orig, endpoint } = drag;
        onUpdateAnnotation(
          endpoint === 'start'
            ? { ...orig, x1: pt.x, y1: pt.y }
            : { ...orig, x2: pt.x, y2: pt.y },
        );
        break;
      }
      case 'crop-draw': {
        const box = normalizeBox(drag.startX, drag.startY, pt.x, pt.y);
        onChangeDraftCrop({
          x: Math.round(box.x),
          y: Math.round(box.y),
          width: Math.max(20, Math.round(box.width)),
          height: Math.max(20, Math.round(box.height)),
        });
        break;
      }
      case 'crop-move': {
        const dx = pt.x - drag.startX;
        const dy = pt.y - drag.startY;
        onChangeDraftCrop({
          ...drag.orig,
          x: Math.round(clamp(drag.orig.x + dx, 0, imageWidth - drag.orig.width)),
          y: Math.round(clamp(drag.orig.y + dy, 0, imageHeight - drag.orig.height)),
        });
        break;
      }
      case 'crop-resize': {
        const { orig, handle } = drag;
        let left = orig.x;
        let top = orig.y;
        let right = orig.x + orig.width;
        let bottom = orig.y + orig.height;
        const minSize = 24;

        if (handle.includes('w')) left = Math.min(pt.x, right - minSize);
        if (handle.includes('e')) right = Math.max(pt.x, left + minSize);
        if (handle.includes('n')) top = Math.min(pt.y, bottom - minSize);
        if (handle.includes('s')) bottom = Math.max(pt.y, top + minSize);

        onChangeDraftCrop({
          x: Math.round(clamp(left, 0, imageWidth - minSize)),
          y: Math.round(clamp(top, 0, imageHeight - minSize)),
          width: Math.round(Math.max(minSize, right - left)),
          height: Math.round(Math.max(minSize, bottom - top)),
        });
        break;
      }
    }
  };

  const handlePointerUp = () => {
    if (!drag) return;

    if (drag.kind === 'draw-rect') {
      const box = normalizeBox(drag.startX, drag.startY, drag.curX, drag.curY);
      if (box.width >= 8 && box.height >= 8) {
        onAddAnnotation({
          type: 'rect',
          x: Math.round(box.x),
          y: Math.round(box.y),
          width: Math.round(box.width),
          height: Math.round(box.height),
          color: strokeColor,
          strokeWidth,
        });
      }
    } else if (drag.kind === 'draw-arrow') {
      if (Math.hypot(drag.x2 - drag.x1, drag.y2 - drag.y1) >= 10) {
        onAddAnnotation({
          type: 'arrow',
          x1: Math.round(drag.x1),
          y1: Math.round(drag.y1),
          x2: Math.round(drag.x2),
          y2: Math.round(drag.y2),
          color: strokeColor,
          strokeWidth,
        });
      }
    } else if (drag.kind === 'draw-blur') {
      const box = normalizeBox(drag.startX, drag.startY, drag.curX, drag.curY);
      if (box.width >= 10 && box.height >= 10) {
        onAddAnnotation({
          type: 'blur',
          x: Math.round(box.x),
          y: Math.round(box.y),
          width: Math.round(box.width),
          height: Math.round(box.height),
          blurRadius,
        });
      } else {
        // Click-to-redact places a standard sensitive-data blur patch centered at cursor
        const patchW = Math.min(imageWidth, 180);
        const patchH = Math.min(imageHeight, 44);
        const px = Math.round(clamp(drag.startX - patchW / 2, 0, imageWidth - patchW));
        const py = Math.round(clamp(drag.startY - patchH / 2, 0, imageHeight - patchH));
        onAddAnnotation({
          type: 'blur',
          x: px,
          y: py,
          width: patchW,
          height: patchH,
          blurRadius,
        });
      }
    } else if (
      drag.kind === 'move-ann' ||
      drag.kind === 'resize-box' ||
      drag.kind === 'move-arrow-pt'
    ) {
      onCommitAnnotationMove();
    }

    setDrag(null);
  };

  const cursorClass =
    activeTool === 'select'
      ? 'cursor-default'
      : activeTool === 'crop'
        ? 'cursor-crosshair'
        : 'cursor-crosshair';

  const blurAnnotations = annotations.filter((a): a is BlurAnnotation => a.type === 'blur');
  const selectedAnn = annotations.find((a) => a.id === selectedId) ?? null;

  const draftRectPreview =
    drag?.kind === 'draw-rect'
      ? normalizeBox(drag.startX, drag.startY, drag.curX, drag.curY)
      : null;
  const draftBlurPreview =
    drag?.kind === 'draw-blur'
      ? normalizeBox(drag.startX, drag.startY, drag.curX, drag.curY)
      : null;

  return (
    <main
      id="snappage-editor-canvas"
      className="canvas-backdrop relative flex-1 overflow-auto p-8 flex items-start justify-center"
    >
      <div
        ref={stageRef}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`img-frame-outline relative shrink-0 overflow-hidden bg-white shadow-[0_16px_48px_oklch(0_0_0/0.16)] ${cursorClass}`}
        style={{ width: stageW, height: stageH, touchAction: 'none' }}
      >
        {/* Inner coordinate space aligned to full original image */}
        <div
          className="relative"
          style={{
            width: Math.round(imageWidth * zoom),
            height: Math.round(imageHeight * zoom),
            transform: `translate(${-viewOffsetX * zoom}px, ${-viewOffsetY * zoom}px)`,
          }}
        >
          <img
            src={imageUrl}
            alt="Captured webpage"
            draggable={false}
            className="block w-full h-full select-none pointer-events-none"
          />

          {/* Live CSS backdrop-filter redaction layers */}
          {blurAnnotations.map((ann) => {
            const isSelected = ann.id === selectedId;
            return (
              <div
                key={ann.id}
                onPointerDown={(e) => {
                  if (activeTool !== 'select') return;
                  e.stopPropagation();
                  onSelectAnnotation(ann.id);
                  const pt = toImageCoords(e.clientX, e.clientY);
                  stageRef.current?.setPointerCapture(e.pointerId);
                  setDrag({ kind: 'move-ann', id: ann.id, startX: pt.x, startY: pt.y, orig: ann });
                }}
                className={`absolute rounded-[3px] ${
                  activeTool === 'select' ? 'cursor-move' : 'pointer-events-none'
                }`}
                style={{
                  left: ann.x * zoom,
                  top: ann.y * zoom,
                  width: ann.width * zoom,
                  height: ann.height * zoom,
                  backdropFilter: `blur(${Math.max(3, ann.blurRadius * zoom)}px)`,
                  WebkitBackdropFilter: `blur(${Math.max(3, ann.blurRadius * zoom)}px)`,
                  backgroundColor: 'oklch(0.5 0 0 / 0.08)',
                  outline: isSelected
                    ? '2px solid oklch(0.98 0 0)'
                    : '1px dashed oklch(0.5 0 0 / 0.35)',
                  boxShadow: isSelected ? '0 0 0 3px oklch(0.15 0 0 / 0.55)' : undefined,
                }}
              />
            );
          })}

          {/* Draft blur preview while dragging */}
          {draftBlurPreview && (
            <div
              className="absolute pointer-events-none rounded-[3px]"
              style={{
                left: draftBlurPreview.x * zoom,
                top: draftBlurPreview.y * zoom,
                width: draftBlurPreview.width * zoom,
                height: draftBlurPreview.height * zoom,
                backdropFilter: `blur(${Math.max(3, blurRadius * zoom)}px)`,
                WebkitBackdropFilter: `blur(${Math.max(3, blurRadius * zoom)}px)`,
                border: '1px dashed oklch(0.98 0 0)',
                boxShadow: '0 0 0 1px oklch(0.1 0 0 / 0.6)',
              }}
            />
          )}

          {/* Vector SVG layer for boxes & arrows in native image coordinate space */}
          <svg
            viewBox={`0 0 ${imageWidth} ${imageHeight}`}
            className="absolute inset-0 w-full h-full overflow-visible"
            style={{ pointerEvents: activeTool === 'select' ? 'auto' : 'none' }}
          >
            {annotations.map((ann) => {
              if (ann.type === 'rect') {
                const isSelected = ann.id === selectedId;
                return (
                  <g key={ann.id}>
                    <rect
                      x={ann.x}
                      y={ann.y}
                      width={ann.width}
                      height={ann.height}
                      fill="transparent"
                      stroke={ann.color}
                      strokeWidth={ann.strokeWidth}
                      strokeLinejoin="round"
                      className={activeTool === 'select' ? 'cursor-move' : undefined}
                      onPointerDown={(e) => {
                        if (activeTool !== 'select') return;
                        e.stopPropagation();
                        onSelectAnnotation(ann.id);
                        const pt = toImageCoords(e.clientX, e.clientY);
                        stageRef.current?.setPointerCapture(e.pointerId);
                        setDrag({
                          kind: 'move-ann',
                          id: ann.id,
                          startX: pt.x,
                          startY: pt.y,
                          orig: ann,
                        });
                      }}
                    />
                    {isSelected && (
                      <rect
                        x={ann.x - 3}
                        y={ann.y - 3}
                        width={ann.width + 6}
                        height={ann.height + 6}
                        fill="none"
                        stroke="oklch(0.98 0 0)"
                        strokeWidth={1.5 / zoom}
                        strokeDasharray={`${4 / zoom} ${3 / zoom}`}
                        pointerEvents="none"
                      />
                    )}
                  </g>
                );
              }

              if (ann.type === 'arrow') {
                const geom = buildArrowGeometry(ann.x1, ann.y1, ann.x2, ann.y2, ann.strokeWidth);
                if (!geom) return null;
                const isSelected = ann.id === selectedId;
                return (
                  <g key={ann.id}>
                    {/* Wide invisible hit target for easy arrow selection */}
                    <line
                      x1={ann.x1}
                      y1={ann.y1}
                      x2={ann.x2}
                      y2={ann.y2}
                      stroke="transparent"
                      strokeWidth={Math.max(14, ann.strokeWidth * 4)}
                      className={activeTool === 'select' ? 'cursor-move' : undefined}
                      onPointerDown={(e) => {
                        if (activeTool !== 'select') return;
                        e.stopPropagation();
                        onSelectAnnotation(ann.id);
                        const pt = toImageCoords(e.clientX, e.clientY);
                        stageRef.current?.setPointerCapture(e.pointerId);
                        setDrag({
                          kind: 'move-ann',
                          id: ann.id,
                          startX: pt.x,
                          startY: pt.y,
                          orig: ann,
                        });
                      }}
                    />
                    <line
                      x1={ann.x1}
                      y1={ann.y1}
                      x2={geom.shaftEndX}
                      y2={geom.shaftEndY}
                      stroke={ann.color}
                      strokeWidth={ann.strokeWidth}
                      strokeLinecap="round"
                      pointerEvents="none"
                    />
                    <polygon points={geom.points} fill={ann.color} pointerEvents="none" />
                    {isSelected && (
                      <>
                        <circle
                          cx={ann.x1}
                          cy={ann.y1}
                          r={6 / zoom}
                          fill="white"
                          stroke="#111"
                          strokeWidth={2 / zoom}
                          className="cursor-grab"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            stageRef.current?.setPointerCapture(e.pointerId);
                            setDrag({
                              kind: 'move-arrow-pt',
                              id: ann.id,
                              endpoint: 'start',
                              orig: ann,
                            });
                          }}
                        />
                        <circle
                          cx={ann.x2}
                          cy={ann.y2}
                          r={6 / zoom}
                          fill="white"
                          stroke="#111"
                          strokeWidth={2 / zoom}
                          className="cursor-grab"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            stageRef.current?.setPointerCapture(e.pointerId);
                            setDrag({
                              kind: 'move-arrow-pt',
                              id: ann.id,
                              endpoint: 'end',
                              orig: ann,
                            });
                          }}
                        />
                      </>
                    )}
                  </g>
                );
              }

              return null;
            })}

            {draftRectPreview && (
              <rect
                x={draftRectPreview.x}
                y={draftRectPreview.y}
                width={draftRectPreview.width}
                height={draftRectPreview.height}
                fill="transparent"
                stroke={strokeColor}
                strokeWidth={strokeWidth}
                strokeLinejoin="round"
              />
            )}

            {drag?.kind === 'draw-arrow' &&
              (() => {
                const geom = buildArrowGeometry(drag.x1, drag.y1, drag.x2, drag.y2, strokeWidth);
                if (!geom) return null;
                return (
                  <g>
                    <line
                      x1={drag.x1}
                      y1={drag.y1}
                      x2={geom.shaftEndX}
                      y2={geom.shaftEndY}
                      stroke={strokeColor}
                      strokeWidth={strokeWidth}
                      strokeLinecap="round"
                    />
                    <polygon points={geom.points} fill={strokeColor} />
                  </g>
                );
              })()}
          </svg>

          {/* Corner resize handles for selected box or blur annotation */}
          {activeTool === 'select' &&
            selectedAnn &&
            (selectedAnn.type === 'rect' || selectedAnn.type === 'blur') &&
            (['nw', 'ne', 'se', 'sw'] as const).map((handle) => {
              const left =
                handle.includes('w')
                  ? selectedAnn.x * zoom
                  : (selectedAnn.x + selectedAnn.width) * zoom;
              const top =
                handle.includes('n')
                  ? selectedAnn.y * zoom
                  : (selectedAnn.y + selectedAnn.height) * zoom;
              const cursor =
                handle === 'nw' || handle === 'se' ? 'cursor-nwse-resize' : 'cursor-nesw-resize';
              return (
                <div
                  key={handle}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    stageRef.current?.setPointerCapture(e.pointerId);
                    setDrag({
                      kind: 'resize-box',
                      id: selectedAnn.id,
                      handle,
                      orig: selectedAnn,
                    });
                  }}
                  className={`absolute w-3 h-3 -ml-1.5 -mt-1.5 rounded-full bg-white border-2 border-[#111] shadow ${cursor}`}
                  style={{ left, top }}
                />
              );
            })}

          {/* Crop frame & 8 resize handles */}
          {isCropping && draftCrop && (
            <div
              className="absolute border-[1.5px] border-white pointer-events-none"
              style={{
                left: draftCrop.x * zoom,
                top: draftCrop.y * zoom,
                width: draftCrop.width * zoom,
                height: draftCrop.height * zoom,
                boxShadow: '0 0 0 99999px oklch(0.08 0 0 / 0.58)',
              }}
            >
              {/* Rule of thirds guides */}
              <div className="absolute inset-x-0 top-1/3 border-t border-white/30" />
              <div className="absolute inset-x-0 top-2/3 border-t border-white/30" />
              <div className="absolute inset-y-0 left-1/3 border-l border-white/30" />
              <div className="absolute inset-y-0 left-2/3 border-l border-white/30" />

              {(
                [
                  ['nw', '0%', '0%', 'cursor-nwse-resize'],
                  ['n', '50%', '0%', 'cursor-ns-resize'],
                  ['ne', '100%', '0%', 'cursor-nesw-resize'],
                  ['e', '100%', '50%', 'cursor-ew-resize'],
                  ['se', '100%', '100%', 'cursor-nwse-resize'],
                  ['s', '50%', '100%', 'cursor-ns-resize'],
                  ['sw', '0%', '100%', 'cursor-nesw-resize'],
                  ['w', '0%', '50%', 'cursor-ew-resize'],
                ] as Array<[CropHandle, string, string, string]>
              ).map(([handle, leftPct, topPct, handleCursor]) => (
                <div
                  key={handle}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const pt = toImageCoords(e.clientX, e.clientY);
                    stageRef.current?.setPointerCapture(e.pointerId);
                    setDrag({
                      kind: 'crop-resize',
                      handle,
                      startX: pt.x,
                      startY: pt.y,
                      orig: draftCrop,
                    });
                  }}
                  className={`pointer-events-auto absolute w-3 h-3 -ml-1.5 -mt-1.5 rounded-[2px] bg-white border border-[#111] shadow ${handleCursor}`}
                  style={{ left: leftPct, top: topPct }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
