import { defineConfig } from '@pmndrs/labs';

export default defineConfig({
  benchDir: '.',
  benchMatch: '**/*.bench.ts',
  nodeFlags: [
    '--allow-natives-syntax',
    '--expose-gc',
    '--import',
    new URL('./resolveImports.ts', import.meta.url).href,
  ],
});
