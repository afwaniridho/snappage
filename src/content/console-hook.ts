import type { ConsoleErrorEntry } from '../shared/types';

export interface ConsoleReadResult {
  errors: ConsoleErrorEntry[];
  url: string;
  title: string;
  userAgent: string;
}

/**
 * Self-contained MAIN-world hook injected via chrome.scripting.executeScript.
 * Must remain free of external imports or closures so function serialization succeeds.
 */
export function installConsoleHook(): number {
  const MAX_ENTRIES = 25;
  const g = window as unknown as {
    __snappageHookInstalled?: boolean;
    __snappageErrors?: Array<{
      message: string;
      source?: string;
      timestamp: number;
      level: 'error' | 'unhandledrejection';
    }>;
  };

  if (!Array.isArray(g.__snappageErrors)) {
    g.__snappageErrors = [];
  }

  if (g.__snappageHookInstalled) {
    return g.__snappageErrors.length;
  }
  g.__snappageHookInstalled = true;

  const formatArg = (arg: unknown): string => {
    if (arg instanceof Error) {
      return arg.stack ? arg.stack.split('\n').slice(0, 2).join(' | ') : `${arg.name}: ${arg.message}`;
    }
    if (typeof arg === 'string') return arg;
    if (typeof arg === 'number' || typeof arg === 'boolean' || arg == null) {
      return String(arg);
    }
    try {
      return JSON.stringify(arg);
    } catch {
      return Object.prototype.toString.call(arg);
    }
  };

  const pushEntry = (
    level: 'error' | 'unhandledrejection',
    message: string,
    source?: string,
  ): void => {
    const list = g.__snappageErrors;
    if (!list) return;
    const trimmed = message.trim().slice(0, 480);
    if (!trimmed) return;
    list.push({
      level,
      message: trimmed,
      source,
      timestamp: Date.now(),
    });
    if (list.length > MAX_ENTRIES) {
      list.splice(0, list.length - MAX_ENTRIES);
    }
  };

  const originalConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    try {
      const joined = args.map(formatArg).join(' ');
      pushEntry('error', joined, 'console.error');
    } catch {
      // Never interfere with host page logging
    }
    originalConsoleError(...args);
  };

  window.addEventListener('error', (event: ErrorEvent) => {
    try {
      const loc = event.filename ? `${event.filename}:${event.lineno}` : undefined;
      const msg = event.error ? formatArg(event.error) : event.message || 'Uncaught Error';
      pushEntry('error', msg, loc);
    } catch {
      // Ignore serialization errors
    }
  });

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    try {
      pushEntry('unhandledrejection', formatArg(event.reason), 'unhandledrejection');
    } catch {
      // Ignore serialization errors
    }
  });

  return g.__snappageErrors.length;
}

/**
 * Self-contained MAIN-world reader invoked before final stitching.
 */
export function readConsoleErrors(): ConsoleReadResult {
  const g = window as unknown as {
    __snappageErrors?: ConsoleErrorEntry[];
  };
  return {
    errors: Array.isArray(g.__snappageErrors) ? [...g.__snappageErrors] : [],
    url: window.location.href,
    title: document.title || window.location.hostname || 'Untitled page',
    userAgent: navigator.userAgent,
  };
}
