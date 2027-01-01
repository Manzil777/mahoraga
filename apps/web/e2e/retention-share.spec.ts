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
import { expect, type Page, test } from '@playwright/test';
import {
  decodePoolCodePure,
  encodePoolCodePure,
} from '@mahoraga/data/poolCodecPure';
import type { HeroId, PoolPayload } from '@mahoraga/data/types';
import { type PreviewServer, preview } from 'vite';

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
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const BASE_TIME_MS = Date.UTC(2027, 0, 1, 12, 0, 0);
const HERO_POOL_KEY = 'mahoraga_hero_pool_v1';
const LAST_MATCH_KEY = 'mahoraga_last_match_v1';
const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

const VALID_HERO_IDS: ReadonlySet<HeroId> = new Set([
  'syn_ka_alpha',
  'syn_ka_beta',
  'syn_ka_gamma',
  'syn_ka_delta',
  'syn_ka_epsilon',
  'syn_tank_roam',
  'syn_tank_jungle',
  'syn_mm_crit',
  'syn_mm_caster',
  'syn_mm_magic',
  'syn_mage_burn',
  'syn_ass_magic',
  'syn_fgt_burst',
  'syn_fgt_magic',
]);

function encodePool(entries: PoolPayload['entries']): string {
  return encodePoolCodePure({ version: 1, entries }, VALID_HERO_IDS);
}

function decodeBase64UrlJson(code: string): unknown {
  const normalized = code.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(
    normalized.length + ((4 - (normalized.length % 4)) % 4),
    '=',
  );
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as unknown;
}

function slotChip(page: Page, label: string) {
  return page.locator(`.slot-chip[data-slot-label="${label}"]`);
}

function poolSummary(page: Page) {
  return page.locator('.hero-pool-disclosure__summary');
}

function poolDetails(page: Page) {
  return page.locator('.hero-pool-disclosure');
}

function settingsSummary(page: Page) {
  return page.locator('.settings-disclosure__summary');
}

function settingsDetails(page: Page) {
  return page.locator('.settings-disclosure');
}

async function waitForAppReady(page: Page): Promise<void> {
  await expect(page.locator('#hero-search-input')).toBeVisible();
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
}

async function waitFrames(page: Page): Promise<void> {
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
}

async function assertNoHorizontalOverflow(
  page: Page,
  label: string,
): Promise<void> {
  const metrics = await page.evaluate(() => {
    const innerWidth = window.innerWidth;
    const docScrollWidth = document.documentElement.scrollWidth;
    const bodyScrollWidth = document.body.scrollWidth;
    return { innerWidth, docScrollWidth, bodyScrollWidth };
  });

  expect(
    metrics.docScrollWidth,
    `${label}: document scrollWidth (${metrics.docScrollWidth}) > innerWidth (${metrics.innerWidth})`,
  ).toBeLessThanOrEqual(metrics.innerWidth);
  expect(
    metrics.bodyScrollWidth,
    `${label}: body scrollWidth (${metrics.bodyScrollWidth}) > innerWidth (${metrics.innerWidth})`,
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

async function assertMinTapTargets(page: Page, label: string): Promise<void> {
  const violations = await page.evaluate(() => {
    const selector =
      'button, a[href], input:not([type="hidden"]), select, summary, [role="tab"], label.telemetry-toggle';
    const elements = Array.from(
      document.querySelectorAll<HTMLElement>(selector),
    );
    const failures: Array<{ desc: string; width: number; height: number }> = [];

    for (const el of elements) {
      if (
        el instanceof HTMLInputElement &&
        el.type === 'checkbox' &&
        el.closest('label.telemetry-toggle') !== null
      ) {
        continue;
      }

      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') {
        continue;
      }
      if (
        typeof el.checkVisibility === 'function' &&
        !el.checkVisibility({ checkVisibilityCSS: true })
      ) {
        continue;
      }

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        continue;
      }

      if (rect.width < 44 || rect.height < 44) {
        const id = el.id ? `#${el.id}` : '';
        const cls =
          typeof el.className === 'string' && el.className.trim().length > 0
            ? `.${el.className.trim().split(/\s+/).join('.')}`
            : '';
        const aria = el.getAttribute('aria-label');
        const text = (el.textContent ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 40);
        const desc = `${el.tagName.toLowerCase()}${id}${cls}${aria ? `[aria-label="${aria}"]` : ''}${text ? ` "${text}"` : ''}`;
        failures.push({
          desc,
          width: Number(rect.width.toFixed(2)),
          height: Number(rect.height.toFixed(2)),
        });
      }
    }

    return failures;
  });

  expect(
    violations,
    `${label}: tap targets below 44x44:\n${violations
      .map((item) => `  - ${item.desc}: ${item.width}x${item.height}`)
      .join('\n')}`,
  ).toEqual([]);
}

async function seedStorage(
  page: Page,
  entries: Record<string, string>,
): Promise<void> {
  await page.evaluate((map) => {
    for (const [key, value] of Object.entries(map)) {
      window.localStorage.setItem(key, value);
    }
  }, entries);
}

async function readStoredJson<T>(page: Page, key: string): Promise<T | null> {
  return page.evaluate((storageKey) => {
    const raw = window.localStorage.getItem(storageKey);
    return raw === null ? null : (JSON.parse(raw) as T);
  }, key);
}

async function draftDesktopAliases(
  page: Page,
  aliases: readonly string[],
): Promise<void> {
  await page.keyboard.press('/');
  await expect(page.locator('#hero-search-input')).toBeFocused();
  for (const alias of aliases) {
    await page.keyboard.type(alias);
    await page.keyboard.press('Enter');
  }
}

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
      `Missing built service worker at ${join(DIST_DIR, 'sw.js')}. Build @mahoraga/web before running E2E tests.`,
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

async function triggerSwUpdatePill(
  page: Page,
  previewHandle: TempPreviewHandle,
): Promise<void> {
  const bumpMarker = `/* sw-update-bump-${Date.now()} */`;
  const swPath = join(previewHandle.tempDir, 'sw.js');
  writeFileSync(swPath, `${readFileSync(swPath, 'utf8')}\n${bumpMarker}\n`, 'utf8');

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
  await expect(page.locator('.update-pill')).toBeVisible();
}

test.describe('desktop retention, share, and header popovers (1280x800)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('Hero Pool persists across reload, boosts Your Hero search, and leaves Enemy search unboosted', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForAppReady(page);

    const matchItems = page.locator('.match-item');
    await expect(matchItems.nth(0).locator('.match-item__name')).toHaveText(
      'Kael-Syn',
    );
    await expect(matchItems.nth(1).locator('.match-item__name')).toHaveText(
      'Lina-Syn',
    );

    // Assign Lina-Syn and Kana-Syn to Main inside Hero Pool.
    await poolSummary(page).click();
    await expect(poolDetails(page)).toHaveAttribute('open', '');
    await page.getByLabel('Pool tier for Lina-Syn').selectOption('main');
    await page.getByLabel('Pool tier for Kana-Syn').selectOption('main');
    await expect(page.getByTestId('pool-count-main')).toHaveText('2');
    await poolSummary(page).click();
    await expect(poolDetails(page)).not.toHaveAttribute('open', '');

    // Reload and verify persistence + Your Hero ranking boost.
    await page.reload();
    await waitForAppReady(page);

    await expect(matchItems.nth(0).locator('.match-item__name')).toHaveText(
      'Lina-Syn',
    );
    await expect(matchItems.nth(0).locator('.pool-chip--main')).toHaveText(
      'Main',
    );
    await expect(matchItems.nth(1).locator('.match-item__name')).toHaveText(
      'Kael-Syn',
    );

    // With query "ka", Kana-Syn (normally rank 5) jumps to [2] behind Kael-Syn.
    const searchInput = page.locator('#hero-search-input');
    await page.keyboard.press('/');
    await searchInput.fill('ka');
    await expect(matchItems.nth(0).locator('.match-item__name')).toHaveText(
      'Kael-Syn',
    );
    await expect(matchItems.nth(1).locator('.match-item__name')).toHaveText(
      'Kana-Syn',
    );
    await expect(matchItems.nth(1).locator('.pool-chip--main')).toHaveText(
      'Main',
    );

    // Picking Your Hero shows the Main chip on the slot; Enemy 1 ignores Hero Pool boost.
    await searchInput.fill('');
    await page.keyboard.press('Enter');
    await expect(
      slotChip(page, 'Your Hero').locator('.slot-chip__name'),
    ).toHaveText('Lina-Syn');
    await expect(
      slotChip(page, 'Your Hero').locator('.pool-chip--main'),
    ).toHaveText('Main');

    await expect(
      slotChip(page, 'Enemy 1').locator('.slot-chip__select'),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(matchItems.nth(0).locator('.match-item__name')).toHaveText(
      'Kael-Syn',
    );
    await expect(page.locator('.match-list .pool-chip')).toHaveCount(0);

    // Clearing Lina-Syn removes the entry and reverts default order.
    await poolSummary(page).click();
    await expect(page.getByTestId('pool-count-main')).toHaveText('2');
    await page.getByRole('button', { name: 'Clear pool tier for Lina-Syn' }).click();
    await expect(page.getByTestId('pool-count-main')).toHaveText('1');
    await expect(poolDetails(page)).toHaveAttribute('open', '');
    await poolSummary(page).click();

    await slotChip(page, 'Your Hero').locator('.slot-chip__clear').click();
    await expect(matchItems.nth(0).locator('.match-item__name')).toHaveText(
      'Kael-Syn',
    );
    await expect(matchItems.nth(1).locator('.match-item__name')).toHaveText(
      'Lina-Syn',
    );
  });

  test('2h Win/Loss banner uses Playwright clock for Win auto-add, muted Loss preservation, dismiss, and TTL expiry', async ({
    page,
  }) => {
    await page.clock.install({ time: BASE_TIME_MS });
    await page.clock.setFixedTime(BASE_TIME_MS);
    await page.goto('/');
    await waitForAppReady(page);

    // Lock Kael-Syn (unpooled) vs Karo-Syn at BASE_TIME_MS.
    await draftDesktopAliases(page, ['kls', 'krs']);
    await page.keyboard.press('Control+Enter');
    await expect(page.locator('.blueprint-card--locked')).toBeVisible();

    const storedLastMatch = await readStoredJson<{
      heroId: string;
      role: string;
      lockedAtMs: number;
    }>(page, LAST_MATCH_KEY);
    expect(storedLastMatch).toEqual({
      heroId: 'syn_ka_alpha',
      role: 'gold',
      lockedAtMs: BASE_TIME_MS,
    });

    // Reload 30 min later -> banner appears; Win auto-adds as comfort (+0.03).
    await page.clock.setFixedTime(BASE_TIME_MS + 30 * 60 * 1000);
    await page.reload();
    await waitForAppReady(page);

    const banner = page.getByRole('region', { name: 'Last match feedback' });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Last match (Kael-Syn):');
    await banner.getByRole('button', { name: 'Win', exact: true }).click();
    await expect(banner).toBeHidden();

    await poolSummary(page).click();
    await expect(page.getByTestId('pool-count-comfort')).toHaveText('1');
    const kaelRow = page.locator('.hero-pool-row', { hasText: 'Kael-Syn' });
    await expect(kaelRow.locator('.pool-delta--pos')).toHaveText('+0.03');

    // Change Kael-Syn to Muted, lock again, tap Loss twice -> stays Muted and drops to -0.03.
    await page
      .getByLabel('Pool tier for Kael-Syn', { exact: true })
      .selectOption('muted');
    await poolSummary(page).click();

    const t2 = BASE_TIME_MS + 40 * 60 * 1000;
    await page.clock.setFixedTime(t2);
    await draftDesktopAliases(page, ['kls', 'krs']);
    await page.keyboard.press('Control+Enter');
    await page.clock.setFixedTime(t2 + 10 * 60 * 1000);
    await page.reload();
    await waitForAppReady(page);
    await banner.getByRole('button', { name: 'Loss', exact: true }).click();
    await expect(banner).toBeHidden();

    const t3 = t2 + 15 * 60 * 1000;
    await page.clock.setFixedTime(t3);
    await draftDesktopAliases(page, ['kls', 'krs']);
    await page.keyboard.press('Control+Enter');
    await page.clock.setFixedTime(t3 + 10 * 60 * 1000);
    await page.reload();
    await waitForAppReady(page);
    await banner.getByRole('button', { name: 'Loss', exact: true }).click();
    await expect(banner).toBeHidden();

    await poolSummary(page).click();
    await expect(page.getByTestId('pool-count-muted')).toHaveText('1');
    await expect(
      page.getByLabel('Pool tier for Kael-Syn', { exact: true }),
    ).toHaveValue('muted');
    await expect(kaelRow.locator('.pool-delta--neg')).toHaveText('-0.03');
    await poolSummary(page).click();

    // Dismiss (×) on unpooled Boro-Syn leaves pool unchanged.
    const t4 = t3 + 20 * 60 * 1000;
    await page.clock.setFixedTime(t4);
    await draftDesktopAliases(page, ['brs']);
    await page.keyboard.press('Control+Enter');
    await page.clock.setFixedTime(t4 + 5 * 60 * 1000);
    await page.reload();
    await waitForAppReady(page);
    await expect(banner).toContainText('Last match (Boro-Syn):');
    await banner.getByRole('button', { name: 'Dismiss last match feedback' }).click();
    await expect(banner).toBeHidden();

    const poolAfterDismiss = await readStoredJson<PoolPayload>(page, HERO_POOL_KEY);
    expect(poolAfterDismiss?.entries['syn_tank_roam']).toBeUndefined();
    const lastMatchAfterDismiss = await readStoredJson<unknown>(
      page,
      LAST_MATCH_KEY,
    );
    expect(lastMatchAfterDismiss).toBeNull();

    // Live TTL expiry on a fresh lock: visible at 2h - 1s, auto-hides after advancing 2s with no reload.
    const t5 = t4 + 10 * 60 * 1000;
    await page.clock.setFixedTime(t5);
    await draftDesktopAliases(page, ['brs']);
    await page.keyboard.press('Control+Enter');
    await page.clock.setFixedTime(t5 + TWO_HOURS_MS - 1000);
    await page.reload();
    await waitForAppReady(page);
    await expect(banner).toBeVisible();

    await page.clock.setFixedTime(t5 + TWO_HOURS_MS + 1000);
    await page.clock.fastForward(2000);
    await expect(banner).toBeHidden();

    // Cold reload at >= 2h does not render the banner.
    await page.clock.setFixedTime(t5 + TWO_HOURS_MS);
    await page.reload();
    await waitForAppReady(page);
    await expect(banner).toHaveCount(0);
  });

  test('share link omits wlDelta, and #pool= handles identical no-modal, empty apply, conflict modal with shortcut suppression, and malformed banner', async ({
    context,
    page,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/');
    await waitForAppReady(page);

    await seedStorage(page, {
      [HERO_POOL_KEY]: JSON.stringify({
        version: 1,
        entries: {
          syn_ka_alpha: { tier: 'main', wlDelta: 0.06 },
          syn_tank_roam: { tier: 'unfamiliar' },
        },
      }),
    });
    await page.reload();
    await waitForAppReady(page);

    // Copy share link and verify wlDelta is stripped from payload.
    await poolSummary(page).click();
    await page.getByRole('button', { name: 'Copy Share Link' }).click();
    await expect(page.locator('.pool-share__status')).toContainText(
      'Share link copied (W/L omitted).',
    );
    const copiedUrl = await page.evaluate(() => navigator.clipboard.readText());
    const hashIdx = copiedUrl.indexOf('#pool=');
    expect(hashIdx).toBeGreaterThan(-1);
    const copiedCode = copiedUrl.slice(hashIdx + '#pool='.length);
    const rawDecoded = decodeBase64UrlJson(copiedCode) as {
      version: number;
      entries: Record<string, Record<string, unknown>>;
    };
    expect(rawDecoded.version).toBe(1);
    expect(rawDecoded.entries['syn_ka_alpha']).toEqual({ tier: 'main' });
    expect('wlDelta' in (rawDecoded.entries['syn_ka_alpha'] ?? {})).toBe(false);
    expect(rawDecoded.entries['syn_tank_roam']).toEqual({ tier: 'unfamiliar' });
    const pureDecoded = decodePoolCodePure(copiedCode, VALID_HERO_IDS);
    expect(pureDecoded.ok).toBe(true);

    // Identical #pool= tiers (even with local wlDelta present) -> status banner, NO modal, hash cleared.
    await page.goto(`/#pool=${copiedCode}`);
    await waitForAppReady(page);
    await expect(page.locator('.pool-import-banner--status')).toContainText(
      'Shared hero pool matches your current local pool — no changes made.',
    );
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await page.evaluate(() => window.location.hash)).toBe('');
    const poolAfterIdentical = await readStoredJson<PoolPayload>(
      page,
      HERO_POOL_KEY,
    );
    expect(poolAfterIdentical?.entries['syn_ka_alpha']).toEqual({
      tier: 'main',
      wlDelta: 0.06,
    });

    // Malformed #pool= -> error banner, NO modal, hash cleared, pool untouched.
    await page.goto('/#pool=!!!not-valid-base64!!!');
    await waitForAppReady(page);
    await expect(page.locator('.pool-import-banner--error')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await page.evaluate(() => window.location.hash)).toBe('');
    await page
      .getByRole('button', { name: 'Dismiss pool import error' })
      .click();
    await expect(page.locator('.pool-import-banner--error')).toHaveCount(0);

    // Draft heroes before triggering conflict #pool= via hashchange to verify shortcut suppression.
    await draftDesktopAliases(page, ['kls', 'krs']);
    await page.getByRole('button', { name: 'Mid', exact: true }).click();
    await expect(
      slotChip(page, 'Enemy 1').locator('.lane-badge--inferred'),
    ).toHaveText('inferred');

    const incomingConflictCode = encodePool({
      syn_ka_alpha: { tier: 'comfort' },
      syn_ka_beta: { tier: 'main' },
    });
    await page.evaluate((code) => {
      window.location.hash = `#pool=${code}`;
    }, incomingConflictCode);

    const dialog = page.getByRole('dialog', {
      name: 'Replace Local Hero Pool?',
    });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.pool-modal__stat dd')).toHaveText([
      '2',
      '2',
      '1',
      '1',
    ]);

    // Shortcuts must be suppressed while modal is open.
    for (const key of [
      '/',
      '1',
      '2',
      '3',
      '4',
      'l',
      'Control+z',
      'Control+Enter',
    ]) {
      await page.keyboard.press(key);
    }
    await expect(dialog).toBeVisible();
    await expect(
      slotChip(page, 'Your Hero').locator('.slot-chip__name'),
    ).toHaveText('Kael-Syn');
    await expect(
      slotChip(page, 'Enemy 1').locator('.slot-chip__name'),
    ).toHaveText('Karo-Syn');
    await expect(
      slotChip(page, 'Enemy 2').locator('.slot-chip__empty'),
    ).toHaveText('Empty');
    await expect(
      slotChip(page, 'Enemy 1').locator('.lane-badge--inferred'),
    ).toHaveText('inferred');
    await expect(page.locator('.blueprint-card')).toHaveAttribute(
      'data-phase',
      'draft',
    );
    await expect(page.locator('#hero-search-input')).not.toBeFocused();

    // Cancel keeps local pool intact and clears hash.
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => window.location.hash)).toBe('');
    const poolAfterCancel = await readStoredJson<PoolPayload>(page, HERO_POOL_KEY);
    expect(poolAfterCancel?.entries['syn_ka_alpha']).toEqual({
      tier: 'main',
      wlDelta: 0.06,
    });

    // Re-open via hash and confirm Overwrite preserves local wlDelta on retained hero.
    await page.evaluate((code) => {
      window.location.hash = `#pool=${code}`;
    }, incomingConflictCode);
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Overwrite' }).click();
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => window.location.hash)).toBe('');
    await expect(page.locator('.pool-import-banner--status')).toContainText(
      'Replaced local hero pool',
    );

    const poolAfterOverwrite = await readStoredJson<PoolPayload>(
      page,
      HERO_POOL_KEY,
    );
    expect(poolAfterOverwrite).toEqual({
      version: 1,
      entries: {
        syn_ka_alpha: { tier: 'comfort', wlDelta: 0.06 },
        syn_ka_beta: { tier: 'main' },
      },
    });

    // Empty local pool auto-applies #pool= with no modal (reload so in-memory pool resets too).
    await page.evaluate((key) => {
      window.localStorage.removeItem(key);
    }, HERO_POOL_KEY);
    await page.reload();
    await waitForAppReady(page);
    await page.goto(`/#pool=${incomingConflictCode}`);
    await waitForAppReady(page);
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.pool-import-banner--status')).toContainText(
      'Applied shared hero pool (2 heroes).',
    );
    expect(await page.evaluate(() => window.location.hash)).toBe('');
  });

  test('header popovers float without shifting layout, scroll, toggle once on Enter/Space, isolate Escape and /, block shortcuts, and stack PoolOverwriteModal', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForAppReady(page);

    await seedStorage(page, {
      [HERO_POOL_KEY]: JSON.stringify({
        version: 1,
        entries: {
          syn_ka_alpha: { tier: 'main', wlDelta: 0.06 },
        },
      }),
    });
    await page.reload();
    await waitForAppReady(page);

    const header = page.locator('.desktop-header');
    const workspace = page.locator('main.desktop-grid');
    const baseMetrics = await page.evaluate(() => ({
      headerHeight: document
        .querySelector('.desktop-header')!
        .getBoundingClientRect().height,
      workspaceTop: document
        .querySelector('main.desktop-grid')!
        .getBoundingClientRect().top,
    }));

    // Real keyboard Enter and Space each toggle Hero Pool and Settings exactly once.
    await poolSummary(page).focus();
    await expect(poolSummary(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await waitFrames(page);
    await expect(poolDetails(page)).toHaveAttribute('open', '');
    await page.keyboard.press('Enter');
    await waitFrames(page);
    await expect(poolDetails(page)).not.toHaveAttribute('open', '');

    await page.keyboard.press('Space');
    await waitFrames(page);
    await expect(poolDetails(page)).toHaveAttribute('open', '');
    await page.keyboard.press('Space');
    await waitFrames(page);
    await expect(poolDetails(page)).not.toHaveAttribute('open', '');

    await settingsSummary(page).focus();
    await page.keyboard.press('Enter');
    await waitFrames(page);
    await expect(settingsDetails(page)).toHaveAttribute('open', '');
    await page.keyboard.press('Enter');
    await waitFrames(page);
    await expect(settingsDetails(page)).not.toHaveAttribute('open', '');

    await page.keyboard.press('Space');
    await waitFrames(page);
    await expect(settingsDetails(page)).toHaveAttribute('open', '');
    await page.keyboard.press('Space');
    await waitFrames(page);
    await expect(settingsDetails(page)).not.toHaveAttribute('open', '');

    // Floating layout check + scroll check + single-open check.
    await poolSummary(page).click();
    await expect(poolDetails(page)).toHaveAttribute('open', '');
    const poolLayout = await page.evaluate(() => {
      const hdr = document
        .querySelector('.desktop-header')!
        .getBoundingClientRect();
      const ws = document
        .querySelector('main.desktop-grid')!
        .getBoundingClientRect();
      const panel = document.querySelector<HTMLElement>('.hero-pool-panel')!;
      const list = document.querySelector<HTMLElement>('.hero-pool-list')!;
      const panelRect = panel.getBoundingClientRect();
      const style = window.getComputedStyle(panel);
      const listStyle = window.getComputedStyle(list);
      return {
        headerHeight: hdr.height,
        workspaceTop: ws.top,
        overflowY: style.overflowY,
        maxHeight: style.maxHeight,
        panelBottom: panelRect.bottom,
        viewportHeight: window.innerHeight,
        listOverflowY: listStyle.overflowY,
        listScrollHeight: list.scrollHeight,
        listClientHeight: list.clientHeight,
      };
    });
    expect(poolLayout.headerHeight).toBe(baseMetrics.headerHeight);
    expect(poolLayout.workspaceTop).toBe(baseMetrics.workspaceTop);
    expect(['auto', 'scroll']).toContain(poolLayout.overflowY);
    expect(poolLayout.maxHeight).not.toBe('none');
    expect(poolLayout.panelBottom).toBeLessThanOrEqual(poolLayout.viewportHeight);
    expect(['auto', 'scroll']).toContain(poolLayout.listOverflowY);
    expect(poolLayout.listScrollHeight).toBeGreaterThan(
      poolLayout.listClientHeight,
    );

    // On a shorter viewport, the capped Hero Pool keeps its bottom inside the viewport and scrolls its hero list.
    await page.setViewportSize({ width: 1280, height: 420 });
    const shortPoolLayout = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('.hero-pool-panel')!;
      const list = document.querySelector<HTMLElement>('.hero-pool-list')!;
      const before = list.scrollTop;
      list.scrollTop = 120;
      return {
        panelBottom: panel.getBoundingClientRect().bottom,
        viewportHeight: window.innerHeight,
        listScrollHeight: list.scrollHeight,
        listClientHeight: list.clientHeight,
        before,
        after: list.scrollTop,
      };
    });
    expect(shortPoolLayout.panelBottom).toBeLessThanOrEqual(
      shortPoolLayout.viewportHeight,
    );
    expect(shortPoolLayout.listScrollHeight).toBeGreaterThan(
      shortPoolLayout.listClientHeight,
    );
    expect(shortPoolLayout.after).toBeGreaterThan(shortPoolLayout.before);
    await page.setViewportSize({ width: 1280, height: 800 });

    // Clicking Settings switches directly (single-open) without layout shift.
    await settingsSummary(page).click();
    await expect(poolDetails(page)).not.toHaveAttribute('open', '');
    await expect(settingsDetails(page)).toHaveAttribute('open', '');
    const settingsLayout = await page.evaluate(() => {
      const hdr = document
        .querySelector('.desktop-header')!
        .getBoundingClientRect();
      const ws = document
        .querySelector('main.desktop-grid')!
        .getBoundingClientRect();
      const panel = document.querySelector<HTMLElement>('.settings-panel')!;
      const panelRect = panel.getBoundingClientRect();
      const style = window.getComputedStyle(panel);
      return {
        headerHeight: hdr.height,
        workspaceTop: ws.top,
        overflowY: style.overflowY,
        maxHeight: style.maxHeight,
        panelBottom: panelRect.bottom,
        viewportHeight: window.innerHeight,
      };
    });
    expect(settingsLayout.headerHeight).toBe(baseMetrics.headerHeight);
    expect(settingsLayout.workspaceTop).toBe(baseMetrics.workspaceTop);
    expect(['auto', 'scroll']).toContain(settingsLayout.overflowY);
    expect(settingsLayout.maxHeight).not.toBe('none');
    expect(settingsLayout.panelBottom).toBeLessThanOrEqual(
      settingsLayout.viewportHeight,
    );
    await expect(header).toBeVisible();
    await expect(workspace).toBeVisible();

    // Outside click closes Settings.
    await page.getByRole('heading', { name: 'Mahoraga' }).click();
    await expect(settingsDetails(page)).not.toHaveAttribute('open', '');

    // Seed draft + query for Escape isolation and shortcut blocking.
    await draftDesktopAliases(page, ['kls', 'krs']);
    await page.getByRole('button', { name: 'Mid', exact: true }).click();
    const searchInput = page.locator('#hero-search-input');
    await searchInput.fill('ka');

    // Escape closes only Hero Pool even when #hero-search-input is focused, returning focus to summary.
    await poolSummary(page).click();
    await searchInput.focus();
    await page.keyboard.press('Escape');
    await expect(poolDetails(page)).not.toHaveAttribute('open', '');
    await expect(searchInput).toHaveValue('ka');
    await expect(
      slotChip(page, 'Your Hero').locator('.slot-chip__name'),
    ).toHaveText('Kael-Syn');
    await expect(poolSummary(page)).toBeFocused();

    // After popover closes, Escape clears query normally.
    await searchInput.focus();
    await page.keyboard.press('Escape');
    await expect(searchInput).toHaveValue('');
    await searchInput.fill('ka');

    // `/` closes popover from non-editable controls, ignores editable controls.
    await settingsSummary(page).click();
    await page.getByLabel('Enable Local Playtest Telemetry').focus();
    await page.keyboard.press('/');
    await expect(settingsDetails(page)).not.toHaveAttribute('open', '');
    await expect(searchInput).toBeFocused();

    await poolSummary(page).click();
    await poolSummary(page).focus();
    await page.keyboard.press('/');
    await expect(poolDetails(page)).not.toHaveAttribute('open', '');
    await expect(searchInput).toBeFocused();

    await poolSummary(page).click();
    const tierSelect = page.getByLabel('Pool tier for Kael-Syn', { exact: true });
    await tierSelect.focus();
    await page.keyboard.press('/');
    await expect(poolDetails(page)).toHaveAttribute('open', '');
    await expect(tierSelect).toBeFocused();

    const codeInput = page.getByLabel('Load pool code');
    await codeInput.focus();
    await page.keyboard.press('/');
    await expect(poolDetails(page)).toHaveAttribute('open', '');
    await expect(codeInput).toBeFocused();
    await expect(codeInput).toHaveValue('/');
    await codeInput.fill('');

    // Draft shortcuts (1-4, L, Ctrl+Z, Ctrl+Enter) are blocked while focus is inside either popover.
    const assertDraftIntact = async () => {
      await expect(
        slotChip(page, 'Your Hero').locator('.slot-chip__name'),
      ).toHaveText('Kael-Syn');
      await expect(
        slotChip(page, 'Enemy 1').locator('.slot-chip__name'),
      ).toHaveText('Karo-Syn');
      await expect(
        slotChip(page, 'Enemy 2').locator('.slot-chip__empty'),
      ).toHaveText('Empty');
      await expect(
        slotChip(page, 'Enemy 1').locator('.lane-badge--inferred'),
      ).toHaveText('inferred');
      await expect(page.locator('.blueprint-card')).toHaveAttribute(
        'data-phase',
        'draft',
      );
      await expect(searchInput).toHaveValue('ka');
    };

    for (const target of [poolSummary(page), tierSelect, codeInput]) {
      await target.focus();
      for (const key of ['1', '2', '3', '4', 'l', 'Control+z', 'Control+Enter']) {
        await page.keyboard.press(key);
      }
      await assertDraftIntact();
    }
    await codeInput.fill('');

    await settingsSummary(page).click();
    for (const target of [
      page.getByLabel('Enable Local Playtest Telemetry'),
      page.getByRole('button', { name: 'Export JSON' }),
    ]) {
      await target.focus();
      for (const key of ['1', '2', '3', '4', 'l', 'Control+z', 'Control+Enter']) {
        await page.keyboard.press(key);
      }
      await assertDraftIntact();
    }

    // PoolOverwriteModal via Load pool code -> Apply stacks above Hero Pool.
    const conflictCode = encodePool({ syn_ka_beta: { tier: 'comfort' } });
    await poolSummary(page).click();
    await expect(poolDetails(page)).toHaveAttribute('open', '');
    await codeInput.fill(conflictCode);
    const applyBtn = page.getByRole('button', { name: 'Apply' });
    await applyBtn.click();

    const dialog = page.getByRole('dialog', {
      name: 'Replace Local Hero Pool?',
    });
    await expect(dialog).toBeVisible();
    await expect(poolDetails(page)).toHaveAttribute('open', '');

    const stacking = await page.evaluate(() => {
      const backdrop = document.querySelector<HTMLElement>(
        '.pool-modal-backdrop',
      )!;
      const modal = document.querySelector<HTMLElement>('.pool-modal')!;
      const panel = document.querySelector<HTMLElement>('.hero-pool-panel')!;
      const rect = modal.getBoundingClientRect();
      const topEl = document.elementFromPoint(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
      );
      return {
        modalZ: Number.parseInt(window.getComputedStyle(backdrop).zIndex, 10),
        panelZ: Number.parseInt(window.getComputedStyle(panel).zIndex, 10),
        topHitsModal: topEl !== null && modal.contains(topEl),
      };
    });
    expect(stacking.modalZ).toBeGreaterThan(stacking.panelZ);
    expect(stacking.topHitsModal).toBe(true);

    // Escape closes only the modal; Hero Pool stays open; focus returns to Apply.
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(poolDetails(page)).toHaveAttribute('open', '');
    await expect(applyBtn).toBeFocused();

    // Re-open via Apply (code cleared on accepted conflict, so re-fill).
    await codeInput.fill(conflictCode);
    await applyBtn.click();
    await expect(dialog).toBeVisible();
    await page
      .locator('.pool-modal-backdrop')
      .click({ position: { x: 10, y: 10 } });
    await expect(dialog).toHaveCount(0);
    await expect(poolDetails(page)).toHaveAttribute('open', '');
    await expect(applyBtn).toBeFocused();

    // Subsequent Escape closes Hero Pool and returns focus to Hero Pool summary.
    await page.keyboard.press('Escape');
    await expect(poolDetails(page)).not.toHaveAttribute('open', '');
    await expect(poolSummary(page)).toBeFocused();
  });
});

test.describe('mobile retention, share, and header popovers (390x844 touch)', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test('mobile header popovers stay side-by-side, span container width, pass 44x44 and overflow (including UpdatePill), and close cleanly', async ({
    page,
  }) => {
    const previewHandle = await createTempDistPreview();
    try {
      await loadAndTakeControl(page, previewHandle.origin);
      await waitFrames(page);

      const baseMetrics = await page.evaluate(() => ({
        headerHeight: document
          .querySelector('.desktop-header')!
          .getBoundingClientRect().height,
        workspaceTop: document
          .querySelector('main.desktop-grid')!
          .getBoundingClientRect().top,
      }));

      // Side-by-side check on mobile header without UpdatePill.
      const rowMetrics = await page.evaluate(() => {
        const pool = document
          .querySelector('.hero-pool-disclosure__summary')!
          .getBoundingClientRect();
        const settings = document
          .querySelector('.settings-disclosure__summary')!
          .getBoundingClientRect();
        return {
          poolTop: pool.top,
          poolBottom: pool.bottom,
          poolRight: pool.right,
          settingsTop: settings.top,
          settingsBottom: settings.bottom,
          settingsLeft: settings.left,
        };
      });
      const poolMid = (rowMetrics.poolTop + rowMetrics.poolBottom) / 2;
      const settingsMid = (rowMetrics.settingsTop + rowMetrics.settingsBottom) / 2;
      expect(Math.abs(poolMid - settingsMid)).toBeLessThanOrEqual(2);
      expect(rowMetrics.poolRight).toBeLessThanOrEqual(rowMetrics.settingsLeft);

      await assertNoHorizontalOverflow(page, 'mobile header closed');
      await assertMinTapTargets(page, 'mobile header closed');

      // MobileBottomSheet focus return on ×, backdrop, and Escape.
      const yourHeroBtn = slotChip(page, 'Your Hero').locator(
        '.slot-chip__select',
      );
      const sheet = page.getByRole('dialog', { name: 'Pick Your Hero' });

      await yourHeroBtn.tap();
      await expect(sheet).toBeVisible();
      await page.locator('.mobile-sheet__close').tap();
      await expect(sheet).toHaveCount(0);
      await expect(yourHeroBtn).toBeFocused();

      await yourHeroBtn.tap();
      await expect(sheet).toBeVisible();
      await page
        .locator('.mobile-sheet-backdrop')
        .tap({ position: { x: 10, y: 10 } });
      await expect(sheet).toHaveCount(0);
      await expect(yourHeroBtn).toBeFocused();

      await yourHeroBtn.tap();
      await expect(sheet).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
      await expect(yourHeroBtn).toBeFocused();

      // Open Hero Pool: floating, spans container width, scrollable, 44x44, no overflow.
      await poolSummary(page).tap();
      await expect(poolDetails(page)).toHaveAttribute('open', '');
      const poolMobile = await page.evaluate(() => {
        const inner = document
          .querySelector('.desktop-header__inner')!
          .getBoundingClientRect();
        const hdr = document
          .querySelector('.desktop-header')!
          .getBoundingClientRect();
        const ws = document
          .querySelector('main.desktop-grid')!
          .getBoundingClientRect();
        const panel = document.querySelector<HTMLElement>('.hero-pool-panel')!;
        const list = document.querySelector<HTMLElement>('.hero-pool-list')!;
        const panelRect = panel.getBoundingClientRect();
        const style = window.getComputedStyle(panel);
        const listStyle = window.getComputedStyle(list);
        return {
          headerHeight: hdr.height,
          workspaceTop: ws.top,
          innerLeft: inner.left,
          innerRight: inner.right,
          panelTop: panelRect.top,
          panelBottom: panelRect.bottom,
          panelLeft: panelRect.left,
          panelRight: panelRect.right,
          viewportHeight: window.innerHeight,
          overflowY: style.overflowY,
          maxHeight: style.maxHeight,
          listOverflowY: listStyle.overflowY,
          listScrollHeight: list.scrollHeight,
          listClientHeight: list.clientHeight,
        };
      });
      expect(poolMobile.headerHeight).toBe(baseMetrics.headerHeight);
      expect(poolMobile.workspaceTop).toBe(baseMetrics.workspaceTop);
      expect(Math.abs(poolMobile.panelLeft - poolMobile.innerLeft)).toBeLessThanOrEqual(2);
      expect(Math.abs(poolMobile.panelRight - poolMobile.innerRight)).toBeLessThanOrEqual(2);
      expect(['auto', 'scroll']).toContain(poolMobile.overflowY);
      expect(poolMobile.maxHeight).not.toBe('none');
      expect(poolMobile.panelBottom).toBeLessThanOrEqual(poolMobile.viewportHeight);
      expect(['auto', 'scroll']).toContain(poolMobile.listOverflowY);
      expect(poolMobile.listScrollHeight).toBeGreaterThan(
        poolMobile.listClientHeight,
      );
      await assertNoHorizontalOverflow(page, 'mobile Hero Pool open');
      await assertMinTapTargets(page, 'mobile Hero Pool open');

      // Switch to Settings (single-open, spans container width, no shift).
      await settingsSummary(page).tap();
      await expect(poolDetails(page)).not.toHaveAttribute('open', '');
      await expect(settingsDetails(page)).toHaveAttribute('open', '');
      const settingsMobile = await page.evaluate(() => {
        const inner = document
          .querySelector('.desktop-header__inner')!
          .getBoundingClientRect();
        const hdr = document
          .querySelector('.desktop-header')!
          .getBoundingClientRect();
        const ws = document
          .querySelector('main.desktop-grid')!
          .getBoundingClientRect();
        const panel = document.querySelector<HTMLElement>('.settings-panel')!;
        const panelRect = panel.getBoundingClientRect();
        return {
          headerHeight: hdr.height,
          workspaceTop: ws.top,
          innerLeft: inner.left,
          innerRight: inner.right,
          panelLeft: panelRect.left,
          panelRight: panelRect.right,
          panelBottom: panelRect.bottom,
          viewportHeight: window.innerHeight,
        };
      });
      expect(settingsMobile.headerHeight).toBe(baseMetrics.headerHeight);
      expect(settingsMobile.workspaceTop).toBe(baseMetrics.workspaceTop);
      expect(
        Math.abs(settingsMobile.panelLeft - settingsMobile.innerLeft),
      ).toBeLessThanOrEqual(2);
      expect(
        Math.abs(settingsMobile.panelRight - settingsMobile.innerRight),
      ).toBeLessThanOrEqual(2);
      expect(settingsMobile.panelBottom).toBeLessThanOrEqual(
        settingsMobile.viewportHeight,
      );
      await assertNoHorizontalOverflow(page, 'mobile Settings open');
      await assertMinTapTargets(page, 'mobile Settings open');

      // With Settings open, one tap on an uncovered draft slot closes the popover AND opens MobileBottomSheet.
      const uncoveredSlotLabel = await page.evaluate(() => {
        const buttons = Array.from(
          document.querySelectorAll<HTMLElement>('.slot-chip .slot-chip__select'),
        );
        for (const btn of buttons) {
          const rect = btn.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          if (cx < 0 || cy < 0 || cx > window.innerWidth || cy > window.innerHeight) {
            continue;
          }
          const hit = document.elementFromPoint(cx, cy);
          if (hit !== null && btn.contains(hit)) {
            return btn.closest('.slot-chip')?.getAttribute('data-slot-label') ?? null;
          }
        }
        return null;
      });
      expect(
        uncoveredSlotLabel,
        'Expected at least one draft slot uncovered when Settings popover is open',
      ).not.toBeNull();
      const targetSlotBtn = slotChip(page, uncoveredSlotLabel!).locator(
        '.slot-chip__select',
      );
      await targetSlotBtn.tap();
      await expect(settingsDetails(page)).not.toHaveAttribute('open', '');
      const openedSheet = page.getByRole('dialog', {
        name: `Pick ${uncoveredSlotLabel!}`,
      });
      await expect(openedSheet).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(openedSheet).toHaveCount(0);
      await expect(targetSlotBtn).toBeFocused();

      // Trigger real UpdatePill via SW patch bump and re-check mobile header layout.
      await triggerSwUpdatePill(page, previewHandle);
      const pillRowMetrics = await page.evaluate(() => {
        const pool = document
          .querySelector('.hero-pool-disclosure__summary')!
          .getBoundingClientRect();
        const settings = document
          .querySelector('.settings-disclosure__summary')!
          .getBoundingClientRect();
        return {
          poolTop: pool.top,
          poolBottom: pool.bottom,
          poolRight: pool.right,
          settingsTop: settings.top,
          settingsBottom: settings.bottom,
          settingsLeft: settings.left,
        };
      });
      expect(
        Math.abs(
          (pillRowMetrics.poolTop + pillRowMetrics.poolBottom) / 2 -
            (pillRowMetrics.settingsTop + pillRowMetrics.settingsBottom) / 2,
        ),
      ).toBeLessThanOrEqual(2);
      expect(pillRowMetrics.poolRight).toBeLessThanOrEqual(
        pillRowMetrics.settingsLeft,
      );
      await assertNoHorizontalOverflow(page, 'mobile header with UpdatePill');
      await assertMinTapTargets(page, 'mobile header with UpdatePill');

      await poolSummary(page).tap();
      const poolWithPillBottom = await page.evaluate(() => ({
        bottom: document
          .querySelector<HTMLElement>('.hero-pool-panel')!
          .getBoundingClientRect().bottom,
        viewportHeight: window.innerHeight,
      }));
      expect(poolWithPillBottom.bottom).toBeLessThanOrEqual(
        poolWithPillBottom.viewportHeight,
      );
      await assertNoHorizontalOverflow(
        page,
        'mobile Hero Pool open with UpdatePill',
      );
      await assertMinTapTargets(page, 'mobile Hero Pool open with UpdatePill');
      await settingsSummary(page).tap();
      const settingsWithPillBottom = await page.evaluate(() => ({
        bottom: document
          .querySelector<HTMLElement>('.settings-panel')!
          .getBoundingClientRect().bottom,
        viewportHeight: window.innerHeight,
      }));
      expect(settingsWithPillBottom.bottom).toBeLessThanOrEqual(
        settingsWithPillBottom.viewportHeight,
      );
      await assertNoHorizontalOverflow(
        page,
        'mobile Settings open with UpdatePill',
      );
      await assertMinTapTargets(page, 'mobile Settings open with UpdatePill');
    } finally {
      await previewHandle.cleanup();
    }
  });

  test('mobile Hero Pool, 2h Win/Loss banner, #pool= banners, and PoolOverwriteModal meet 44x44 and overflow checks', async ({
    page,
  }) => {
    await page.clock.install({ time: BASE_TIME_MS });
    await page.goto('/');
    await waitFrames(page);

    // Assign Kael-Syn to Main in Hero Pool.
    await poolSummary(page).tap();
    await page.getByLabel('Pool tier for Kael-Syn').selectOption('main');
    await poolSummary(page).tap();

    // Draft Kael-Syn and lock via mobile UI.
    await slotChip(page, 'Your Hero').locator('.slot-chip__select').tap();
    await page
      .locator('.hero-grid')
      .getByRole('button', { name: 'Kael-Syn', exact: true })
      .tap();
    await page.getByRole('button', { name: 'Lock Blueprint' }).tap();
    await expect(page.locator('.blueprint-card--locked')).toBeVisible();

    // Advance 30m and reload so Win/Loss banner renders.
    await page.clock.setFixedTime(BASE_TIME_MS + 30 * 60 * 1000);
    await page.reload();
    await waitFrames(page);
    const banner = page.getByRole('region', { name: 'Last match feedback' });
    await expect(banner).toBeVisible();
    await assertNoHorizontalOverflow(page, 'mobile match feedback banner');
    await assertMinTapTargets(page, 'mobile match feedback banner');
    await banner.getByRole('button', { name: 'Win', exact: true }).tap();
    await expect(banner).toBeHidden();

    // Identical #pool= code -> status banner.
    const identicalCode = encodePool({ syn_ka_alpha: { tier: 'main' } });
    await page.goto(`/#pool=${identicalCode}`);
    await waitFrames(page);
    await expect(page.locator('.pool-import-banner--status')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'mobile pool identical banner');
    await assertMinTapTargets(page, 'mobile pool identical banner');

    // Malformed #pool= code -> error banner.
    await page.goto('/#pool=bad!code');
    await waitFrames(page);
    await expect(page.locator('.pool-import-banner--error')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'mobile pool error banner');
    await assertMinTapTargets(page, 'mobile pool error banner');

    // Conflict via Load pool code -> Apply inside Hero Pool.
    const conflictCode = encodePool({
      syn_ka_alpha: { tier: 'comfort' },
      syn_ka_beta: { tier: 'main' },
    });
    await poolSummary(page).tap();
    await page.getByLabel('Load pool code').fill(conflictCode);
    await page.getByRole('button', { name: 'Apply' }).tap();

    const dialog = page.getByRole('dialog', {
      name: 'Replace Local Hero Pool?',
    });
    await expect(dialog).toBeVisible();
    await expect(poolDetails(page)).toHaveAttribute('open', '');
    await assertNoHorizontalOverflow(page, 'mobile PoolOverwriteModal');
    await assertMinTapTargets(page, 'mobile PoolOverwriteModal');

    await dialog.getByRole('button', { name: 'Overwrite' }).tap();
    await expect(dialog).toHaveCount(0);
    await expect(poolDetails(page)).toHaveAttribute('open', '');
    await expect(page.getByRole('button', { name: 'Apply' })).toBeFocused();

    const merged = await readStoredJson<PoolPayload>(page, HERO_POOL_KEY);
    expect(merged).toEqual({
      version: 1,
      entries: {
        syn_ka_alpha: { tier: 'comfort', wlDelta: 0.03 },
        syn_ka_beta: { tier: 'main' },
      },
    });
  });
});

test.describe('offline cold-reload PNG export (1280x800)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('exports valid non-tainted 1080x1920 PNG offline and records exportedPng: true on the single telemetry entry', async ({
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

      // Enable local telemetry before going offline.
      await settingsSummary(page).click();
      await page.getByLabel('Enable Local Playtest Telemetry').check();
      await settingsSummary(page).click();

      // Go offline and close server.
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
      await waitForAppReady(page);

      await draftDesktopAliases(page, ['kls', 'krs']);
      await page.keyboard.press('Control+Enter');
      await expect(page.locator('.blueprint-card--locked')).toBeVisible();

      const [pngDownload] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Save 9:16 PNG' }).click(),
      ]);

      const pngPath = await pngDownload.path();
      expect(pngPath).not.toBeNull();
      if (pngPath === null) {
        throw new Error('PNG download path was null');
      }

      const bytes = readFileSync(pngPath);
      expect(bytes.byteLength).toBeGreaterThan(24);
      expect(bytes.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
      expect(bytes.subarray(12, 16).toString('ascii')).toBe('IHDR');
      expect(bytes.readUInt32BE(16)).toBe(1080);
      expect(bytes.readUInt32BE(20)).toBe(1920);
      await expect(page.locator('.png-export-status')).toContainText('Saved ');

      // Confirm telemetry JSON has exactly 1 lock entry with exportedPng: true.
      await settingsSummary(page).click();
      await expect(page.getByTestId('telemetry-total-locks')).toHaveText('1');

      const [jsonDownload] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Export JSON' }).click(),
      ]);
      const jsonPath = await jsonDownload.path();
      expect(jsonPath).not.toBeNull();
      if (jsonPath === null) {
        throw new Error('Telemetry JSON download path was null');
      }

      const parsed = JSON.parse(readFileSync(jsonPath, 'utf8')) as {
        summary: { totalLocks: number };
        entries: Array<{ exportedPng: boolean }>;
      };
      expect(parsed.summary.totalLocks).toBe(1);
      expect(parsed.entries).toHaveLength(1);
      expect(parsed.entries[0]?.exportedPng).toBe(true);

      expect(pageErrors).toEqual([]);
      expect(failedRequests).toEqual([]);
    } finally {
      await previewHandle.cleanup();
    }
  });
});
