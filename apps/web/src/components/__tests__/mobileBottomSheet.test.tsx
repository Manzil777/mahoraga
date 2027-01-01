import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HeroEntry, HeroId } from '@mahoraga/data/types';
import { App } from '../../App.tsx';
import { createSyntheticWebBundle } from '../../data/fixtures/synthetic_web_bundle.ts';
import { rankHeroes } from '../../search/heroSearch.ts';
import { RECENT_HEROES_KEY, type KeyValueStorage } from '../../store/storage.ts';
import {
  MobileBottomSheet,
  buildTopMetaRecentHeroes,
} from '../MobileBottomSheet.tsx';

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

function mockMatchMedia(initialMatchesMobile: boolean): {
  restore: () => void;
  setMobile: (nextMatchesMobile: boolean) => void;
} {
  const original = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  let matchesMobile = initialMatchesMobile;

  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: query === '(max-width: 767.98px)' ? matchesMobile : false,
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
        if (typeof listener === 'function') {
          listeners.add(listener as (event: MediaQueryListEvent) => void);
        }
      },
      removeEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
        if (typeof listener === 'function') {
          listeners.delete(listener as (event: MediaQueryListEvent) => void);
        }
      },
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => true,
    })),
  });

  return {
    restore: () => {
      if (original) {
        Object.defineProperty(window, 'matchMedia', original);
      } else {
        delete (window as { matchMedia?: unknown }).matchMedia;
      }
    },
    setMobile: (nextMatchesMobile: boolean) => {
      matchesMobile = nextMatchesMobile;
      const event = {
        matches: nextMatchesMobile,
        media: '(max-width: 767.98px)',
      } as MediaQueryListEvent;
      for (const listener of [...listeners]) {
        listener(event);
      }
    },
  };
}

function removeMatchMedia(): () => void {
  const original = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: undefined,
  });
  return () => {
    if (original) {
      Object.defineProperty(window, 'matchMedia', original);
    } else {
      delete (window as { matchMedia?: unknown }).matchMedia;
    }
  };
}

function makeHeroesWithTieAndBadPriority(): Record<HeroId, HeroEntry> {
  const base = createSyntheticWebBundle().heroes;
  return {
    ...base,
    syn_tie_b: {
      ...base.syn_ka_alpha!,
      id: 'syn_tie_b',
      name: 'Tie B',
      pickPriority: 99,
    },
    syn_tie_a: {
      ...base.syn_ka_alpha!,
      id: 'syn_tie_a',
      name: 'Tie A',
      pickPriority: 99,
    },
    syn_nan_priority: {
      ...base.syn_ka_alpha!,
      id: 'syn_nan_priority',
      name: 'NaN Priority',
      pickPriority: Number.NaN,
    },
    syn_inf_priority: {
      ...base.syn_ka_alpha!,
      id: 'syn_inf_priority',
      name: 'Inf Priority',
      pickPriority: Number.POSITIVE_INFINITY,
    },
  };
}

describe('buildTopMetaRecentHeroes', () => {
  it('orders valid deduplicated LRU IDs first, filters invalid/prototype keys, and backfills to 10 by pickPriority DESC then lexical id ASC', () => {
    const heroes = makeHeroesWithTieAndBadPriority();
    const recentHeroIds = [
      '__proto__',
      'constructor',
      'prototype',
      '',
      '   ',
      'unknown_hero',
      'toString',
      'syn_fgt_magic',
      'syn_fgt_magic',
      'syn_tank_jungle',
      'syn_nan_priority',
    ];

    const result = buildTopMetaRecentHeroes(heroes, recentHeroIds);

    expect(result.map((hero) => hero.id)).toEqual([
      'syn_fgt_magic',
      'syn_tank_jungle',
      'syn_nan_priority',
      'syn_tie_a',
      'syn_tie_b',
      'syn_ka_alpha',
      'syn_ka_beta',
      'syn_ka_gamma',
      'syn_ka_delta',
      'syn_ka_epsilon',
    ]);

    expect(buildTopMetaRecentHeroes(heroes, recentHeroIds, 0)).toEqual([]);
    expect(buildTopMetaRecentHeroes(heroes, recentHeroIds, -3)).toEqual([]);
    expect(
      buildTopMetaRecentHeroes(heroes, recentHeroIds, Number.NaN).map(
        (hero) => hero.id,
      ),
    ).toHaveLength(10);
  });

  it('treats non-finite pickPriority as 0 during backfill ordering', () => {
    const heroes = makeHeroesWithTieAndBadPriority();
    const all = buildTopMetaRecentHeroes(heroes, [], 50);
    expect(all.at(-1)?.id).toBe('syn_nan_priority');
    expect(all.at(-2)?.id).toBe('syn_inf_priority');
  });

  it('handles fewer than 10 total heroes and ignores non-string recent entries', () => {
    const base = createSyntheticWebBundle().heroes;
    const smallRoster: Record<HeroId, HeroEntry> = {
      syn_ka_alpha: base.syn_ka_alpha!,
      syn_ka_beta: base.syn_ka_beta!,
      syn_ka_gamma: base.syn_ka_gamma!,
    };
    const recentWithGarbage = [
      null,
      undefined,
      42,
      {},
      'syn_ka_gamma',
    ] as unknown as readonly HeroId[];

    const result = buildTopMetaRecentHeroes(smallRoster, recentWithGarbage, 10);
    expect(result.map((hero) => hero.id)).toEqual([
      'syn_ka_gamma',
      'syn_ka_alpha',
      'syn_ka_beta',
    ]);
  });
});

describe('MobileBottomSheet & App mobile integration (slice 18)', () => {
  let restoreMatchMedia: (() => void) | null = null;

  afterEach(() => {
    cleanup();
    restoreMatchMedia?.();
    restoreMatchMedia = null;
    vi.restoreAllMocks();
  });

  it('opens bottom sheet on slot tap under <768px without auto-focusing search input, and leaves desktop intact when matchMedia is false or undefined', () => {
    const bundle = createSyntheticWebBundle();
    const { backing } = createMemoryStorage();

    restoreMatchMedia = mockMatchMedia(true).restore;
    const { unmount } = render(<App bundle={bundle} storage={backing} />);

    expect(screen.queryByRole('dialog')).toBeNull();
    const heroSlotBtn = within(
      document.querySelector('[data-slot-label="Your Hero"]') as HTMLElement,
    ).getByRole('button');
    fireEvent.click(heroSlotBtn);

    const dialog = screen.getByRole('dialog', { name: 'Pick Your Hero' });
    const searchInput = dialog.querySelector(
      'input.mobile-sheet__search',
    ) as HTMLInputElement;
    expect(searchInput).toBeTruthy();
    expect(document.activeElement).not.toBe(searchInput);
    expect(searchInput.hasAttribute('autofocus')).toBe(false);

    // Explicitly focusing / tapping the search input focuses it.
    fireEvent.click(searchInput);
    searchInput.focus();
    expect(document.activeElement).toBe(searchInput);

    unmount();
    restoreMatchMedia();

    // Desktop viewport (matchMedia false) keeps inline search and does not open dialog.
    restoreMatchMedia = mockMatchMedia(false).restore;
    const desktopRender = render(<App bundle={bundle} storage={backing} />);
    fireEvent.click(
      within(
        document.querySelector('[data-slot-label="Your Hero"]') as HTMLElement,
      ).getByRole('button'),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('.picker-search__input')).toBeTruthy();
    desktopRender.unmount();
    restoreMatchMedia();

    // Missing matchMedia (jsdom default) safely falls back to desktop mode.
    restoreMatchMedia = removeMatchMedia();
    render(<App bundle={bundle} storage={backing} />);
    fireEvent.click(
      within(
        document.querySelector('[data-slot-label="Your Hero"]') as HTMLElement,
      ).getByRole('button'),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('.picker-search__input')).toBeTruthy();
  });

  it('renders all 7 class tabs, filters the hero grid accurately with default pickPriority DESC / lexical id ASC order, and renders 48x48 SVG data URI badges', () => {
    const bundle = createSyntheticWebBundle();
    const { backing } = createMemoryStorage();
    restoreMatchMedia = mockMatchMedia(true).restore;

    render(<App bundle={bundle} storage={backing} />);
    fireEvent.click(
      within(
        document.querySelector('[data-slot-label="Your Hero"]') as HTMLElement,
      ).getByRole('button'),
    );

    const dialog = screen.getByRole('dialog', { name: 'Pick Your Hero' });
    const tablist = within(dialog).getByRole('tablist');
    const tabs = within(tablist).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'All',
      'Tank',
      'Fighter',
      'Assassin',
      'Mage',
      'MM',
      'Support',
    ]);
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');

    const grid = within(dialog).getByRole('region', { name: 'Hero grid' });
    const allButtons = within(grid).getAllByRole('button');
    expect(allButtons).toHaveLength(14);
    expect(allButtons[0]?.textContent).toContain('Kael-Syn');
    expect(allButtons[13]?.textContent).toContain('Sora-Syn');

    // Every tile renders a 48x48 parametric SVG badge <img> without dangerouslySetInnerHTML.
    for (const btn of allButtons) {
      const img = btn.querySelector('img');
      expect(img).toBeTruthy();
      expect(img?.getAttribute('width')).toBe('48');
      expect(img?.getAttribute('height')).toBe('48');
      expect(
        img?.getAttribute('src')?.startsWith('data:image/svg+xml;charset=utf-8,'),
      ).toBe(true);
    }

    const expectedByTab: Array<[string, string[]]> = [
      ['Tank', ['Boro-Syn', 'Duro-Syn']],
      ['Fighter', ['Kazu-Syn', 'Taro-Syn', 'Sora-Syn']],
      ['Assassin', ['Kavi-Syn', 'Zeno-Syn']],
      ['Mage', ['Karo-Syn', 'Vela-Syn']],
      ['MM', ['Kael-Syn', 'Lina-Syn', 'Remo-Syn', 'Nori-Syn']],
      ['Support', ['Kana-Syn']],
    ];

    for (const [label, expectedNames] of expectedByTab) {
      const tab = within(tablist).getByRole('tab', { name: label });
      fireEvent.click(tab);
      expect(tab.getAttribute('aria-selected')).toBe('true');
      const filteredButtons = within(grid).getAllByRole('button');
      expect(
        filteredButtons.map(
          (btn) => btn.querySelector('.mobile-tile__name')?.textContent,
        ),
      ).toEqual(expectedNames);
    }
  });

  it('renders Top-10 Meta/Recent strip from mahoraga_recent_v1 first, backfilled to 10, keeping picked heroes disabled in exact order with Picked label', () => {
    const bundle = createSyntheticWebBundle();
    const { backing, map } = createMemoryStorage();
    map.set(
      RECENT_HEROES_KEY,
      JSON.stringify(['syn_fgt_magic', 'syn_tank_jungle', 'syn_ka_alpha']),
    );
    restoreMatchMedia = mockMatchMedia(true).restore;

    const { unmount } = render(<App bundle={bundle} storage={backing} />);
    fireEvent.click(
      within(
        document.querySelector('[data-slot-label="Your Hero"]') as HTMLElement,
      ).getByRole('button'),
    );

    const strip = screen.getByRole('region', {
      name: 'Recent and meta heroes',
    });
    const stripButtons = within(strip).getAllByRole('button');
    expect(stripButtons).toHaveLength(10);
    expect(
      stripButtons.map(
        (btn) => btn.querySelector('.mobile-tile__name')?.textContent,
      ),
    ).toEqual([
      'Sora-Syn',
      'Duro-Syn',
      'Kael-Syn',
      'Karo-Syn',
      'Kavi-Syn',
      'Kazu-Syn',
      'Kana-Syn',
      'Boro-Syn',
      'Lina-Syn',
      'Remo-Syn',
    ]);

    for (const btn of stripButtons) {
      const img = btn.querySelector('img');
      expect(img?.getAttribute('width')).toBe('48');
      expect(img?.getAttribute('height')).toBe('48');
      expect(
        img?.getAttribute('src')?.startsWith('data:image/svg+xml;charset=utf-8,'),
      ).toBe(true);
    }
    unmount();

    // Picked heroes stay in exact order and are disabled with Picked label.
    render(
      <MobileBottomSheet
        bundle={bundle}
        role="gold"
        heroId="syn_fgt_magic"
        enemies={['syn_ka_alpha', null, null, null, null]}
        activeSlot={{ kind: 'enemy', index: 1 }}
        recentHeroIds={['syn_fgt_magic', 'syn_tank_jungle', 'syn_ka_alpha']}
        onSelectHero={() => true}
        onClose={() => {}}
      />,
    );

    const pickedStrip = screen.getByRole('region', {
      name: 'Recent and meta heroes',
    });
    const pickedButtons = within(pickedStrip).getAllByRole(
      'button',
    ) as HTMLButtonElement[];
    expect(pickedButtons).toHaveLength(10);
    expect(pickedButtons[0]?.querySelector('.mobile-tile__name')?.textContent).toBe(
      'Sora-Syn',
    );
    expect(pickedButtons[0]?.disabled).toBe(true);
    expect(pickedButtons[0]?.className).toContain('hero-tile--picked');
    expect(within(pickedButtons[0]!).getByText('Picked')).toBeTruthy();
    expect(pickedButtons[0]?.getAttribute('aria-label')).toContain('Picked');

    expect(pickedButtons[1]?.disabled).toBe(false);
    expect(pickedButtons[2]?.querySelector('.mobile-tile__name')?.textContent).toBe(
      'Kael-Syn',
    );
    expect(pickedButtons[2]?.disabled).toBe(true);
    expect(pickedButtons[2]?.className).toContain('hero-tile--picked');
  });

  it('selecting an unpicked tile fills active slot, preserves picked state / lane opponent / explicit lock, closes sheet without focusing desktop search, and stays open if onSelectHero returns false', () => {
    const bundle = createSyntheticWebBundle();
    const { backing } = createMemoryStorage();
    restoreMatchMedia = mockMatchMedia(true).restore;

    const { unmount } = render(<App bundle={bundle} storage={backing} />);
    const desktopSearch = document.querySelector(
      '.picker-search__input',
    ) as HTMLInputElement;

    // Pick Your Hero via Top-10 strip
    fireEvent.click(
      within(
        document.querySelector('[data-slot-label="Your Hero"]') as HTMLElement,
      ).getByRole('button'),
    );
    const heroDialog = screen.getByRole('dialog', { name: 'Pick Your Hero' });
    const heroStrip = within(heroDialog).getByRole('region', {
      name: 'Recent and meta heroes',
    });
    fireEvent.click(within(heroStrip).getByRole('button', { name: 'Kael-Syn' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).not.toBe(desktopSearch);
    expect(
      document.querySelector('[data-slot-label="Your Hero"]')?.textContent,
    ).toContain('Kael-Syn');

    // Opening Enemy 1 shows Kael-Syn as picked/disabled; pick Lina-Syn (gold -> inferred lane opponent)
    fireEvent.click(
      within(
        document.querySelector('[data-slot-label="Enemy 1"]') as HTMLElement,
      ).getByRole('button'),
    );
    const enemyDialog = screen.getByRole('dialog', { name: 'Pick Enemy 1' });
    const enemyGrid = within(enemyDialog).getByRole('region', {
      name: 'Hero grid',
    });
    expect(
      (
        within(enemyGrid).getByRole('button', {
          name: 'Kael-Syn (Picked)',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    fireEvent.click(within(enemyGrid).getByRole('button', { name: 'Lina-Syn' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).not.toBe(desktopSearch);
    const enemy1Slot = document.querySelector(
      '[data-slot-label="Enemy 1"]',
    ) as HTMLElement;
    expect(enemy1Slot.textContent).toContain('Lina-Syn');
    expect(enemy1Slot.querySelector('.lane-badge--inferred')?.textContent).toBe(
      'inferred',
    );

    // Toggle explicit lane opponent and lock explicitly
    fireEvent.click(
      within(enemy1Slot).getByRole('button', { name: /lane opponent/i }),
    );
    expect(enemy1Slot.querySelector('.lane-badge--explicit')?.textContent).toBe(
      'explicit',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lock Blueprint' }));
    const blueprint = screen.getByRole('region', { name: 'Blueprint Card' });
    expect(blueprint.getAttribute('data-phase')).toBe('locked');
    expect(screen.queryByRole('dialog')).toBeNull();
    unmount();

    // Standalone: returning false from onSelectHero keeps the sheet open
    const onClose = vi.fn();
    const onSelectHero = vi.fn(() => false);
    render(
      <MobileBottomSheet
        bundle={bundle}
        role="gold"
        heroId={null}
        enemies={[null, null, null, null, null]}
        activeSlot={{ kind: 'hero' }}
        recentHeroIds={[]}
        onSelectHero={onSelectHero}
        onClose={onClose}
      />,
    );
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Hero grid' })).getByRole(
        'button',
        { name: 'Kael-Syn' },
      ),
    );
    expect(onSelectHero).toHaveBeenCalledWith('syn_ka_alpha', {
      autoAdvance: true,
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes via close button, backdrop click, and Escape without modifying slots, and ignores background /, l, Ctrl+Z, Ctrl+Enter while open', () => {
    const bundle = createSyntheticWebBundle();
    const { backing } = createMemoryStorage();
    restoreMatchMedia = mockMatchMedia(true).restore;

    render(<App bundle={bundle} storage={backing} />);

    // Seed Your Hero and Enemy 1 (inferred lane opponent Lina-Syn).
    const openHeroSlot = () =>
      fireEvent.click(
        within(
          document.querySelector('[data-slot-label="Your Hero"]') as HTMLElement,
        ).getByRole('button'),
      );
    const openEnemy1Slot = () =>
      fireEvent.click(
        document.querySelector(
          '[data-slot-label="Enemy 1"] .slot-chip__select',
        ) as HTMLButtonElement,
      );

    openHeroSlot();
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Hero grid' })).getByRole(
        'button',
        { name: 'Kael-Syn' },
      ),
    );
    openEnemy1Slot();
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Hero grid' })).getByRole(
        'button',
        { name: 'Lina-Syn' },
      ),
    );

    const desktopSearch = document.querySelector(
      '.picker-search__input',
    ) as HTMLInputElement;
    const enemy1Slot = document.querySelector(
      '[data-slot-label="Enemy 1"]',
    ) as HTMLElement;
    expect(enemy1Slot.querySelector('.lane-badge--inferred')).toBeTruthy();

    // Close via close button
    openEnemy1Slot();
    expect(screen.getByRole('dialog', { name: 'Pick Enemy 1' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close hero picker' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(enemy1Slot.textContent).toContain('Lina-Syn');

    // Clicking inside dialog does NOT close; clicking backdrop closes
    openEnemy1Slot();
    const dialog = screen.getByRole('dialog', { name: 'Pick Enemy 1' });
    fireEvent.click(dialog);
    expect(screen.getByRole('dialog', { name: 'Pick Enemy 1' })).toBeTruthy();
    const backdrop = dialog.parentElement as HTMLElement;
    fireEvent.click(backdrop);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(enemy1Slot.textContent).toContain('Lina-Syn');

    // Background shortcuts /, l, Ctrl+Z, Ctrl+Enter ignored while sheet open
    openEnemy1Slot();
    fireEvent.keyDown(window, { key: '/' });
    expect(document.activeElement).not.toBe(desktopSearch);
    fireEvent.keyDown(window, { key: 'l' });
    expect(enemy1Slot.querySelector('.lane-badge--inferred')).toBeTruthy();
    expect(enemy1Slot.querySelector('.lane-badge--explicit')).toBeNull();
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(enemy1Slot.textContent).toContain('Lina-Syn');
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
    expect(
      screen.getByRole('region', { name: 'Blueprint Card' }).getAttribute('data-phase'),
    ).toBe('draft');

    // Escape closes the sheet without modifying draft slots
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(enemy1Slot.textContent).toContain('Lina-Syn');
    expect(
      document.querySelector('[data-slot-label="Your Hero"]')?.textContent,
    ).toContain('Kael-Syn');
  });

  it('filters the active class tab with rankHeroes while hiding Top-10 strip, shows empty state for no match, and resets on reopen', () => {
    const bundle = createSyntheticWebBundle();
    const { backing } = createMemoryStorage();
    restoreMatchMedia = mockMatchMedia(true).restore;

    render(<App bundle={bundle} storage={backing} />);

    const openHeroSlot = () =>
      fireEvent.click(
        within(
          document.querySelector('[data-slot-label="Your Hero"]') as HTMLElement,
        ).getByRole('button'),
      );

    openHeroSlot();
    const dialog = screen.getByRole('dialog', { name: 'Pick Your Hero' });
    const searchInput = dialog.querySelector(
      'input.mobile-sheet__search',
    ) as HTMLInputElement;

    expect(
      within(dialog).getByRole('region', { name: 'Recent and meta heroes' }),
    ).toBeTruthy();

    // Typing `ka` with All tab hides Top-10 strip and matches rankHeroes ordering.
    fireEvent.change(searchInput, { target: { value: 'ka' } });
    expect(
      within(dialog).queryByRole('region', { name: 'Recent and meta heroes' }),
    ).toBeNull();
    const expectedAllMatches = rankHeroes('ka', bundle.heroes, {
      role: 'gold',
      pickedHeroIds: new Set(),
      targetSlotKind: 'hero',
      limit: Object.keys(bundle.heroes).length,
    }).map((result) => result.hero.name);
    const grid = within(dialog).getByRole('region', { name: 'Hero grid' });
    expect(
      within(grid)
        .getAllByRole('button')
        .map((btn) => btn.querySelector('.mobile-tile__name')?.textContent),
    ).toEqual(expectedAllMatches);

    // Switching to Mage restricts the ranked query to mages matching `ka` (Karo-Syn).
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Mage' }));
    expect(
      within(grid)
        .getAllByRole('button')
        .map((btn) => btn.querySelector('.mobile-tile__name')?.textContent),
    ).toEqual(['Karo-Syn']);

    // Unmatched query renders empty state.
    fireEvent.change(searchInput, { target: { value: 'zzzz' } });
    expect(within(grid).queryAllByRole('button')).toHaveLength(0);
    expect(within(grid).getByText(/No matching heroes/i)).toBeTruthy();

    // Whitespace-only query shows the Top-10 strip again.
    fireEvent.change(searchInput, { target: { value: '   ' } });
    expect(
      within(dialog).getByRole('region', { name: 'Recent and meta heroes' }),
    ).toBeTruthy();

    // Close and reopen resets query and active class tab to All.
    fireEvent.change(searchInput, { target: { value: 'ka' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close hero picker' }));
    openHeroSlot();
    const reopened = screen.getByRole('dialog', { name: 'Pick Your Hero' });
    expect(
      (reopened.querySelector('input.mobile-sheet__search') as HTMLInputElement).value,
    ).toBe('');
    expect(
      within(reopened).getByRole('tab', { name: 'All' }).getAttribute('aria-selected'),
    ).toBe('true');
    expect(
      within(reopened).getByRole('region', { name: 'Recent and meta heroes' }),
    ).toBeTruthy();
  });

  it('keeps storageFallback banner, synthetic banner, and verbatim NFR-4 footer rendered on mobile', () => {
    const bundle = createSyntheticWebBundle();
    const throwingStorage: KeyValueStorage = {
      getItem() {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      },
      setItem() {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      },
      removeItem() {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      },
    };
    restoreMatchMedia = mockMatchMedia(true).restore;

    render(<App bundle={bundle} storage={throwingStorage} />);

    expect(screen.getByRole('alert').textContent).toBe(
      'SYNTHETIC FIXTURE DATA — NOT PATCH 2.2.38',
    );
    expect(
      screen
        .getAllByRole('status')
        .some((el) => /storage unavailable/i.test(el.textContent ?? '')),
    ).toBe(true);
    expect(screen.getByRole('contentinfo').textContent).toBe(
      'Unofficial fan tool, not affiliated with Moonton. Game data © Moonton. Equipment metadata via MIT community datasets (p3hndrx/MLBB-API, Ceplin03/database-mlbb.Mobile-Legends-Bang-Bang).',
    );
  });

  it('clears sheet open state when viewport resizes mobile -> desktop -> mobile without reopening automatically', () => {
    const bundle = createSyntheticWebBundle();
    const { backing } = createMemoryStorage();
    const mql = mockMatchMedia(true);
    restoreMatchMedia = mql.restore;

    render(<App bundle={bundle} storage={backing} />);

    const heroSlotBtn = within(
      document.querySelector('[data-slot-label="Your Hero"]') as HTMLElement,
    ).getByRole('button');
    fireEvent.click(heroSlotBtn);
    expect(screen.getByRole('dialog', { name: 'Pick Your Hero' })).toBeTruthy();

    // Resize to desktop (>=768px): sheet closes.
    act(() => {
      mql.setMobile(false);
    });
    expect(screen.queryByRole('dialog')).toBeNull();

    // Resize back to mobile (<768px): sheet must NOT pop back open automatically.
    act(() => {
      mql.setMobile(true);
    });
    expect(screen.queryByRole('dialog')).toBeNull();

    // Tapping a draft slot explicitly opens it again.
    fireEvent.click(heroSlotBtn);
    expect(screen.getByRole('dialog', { name: 'Pick Your Hero' })).toBeTruthy();
  });

  it('focuses the dialog container without focusing search, traps Tab/Shift+Tab inside the sheet, keeps search focus while typing, and restores focus to the trigger on close or hero pick', () => {
    const bundle = createSyntheticWebBundle();
    const { backing } = createMemoryStorage();
    restoreMatchMedia = mockMatchMedia(true).restore;

    render(<App bundle={bundle} storage={backing} />);

    const heroSlotBtn = within(
      document.querySelector('[data-slot-label="Your Hero"]') as HTMLElement,
    ).getByRole('button');

    // Open and verify focus is on dialog container (not search input).
    heroSlotBtn.focus();
    fireEvent.click(heroSlotBtn);
    const dialog = screen.getByRole('dialog', { name: 'Pick Your Hero' });
    expect(dialog.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(dialog);
    const searchInput = dialog.querySelector(
      'input.mobile-sheet__search',
    ) as HTMLInputElement;
    expect(document.activeElement).not.toBe(searchInput);

    // Tab wraps between close button (first) and last enabled hero tile.
    const closeBtn = within(dialog).getByRole('button', {
      name: 'Close hero picker',
    });
    const gridButtons = within(
      within(dialog).getByRole('region', { name: 'Hero grid' }),
    ).getAllByRole('button') as HTMLButtonElement[];
    const lastGridBtn = gridButtons[gridButtons.length - 1]!;

    const forwardFromContainer = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    });
    fireEvent(dialog, forwardFromContainer);
    expect(forwardFromContainer.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeBtn);

    const shiftFromFirst = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    fireEvent(closeBtn, shiftFromFirst);
    expect(shiftFromFirst.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(lastGridBtn);

    const forwardFromLast = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    });
    fireEvent(lastGridBtn, forwardFromLast);
    expect(forwardFromLast.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeBtn);

    // Typing inside search keeps focus on search across re-renders.
    searchInput.focus();
    fireEvent.change(searchInput, { target: { value: 'k' } });
    expect(document.activeElement).toBe(searchInput);
    fireEvent.change(searchInput, { target: { value: 'ka' } });
    expect(document.activeElement).toBe(searchInput);

    // Closing via close button restores focus to the triggering slot button.
    fireEvent.click(closeBtn);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(heroSlotBtn);

    // Closing via backdrop click restores focus.
    heroSlotBtn.focus();
    fireEvent.click(heroSlotBtn);
    const backdrop = screen.getByRole('dialog', { name: 'Pick Your Hero' })
      .parentElement as HTMLElement;
    fireEvent.click(backdrop);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(heroSlotBtn);

    // Closing via Escape restores focus.
    heroSlotBtn.focus();
    fireEvent.click(heroSlotBtn);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(heroSlotBtn);

    // Picking a hero closes the sheet and restores focus to the slot button.
    heroSlotBtn.focus();
    fireEvent.click(heroSlotBtn);
    const pickDialog = screen.getByRole('dialog', { name: 'Pick Your Hero' });
    fireEvent.click(
      within(within(pickDialog).getByRole('region', { name: 'Hero grid' })).getByRole(
        'button',
        { name: 'Kael-Syn' },
      ),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(heroSlotBtn);
  });
});
