import { ext } from './browser';
import type { CaptureOptions, CaptureStatus, ThemePreference } from './types';

const OPTIONS_KEY = 'snappage_options';
const THEME_KEY = 'snappage_theme';
const STATUS_KEY = 'snappage_status';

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
