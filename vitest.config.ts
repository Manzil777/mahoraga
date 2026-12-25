import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@mahoraga/data/types': new URL('./packages/data/types.ts', import.meta.url).pathname,
    },
  },
  test: {
    maxWorkers: 2,
    exclude: [
      ...configDefaults.exclude,
      '.mise-data/**',
      '.pnpm-store/**',
      '.worktrees/**',
    ],
  },
});
