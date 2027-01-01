import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Frame, type Page, expect, test } from '@playwright/test';
import { type PreviewServer, preview } from 'vite';

interface WindowWithSentinel extends Window {
  __mahoragaDraftSentinel?: string;
}

interface TempPreviewHandle {
  tempDir: string;
  origin: string;
  port: number;
  closeServer: () => Promise<void>;
  restartServer: () => Promise<void>;
  cleanup: () => Promise<void>;
}

const DIST_DIR = resolve(fileURLToPath(new URL('.', import.meta.url)), '../dist');
const TEMP_PARENT_DIR = '/tmp/mahoraga';
const SW_UPDATE_DETECT_TIMEOUT_MS = 2000;

test.use({ viewport: { width: 1280, height: 800 } });

function resolveOriginAndPort(server: PreviewServer): {
  origin: string;
  port: number;
} {
  const localUrl = server.resolvedUrls?.local[0];
  if (localUrl !== undefined) {
    const parsed = new URL(localUrl);
    const port =
      parsed.port !== ''
        ? Number(parsed.port)
        : parsed.protocol === 'https:'
          ? 443
          : 80;
    if (!Number.isInteger(port) || port <= 0) {
      throw new Error(`Invalid preview server port resolved from ${localUrl}.`);
    }
    return { origin: parsed.origin, port };
  }

  const address = server.httpServer.address();
  if (address !== null && typeof address === 'object' && address.port > 0) {
    return { origin: `http://127.0.0.1:${address.port}`, port: address.port };
  }

  throw new Error('Could not resolve preview server origin and port.');
}

async function startPreviewServer(
  rootDir: string,
  port: number,
): Promise<PreviewServer> {
  return preview({
    configFile: false,
    root: TEMP_PARENT_DIR,
    build: { outDir: basename(rootDir) },
    preview: {
      host: '127.0.0.1',
      port,
      strictPort: true,
      open: false,
    },
  });
}

async function closePreviewServer(server: PreviewServer | null): Promise<void> {
  if (server === null) {
    return;
  }
  await server.close();
}

async function createTempDistPreview(): Promise<TempPreviewHandle> {
  if (!existsSync(join(DIST_DIR, 'sw.js'))) {
    throw new Error(
      `Missing built service worker at ${join(DIST_DIR, 'sw.js')}. Build @mahoraga/web before running PWA E2E tests.`,
    );
  }

  mkdirSync(TEMP_PARENT_DIR, { recursive: true });
  const tempDir = mkdtempSync(join(TEMP_PARENT_DIR, 'pwa-e2e-'));
  let currentServer: PreviewServer | null = null;

  try {
    cpSync(DIST_DIR, tempDir, { recursive: true });
    currentServer = await startPreviewServer(tempDir, 0);
    const { origin, port } = resolveOriginAndPort(currentServer);

    const closeServer = async (): Promise<void> => {
      const serverToClose = currentServer;
      currentServer = null;
      await closePreviewServer(serverToClose);
    };

    const restartServer = async (): Promise<void> => {
      await closeServer();
      const restarted = await startPreviewServer(tempDir, port);
      currentServer = restarted;
      const resolved = resolveOriginAndPort(restarted);
      if (resolved.origin !== origin || resolved.port !== port) {
        throw new Error(
          `Expected restarted server at ${origin}, got ${resolved.origin}.`,
        );
      }
    };

    const cleanup = async (): Promise<void> => {
      try {
        await closeServer();
      } finally {
        rmSync(tempDir, { recursive: true, force: true });
      }
    };

    return {
      tempDir,
      origin,
      port,
      closeServer,
      restartServer,
      cleanup,
    };
  } catch (error) {
    try {
      await closePreviewServer(currentServer);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
    throw error;
  }
}

async function loadAndTakeControl(page: Page, origin: string): Promise<void> {
  await page.goto(origin, { waitUntil: 'load' });
  await page.waitForFunction(async () => {
    if (!('serviceWorker' in navigator)) {
      return false;
    }
    const registration = await navigator.serviceWorker.ready;
    return registration.active?.state === 'activated';
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

async function draftKaelAndKaro(page: Page): Promise<void> {
  const searchInput = page.locator('#hero-search-input');
  await expect(searchInput).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((resolveRaf) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolveRaf();
          });
        });
      }),
  );
  await page.keyboard.press('/');
  await expect(searchInput).toBeFocused();

  await page.keyboard.type('kls');
  await expect(
    page.locator('.match-item', { hasText: 'Kael-Syn' }).first(),
  ).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(
    page.locator('.slot-chip[data-slot-label="Your Hero"]'),
  ).toContainText('Kael-Syn');

  await page.keyboard.type('krs');
  await expect(
    page.locator('.match-item', { hasText: 'Karo-Syn' }).first(),
  ).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(
    page.locator('.slot-chip[data-slot-label="Enemy 1"]'),
  ).toContainText('Karo-Syn');
}

async function requestServiceWorkerUpdate(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) {
      return false;
    }
    await registration.update();
    return Boolean(registration.waiting || registration.installing);
  });
}

async function waitForUpdateWorkerDetected(page: Page): Promise<boolean> {
  try {
    await page.waitForFunction(
      async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return Boolean(registration?.waiting || registration?.installing);
      },
      undefined,
      { timeout: SW_UPDATE_DETECT_TIMEOUT_MS },
    );
    return true;
  } catch {
    return false;
  }
}

test('offline cold reload serves app and locks draft with zero errors', async ({
  context,
  page,
}) => {
  const previewHandle = await createTempDistPreview();
  try {
    await loadAndTakeControl(page, previewHandle.origin);

    const pageErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('pageerror', (error) => {
      pageErrors.push(error.message);
    });
    page.on('requestfailed', (request) => {
      failedRequests.push(
        `${request.url()} (${request.failure()?.errorText ?? 'unknown failure'})`,
      );
    });

    await context.setOffline(true);
    await previewHandle.closeServer();

    let unreachable = false;
    try {
      await fetch(previewHandle.origin);
    } catch {
      unreachable = true;
    }
    expect(unreachable).toBe(true);

    await page.reload({ waitUntil: 'load' });

    await expect(page.locator('.synthetic-banner')).toBeVisible();
    await expect(page.locator('#hero-search-input')).toBeVisible();

    await draftKaelAndKaro(page);
    await page.keyboard.press('Control+Enter');

    const blueprintCard = page.locator('.blueprint-card--locked');
    await expect(blueprintCard).toBeVisible();
    await expect(blueprintCard).toHaveAttribute('data-phase', 'locked');
    await expect(page.locator('.buy-order-strip .slot-card')).toHaveCount(6);

    expect(pageErrors).toEqual([]);
    expect(failedRequests).toEqual([]);
  } finally {
    await previewHandle.cleanup();
  }
});

test('service worker update mid-draft waits for Reload click before activating', async ({
  page,
}) => {
  const previewHandle = await createTempDistPreview();
  try {
    const pageErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('pageerror', (error) => {
      pageErrors.push(error.message);
    });
    page.on('requestfailed', (request) => {
      failedRequests.push(
        `${request.url()} (${request.failure()?.errorText ?? 'unknown failure'})`,
      );
    });

    await loadAndTakeControl(page, previewHandle.origin);

    await page.evaluate(() => {
      window.sessionStorage.removeItem('__mahoraga_controller_changed');
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        window.sessionStorage.setItem('__mahoraga_controller_changed', '1');
      });
    });

    await expect(page.locator('.synthetic-banner')).toBeVisible();
    await expect(page.locator('#hero-search-input')).toBeVisible();
    await draftKaelAndKaro(page);

    const blueprintCard = page.locator('.blueprint-card');
    await expect(blueprintCard).toHaveAttribute('data-phase', 'draft');

    let mainFrameNavigations = 0;
    const onFrameNavigated = (frame: Frame) => {
      if (frame === page.mainFrame()) {
        mainFrameNavigations += 1;
      }
    };
    page.on('framenavigated', onFrameNavigated);

    await page.evaluate(() => {
      (window as WindowWithSentinel).__mahoragaDraftSentinel = 'intact';
    });

    const bumpMarker = `/* sw-update-bump-${Date.now()} */`;
    const swPath = join(previewHandle.tempDir, 'sw.js');
    const updatedSw = `${readFileSync(swPath, 'utf8')}\n${bumpMarker}\n`;
    writeFileSync(swPath, updatedSw, 'utf8');
    expect(readFileSync(swPath, 'utf8')).toContain(bumpMarker);

    let updateDetected = await requestServiceWorkerUpdate(page);
    if (!updateDetected) {
      updateDetected = await waitForUpdateWorkerDetected(page);
    }
    if (!updateDetected) {
      await previewHandle.restartServer();
      updateDetected = await requestServiceWorkerUpdate(page);
      if (!updateDetected) {
        updateDetected = await waitForUpdateWorkerDetected(page);
      }
    }
    expect(updateDetected).toBe(true);

    const updatePill = page.locator('.update-pill');
    const reloadBtn = page.locator('.update-pill__btn');
    await expect(updatePill).toBeVisible();
    await expect(updatePill).toContainText('Patch synthetic-0.0.0 ready');
    await expect(reloadBtn).toHaveText('Reload');

    expect(mainFrameNavigations).toBe(0);
    expect(
      await page.evaluate(
        () => (window as WindowWithSentinel).__mahoragaDraftSentinel,
      ),
    ).toBe('intact');

    await expect(
      page.locator('.slot-chip[data-slot-label="Your Hero"]'),
    ).toContainText('Kael-Syn');
    await expect(
      page.locator('.slot-chip[data-slot-label="Enemy 1"]'),
    ).toContainText('Karo-Syn');
    await expect(blueprintCard).toHaveAttribute('data-phase', 'draft');

    const hasWaitingBeforeReload = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return registration !== undefined && registration.waiting !== null;
    });
    expect(hasWaitingBeforeReload).toBe(true);

    await Promise.all([page.waitForEvent('load'), reloadBtn.click()]);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

    expect(
      await page.evaluate(
        () => (window as WindowWithSentinel).__mahoragaDraftSentinel,
      ),
    ).toBeUndefined();
    expect(
      await page.evaluate(() =>
        window.sessionStorage.getItem('__mahoraga_controller_changed'),
      ),
    ).toBe('1');

    const hasNoWaitingAfterReload = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return registration !== undefined && registration.waiting === null;
    });
    expect(hasNoWaitingAfterReload).toBe(true);

    await expect(updatePill).toHaveCount(0);
    await expect(page.locator('.synthetic-banner')).toBeVisible();
    await expect(page.locator('#hero-search-input')).toBeVisible();

    const servedSwResponse = await fetch(`${previewHandle.origin}/sw.js`, {
      cache: 'no-store',
    });
    expect(servedSwResponse.ok).toBe(true);
    expect(await servedSwResponse.text()).toContain(bumpMarker);

    expect(pageErrors).toEqual([]);
    expect(failedRequests).toEqual([]);
  } finally {
    await previewHandle.cleanup();
  }
});
