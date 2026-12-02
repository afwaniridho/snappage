export type CaptureMode = 'full' | 'visible' | 'area';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface CaptureOptions {
  includeDevContext: boolean;
  hideStickyElements: boolean;
}

export interface RatingPromptState {
  exportCount: number;
  dismissed: boolean;
  rated: boolean;
}

export interface ConsoleErrorEntry {
  message: string;
  source?: string;
  timestamp: number;
  level: 'error' | 'unhandledrejection';
}

export interface DevContextData {
  url: string;
  title: string;
  capturedAt: string;
  viewportWidth: number;
  viewportHeight: number;
  dpr: number;
  userAgent: string;
  consoleErrors: ConsoleErrorEntry[];
}

export interface CaptureFrame {
  index: number;
  dataUrl: string;
  scrollY: number;
  scrollX: number;
  viewportWidth: number;
  viewportHeight: number;
  dpr: number;
  cropTopCss: number;
  captureHeightCss: number;
}

export interface AreaSelectionRect {
  x: number;
  y: number;
  width: number;
  height: number;
  dpr: number;
}

export interface CaptureRecord {
  id: string;
  blob: Blob;
  thumbnailBlob: Blob;
  url: string;
  title: string;
  createdAt: number;
  width: number;
  height: number;
  dpr: number;
  byteSize: number;
  mode: CaptureMode;
  wasScaled: boolean;
  devContext?: DevContextData;
}

export interface PendingStitchSession {
  id: string;
  createdAt: number;
  url: string;
  title: string;
  mode: CaptureMode;
  totalWidthCss: number;
  totalHeightCss: number;
  dpr: number;
  frames: CaptureFrame[];
  cropRect?: AreaSelectionRect;
  devContext?: DevContextData;
}

export type CapturePhase = 'idle' | 'capturing' | 'stitching';

export interface CaptureStatus {
  phase: CapturePhase;
  mode?: CaptureMode;
  tabId?: number;
  currentFrame: number;
  totalFrames: number;
  stepLabel: string;
  lastError?: string;
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RectAnnotation {
  id: string;
  type: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  strokeWidth: number;
}

export interface ArrowAnnotation {
  id: string;
  type: 'arrow';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  strokeWidth: number;
}

export interface BlurAnnotation {
  id: string;
  type: 'blur';
  x: number;
  y: number;
  width: number;
  height: number;
  blurRadius: number;
}

export type Annotation = RectAnnotation | ArrowAnnotation | BlurAnnotation;

export type NewAnnotation =
  | Omit<RectAnnotation, 'id'>
  | Omit<ArrowAnnotation, 'id'>
  | Omit<BlurAnnotation, 'id'>;

export type EditorTool = 'select' | 'crop' | 'rect' | 'arrow' | 'blur';

export type PdfLayout = 'paginated' | 'single';

export interface PrepareCaptureResult {
  totalWidth: number;
  totalHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  dpr: number;
  scrollPositions: number[];
}

export type ExtensionMessage =
  | {
      type: 'START_CAPTURE';
      mode: CaptureMode;
      options: CaptureOptions;
      tabId?: number;
    }
  | { type: 'CANCEL_CAPTURE' }
  | { type: 'GET_CAPTURE_STATUS' }
  | { type: 'ATTACH_CONSOLE_HOOK'; tabId?: number }
  | { type: 'CAPTURE_PROGRESS'; status: CaptureStatus }
  | { type: 'CAPTURE_COMPLETE'; captureId: string }
  | { type: 'CAPTURE_ERROR'; error: string }
  | {
      type: 'OFFSCREEN_INIT';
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
  | { type: 'OFFSCREEN_ADD_FRAME'; frame: CaptureFrame }
  | { type: 'OFFSCREEN_FINALIZE' }
  | { type: 'OFFSCREEN_ABORT' }
  | { type: 'AREA_SELECTED'; rect: AreaSelectionRect }
  | { type: 'AREA_CANCELLED' }
  | {
      type: 'PREPARE_CAPTURE';
      hideStickyElements: boolean;
    }
  | {
      type: 'SCROLL_TO';
      y: number;
      index: number;
      hideStickyElements: boolean;
    }
  | { type: 'RESTORE_PAGE' };
