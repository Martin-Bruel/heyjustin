import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// the AI key comes from .env (or the shell); workers inherit it
if (existsSync('.env')) process.loadEnvFile('.env');

/**
 * The receipt reading bench, in eval/ (`npm run eval`, `npm run
 * eval:record`): reads real receipts with the real AI. Not part of `vitest
 * run src` nor the pre-commit hook: it costs money and minutes.
 */
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    root: './',
    include: ['eval/**/*.eval.ts'],
    // every receipt of the dataset, one after the other
    testTimeout: 60 * 60_000,
    env: { NEST_LOG_LEVEL: 'error' },
  },
});
