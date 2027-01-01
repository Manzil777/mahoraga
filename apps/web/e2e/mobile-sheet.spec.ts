import { expect, type Page, test } from '@playwright/test';

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

const CLASS_TAB_EXPECTATIONS: ReadonlyArray<{ label: string; count: number }> = [
  { label: 'Tank', count: 2 },
  { label: 'Fighter', count: 3 },
  { label: 'Assassin', count: 2 },
  { label: 'Mage', count: 2 },
  { label: 'MM', count: 4 },
  { label: 'Support', count: 1 },
  { label: 'All', count: 14 },
];

const EXPECTED_QUICK_TAP_NAMES: readonly string[] = [
  'Sora-Syn',
  'Zeno-Syn',
  'Kael-Syn',
  'Karo-Syn',
  'Kavi-Syn',
  'Kazu-Syn',
  'Kana-Syn',
  'Boro-Syn',
  'Duro-Syn',
  'Lina-Syn',
];

function slotChip(page: Page, label: string) {
  return page.locator(`.slot-chip[data-slot-label="${label}"]`);
}

async function assertNoHorizontalOverflow(
  page: Page,
  label: string,
): Promise<void> {
  const metrics = await page.evaluate(() => {
    const innerWidth = window.innerWidth;
    const docScrollWidth = document.documentElement.scrollWidth;
    const bodyScrollWidth = document.body.scrollWidth;
    const sheet = document.querySelector<HTMLElement>('.mobile-sheet');
    const sheetVisible =
      sheet !== null && sheet.getBoundingClientRect().height > 0;
    return {
      innerWidth,
      docScrollWidth,
      bodyScrollWidth,
      sheetVisible,
      sheetScrollWidth: sheet?.scrollWidth ?? 0,
      sheetClientWidth: sheet?.clientWidth ?? 0,
    };
  });

  expect(
    metrics.docScrollWidth,
    `${label}: document scrollWidth (${metrics.docScrollWidth}) > innerWidth (${metrics.innerWidth})`,
  ).toBeLessThanOrEqual(metrics.innerWidth);
  expect(
    metrics.bodyScrollWidth,
    `${label}: body scrollWidth (${metrics.bodyScrollWidth}) > innerWidth (${metrics.innerWidth})`,
  ).toBeLessThanOrEqual(metrics.innerWidth);
  if (metrics.sheetVisible) {
    expect(
      metrics.sheetScrollWidth,
      `${label}: .mobile-sheet scrollWidth (${metrics.sheetScrollWidth}) > clientWidth (${metrics.sheetClientWidth})`,
    ).toBeLessThanOrEqual(metrics.sheetClientWidth);
  }
}

async function assertMinTapTargets(page: Page, label: string): Promise<void> {
  const violations = await page.evaluate(() => {
    const selector =
      'button, a[href], input:not([type="hidden"]), summary, [role="tab"], label.telemetry-toggle';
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

test('mobile bottom sheet covers recents backfill, tabs, badges, search, and close paths', async ({
  page,
}) => {
  await page.addInitScript(() => {
    try {
      if (window.localStorage.getItem('mahoraga_recent_v1') === null) {
        window.localStorage.setItem(
          'mahoraga_recent_v1',
          JSON.stringify(['syn_fgt_magic', 'syn_ass_magic']),
        );
      }
    } catch {
      // ignore if storage unavailable
    }
  });

  await page.goto('/');
  await assertNoHorizontalOverflow(page, 'initial mobile load');
  await assertMinTapTargets(page, 'initial mobile load');

  const yourHeroTrigger = slotChip(page, 'Your Hero').locator(
    '.slot-chip__select',
  );
  await yourHeroTrigger.tap();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  const search = page.locator('.mobile-sheet__search');
  await expect(search).not.toBeFocused();
  await search.tap();
  await expect(search).toBeFocused();
  const fontSize = await search.evaluate(
    (el) => window.getComputedStyle(el).fontSize,
  );
  expect(fontSize).toBe('16px');

  const classTabs = page.locator('.class-tab');
  await expect(classTabs).toHaveText([
    'All',
    'Tank',
    'Fighter',
    'Assassin',
    'Mage',
    'MM',
    'Support',
  ]);

  const quickTapTiles = page.locator('.quick-tap-strip .quick-tap-tile');
  await expect(quickTapTiles).toHaveCount(10);
  const quickTapLabels = await quickTapTiles.evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute('aria-label')),
  );
  expect(quickTapLabels).toEqual(EXPECTED_QUICK_TAP_NAMES);

  const badgeSizes = await page
    .locator('.mobile-tile__badge')
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      }),
    );
  expect(badgeSizes.length).toBeGreaterThan(0);
  for (const size of badgeSizes) {
    expect(size.width).toBe(48);
    expect(size.height).toBe(48);
  }

  await assertNoHorizontalOverflow(page, 'open mobile sheet');
  await assertMinTapTargets(page, 'open mobile sheet');

  for (const { label, count } of CLASS_TAB_EXPECTATIONS) {
    await page.locator('.class-tab', { hasText: new RegExp(`^${label}$`) }).tap();
    await expect(page.locator('.hero-grid .hero-grid-tile')).toHaveCount(count);
  }

  await search.fill('x'.repeat(80));
  await expect(page.locator('.mobile-sheet__empty')).toBeVisible();
  await assertNoHorizontalOverflow(page, 'long query empty state');
  await assertMinTapTargets(page, 'long query empty state');
  await search.fill('');

  // Close via × button.
  await page.locator('.mobile-sheet__close').tap();
  await expect(dialog).toBeHidden();

  // Re-open, close via backdrop tap.
  await yourHeroTrigger.tap();
  await expect(dialog).toBeVisible();
  await page
    .locator('.mobile-sheet-backdrop')
    .tap({ position: { x: 10, y: 10 } });
  await expect(dialog).toBeHidden();

  // Re-open, close via Escape.
  await yourHeroTrigger.tap();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // Re-open, pick Kael-Syn from quick-tap strip.
  await yourHeroTrigger.tap();
  await expect(dialog).toBeVisible();
  await page
    .locator('.quick-tap-strip')
    .getByRole('button', { name: 'Kael-Syn', exact: true })
    .tap();
  await expect(dialog).toBeHidden();
  await expect(
    slotChip(page, 'Your Hero').locator('.slot-chip__name'),
  ).toHaveText('Kael-Syn');
});

test('tap targets >= 44x44 and no overflow across Settings, filled slots, and locked blueprint', async ({
  page,
}) => {
  await page.goto('/');

  // Expanded Settings panel (measures label.telemetry-toggle, skips inner checkbox).
  const settingsSummary = page.locator('.settings-disclosure__summary');
  await settingsSummary.tap();
  await expect(page.locator('.settings-panel')).toBeVisible();
  await assertNoHorizontalOverflow(page, 'expanded settings');
  await assertMinTapTargets(page, 'expanded settings');
  await settingsSummary.tap();

  // Pick Kael-Syn (Your Hero), Karo-Syn (Enemy 1), Lina-Syn (Enemy 2).
  await slotChip(page, 'Your Hero').locator('.slot-chip__select').tap();
  await page
    .locator('.hero-grid')
    .getByRole('button', { name: 'Kael-Syn', exact: true })
    .tap();

  await slotChip(page, 'Enemy 1').locator('.slot-chip__select').tap();
  await page
    .locator('.hero-grid')
    .getByRole('button', { name: 'Karo-Syn', exact: true })
    .tap();

  await slotChip(page, 'Enemy 2').locator('.slot-chip__select').tap();
  await page
    .locator('.hero-grid')
    .getByRole('button', { name: 'Lina-Syn', exact: true })
    .tap();

  // Toggle Lane on Karo-Syn so explicit badge + Lane + × are all rendered.
  await slotChip(page, 'Enemy 1').locator('.lane-toggle').tap();
  await expect(
    slotChip(page, 'Enemy 1').locator('.lane-badge--explicit'),
  ).toHaveText('explicit');
  await assertNoHorizontalOverflow(page, 'filled slots with explicit lane');
  await assertMinTapTargets(page, 'filled slots with explicit lane');

  // Lock Blueprint.
  await page.getByRole('button', { name: 'Lock Blueprint' }).tap();
  await expect(page.locator('.blueprint-card--locked')).toHaveAttribute(
    'data-phase',
    'locked',
  );
  await assertNoHorizontalOverflow(page, 'locked blueprint');
  await assertMinTapTargets(page, 'locked blueprint');
});

test('resizing from mobile to desktop and back does not reopen stale sheet', async ({
  page,
}) => {
  await page.goto('/');

  await slotChip(page, 'Your Hero').locator('.slot-chip__select').tap();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(dialog).toBeHidden();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dialog).toBeHidden();
});
