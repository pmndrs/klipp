import { fileURLToPath, URL } from 'node:url';

import { defineConfig } from 'vite';

export default defineConfig({
  resolve: {
    alias: {
      // Read the library straight from source, so edits to src/pixi/ reload without a build.
      '@pmndrs/klipp/dom': fileURLToPath(new URL('../../src/dom/index.ts', import.meta.url)),
      '@pmndrs/klipp/pixi': fileURLToPath(new URL('../../src/pixi/index.ts', import.meta.url)),
      '@pmndrs/klipp': fileURLToPath(new URL('../../src/core/index.ts', import.meta.url)),
    },
  },
});
