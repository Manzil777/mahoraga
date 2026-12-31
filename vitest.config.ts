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
      '.venv/**',
      '.worktrees/**',
      '**/dist/**',
      '**/e2e/**',
    ],
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['packages/**/*.test.ts', 'scripts/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'web',
          environment: 'jsdom',
          include: ['apps/web/src/**/*.test.{ts,tsx}'],
        },
      },
    ],
  },
});
