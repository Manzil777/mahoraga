import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const DEFAULT_CHROME_PATH = '/opt/google/chrome/chrome';

function resolveExecutablePath(): string | undefined {
  const override = process.env.MAHORAGA_CHROMIUM_PATH?.trim();
  if (override) {
    return override;
  }
  return existsSync(DEFAULT_CHROME_PATH) ? DEFAULT_CHROME_PATH : undefined;
}

const executablePath = resolveExecutablePath();

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    headless: true,
    video: 'off',
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        launchOptions:
          executablePath !== undefined ? { executablePath } : {},
      },
    },
  ],
  webServer: {
    command:
      '../../node_modules/.bin/vite preview --host 127.0.0.1 --port 4173 --strictPort',
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
