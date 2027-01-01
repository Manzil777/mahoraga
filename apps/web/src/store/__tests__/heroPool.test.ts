import { createElement } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { HeroId } from '@mahoraga/data/types';
import { App, type AppProps } from '../../App.tsx';
import { HeroPicker } from '../../components/HeroPicker.tsx';
import { HeroPoolPanel } from '../../components/HeroPoolPanel.tsx';
import { createSyntheticWebBundle } from '../../data/fixtures/synthetic_web_bundle.ts';
import { rankHeroes } from '../../search/heroSearch.ts';
import {
  adjustPoolWlDelta,
  clampWlDelta,
  formatPoolTierLabel,
  formatWlDelta,
  getHeroPoolBoostHook,
  HERO_POOL_TIERS,
  readHeroPool,
  sanitizeHeroPool,
  setPoolTier,
  WL_DELTA_MAX,
  WL_DELTA_MIN,
  WL_DELTA_STEP,
  writeHeroPool,
  type HeroPoolMap,
} from '../heroPool.ts';
import {
  createSafeStorage,
  HERO_POOL_KEY,
  LAST_MATCH_KEY,
  type KeyValueStorage,
} from '../storage.ts';
import { useDraftStore } from '../useDraftStore.ts';

function makeMemoryBacking(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

function makeQuotaThrowingOnWrite(): KeyValueStorage & {
  data: Map<string, string>;
} {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: () => {
      const err = new Error('Quota exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

afterEach(() => {
  cleanup();
});

describe('heroPool constants & formatting', () => {
  it('defines HERO_POOL_KEY and bounded step constants', () => {
    expect(HERO_POOL_KEY).toBe('mahoraga_hero_pool_v1');
    expect(WL_DELTA_STEP).toBe(0.03);
    expect(WL_DELTA_MIN).toBe(-0.15);
    expect(WL_DELTA_MAX).toBe(0.15);
    expect(HERO_POOL_TIERS).toEqual([
      'main',
      'comfort',
      'unfamiliar',
      'muted',
    ]);
  });

  it('clamps and rounds wlDelta without IEEE-754 drift', () => {
    expect(clampWlDelta(0.03 + 0.03 + 0.03)).toBe(0.09);
    expect(clampWlDelta(-0.03 - 0.03 - 0.03)).toBe(-0.09);
    expect(clampWlDelta(0.99)).toBe(0.15);
    expect(clampWlDelta(-0.99)).toBe(-0.15);
    expect(Object.is(clampWlDelta(-0), 0)).toBe(true);
    expect(clampWlDelta(Number.NaN)).toBe(0);
    expect(clampWlDelta(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampWlDelta(Number.NEGATIVE_INFINITY)).toBe(0);
  });

  it('formats tier labels and wlDelta badges', () => {
    expect(formatPoolTierLabel('main')).toBe('Main');
    expect(formatPoolTierLabel('comfort')).toBe('Comfort');
    expect(formatPoolTierLabel('unfamiliar')).toBe('Unfamiliar');
    expect(formatPoolTierLabel('muted')).toBe('Muted');

    expect(formatWlDelta(0.03)).toBe('+0.03');
    expect(formatWlDelta(0.03 + 0.03 + 0.03)).toBe('+0.09');
    expect(formatWlDelta(-0.06)).toBe('-0.06');
    expect(formatWlDelta(0)).toBeNull();
    expect(formatWlDelta(-0)).toBeNull();
    expect(formatWlDelta(undefined)).toBeNull();
    expect(formatWlDelta(Number.NaN)).toBeNull();
    expect(formatWlDelta(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('sanitizeHeroPool, readHeroPool, writeHeroPool', () => {
  const bundle = createSyntheticWebBundle();
  const validHeroIds = new Set<HeroId>(Object.keys(bundle.heroes));

  it('rejects non-object roots, wrong versions, extra top-level keys, and invalid entries container', () => {
    const badInputs: unknown[] = [
      null,
      undefined,
      'pool',
      42,
      true,
      [],
      {},
      { version: 2, entries: {} },
      { version: '1', entries: {} },
      { version: 1 },
      { version: 1, entries: null },
      { version: 1, entries: [] },
      { version: 1, entries: {}, extra: true },
    ];

    for (const bad of badInputs) {
      const sanitized = sanitizeHeroPool(bad, validHeroIds);
      expect(Object.getPrototypeOf(sanitized)).toBeNull();
      expect(Object.keys(sanitized)).toEqual([]);
    }
  });

  it('filters forbidden prototype keys, unknown hero IDs, invalid tiers, and non-finite wlDelta', () => {
    const poisonedIds = new Set<HeroId>([
      ...validHeroIds,
      '__proto__',
      'constructor',
      'prototype',
    ]);
    const raw = JSON.parse(
      JSON.stringify({
        version: 1,
        entries: {
          syn_ka_alpha: { tier: 'main', wlDelta: 0.03 + 0.03 + 0.03 },
          syn_ka_beta: { tier: 'comfort', wlDelta: 0.99 },
          syn_ka_gamma: { tier: 'unfamiliar', wlDelta: -0.99 },
          syn_ka_delta: { tier: 'muted', wlDelta: '0.03' },
          syn_ka_epsilon: { tier: 'god_tier' },
          syn_tank_roam: { tier: 'comfort', wlDelta: null },
          syn_tank_jungle: 'main',
          unknown_hero: { tier: 'main' },
          toString: { tier: 'main' },
          constructor: { tier: 'main' },
          prototype: { tier: 'main' },
        },
      }),
    ) as Record<string, unknown>;
    const entries = raw['entries'] as Record<string, unknown>;
    Object.defineProperty(entries, '__proto__', {
      value: { tier: 'main', wlDelta: 0.15 },
      enumerable: true,
      configurable: true,
    });
    const entryWithProto = { tier: 'main' };
    Object.defineProperty(entryWithProto, '__proto__', {
      value: { polluted: true },
      enumerable: true,
      configurable: true,
    });
    entries['syn_mm_crit'] = entryWithProto;

    const result = sanitizeHeroPool(raw, poisonedIds);

    expect(Object.getPrototypeOf(result)).toBeNull();
    expect(Object.keys(result)).toEqual([
      'syn_ka_alpha',
      'syn_ka_beta',
      'syn_ka_delta',
      'syn_ka_gamma',
      'syn_tank_roam',
    ]);
    expect(result['syn_ka_alpha']).toEqual({ tier: 'main', wlDelta: 0.09 });
    expect(result['syn_ka_beta']).toEqual({ tier: 'comfort', wlDelta: 0.15 });
    expect(result['syn_ka_gamma']).toEqual({
      tier: 'unfamiliar',
      wlDelta: -0.15,
    });
    expect(result['syn_ka_delta']).toEqual({ tier: 'muted' });
    expect(Object.hasOwn(result['syn_ka_delta']!, 'wlDelta')).toBe(false);
    expect(result['syn_tank_roam']).toEqual({ tier: 'comfort' });
    expect(Object.hasOwn(result['syn_tank_roam']!, 'wlDelta')).toBe(false);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
    expect(({} as Record<string, unknown>)['tier']).toBeUndefined();

    const nonFinite = sanitizeHeroPool(
      {
        version: 1,
        entries: {
          syn_ka_alpha: { tier: 'main', wlDelta: Number.NaN },
          syn_ka_beta: { tier: 'comfort', wlDelta: Number.POSITIVE_INFINITY },
          syn_ka_gamma: { tier: 'muted', wlDelta: Number.NEGATIVE_INFINITY },
        },
      },
      validHeroIds,
    );
    expect(nonFinite['syn_ka_alpha']).toEqual({ tier: 'main' });
    expect(nonFinite['syn_ka_beta']).toEqual({ tier: 'comfort' });
    expect(nonFinite['syn_ka_gamma']).toEqual({ tier: 'muted' });
  });

  it('reads invalid JSON safely and writes canonical sorted JSON', () => {
    const backing = makeMemoryBacking();
    const storage = createSafeStorage(backing);

    backing.data.set(HERO_POOL_KEY, '{not-json');
    expect(Object.keys(readHeroPool(storage, validHeroIds))).toEqual([]);

    backing.data.set(
      HERO_POOL_KEY,
      '{"version":1,"entries":{"__proto__":{"tier":"main"},"syn_ka_beta":{"tier":"comfort","wlDelta":1e309},"syn_ka_alpha":{"tier":"main","wlDelta":0.06}}}',
    );
    const parsed = readHeroPool(storage, validHeroIds);
    expect(Object.keys(parsed)).toEqual(['syn_ka_alpha', 'syn_ka_beta']);
    expect(parsed['syn_ka_alpha']).toEqual({ tier: 'main', wlDelta: 0.06 });
    expect(parsed['syn_ka_beta']).toEqual({ tier: 'comfort' });
    expect(({} as Record<string, unknown>)['tier']).toBeUndefined();

    writeHeroPool(storage, {
      syn_tank_roam: { tier: 'muted' },
      syn_ka_alpha: { tier: 'main', wlDelta: 0.03 + 0.03 + 0.03 },
    });
    expect(backing.data.get(HERO_POOL_KEY)).toBe(
      '{"version":1,"entries":{"syn_ka_alpha":{"tier":"main","wlDelta":0.09},"syn_tank_roam":{"tier":"muted"}}}',
    );
  });
});

describe('setPoolTier, adjustPoolWlDelta, getHeroPoolBoostHook', () => {
  const bundle = createSyntheticWebBundle();
  const validHeroIds = new Set<HeroId>(Object.keys(bundle.heroes));

  it('sets, changes (preserving wlDelta), clears, and guards invalid IDs immutably', () => {
    const empty: HeroPoolMap = Object.create(null) as HeroPoolMap;
    const withAlpha = setPoolTier(empty, 'syn_ka_alpha', 'main', validHeroIds);
    expect(Object.keys(empty)).toEqual([]);
    expect(withAlpha['syn_ka_alpha']).toEqual({ tier: 'main' });

    const withDelta = adjustPoolWlDelta(
      withAlpha,
      'syn_ka_alpha',
      WL_DELTA_STEP,
      validHeroIds,
    );
    const movedToUnfamiliar = setPoolTier(
      withDelta,
      'syn_ka_alpha',
      'unfamiliar',
      validHeroIds,
    );
    expect(movedToUnfamiliar['syn_ka_alpha']).toEqual({
      tier: 'unfamiliar',
      wlDelta: 0.03,
    });

    const cleared = setPoolTier(
      movedToUnfamiliar,
      'syn_ka_alpha',
      null,
      validHeroIds,
    );
    expect(Object.keys(cleared)).toEqual([]);

    expect(
      setPoolTier(withAlpha, 'nonexistent', 'main', validHeroIds),
    ).toBe(withAlpha);
    expect(setPoolTier(withAlpha, '__proto__', 'main', validHeroIds)).toBe(
      withAlpha,
    );
    expect(setPoolTier(withAlpha, 'constructor', 'main', validHeroIds)).toBe(
      withAlpha,
    );
  });

  it('adjusts wlDelta without drift, auto-adds unpooled as comfort, and preserves muted tier', () => {
    let pool: HeroPoolMap = Object.create(null) as HeroPoolMap;
    for (let i = 0; i < 6; i += 1) {
      pool = adjustPoolWlDelta(pool, 'syn_ka_alpha', WL_DELTA_STEP, validHeroIds);
    }
    expect(pool['syn_ka_alpha']).toEqual({ tier: 'comfort', wlDelta: 0.15 });

    pool = adjustPoolWlDelta(pool, 'syn_ka_alpha', -0.03, validHeroIds);
    pool = adjustPoolWlDelta(pool, 'syn_ka_alpha', -0.03, validHeroIds);
    expect(pool['syn_ka_alpha']).toEqual({ tier: 'comfort', wlDelta: 0.09 });

    pool = setPoolTier(pool, 'syn_ka_beta', 'muted', validHeroIds);
    for (let i = 0; i < 6; i += 1) {
      pool = adjustPoolWlDelta(pool, 'syn_ka_beta', -WL_DELTA_STEP, validHeroIds);
    }
    expect(pool['syn_ka_beta']).toEqual({ tier: 'muted', wlDelta: -0.15 });

    expect(
      adjustPoolWlDelta(pool, 'unknown_hero', WL_DELTA_STEP, validHeroIds),
    ).toBe(pool);
    expect(
      adjustPoolWlDelta(pool, '__proto__', WL_DELTA_STEP, validHeroIds),
    ).toBe(pool);
    expect(
      adjustPoolWlDelta(pool, 'syn_ka_alpha', Number.NaN, validHeroIds),
    ).toBe(pool);
  });

  it('builds search boost hooks only for own pooled entries', () => {
    const pool = sanitizeHeroPool(
      {
        version: 1,
        entries: {
          syn_ka_alpha: { tier: 'main', wlDelta: 0.09 },
          syn_ka_beta: { tier: 'main' },
          syn_ka_gamma: { tier: 'muted', wlDelta: -0.06 },
          syn_ka_delta: { tier: 'comfort' },
        },
      },
      validHeroIds,
    );

    expect(getHeroPoolBoostHook(pool, 'syn_ka_alpha')).toEqual({
      isMain: true,
      wlDelta: 0.09,
    });
    expect(getHeroPoolBoostHook(pool, 'syn_ka_beta')).toEqual({
      isMain: true,
    });
    expect(getHeroPoolBoostHook(pool, 'syn_ka_gamma')).toEqual({
      isMain: false,
      wlDelta: -0.06,
    });
    expect(getHeroPoolBoostHook(pool, 'syn_ka_delta')).toEqual({
      isMain: false,
    });
    expect(getHeroPoolBoostHook(pool, 'syn_tank_roam')).toBeUndefined();
    expect(getHeroPoolBoostHook(pool, 'toString')).toBeUndefined();
    expect(getHeroPoolBoostHook(pool, '__proto__')).toBeUndefined();
  });
});

describe('useDraftStore heroPool wiring', () => {
  it('hydrates sanitized heroPool, persists tier & wlDelta mutations, and preserves existing draft flows', () => {
    const bundle = createSyntheticWebBundle();
    const backing = makeMemoryBacking();
    backing.data.set(
      HERO_POOL_KEY,
      JSON.stringify({
        version: 1,
        entries: {
          syn_ka_alpha: { tier: 'main', wlDelta: 0.03 },
          invalid_id: { tier: 'main' },
        },
      }),
    );

    const { result } = renderHook(() =>
      useDraftStore({ bundle, storage: backing, now: () => 1000 }),
    );

    expect(Object.keys(result.current.heroPool)).toEqual(['syn_ka_alpha']);
    expect(result.current.heroPool['syn_ka_alpha']).toEqual({
      tier: 'main',
      wlDelta: 0.03,
    });

    act(() => {
      result.current.setHeroPoolTier('syn_ka_alpha', 'unfamiliar');
      result.current.adjustHeroPoolWlDelta('syn_ka_beta', WL_DELTA_STEP);
      result.current.setHeroPoolTier('syn_ka_gamma', 'muted');
      result.current.adjustHeroPoolWlDelta('syn_ka_gamma', -WL_DELTA_STEP);
    });

    expect(result.current.heroPool['syn_ka_alpha']).toEqual({
      tier: 'unfamiliar',
      wlDelta: 0.03,
    });
    expect(result.current.heroPool['syn_ka_beta']).toEqual({
      tier: 'comfort',
      wlDelta: 0.03,
    });
    expect(result.current.heroPool['syn_ka_gamma']).toEqual({
      tier: 'muted',
      wlDelta: -0.03,
    });
    expect(backing.data.get(HERO_POOL_KEY)).toBe(
      '{"version":1,"entries":{"syn_ka_alpha":{"tier":"unfamiliar","wlDelta":0.03},"syn_ka_beta":{"tier":"comfort","wlDelta":0.03},"syn_ka_gamma":{"tier":"muted","wlDelta":-0.03}}}',
    );

    // Ensure draft/lock/reset do not wipe heroPool and lastMatch still works.
    act(() => {
      result.current.selectHeroForActiveSlot('syn_ka_alpha');
    });
    act(() => {
      result.current.lockBlueprint();
    });
    expect(backing.data.get(LAST_MATCH_KEY)).toBeDefined();
    act(() => {
      result.current.resetDraft();
    });
    expect(Object.keys(result.current.heroPool)).toEqual([
      'syn_ka_alpha',
      'syn_ka_beta',
      'syn_ka_gamma',
    ]);
  });

  it('sets storageFallback when heroPool write hits QuotaExceededError', () => {
    const bundle = createSyntheticWebBundle();
    const backing = makeQuotaThrowingOnWrite();

    const { result } = renderHook(() =>
      useDraftStore({ bundle, storage: backing }),
    );
    expect(result.current.storageFallback).toBe(false);

    act(() => {
      result.current.setHeroPoolTier('syn_ka_alpha', 'main');
    });
    expect(result.current.storageFallback).toBe(true);
    expect(result.current.heroPool['syn_ka_alpha']).toEqual({ tier: 'main' });
  });
});

describe('rankHeroes & HeroPicker boost + chip wiring', () => {
  it('keeps rankHeroes output bit-for-bit identical for an empty pool', () => {
    const bundle = createSyntheticWebBundle();
    const emptyPool: HeroPoolMap = Object.create(null) as HeroPoolMap;

    const baseline = rankHeroes('ka', bundle.heroes, {
      role: 'gold',
      targetSlotKind: 'hero',
      limit: 4,
    });
    const withEmptyPool = rankHeroes('ka', bundle.heroes, {
      role: 'gold',
      targetSlotKind: 'hero',
      limit: 4,
      getBoostHook: (id) => getHeroPoolBoostHook(emptyPool, id),
    });

    expect(withEmptyPool).toEqual(baseline);
  });

  it('boosts pooled heroes on Your Hero slot, ignores boosts on Enemy slots, and scopes pool chips cleanly', () => {
    const bundle = createSyntheticWebBundle();
    const validHeroIds = new Set<HeroId>(Object.keys(bundle.heroes));
    // syn_mm_magic (gold, priority 64) vs syn_mm_caster (gold, priority 68) vs syn_mm_crit (gold, priority 70) vs syn_ka_alpha (gold, priority 95)
    // Boosting syn_mm_magic as main (+50) + wlDelta (+0.15 -> +15) raises it above syn_ka_alpha (64 + 65 = 129 > 95).
    const heroPool = sanitizeHeroPool(
      {
        version: 1,
        entries: {
          syn_mm_magic: { tier: 'main', wlDelta: 0.15 },
          syn_ka_alpha: { tier: 'muted', wlDelta: -0.15 },
        },
      },
      validHeroIds,
    );

    const { rerender } = render(
      createElement(HeroPicker, {
        bundle,
        role: 'gold',
        heroId: null,
        enemies: [null, null, null, null, null],
        activeSlot: { kind: 'hero' },
        laneOpponentId: null,
        laneOpponentSource: null,
        query: '',
        heroPool,
        onQueryChange: () => {},
        onSelectSlot: () => {},
        onSelectHero: () => false,
        onClearSlot: () => {},
        onPopPreviousSlot: () => false,
        onToggleLaneOpponent: () => {},
      }),
    );

    const heroMatchNames = within(screen.getByLabelText('Hero matches'))
      .getAllByRole('button')
      .map((btn) => btn.querySelector('.match-item__name')?.textContent ?? '');
    expect(heroMatchNames[0]).toBe('Nori-Syn');
    expect(
      screen.getByLabelText('Hero matches').querySelector('[data-pool-tier="main"]')
        ?.textContent,
    ).toBe('Main');

    // Filled Your Hero shows pool chip; Enemy slots do NOT show pool chip or apply pool boost.
    rerender(
      createElement(HeroPicker, {
        bundle,
        role: 'gold',
        heroId: 'syn_mm_magic',
        enemies: ['syn_ka_alpha', null, null, null, null],
        activeSlot: { kind: 'enemy', index: 1 },
        laneOpponentId: null,
        laneOpponentSource: null,
        query: '',
        heroPool,
        onQueryChange: () => {},
        onSelectSlot: () => {},
        onSelectHero: () => false,
        onClearSlot: () => {},
        onPopPreviousSlot: () => false,
        onToggleLaneOpponent: () => {},
      }),
    );

    const yourHeroSlot = document.querySelector('[data-slot-label="Your Hero"]');
    const enemy1Slot = document.querySelector('[data-slot-label="Enemy 1"]');
    expect(yourHeroSlot?.querySelector('[data-pool-tier="main"]')?.textContent).toBe(
      'Main',
    );
    expect(enemy1Slot?.querySelector('[data-pool-tier]')).toBeNull();
    expect(
      screen.getByLabelText('Hero matches').querySelector('[data-pool-tier]'),
    ).toBeNull();

    // On enemy slot, syn_ka_beta (priority 92) ranks ahead of picked syn_mm_magic and unboosted syn_ka_gamma (88)
    const enemyMatchNames = within(screen.getByLabelText('Hero matches'))
      .getAllByRole('button')
      .map((btn) => btn.querySelector('.match-item__name')?.textContent ?? '');
    expect(enemyMatchNames).toEqual([
      'Karo-Syn',
      'Kavi-Syn',
      'Kazu-Syn',
      'Kana-Syn',
    ]);
  });
});

describe('HeroPoolPanel & App integration', () => {
  it('renders collapsed by default, updates tiers/counts/clear, shows read-only wlDelta only when non-zero, and keeps `/` editable-safe', () => {
    const bundle = createSyntheticWebBundle();
    const backing = makeMemoryBacking();
    backing.data.set(
      HERO_POOL_KEY,
      JSON.stringify({
        version: 1,
        entries: {
          syn_ka_alpha: { tier: 'main', wlDelta: 0.09 },
          syn_ka_beta: { tier: 'comfort', wlDelta: 0 },
        },
      }),
    );

    render(createElement<AppProps>(App, { bundle, storage: backing }));

    const summary = screen.getByText('Hero Pool');
    const details = summary.closest('details');
    expect(details).not.toBeNull();
    expect(details?.hasAttribute('open')).toBe(false);

    // Out-of-scope strings remain absent across the full document.
    const fullText = document.body.textContent ?? '';
    expect(fullText).not.toContain('Rone Arena');
    expect(fullText).not.toContain('Win/Loss');
    expect(fullText).not.toContain('#pool=');
    expect(fullText).not.toContain('Save 9:16 PNG');
    expect(fullText).not.toContain('Full Draft');

    fireEvent.click(summary);
    expect(details?.hasAttribute('open')).toBe(true);
    expect(screen.getByTestId('pool-count-main').textContent).toBe('1');
    expect(screen.getByTestId('pool-count-comfort').textContent).toBe('1');
    expect(screen.getByTestId('pool-count-unfamiliar').textContent).toBe('0');
    expect(screen.getByTestId('pool-count-muted').textContent).toBe('0');

    // Read-only +0.09 badge shown for Kael-Syn; 0 delta omitted for Karo-Syn.
    const panelText = details?.textContent ?? '';
    expect(panelText).toContain('+0.09');
    expect(panelText).not.toContain('Win/Loss');
    expect(panelText).not.toContain('±');

    const kaelSelect = screen.getByLabelText(
      'Pool tier for Kael-Syn',
    ) as HTMLSelectElement;
    kaelSelect.focus();
    const slashEvent = new KeyboardEvent('keydown', {
      key: '/',
      bubbles: true,
      cancelable: true,
    });
    fireEvent(kaelSelect, slashEvent);
    expect(slashEvent.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(kaelSelect);

    // Clear Kael-Syn tier and promote Nori-Syn to Main.
    fireEvent.click(screen.getByLabelText('Clear pool tier for Kael-Syn'));
    expect(screen.getByTestId('pool-count-main').textContent).toBe('0');

    const noriSelect = screen.getByLabelText(
      'Pool tier for Nori-Syn',
    ) as HTMLSelectElement;
    fireEvent.change(noriSelect, { target: { value: 'main' } });
    expect(screen.getByTestId('pool-count-main').textContent).toBe('1');

    // HeroPicker immediately reflects Nori-Syn Main chip in matches!
    const matches = screen.getByLabelText('Hero matches');
    expect(matches.querySelector('[data-pool-tier="main"]')?.textContent).toBe(
      'Main',
    );
  });

  it('shows storage-banner when Hero Pool write falls back to in-memory storage', () => {
    const bundle = createSyntheticWebBundle();
    const backing = makeQuotaThrowingOnWrite();

    render(createElement<AppProps>(App, { bundle, storage: backing }));
    expect(document.querySelector('.storage-banner')).toBeNull();

    fireEvent.click(screen.getByText('Hero Pool'));
    fireEvent.change(screen.getByLabelText('Pool tier for Kael-Syn'), {
      target: { value: 'main' },
    });
    expect(document.querySelector('.storage-banner')).not.toBeNull();
  });

  it('standalone HeroPoolPanel omits zero wlDelta and fires onSetTier for change and clear', () => {
    const bundle = createSyntheticWebBundle();
    const calls: Array<{ heroId: HeroId; tier: string | null }> = [];
    const pool = sanitizeHeroPool(
      {
        version: 1,
        entries: {
          syn_ka_alpha: { tier: 'comfort', wlDelta: 0 },
          syn_ka_beta: { tier: 'muted', wlDelta: -0.06 },
        },
      },
      new Set(Object.keys(bundle.heroes)),
    );

    render(
      createElement(HeroPoolPanel, {
        heroes: bundle.heroes,
        heroPool: pool,
        onSetTier: (heroId, tier) => {
          calls.push({ heroId, tier });
        },
      }),
    );

    fireEvent.click(screen.getByText('Hero Pool'));
    expect(screen.queryByText('+0.00')).toBeNull();
    expect(screen.queryByText('0.00')).toBeNull();
    expect(screen.getByText('-0.06')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Pool tier for Kael-Syn'), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByLabelText('Clear pool tier for Karo-Syn'));
    expect(calls).toEqual([
      { heroId: 'syn_ka_alpha', tier: null },
      { heroId: 'syn_ka_beta', tier: null },
    ]);
  });
});
