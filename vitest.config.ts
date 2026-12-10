import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    restoreMocks: true,
  },
  resolve: {
    // R3F has no `exports` map, and its `main` loads three's CommonJS build next to the ES module the sources import.
    mainFields: ['module', 'main'],
  },
});
