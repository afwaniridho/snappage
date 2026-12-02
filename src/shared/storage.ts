import { ext } from './browser';
import type { CaptureOptions, CaptureStatus, RatingPromptState, ThemePreference } from './types';

const OPTIONS_KEY = 'snappage_options';
const THEME_KEY = 'snappage_theme';
const STATUS_KEY = 'snappage_status';
const RATING_KEY = 'snappage_rating_prompt';

export const RATING_MILESTONE = 5;

export const DEFAULT_RATING_STATE: RatingPromptState = {
  exportCount: 0,
  dismissed: false,
  rated: false,
};

export const DEFAULT_CAPTURE_OPTIONS: CaptureOptions = {
  includeDevContext: false,
  hideStickyElements: true,
};

export const IDLE_CAPTURE_STATUS: CaptureStatus = {
  phase: 'idle',
  currentFrame: 0,
  totalFrames: 0,
  stepLabel: '',
};

export async function getCaptureOptions(): Promise<CaptureOptions> {
  try {
    const data = await ext.storage.local.get(OPTIONS_KEY);
    const saved = data[OPTIONS_KEY] as Partial<CaptureOptions> | undefined;
    return {
      ...DEFAULT_CAPTURE_OPTIONS,
      ...saved,
    };
  } catch {
    return { ...DEFAULT_CAPTURE_OPTIONS };
  }
}

export async function setCaptureOptions(next: Partial<CaptureOptions>): Promise<CaptureOptions> {
  const current = await getCaptureOptions();
  const merged = { ...current, ...next };
  await ext.storage.local.set({ [OPTIONS_KEY]: merged });
  return merged;
}

export async function getThemePreference(): Promise<ThemePreference> {
  try {
    const data = await ext.storage.local.get(THEME_KEY);
    const val = data[THEME_KEY];
    if (val === 'light' || val === 'dark' || val === 'system') {
      return val;
    }
    return 'system';
  } catch {
    return 'system';
  }
}

export async function setThemePreference(theme: ThemePreference): Promise<void> {
  await ext.storage.local.set({ [THEME_KEY]: theme });
}

function getSessionArea(): chrome.storage.StorageArea {
  return ext.storage.session ?? ext.storage.local;
}

export async function getCaptureStatus(): Promise<CaptureStatus> {
  try {
    const area = getSessionArea();
    const data = await area.get(STATUS_KEY);
    const saved = data[STATUS_KEY] as CaptureStatus | undefined;
    return saved ?? { ...IDLE_CAPTURE_STATUS };
  } catch {
    return { ...IDLE_CAPTURE_STATUS };
  }
}

export async function setCaptureStatus(status: CaptureStatus): Promise<void> {
  try {
    const area = getSessionArea();
    await area.set({ [STATUS_KEY]: status });
  } catch {
    // Ignore transient storage errors
  }
}

export async function getRatingPromptState(): Promise<RatingPromptState> {
  try {
    const data = await ext.storage.local.get(RATING_KEY);
    const saved = data[RATING_KEY] as Partial<RatingPromptState> | undefined;
    return {
      ...DEFAULT_RATING_STATE,
      ...saved,
      exportCount: typeof saved?.exportCount === 'number' ? saved.exportCount : 0,
    };
  } catch {
    return { ...DEFAULT_RATING_STATE };
  }
}

export async function incrementExportCount(): Promise<RatingPromptState> {
  const current = await getRatingPromptState();
  const next: RatingPromptState = {
    ...current,
    exportCount: current.exportCount + 1,
  };
  try {
    await ext.storage.local.set({ [RATING_KEY]: next });
  } catch {
    // Ignore storage write errors
  }
  return next;
}

export async function dismissRatingPrompt(): Promise<RatingPromptState> {
  const current = await getRatingPromptState();
  const next: RatingPromptState = {
    ...current,
    dismissed: true,
  };
  try {
    await ext.storage.local.set({ [RATING_KEY]: next });
  } catch {
    // Ignore storage write errors
  }
  return next;
}

export async function markRatingSubmitted(): Promise<RatingPromptState> {
  const current = await getRatingPromptState();
  const next: RatingPromptState = {
    ...current,
    rated: true,
  };
  try {
    await ext.storage.local.set({ [RATING_KEY]: next });
  } catch {
    // Ignore storage write errors
  }
  return next;
}

export function shouldShowRatingPrompt(state: RatingPromptState): boolean {
  return !state.dismissed && !state.rated && state.exportCount >= RATING_MILESTONE;
}
