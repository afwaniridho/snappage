import { defineManifest } from '@crxjs/vite-plugin';
import pkg from './package.json' with { type: 'json' };

const isFirefox = process.env.TARGET_BROWSER === 'firefox';

const icons = {
  '16': 'icons/icon-16.png',
  '32': 'icons/icon-32.png',
  '48': 'icons/icon-48.png',
  '128': 'icons/icon-128.png',
};

const baseManifest = {
  manifest_version: 3,
  name: 'SnapPage - Full Page Screenshot & Local Editor',
  short_name: 'SnapPage',
  version: pkg.version,
  description:
    'Capture full-page screenshots without repeating sticky headers. Crop, annotate, blur-redact, add console context & export PNG/PDF.',
  icons,
  action: {
    default_popup: 'src/popup/index.html',
    default_title: 'SnapPage - Full Page Screenshot',
    default_icon: icons,
  },
  permissions: isFirefox
    ? ['activeTab', 'scripting', 'storage']
    : ['activeTab', 'scripting', 'offscreen', 'storage'],
  background: isFirefox
    ? {
        scripts: ['src/background/service-worker.ts'],
        type: 'module' as const,
      }
    : {
        service_worker: 'src/background/service-worker.ts',
        type: 'module' as const,
      },
  commands: {
    'capture-full-page': {
      suggested_key: {
        default: 'Alt+Shift+P',
      },
      description: 'Capture full page screenshot',
    },
  },
  ...(isFirefox
    ? {
        browser_specific_settings: {
          gecko: {
            id: 'snappage@local.extension',
            strict_min_version: '121.0',
          },
        },
      }
    : {}),
};

export default defineManifest(baseManifest as Parameters<typeof defineManifest>[0]);
