import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DataBundle, RuleEntry } from '@mahoraga/data/types';
import { mutateBuild } from '@mahoraga/engine';
import { App } from '../../App.tsx';
import { createSyntheticWebBundle } from '../../data/fixtures/synthetic_web_bundle.ts';
import type { KeyValueStorage } from '../../store/storage.ts';
import {
  TELEMETRY_ENABLED_KEY,
  TELEMETRY_ENTRIES_KEY,
} from '../../store/telemetry.ts';

function createMemoryStorage(): {
  backing: KeyValueStorage;
  map: Map<string, string>;
} {
  const map = new Map<string, string>();
  const backing: KeyValueStorage = {
    getItem(key) {
      return map.get(key) ?? null;
    },
    setItem(key, value) {
      map.set(key, value);
    },
    removeItem(key) {
      map.delete(key);
    },
  };
  return { backing, map };
}

function createThrowingStorage(errorName: 'QuotaExceededError' | 'SecurityError'): KeyValueStorage {
  return {
    getItem() {
      const err = new Error(errorName);
      err.name = errorName;
      throw err;
    },
    setItem() {
      const err = new Error(errorName);
      err.name = errorName;
      throw err;
    },
    removeItem() {
      const err = new Error(errorName);
      err.name = errorName;
      throw err;
    },
  };
}

function cloneBundle(overrides: Partial<DataBundle> = {}): DataBundle {
  const base = createSyntheticWebBundle();
  return {
    ...base,
    heroes: { ...base.heroes },
    items: { ...base.items },
    emblems: { ...base.emblems },
    spells: { ...base.spells },
    overrides: { ...base.overrides },
    itemAffinity: { ...base.itemAffinity },
    rules: {
      rules: [...base.rules.rules],
      archetypeBaselineRules: { ...base.rules.archetypeBaselineRules },
    },
    ...overrides,
  };
}

function makeRichRuleBundle(): DataBundle {
  const bundle = cloneBundle();
  const keywordRules: RuleEntry[] = [
    {
      id: 'syn_kw_1',
      topicKey: 'kw_burst',
      precedence: 'enemy',
      enemyTag: 'magic_burst',
      priority: 80,
      templateWhenBuilt:
        'Respect Karo-Syn burst and time [SYN] winter_crown carefully.',
      templateWhenAbsent:
        'Respect Karo-Syn burst and avoid stepping forward alone.',
    },
    {
      id: 'syn_kw_2',
      topicKey: 'kw_dive',
      precedence: 'enemy',
      enemyTag: 'phys_dive_burst',
      priority: 75,
      templateWhenBuilt:
        'Hold cooldowns for Kavi-Syn dive and keep [SYN] rose_gold_meteor shield ready.',
      templateWhenAbsent:
        'Hold cooldowns for Kavi-Syn dive.',
    },
    {
      id: 'syn_kw_3',
      topicKey: 'kw_cc',
      precedence: 'enemy',
      enemyTag: 'heavy_cc',
      priority: 70,
      templateWhenBuilt: 'Track Kazu-Syn CC before committing forward.',
    },
    {
      id: 'syn_kw_4',
      topicKey: 'kw_heal',
      precedence: 'enemy',
      enemyTag: 'heavy_heal_shield',
      priority: 65,
      templateWhenBuilt: 'Focus Kana-Syn heals early with [SYN] sea_halberd.',
      templateWhenAbsent: 'Burst through Kana-Syn shields with allies.',
    },
  ];
  bundle.rules = {
    rules: keywordRules,
    archetypeBaselineRules: bundle.rules.archetypeBaselineRules,
  };
  return bundle;
}

describe('Desktop Fast Mode UI (slice 17)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('runs full keyboard flow: /, ka collision [1]-[4], [2], Enter/Tab, Esc, Backspace, Ctrl+Z, L lane toggle, Ctrl+Enter lock', () => {
    const bundle = createSyntheticWebBundle();
    const { backing } = createMemoryStorage();
    let clock = 1_700_000_000_000;
    const now = () => {
      clock += 250;
      return clock;
    };

    render(<App bundle={bundle} storage={backing} now={now} />);

    // Focus search input with `/` from outside inputs
    const searchInput = screen.getByLabelText(/Search for/i) as HTMLInputElement;
    expect(document.activeElement).not.toBe(searchInput);
    fireEvent.keyDown(window, { key: '/' });
    expect(document.activeElement).toBe(searchInput);

    // Type `ka` -> inline top 4 matches with [1]-[4] keycaps
    fireEvent.change(searchInput, { target: { value: 'ka' } });
    const matchList = screen.getByRole('list', { name: 'Hero matches' });
    const matchButtons = within(matchList).getAllByRole('button');
    expect(matchButtons).toHaveLength(4);
    expect(within(matchButtons[0]!).getByText('[1]')).toBeTruthy();
    expect(within(matchButtons[1]!).getByText('[2]')).toBeTruthy();
    expect(within(matchButtons[2]!).getByText('[3]')).toBeTruthy();
    expect(within(matchButtons[3]!).getByText('[4]')).toBeTruthy();

    // Capture match #2 hero name, press `2` to select #2, clear query, and auto-advance to Enemy 1
    const secondHeroName =
      matchButtons[1]!.querySelector('.match-item__name')?.textContent ?? '';
    expect(secondHeroName.length).toBeGreaterThan(0);
    fireEvent.keyDown(searchInput, { key: '2' });
    expect(searchInput.value).toBe('');
    const heroSlot = document.querySelector('[data-slot-label="Your Hero"]');
    expect(heroSlot?.textContent).toContain(secondHeroName);
    expect(screen.getByLabelText(/Search for/i).closest('.picker-search')?.textContent).toContain(
      'Enemy 1',
    );

    // Switch role to Mid so a later enemy with mid primary role triggers inferred lane badge
    fireEvent.click(screen.getByRole('button', { name: 'Mid' }));

    // Enter selects #1 and auto-advances
    fireEvent.change(searchInput, { target: { value: 'ka' } });
    const afterChange1 = within(
      screen.getByRole('list', { name: 'Hero matches' }),
    ).getAllByRole('button');
    const enemy1Target =
      afterChange1
        .map((btn) => ({
          disabled: (btn as HTMLButtonElement).disabled,
          name: btn.querySelector('.match-item__name')?.textContent ?? '',
        }))
        .find((entry) => !entry.disabled)?.name ?? '';
    fireEvent.keyDown(searchInput, { key: 'Enter' });
    expect(searchInput.value).toBe('');
    expect(
      document.querySelector('[data-slot-label="Enemy 1"]')?.textContent,
    ).toContain(enemy1Target);
    expect(
      screen.getByLabelText(/Search for/i).closest('.picker-search')?.textContent,
    ).toContain('Enemy 2');

    // Tab selects #1 and auto-advances to Enemy 3
    fireEvent.change(searchInput, { target: { value: 'ka' } });
    const afterChange2 = within(
      screen.getByRole('list', { name: 'Hero matches' }),
    ).getAllByRole('button');
    const enemy2Target =
      afterChange2
        .map((btn) => ({
          disabled: (btn as HTMLButtonElement).disabled,
          name: btn.querySelector('.match-item__name')?.textContent ?? '',
        }))
        .find((entry) => !entry.disabled)?.name ?? '';
    fireEvent.keyDown(searchInput, { key: 'Tab' });
    expect(searchInput.value).toBe('');
    expect(
      document.querySelector('[data-slot-label="Enemy 2"]')?.textContent,
    ).toContain(enemy2Target);
    expect(
      screen.getByLabelText(/Search for/i).closest('.picker-search')?.textContent,
    ).toContain('Enemy 3');

    // Esc clears search without changing slot
    fireEvent.change(searchInput, { target: { value: 'zz' } });
    expect(searchInput.value).toBe('zz');
    fireEvent.keyDown(searchInput, { key: 'Escape' });
    expect(searchInput.value).toBe('');
    expect(
      document.querySelector('[data-slot-label="Enemy 2"]')?.textContent,
    ).toContain(enemy2Target);

    // Backspace on empty input pops previous filled slot (Enemy 2)
    fireEvent.keyDown(searchInput, { key: 'Backspace' });
    expect(
      document.querySelector('[data-slot-label="Enemy 2"]')?.textContent,
    ).toContain('Empty');

    // Ctrl+Z undoes the pop (restores Enemy 2)
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(
      document.querySelector('[data-slot-label="Enemy 2"]')?.textContent,
    ).toContain(enemy2Target);

    // Verify inferred lane badge appears when an enemy matches selected role primary lane
    fireEvent.click(screen.getByRole('button', { name: 'Gold' }));
    // Pick a gold enemy into Enemy 3 if not already picked (syn_mm_crit = Lina-Syn)
    fireEvent.change(searchInput, { target: { value: 'lina' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });
    const enemy3Slot = document.querySelector('[data-slot-label="Enemy 3"]');
    expect(enemy3Slot?.textContent).toContain('Lina-Syn');

    // Check inferred vs explicit lane badge (Kael-Syn is Enemy 1 with Gold role, lexically < Lina-Syn)
    const enemy1Slot = document.querySelector('[data-slot-label="Enemy 1"]')!;
    expect(
      enemy1Slot.querySelector('.lane-badge--inferred')?.textContent,
    ).toBe('inferred');

    // Toggle explicit via `L` key outside inputs (focus button first)
    const roleBtn = screen.getByRole('button', { name: 'Gold' });
    roleBtn.focus();
    fireEvent.keyDown(roleBtn, { key: 'l' });
    expect(
      enemy1Slot.querySelector('.lane-badge--explicit')?.textContent,
    ).toBe('explicit');

    // Reassign explicit lane opponent to Enemy 2 via 1-click Lane button
    const enemy2Slot = document.querySelector('[data-slot-label="Enemy 2"]')!;
    const enemy2LaneBtn = within(enemy2Slot as HTMLElement).getByRole('button', {
      name: /lane opponent/i,
    });
    fireEvent.click(enemy2LaneBtn);
    expect(
      enemy2Slot.querySelector('.lane-badge--explicit')?.textContent,
    ).toBe('explicit');
    expect(enemy1Slot.querySelector('.lane-badge')).toBeNull();

    // Ctrl+Enter freezes the Blueprint Card
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
    const blueprint = screen.getByRole('region', { name: 'Blueprint Card' });
    expect(blueprint.getAttribute('data-phase')).toBe('locked');
    expect(within(blueprint).getByText('Locked Blueprint')).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'Lock Blueprint' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(within(blueprint).getByRole('button', { name: 'Edit Draft' })).toBeTruthy();
    expect(within(blueprint).getByRole('button', { name: 'New Draft' })).toBeTruthy();
  });

  it('locks via [Lock Blueprint] button and renders SVG badges, exact 6 slots, setup strip, bold rules, and Target Priority', () => {
    const bundle = makeRichRuleBundle();
    const { backing } = createMemoryStorage();
    render(<App bundle={bundle} storage={backing} />);

    // Pick Kael-Syn (Gold mm_trinity) + 4 enemies triggering rules and rushTrigger
    const searchInput = screen.getByLabelText(/Search for/i);
    fireEvent.change(searchInput, { target: { value: 'ka1' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    for (const alias of ['ka2', 'ka3', 'ka4', 'ka5']) {
      fireEvent.change(searchInput, { target: { value: alias } });
      fireEvent.keyDown(searchInput, { key: 'Enter' });
    }

    fireEvent.click(screen.getByRole('button', { name: 'Lock Blueprint' }));

    const blueprint = screen.getByRole('region', { name: 'Blueprint Card' });
    expect(blueprint.getAttribute('data-phase')).toBe('locked');

    // SVG data URI badge <img> elements
    const heroImg = within(blueprint).getByRole('img', { name: 'Kael-Syn badge' });
    expect(heroImg.getAttribute('src')?.startsWith('data:image/svg+xml')).toBe(
      true,
    );

    // Archetype tag & patch badge
    expect(within(blueprint).getByText('mm_trinity')).toBeTruthy();
    expect(within(blueprint).getByText('synthetic-0.0.0')).toBeTruthy();

    // Exact 6 slots
    const slotList = within(blueprint).getByRole('list', {
      name: '6-slot buy order',
    });
    const slotItems = within(slotList).getAllByRole('listitem');
    expect(slotItems).toHaveLength(6);

    // Flex slot reason badge present on non-core flex slot
    const flexCards = slotItems.filter((el) =>
      el.className.includes('slot-card--flex'),
    );
    expect(flexCards.length).toBeGreaterThan(0);

    // At most 1 rushTrigger pill; lateGameSwap omitted when null
    const expectedBuild = mutateBuild(
      {
        heroId: 'syn_ka_alpha',
        role: 'gold',
        enemyIds: ['syn_ka_beta', 'syn_ka_gamma', 'syn_ka_delta', 'syn_ka_epsilon'],
      },
      bundle,
    );
    const rushPills = blueprint.querySelectorAll('[data-testid="rush-trigger-pill"]');
    expect(rushPills.length).toBeLessThanOrEqual(1);
    expect(rushPills.length).toBe(expectedBuild.rushTrigger ? 1 : 0);

    const swapPills = blueprint.querySelectorAll('[data-testid="late-game-swap-pill"]');
    expect(swapPills.length).toBe(expectedBuild.lateGameSwap ? 1 : 0);

    // Setup strip: spell, emblem + 3 talents, level-1 skill & max order
    expect(within(blueprint).getByText(/\[SYN\] Flicker/)).toBeTruthy();
    expect(within(blueprint).getByText('[SYN] Core Emblem')).toBeTruthy();
    expect(
      within(blueprint).getByText(/\[SYN\] Swift.*\[SYN\] Focus.*\[SYN\] Surge/),
    ).toBeTruthy();
    expect(within(blueprint).getByText('Level 1: S1')).toBeTruthy();
    expect(within(blueprint).getByText('Max: S1 → S2 → S3')).toBeTruthy();

    // 4-5 matchup rules with <strong> bold hero/item keywords
    const rulesList = within(blueprint).getByRole('list', {
      name: 'Hard matchup rules',
    });
    const ruleItems = within(rulesList).getAllByRole('listitem');
    expect(ruleItems.length).toBeGreaterThanOrEqual(4);
    expect(ruleItems.length).toBeLessThanOrEqual(5);
    const boldKeywords = [...rulesList.querySelectorAll('strong')].map(
      (el) => el.textContent,
    );
    expect(boldKeywords).toContain('Karo-Syn');
    expect(boldKeywords).toContain('Kavi-Syn');

    // Carry Target Priority header
    expect(within(blueprint).getByText('Target Priority')).toBeTruthy();
    expect(
      within(blueprint).getByLabelText('Target Priority').textContent,
    ).toContain('1.');
  });

  it('shows Priority CC / Peel Targets for tank_roam and support_enchanter and omits lateGameSwap when null', () => {
    const bundle = cloneBundle();
    const { backing } = createMemoryStorage();

    const { unmount } = render(<App bundle={bundle} storage={backing} />);
    fireEvent.click(screen.getByRole('button', { name: 'Roam' }));
    const searchInput = screen.getByLabelText(/Search for/i);
    fireEvent.change(searchInput, { target: { value: 'brs' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });
    fireEvent.change(searchInput, { target: { value: 'ka2' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    const tankCard = screen.getByRole('region', { name: 'Blueprint Card' });
    expect(
      within(tankCard).getByText('Priority CC / Peel Targets'),
    ).toBeTruthy();

    const tankBuild = mutateBuild(
      { heroId: 'syn_tank_roam', role: 'roam', enemyIds: ['syn_ka_beta'] },
      bundle,
    );
    expect(
      tankCard.querySelectorAll('[data-testid="late-game-swap-pill"]').length,
    ).toBe(tankBuild.lateGameSwap ? 1 : 0);
    unmount();

    // Support enchanter
    const { backing: backing2 } = createMemoryStorage();
    render(<App bundle={bundle} storage={backing2} />);
    fireEvent.click(screen.getByRole('button', { name: 'Roam' }));
    const search2 = screen.getByLabelText(/Search for/i);
    fireEvent.change(search2, { target: { value: 'ka5' } });
    fireEvent.keyDown(search2, { key: 'Enter' });
    fireEvent.change(search2, { target: { value: 'ka3' } });
    fireEvent.keyDown(search2, { key: 'Enter' });

    const supportCard = screen.getByRole('region', { name: 'Blueprint Card' });
    expect(
      within(supportCard).getByText('Priority CC / Peel Targets'),
    ).toBeTruthy();
  });

  it('shows spellSwapHint pill when enemy CC meets swapTrigger and hides it on Jungle', () => {
    const bundle = cloneBundle();
    // Make two enemies carry heavy_cc so syn_purify swap trigger activates for squishy gold carry
    bundle.heroes.syn_ka_beta = {
      ...bundle.heroes.syn_ka_beta!,
      threatTags: ['heavy_cc', 'magic_burst'],
    };
    bundle.heroes.syn_ka_delta = {
      ...bundle.heroes.syn_ka_delta!,
      threatTags: ['heavy_cc', 'heavy_heal_shield'],
    };

    const { backing } = createMemoryStorage();
    render(<App bundle={bundle} storage={backing} />);

    const search = screen.getByLabelText(/Search for/i);
    fireEvent.change(search, { target: { value: 'ka1' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    fireEvent.change(search, { target: { value: 'ka2' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    fireEvent.change(search, { target: { value: 'ka4' } });
    fireEvent.keyDown(search, { key: 'Enter' });

    const swapPill = screen.getByTestId('spell-swap-pill');
    expect(swapPill.textContent).toContain('[SYN] Purify');

    // Switch to Jungle -> Purify hint suppressed
    fireEvent.click(screen.getByRole('button', { name: 'Jungle' }));
    expect(screen.queryByTestId('spell-swap-pill')).toBeNull();
  });

  it('renders non-blocking storage-fallback banner for QuotaExceededError and SecurityError', () => {
    const bundle = createSyntheticWebBundle();

    for (const errorName of ['QuotaExceededError', 'SecurityError'] as const) {
      const { unmount } = render(
        <App bundle={bundle} storage={createThrowingStorage(errorName)} />,
      );
      const statusBanners = screen.getAllByRole('status');
      expect(
        statusBanners.some((el) =>
          /storage unavailable/i.test(el.textContent ?? ''),
        ),
      ).toBe(true);
      unmount();
    }
  });

  it('renders synthetic banner and "synthetic heroes" only for synthetic-* patches', () => {
    const syntheticBundle = createSyntheticWebBundle();
    const { unmount } = render(
      <App bundle={syntheticBundle} storage={createMemoryStorage().backing} />,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'SYNTHETIC FIXTURE DATA — NOT PATCH 2.2.38',
    );
    expect(document.body.textContent).toContain('synthetic heroes');
    unmount();

    const realPatchBundle = cloneBundle({ patch: '2.2.38' });
    render(
      <App bundle={realPatchBundle} storage={createMemoryStorage().backing} />,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.body.textContent).not.toContain('SYNTHETIC FIXTURE DATA');
    expect(document.body.textContent).not.toContain('synthetic heroes');
    expect(document.body.textContent).toContain('v2.2.38');
  });

  it('defaults Local Playtest Telemetry off, records only on explicit lock when enabled, and exports valid local JSON', async () => {
    const bundle = createSyntheticWebBundle();
    const { backing, map } = createMemoryStorage();
    let clock = 1_700_000_000_000;
    const now = () => {
      clock += 1000;
      return clock;
    };

    const capturedBlobs: Blob[] = [];
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn((blob: Blob) => {
        capturedBlobs.push(blob);
        return 'blob:mahoraga-test';
      }),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    try {
      render(<App bundle={bundle} storage={backing} now={now} />);

      const toggle = screen.getByLabelText(
        'Enable Local Playtest Telemetry',
      ) as HTMLInputElement;
      expect(toggle.checked).toBe(false);

      // Typing & selecting while off does not persist telemetry entries
      const search = screen.getByLabelText(/Search for/i);
      fireEvent.change(search, { target: { value: 'ka1' } });
      fireEvent.keyDown(search, { key: 'Enter' });
      expect(map.get(TELEMETRY_ENTRIES_KEY)).toBeUndefined();

      // Enable telemetry
      fireEvent.click(toggle);
      expect(toggle.checked).toBe(true);
      expect(map.get(TELEMETRY_ENABLED_KEY)).toBe('true');

      // Still nothing recorded before explicit lock
      expect(map.get(TELEMETRY_ENTRIES_KEY)).toBeUndefined();

      // Explicit lock records 1 entry
      fireEvent.click(screen.getByRole('button', { name: 'Lock Blueprint' }));
      expect(screen.getByTestId('telemetry-total-locks').textContent).toBe('1');
      const storedRaw = map.get(TELEMETRY_ENTRIES_KEY);
      expect(storedRaw).toBeTruthy();

      // Export JSON triggers local Blob creation with valid JSON payload
      fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
      expect(capturedBlobs).toHaveLength(1);
      const exportedText = await capturedBlobs[0]!.text();
      const exported = JSON.parse(exportedText) as {
        version: number;
        summary: { totalLocks: number };
        entries: Array<{ mode: string; dayBucket: string; exportedPng: boolean }>;
      };
      expect(exported.version).toBe(1);
      expect(exported.summary.totalLocks).toBe(1);
      expect(exported.entries).toHaveLength(1);
      expect(exported.entries[0]?.mode).toBe('fast');
      expect(exported.entries[0]?.dayBucket).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(exported.entries[0]?.exportedPng).toBe(false);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/Exported 1 lock record/i)).toBeTruthy();
    } finally {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        value: originalCreateObjectURL,
      });
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        value: originalRevokeObjectURL,
      });
    }
  });

  it('shows UpdatePill only when needRefresh is true and calls onReload only on click', () => {
    const bundle = cloneBundle({ patch: '2.2.38' });
    const onReload = vi.fn();

    const { rerender } = render(
      <App
        bundle={bundle}
        storage={createMemoryStorage().backing}
        pwaUpdate={{ needRefresh: false, onReload }}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull();
    expect(onReload).not.toHaveBeenCalled();

    rerender(
      <App
        bundle={bundle}
        storage={createMemoryStorage().backing}
        pwaUpdate={{ needRefresh: true, onReload }}
      />,
    );
    expect(screen.getByText(/Patch v2\.2\.38 ready —/)).toBeTruthy();
    expect(onReload).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('joins Guard Notes severity counts without a trailing separator', () => {
    const bundle = cloneBundle();
    bundle.overrides.syn_ka_alpha = {
      heroId: 'syn_ka_alpha',
      patchVerified: 'synthetic-0.0.0',
      coreOverrides: ['golden_staff', 'haas_claws'],
    };

    render(<App bundle={bundle} storage={createMemoryStorage().backing} />);
    const search = screen.getByLabelText(/Search for/i);
    fireEvent.change(search, { target: { value: 'ka1' } });
    fireEvent.keyDown(search, { key: 'Enter' });

    const guardSection = screen.getByLabelText('Guard status');
    const counts = guardSection.querySelector('.guard-status__counts');
    expect(counts?.textContent).toBe('1 warn');
  });

  it('lets Tab move focus normally when search query is empty or whitespace-only', () => {
    const bundle = createSyntheticWebBundle();
    render(<App bundle={bundle} storage={createMemoryStorage().backing} />);

    const search = screen.getByLabelText(/Search for/i) as HTMLInputElement;
    search.focus();

    const hints = document.querySelector('#picker-key-hints');
    expect(hints?.textContent).toMatch(/Enter\s+Next\s*\(Tab\s+when\s+typing\)/);

    const emptyTabEvent = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    });
    const emptyDispatchResult = fireEvent(search, emptyTabEvent);
    expect(emptyDispatchResult).toBe(true);
    expect(emptyTabEvent.defaultPrevented).toBe(false);
    expect(document.querySelector('[data-slot-label="Your Hero"]')?.textContent).toContain('Empty');

    fireEvent.change(search, { target: { value: '   ' } });
    const whitespaceTabEvent = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    });
    const whitespaceDispatchResult = fireEvent(search, whitespaceTabEvent);
    expect(whitespaceDispatchResult).toBe(true);
    expect(whitespaceTabEvent.defaultPrevented).toBe(false);
    expect(document.querySelector('[data-slot-label="Your Hero"]')?.textContent).toContain('Empty');

    fireEvent.change(search, { target: { value: 'ka1' } });
    const queryTabEvent = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    });
    const queryDispatchResult = fireEvent(search, queryTabEvent);
    expect(queryDispatchResult).toBe(false);
    expect(queryTabEvent.defaultPrevented).toBe(true);
    expect(document.querySelector('[data-slot-label="Your Hero"]')?.textContent).toContain('Kael-Syn');
  });

  it('renders verbatim NFR-4 attribution footer and omits out-of-scope v1.1/v1.2 features', () => {
    const bundle = createSyntheticWebBundle();
    render(<App bundle={bundle} storage={createMemoryStorage().backing} />);

    const footer = screen.getByRole('contentinfo');
    expect(footer.textContent).toBe(
      'Unofficial fan tool, not affiliated with Moonton. Game data © Moonton. Equipment metadata via MIT community datasets (p3hndrx/MLBB-API, Ceplin03/database-mlbb.Mobile-Legends-Bang-Bang).',
    );

    const fullText = document.body.textContent ?? '';
    expect(fullText).not.toContain('Rone Arena');
    expect(fullText).not.toContain('Win/Loss');
    expect(fullText).not.toContain('#pool=');
    expect(fullText).not.toContain('Save 9:16 PNG');
    expect(fullText).not.toContain('Full Draft');
  });

  it('focuses hero search on / from non-text inputs including the telemetry checkbox, but not from text-entry controls', () => {
    const bundle = createSyntheticWebBundle();
    render(<App bundle={bundle} storage={createMemoryStorage().backing} />);

    const search = screen.getByLabelText(/Search for/i) as HTMLInputElement;
    const settingsSummary = screen.getByText('Settings');
    fireEvent.click(settingsSummary);

    // Real telemetry checkbox must not block `/`
    const telemetryCheckbox = screen.getByLabelText(
      'Enable Local Playtest Telemetry',
    ) as HTMLInputElement;
    telemetryCheckbox.focus();
    expect(document.activeElement).toBe(telemetryCheckbox);
    const checkboxSlash = new KeyboardEvent('keydown', {
      key: '/',
      bubbles: true,
      cancelable: true,
    });
    fireEvent(telemetryCheckbox, checkboxSlash);
    expect(checkboxSlash.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(search);

    // Other non-text input types must also allow `/` to focus search
    const scratch = document.createElement('div');
    document.body.appendChild(scratch);
    try {
      const nonTextTypes = [
        'radio',
        'button',
        'submit',
        'reset',
        'range',
        'color',
        'file',
        'image',
      ];
      for (const type of nonTextTypes) {
        const input = document.createElement('input');
        input.type = type;
        scratch.appendChild(input);
        input.focus();
        const event = new KeyboardEvent('keydown', {
          key: '/',
          bubbles: true,
          cancelable: true,
        });
        fireEvent(input, event);
        expect(event.defaultPrevented, `expected / to focus search from input[type=${type}]`).toBe(true);
        expect(document.activeElement).toBe(search);
        input.remove();
      }

      // Text inputs, textarea, select, and contentEditable must NOT steal focus on `/`
      const textInput = document.createElement('input');
      const typedTextInput = document.createElement('input');
      typedTextInput.type = 'text';
      const searchLikeInput = document.createElement('input');
      searchLikeInput.type = 'email';
      const textarea = document.createElement('textarea');
      const select = document.createElement('select');
      const editableDiv = document.createElement('div');
      editableDiv.contentEditable = 'true';
      editableDiv.tabIndex = 0;

      // jsdom does not always compute isContentEditable from the property alone.
      const editableControls: HTMLElement[] = [
        textInput,
        typedTextInput,
        searchLikeInput,
        textarea,
        select,
        editableDiv,
      ];
      for (const control of editableControls) {
        scratch.appendChild(control);
        control.focus();
        const event = new KeyboardEvent('keydown', {
          key: '/',
          bubbles: true,
          cancelable: true,
        });
        fireEvent(control, event);
        if (control === editableDiv && !editableDiv.isContentEditable) {
          // Verify contentEditable when the DOM reports isContentEditable === true.
          Object.defineProperty(editableDiv, 'isContentEditable', {
            configurable: true,
            value: true,
          });
          editableDiv.focus();
          const retryEvent = new KeyboardEvent('keydown', {
            key: '/',
            bubbles: true,
            cancelable: true,
          });
          fireEvent(editableDiv, retryEvent);
          expect(retryEvent.defaultPrevented).toBe(false);
          expect(document.activeElement).toBe(editableDiv);
        } else {
          expect(event.defaultPrevented, `expected / ignored inside ${control.tagName}`).toBe(false);
          expect(document.activeElement).toBe(control);
        }
        control.remove();
      }
    } finally {
      scratch.remove();
    }
  });
});
