import { readFileSync } from 'node:fs';
import { expect, type Page, test, type TestInfo } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 800 } });

const SYNTHETIC_BANNER_TEXT = 'SYNTHETIC FIXTURE DATA — NOT PATCH 2.2.38';
const NFR4_FOOTER_TEXT =
  'Unofficial fan tool, not affiliated with Moonton. Game data © Moonton. Equipment metadata via MIT community datasets (p3hndrx/MLBB-API, Ceplin03/database-mlbb.Mobile-Legends-Bang-Bang).';
const KEY_HINTS_TEXT =
  '/ Focus · 1–4 Select · Enter Next (Tab when typing) · Esc Clear · Backspace Undo · L Lane';

interface KeystrokeCounter {
  readonly count: number;
  press(key: string): Promise<void>;
  typeChars(text: string): Promise<void>;
  record(testInfo: TestInfo, label: string): void;
}

function createKeystrokeCounter(page: Page): KeystrokeCounter {
  let count = 0;

  return {
    get count() {
      return count;
    },
    async press(key: string) {
      count += 1;
      await page.keyboard.press(key);
    },
    async typeChars(text: string) {
      for (const ch of text) {
        count += 1;
        await page.keyboard.press(ch);
      }
    },
    record(testInfo: TestInfo, label: string) {
      testInfo.annotations.push({
        type: 'keystrokes',
        description: String(count),
      });
      console.log(`[fast-mode] ${label}: ${count} keystrokes`);
    },
  };
}

function normalizeText(value: string | null): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function slotChip(page: Page, label: string) {
  return page.locator(`.slot-chip[data-slot-label="${label}"]`);
}

async function waitForAppReady(page: Page): Promise<void> {
  await expect(page.locator('#hero-search-input')).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

async function assertComplianceChrome(page: Page): Promise<void> {
  await expect(page.locator('.synthetic-banner')).toHaveText(
    SYNTHETIC_BANNER_TEXT,
  );

  const footerText = normalizeText(
    await page.locator('.app-footer').textContent(),
  );
  expect(footerText).toBe(NFR4_FOOTER_TEXT);
  expect(footerText).not.toMatch(/rone arena/i);
}

async function assertSixSlotNames(
  page: Page,
  expected: readonly [string, string, string, string, string, string],
): Promise<void> {
  const labels = [
    'Your Hero',
    'Enemy 1',
    'Enemy 2',
    'Enemy 3',
    'Enemy 4',
    'Enemy 5',
  ] as const;

  for (let i = 0; i < labels.length; i += 1) {
    const label = labels[i];
    const heroName = expected[i];
    if (label === undefined || heroName === undefined) {
      throw new Error(`Missing slot expectation at index ${i}`);
    }
    await expect(slotChip(page, label).locator('.slot-chip__name')).toHaveText(
      heroName,
    );
  }
}

test('clean 6-hero draft and lock in <= 26 real keystrokes', async ({
  page,
}, testInfo) => {
  const keys = createKeystrokeCounter(page);

  await page.goto('/');
  await waitForAppReady(page);
  await assertComplianceChrome(page);
  expect(
    normalizeText(await page.locator('#picker-key-hints').textContent()),
  ).toBe(KEY_HINTS_TEXT);

  await keys.press('/');
  await expect(page.locator('#hero-search-input')).toBeFocused();

  for (const alias of ['kls', 'krs', 'kvs', 'kzs', 'kns', 'brs']) {
    await keys.typeChars(alias);
    await keys.press('Enter');
  }
  await keys.press('Control+Enter');

  keys.record(testInfo, 'clean 6-hero draft');
  expect(keys.count).toBeLessThanOrEqual(26);

  await assertSixSlotNames(page, [
    'Kael-Syn',
    'Karo-Syn',
    'Kavi-Syn',
    'Kazu-Syn',
    'Kana-Syn',
    'Boro-Syn',
  ]);

  const blueprint = page.locator('.blueprint-card--locked');
  await expect(blueprint).toBeVisible();
  await expect(blueprint).toHaveAttribute('data-phase', 'locked');
  await expect(page.locator('.buy-order-strip .slot-card')).toHaveCount(6);
  await assertComplianceChrome(page);
  expect(
    normalizeText(await page.locator('#picker-key-hints').textContent()),
  ).toBe(KEY_HINTS_TEXT);
});

test('synthetic ka collision, Backspace and Ctrl+Z recovery, and lock in <= 32 real keystrokes', async ({
  page,
}, testInfo) => {
  const keys = createKeystrokeCounter(page);

  await page.goto('/');
  await waitForAppReady(page);

  await keys.press('/');
  await expect(page.locator('#hero-search-input')).toBeFocused();

  // First ka collision: Kael-Syn (gold boost), Karo-Syn, Kavi-Syn, Kazu-Syn.
  await keys.typeChars('ka');
  const matchItems = page.locator('.match-item');
  await expect(matchItems).toHaveCount(4);
  const firstMatches = ['Kael-Syn', 'Karo-Syn', 'Kavi-Syn', 'Kazu-Syn'];
  for (let i = 0; i < firstMatches.length; i += 1) {
    const name = firstMatches[i];
    if (name === undefined) {
      throw new Error(`Missing match expectation at index ${i}`);
    }
    const item = matchItems.nth(i);
    await expect(item.locator('.keycap')).toHaveText(`[${i + 1}]`);
    await expect(item.locator('.match-item__name')).toHaveText(name);
  }
  await keys.press('1');
  await expect(
    slotChip(page, 'Your Hero').locator('.slot-chip__name'),
  ).toHaveText('Kael-Syn');

  // Second ka collision (Kael-Syn already picked): Karo-Syn, Kavi-Syn, Kazu-Syn, Kana-Syn.
  await keys.typeChars('ka');
  await expect(matchItems).toHaveCount(4);
  const secondMatches = ['Karo-Syn', 'Kavi-Syn', 'Kazu-Syn', 'Kana-Syn'];
  for (let i = 0; i < secondMatches.length; i += 1) {
    const name = secondMatches[i];
    if (name === undefined) {
      throw new Error(`Missing match expectation at index ${i}`);
    }
    const item = matchItems.nth(i);
    await expect(item.locator('.keycap')).toHaveText(`[${i + 1}]`);
    await expect(item.locator('.match-item__name')).toHaveText(name);
  }

  // Wrong pick via [4] -> Kana-Syn into Enemy 1, then recover with Backspace.
  await keys.press('4');
  await expect(slotChip(page, 'Enemy 1').locator('.slot-chip__name')).toHaveText(
    'Kana-Syn',
  );
  await keys.press('Backspace');
  await expect(slotChip(page, 'Enemy 1').locator('.slot-chip__empty')).toHaveText(
    'Empty',
  );

  // Pick Karo-Syn into Enemy 1.
  await keys.typeChars('ka');
  await keys.press('1');
  await expect(slotChip(page, 'Enemy 1').locator('.slot-chip__name')).toHaveText(
    'Karo-Syn',
  );

  // With Kael-Syn and Karo-Syn picked, unpicked ka matches rank:
  // [1] Kavi-Syn, [2] Kazu-Syn, [3] Kana-Syn (wrong pick for Enemy 2).
  await keys.typeChars('ka');
  await keys.press('3');
  await expect(slotChip(page, 'Enemy 2').locator('.slot-chip__name')).toHaveText(
    'Kana-Syn',
  );
  await keys.press('Control+z');
  await expect(slotChip(page, 'Enemy 2').locator('.slot-chip__empty')).toHaveText(
    'Empty',
  );

  // Finish Enemy 2..5 and lock.
  await keys.typeChars('ka');
  await keys.press('1');
  await keys.typeChars('ka');
  await keys.press('1');
  await keys.typeChars('ka');
  await keys.press('1');
  await keys.typeChars('brs');
  await keys.press('Enter');
  await keys.press('Control+Enter');

  keys.record(testInfo, 'ka collision and undo recovery');
  expect(keys.count).toBeLessThanOrEqual(32);

  await assertSixSlotNames(page, [
    'Kael-Syn',
    'Karo-Syn',
    'Kavi-Syn',
    'Kazu-Syn',
    'Kana-Syn',
    'Boro-Syn',
  ]);
  const blueprint = page.locator('.blueprint-card--locked');
  await expect(blueprint).toBeVisible();
  await expect(blueprint).toHaveAttribute('data-phase', 'locked');
  await assertComplianceChrome(page);
});

test('empty-query Tab moves focus off #hero-search-input', async ({ page }) => {
  await page.goto('/');
  await waitForAppReady(page);

  const searchInput = page.locator('#hero-search-input');
  await page.keyboard.press('/');
  await expect(searchInput).toBeFocused();
  await expect(searchInput).toHaveValue('');

  await page.keyboard.press('Tab');
  await expect(searchInput).not.toBeFocused();

  const activeInfo = await page.evaluate(() => {
    const active = document.activeElement;
    return {
      exists: active !== null && active !== document.body,
      id: active?.id ?? '',
      tagName: active?.tagName ?? '',
    };
  });
  expect(activeInfo.exists).toBe(true);
  expect(activeInfo.id).not.toBe('hero-search-input');
});

test('telemetry toggle records lock and JSON export downloads valid payload', async ({
  page,
}) => {
  await page.goto('/');
  await waitForAppReady(page);

  const summaryToggle = page.locator('.settings-disclosure__summary');
  const checkbox = page.locator('.telemetry-toggle input[type="checkbox"]');
  const totalLocks = page.getByTestId('telemetry-total-locks');

  await summaryToggle.click();
  await expect(checkbox).not.toBeChecked();
  await expect(totalLocks).toHaveText('0');

  await checkbox.check();
  await expect(checkbox).toBeChecked();
  // Close Settings so focus leaves <input type="checkbox"> before pressing `/`.
  await summaryToggle.click();

  await page.keyboard.press('/');
  await expect(page.locator('#hero-search-input')).toBeFocused();
  for (const key of ['k', 'l', 's', 'Enter', 'k', 'r', 's', 'Enter']) {
    await page.keyboard.press(key);
  }
  await page.keyboard.press('Control+Enter');
  await expect(page.locator('.blueprint-card--locked')).toBeVisible();

  await summaryToggle.click();
  await expect(totalLocks).toHaveText('1');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export JSON' }).click(),
  ]);

  expect(download.suggestedFilename()).toBe('mahoraga-playtest-telemetry.json');
  const downloadPath = await download.path();
  expect(downloadPath).not.toBeNull();
  if (downloadPath === null) {
    throw new Error('Download path was null');
  }

  const parsed = JSON.parse(readFileSync(downloadPath, 'utf8')) as {
    version: unknown;
    summary: { totalLocks: unknown };
    entries: Array<{
      mode: unknown;
      selectionCount: unknown;
      undoCount: unknown;
      exportedPng: unknown;
      dayBucket: unknown;
      lockDurationMs: unknown;
    }>;
  };

  expect(parsed.version).toBe(1);
  expect(parsed.summary.totalLocks).toBe(1);
  expect(parsed.entries).toHaveLength(1);
  const entry = parsed.entries[0];
  expect(entry).toBeDefined();
  expect(entry?.mode).toBe('fast');
  expect(entry?.selectionCount).toBe(2);
  expect(entry?.undoCount).toBe(0);
  expect(entry?.exportedPng).toBe(false);
  expect(entry?.dayBucket).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(typeof entry?.lockDurationMs).toBe('number');
  expect(entry?.lockDurationMs as number).toBeGreaterThanOrEqual(0);

  await expect(page.locator('.settings-panel__status')).toContainText(
    'Exported 1 lock record(s) locally.',
  );
});

test('localStorage SecurityError shows storage banner and keeps drafting usable', async ({
  page,
}) => {
  const pageErrors: Error[] = [];
  page.on('pageerror', (error) => {
    pageErrors.push(error);
  });

  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('Blocked', 'SecurityError');
      },
    });
  });

  await page.goto('/');
  await waitForAppReady(page);
  await expect(page.locator('.storage-banner')).toBeVisible();

  await page.keyboard.press('/');
  await expect(page.locator('#hero-search-input')).toBeFocused();
  for (const key of ['k', 'l', 's', 'Enter', 'k', 'r', 's', 'Enter']) {
    await page.keyboard.press(key);
  }
  await page.keyboard.press('Control+Enter');

  await expect(
    slotChip(page, 'Your Hero').locator('.slot-chip__name'),
  ).toHaveText('Kael-Syn');
  await expect(slotChip(page, 'Enemy 1').locator('.slot-chip__name')).toHaveText(
    'Karo-Syn',
  );
  await expect(page.locator('.blueprint-card--locked')).toHaveAttribute(
    'data-phase',
    'locked',
  );
  expect(pageErrors).toEqual([]);
});

test('localStorage QuotaExceededError shows storage banner on write and keeps drafting usable', async ({
  page,
}) => {
  const pageErrors: Error[] = [];
  page.on('pageerror', (error) => {
    pageErrors.push(error);
  });

  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    };
  });

  await page.goto('/');
  await waitForAppReady(page);

  await page.keyboard.press('/');
  await expect(page.locator('#hero-search-input')).toBeFocused();
  for (const key of ['k', 'l', 's', 'Enter']) {
    await page.keyboard.press(key);
  }
  await expect(page.locator('.storage-banner')).toBeVisible();

  for (const key of ['k', 'r', 's', 'Enter']) {
    await page.keyboard.press(key);
  }
  await page.keyboard.press('Control+Enter');

  await expect(
    slotChip(page, 'Your Hero').locator('.slot-chip__name'),
  ).toHaveText('Kael-Syn');
  await expect(slotChip(page, 'Enemy 1').locator('.slot-chip__name')).toHaveText(
    'Karo-Syn',
  );
  await expect(page.locator('.blueprint-card--locked')).toHaveAttribute(
    'data-phase',
    'locked',
  );
  expect(pageErrors).toEqual([]);
});
