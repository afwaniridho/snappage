import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crx } from '@crxjs/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import manifest from './manifest.config.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const isFirefox = process.env.TARGET_BROWSER === 'firefox';

function fixInputSwitchPolyfill(): Plugin {
  return {
    name: 'fix-input-switch-polyfill',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('input-switch-polyfill.js')) return null;
      const replaced = code.replace(
        /fetch\(\s*import\.meta\.resolve\(['"]\.\/input-switch-polyfill\.css['"]\)\s*\)\s*\.then\(\s*\(?r\)?\s*=>\s*r\.text\(\)\s*\)/,
        'Promise.resolve(__switchCss)',
      );
      if (replaced === code) return null;
      return {
        code: `import __switchCss from './input-switch-polyfill.css?raw';\n${replaced}`,
        map: null,
      };
    },
  };
}

export default defineConfig({
  plugins: [fixInputSwitchPolyfill(), react(), tailwindcss(), crx({ manifest })],
  build: {
    target: 'esnext',
    outDir: isFirefox ? 'dist-firefox' : 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        editor: resolve(__dirname, 'src/editor/index.html'),
        welcome: resolve(__dirname, 'src/welcome/index.html'),
        ...(isFirefox
          ? {}
          : {
              offscreen: resolve(__dirname, 'src/offscreen/offscreen.html'),
            }),
      },
    },
  },
  server: {
    cors: {
      origin: [/chrome-extension:\/\//],
    },
  },
});
