import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    restoreMocks: true,
    projects: [
      {
        extends: true,
        test: { name: 'node', include: ['test/{core,three,golden,pixi}/**/*.test.ts'], environment: 'node' },
      },
      {
        extends: true,
        test: {
          name: 'dom',
          include: ['test/{dom,input-sources,react,tres}/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
        },
      },
    ],
  },
  resolve: {
    // R3F has no `exports` map, and its `main` loads three's CommonJS build next to the ES module the sources import.
    mainFields: ['module', 'main'],
  },
});
