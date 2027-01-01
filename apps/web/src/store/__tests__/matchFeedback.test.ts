import { createElement } from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HeroId } from '@mahoraga/data/types';
import { App, type AppProps } from '../../App.tsx';
import { createSyntheticWebBundle } from '../../data/fixtures/synthetic_web_bundle.ts';
import { adjustPoolWlDelta, WL_DELTA_STEP } from '../heroPool.ts';
import {
  HERO_POOL_KEY,
  LAST_MATCH_KEY,
  type KeyValueStorage,
} from '../storage.ts';
import {
  isMatchFeedbackActive,
  MATCH_FEEDBACK_TTL_MS,
  useDraftStore,
  type LastMatchRecord,
} from '../useDraftStore.ts';

const BASE_TIME_MS = Date.UTC(2027, 0, 1, 12, 0, 0);

function makeMemoryBacking(): KeyValueStorage & {
  data: Map<string, string>;
  setItemCalls: Array<[string, string]>;
  removeItemCalls: string[];
} {
  const data = new Map<string, string>();
  const setItemCalls: Array<[string, string]> = [];
  const removeItemCalls: string[] = [];
  return {
    data,
    setItemCalls,
    removeItemCalls,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      setItemCalls.push([key, value]);
      data.set(key, value);
    },
    removeItem: (key) => {
      removeItemCalls.push(key);
      data.delete(key);
    },
  };
}

function seedLastMatch(
  backing: { data: Map<string, string> },
  record: LastMatchRecord | Record<string, unknown>,
): void {
  backing.data.set(LAST_MATCH_KEY, JSON.stringify(record));
}

describe('MATCH_FEEDBACK_TTL_MS & isMatchFeedbackActive', () => {
  const bundle = createSyntheticWebBundle();

  it('defines exact 2-hour TTL in milliseconds', () => {
    expect(MATCH_FEEDBACK_TTL_MS).toBe(2 * 60 * 60 * 1000);
    expect(MATCH_FEEDBACK_TTL_MS).toBe(7_200_000);
  });

  it('accepts ages in [0, 7_200_000) and rejects >= 7_200_000, future, non-finite, unknown, and prototype hero IDs', () => {
    const lockedAtMs = BASE_TIME_MS;

    expect(isMatchFeedbackActive(null, lockedAtMs, bundle.heroes)).toBe(false);
    expect(
      isMatchFeedbackActive(
        { heroId: 'syn_ka_alpha', role: 'gold', lockedAtMs },
        lockedAtMs,
        bundle.heroes,
      ),
    ).toBe(true);
    expect(
      isMatchFeedbackActive(
        { heroId: 'syn_ka_alpha', role: 'gold', lockedAtMs },
        lockedAtMs + 7_199_000,
        bundle.heroes,
      ),
    ).toBe(true);
    expect(
      isMatchFeedbackActive(
        { heroId: 'syn_ka_alpha', role: 'gold', lockedAtMs },
        lockedAtMs + 7_199_999,
        bundle.heroes,
      ),
    ).toBe(true);

    // Exact boundary and beyond are expired.
    expect(
      isMatchFeedbackActive(
        { heroId: 'syn_ka_alpha', role: 'gold', lockedAtMs },
        lockedAtMs + 7_200_000,
        bundle.heroes,
      ),
    ).toBe(false);
    expect(
      isMatchFeedbackActive(
        { heroId: 'syn_ka_alpha', role: 'gold', lockedAtMs },
        lockedAtMs + 7_201_000,
        bundle.heroes,
      ),
    ).toBe(false);

    // Future / skewed timestamp.
    expect(
      isMatchFeedbackActive(
        { heroId: 'syn_ka_alpha', role: 'gold', lockedAtMs: lockedAtMs + 1000 },
        lockedAtMs,
        bundle.heroes,
      ),
    ).toBe(false);

    // Non-finite or negative timestamps.
    for (const badTs of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1]) {
      expect(
        isMatchFeedbackActive(
          { heroId: 'syn_ka_alpha', role: 'gold', lockedAtMs: badTs },
          lockedAtMs,
          bundle.heroes,
        ),
      ).toBe(false);
    }
    for (const badNow of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(
        isMatchFeedbackActive(
          { heroId: 'syn_ka_alpha', role: 'gold', lockedAtMs },
          badNow,
          bundle.heroes,
        ),
      ).toBe(false);
    }

    // Unknown and prototype keys (including forged own __proto__ property).
    const forgedHeroes = { ...bundle.heroes };
    Object.defineProperty(forgedHeroes, '__proto__', {
      value: bundle.heroes['syn_ka_alpha'],
      enumerable: true,
      configurable: true,
    });
    for (const badHeroId of ['unknown_hero', 'toString', 'constructor', 'prototype', '__proto__']) {
      expect(
        isMatchFeedbackActive(
          { heroId: badHeroId, role: 'gold', lockedAtMs },
          lockedAtMs + 1000,
          forgedHeroes,
        ),
      ).toBe(false);
    }
  });
});

describe('MatchFeedbackBanner & useDraftStore match feedback (slice 21)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(BASE_TIME_MS);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows banner at 119m59s (7_199_000ms) and auto-expires across the exact 2h boundary', () => {
    const bundle = createSyntheticWebBundle();
    const backing = makeMemoryBacking();
    seedLastMatch(backing, {
      heroId: 'syn_ka_alpha',
      role: 'gold',
      lockedAtMs: BASE_TIME_MS - 7_199_000,
    });

    render(createElement<AppProps>(App, { bundle, storage: backing }));

    const banner = screen.getByRole('region', { name: 'Last match feedback' });
    expect(banner.textContent).toContain('Last match (Kael-Syn):');
    expect(within(banner).getByRole('button', { name: 'Win' })).toBeTruthy();
    expect(within(banner).getByRole('button', { name: 'Loss' })).toBeTruthy();
    expect(
      within(banner).getByRole('button', { name: 'Dismiss last match feedback' }),
    ).toBeTruthy();

    // Advance across the exact 2h (7_200_000ms) boundary.
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.queryByRole('region', { name: 'Last match feedback' })).toBeNull();
  });

  it('hides banner on fresh mount at 120m00s, 120m01s, future timestamps, and unknown/prototype heroIds', () => {
    const bundle = createSyntheticWebBundle();
    const hiddenCases: Array<{ label: string; record: Record<string, unknown> }> = [
      {
        label: 'exact 120m00s',
        record: { heroId: 'syn_ka_alpha', role: 'gold', lockedAtMs: BASE_TIME_MS - 7_200_000 },
      },
      {
        label: '120m01s',
        record: { heroId: 'syn_ka_alpha', role: 'gold', lockedAtMs: BASE_TIME_MS - 7_201_000 },
      },
      {
        label: 'future timestamp',
        record: { heroId: 'syn_ka_alpha', role: 'gold', lockedAtMs: BASE_TIME_MS + 1000 },
      },
      {
        label: 'unknown hero',
        record: { heroId: 'unknown_hero', role: 'gold', lockedAtMs: BASE_TIME_MS - 1000 },
      },
      {
        label: 'toString prototype key',
        record: { heroId: 'toString', role: 'gold', lockedAtMs: BASE_TIME_MS - 1000 },
      },
      {
        label: '__proto__ prototype key',
        record: { heroId: '__proto__', role: 'gold', lockedAtMs: BASE_TIME_MS - 1000 },
      },
    ];

    for (const tc of hiddenCases) {
      const backing = makeMemoryBacking();
      seedLastMatch(backing, tc.record);
      const { unmount } = render(createElement<AppProps>(App, { bundle, storage: backing }));
      expect(
        screen.queryByRole('region', { name: 'Last match feedback' }),
        tc.label,
      ).toBeNull();
      unmount();
    }
  });

  it('writes lastMatch only on lockBlueprint, defers banner to next load, and clears stale banner on new lock', () => {
    const bundle = createSyntheticWebBundle();
    const backing = makeMemoryBacking();

    const firstMount = render(createElement<AppProps>(App, { bundle, storage: backing }));
    expect(screen.queryByRole('region', { name: 'Last match feedback' })).toBeNull();

    // Draft typing / picking / role change must NOT write LAST_MATCH_KEY.
    const search = screen.getByLabelText(/Search for/i);
    fireEvent.click(screen.getByRole('button', { name: 'Mid' }));
    fireEvent.change(search, { target: { value: 'ka1' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(backing.data.has(LAST_MATCH_KEY)).toBe(false);

    // Explicit lock persists LAST_MATCH_KEY for the next load without flashing the banner immediately.
    fireEvent.click(screen.getByRole('button', { name: 'Lock Blueprint' }));
    expect(backing.data.has(LAST_MATCH_KEY)).toBe(true);
    expect(screen.queryByRole('region', { name: 'Last match feedback' })).toBeNull();
    firstMount.unmount();

    // Remounting within 2h displays the banner for the previously locked hero.
    vi.setSystemTime(BASE_TIME_MS + 60_000);
    const secondMount = render(createElement<AppProps>(App, { bundle, storage: backing }));
    expect(
      screen.getByRole('region', { name: 'Last match feedback' }).textContent,
    ).toContain('Last match (Kael-Syn):');

    // Locking a new hero clears the stale prior banner so it cannot erase the newly persisted match.
    const search2 = screen.getByLabelText(/Search for/i);
    fireEvent.change(search2, { target: { value: 'ka2' } });
    fireEvent.keyDown(search2, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Lock Blueprint' }));
    expect(screen.queryByRole('region', { name: 'Last match feedback' })).toBeNull();
    const persistedAfterSecondLock = JSON.parse(
      backing.data.get(LAST_MATCH_KEY) ?? '{}',
    ) as LastMatchRecord;
    expect(persistedAfterSecondLock.heroId).toBe('syn_ka_beta');
    secondMount.unmount();

    // Next load after second lock shows Karo-Syn.
    vi.setSystemTime(BASE_TIME_MS + 120_000);
    render(createElement<AppProps>(App, { bundle, storage: backing }));
    expect(
      screen.getByRole('region', { name: 'Last match feedback' }).textContent,
    ).toContain('Last match (Karo-Syn):');
  });

  it('auto-adds unpooled hero as comfort with +0.03 on Win and -0.03 on Loss, clearing lastMatch', () => {
    const bundle = createSyntheticWebBundle();

    // Win on unpooled hero.
    const winBacking = makeMemoryBacking();
    seedLastMatch(winBacking, {
      heroId: 'syn_ka_alpha',
      role: 'gold',
      lockedAtMs: BASE_TIME_MS - 30_000,
    });
    const winRender = render(createElement<AppProps>(App, { bundle, storage: winBacking }));
    fireEvent.click(screen.getByRole('button', { name: 'Win' }));

    expect(screen.queryByRole('region', { name: 'Last match feedback' })).toBeNull();
    expect(winBacking.data.has(LAST_MATCH_KEY)).toBe(false);
    expect(JSON.parse(winBacking.data.get(HERO_POOL_KEY) ?? '{}')).toEqual({
      version: 1,
      entries: {
        syn_ka_alpha: { tier: 'comfort', wlDelta: 0.03 },
      },
    });
    winRender.unmount();

    // Loss on unpooled hero.
    const lossBacking = makeMemoryBacking();
    seedLastMatch(lossBacking, {
      heroId: 'syn_ka_beta',
      role: 'mid',
      lockedAtMs: BASE_TIME_MS - 30_000,
    });
    render(createElement<AppProps>(App, { bundle, storage: lossBacking }));
    fireEvent.click(screen.getByRole('button', { name: 'Loss' }));

    expect(screen.queryByRole('region', { name: 'Last match feedback' })).toBeNull();
    expect(lossBacking.data.has(LAST_MATCH_KEY)).toBe(false);
    expect(JSON.parse(lossBacking.data.get(HERO_POOL_KEY) ?? '{}')).toEqual({
      version: 1,
      entries: {
        syn_ka_beta: { tier: 'comfort', wlDelta: -0.03 },
      },
    });
  });

  it('preserves exact tier for main, unfamiliar, and muted heroes and clamps wlDelta to [-0.15, +0.15] without redundant writes', () => {
    const bundle = createSyntheticWebBundle();
    const cases: Array<{
      label: string;
      heroId: HeroId;
      tier: 'main' | 'unfamiliar' | 'muted';
      initialDelta: number;
      button: 'Win' | 'Loss';
      expectedDelta: number;
      expectPoolWrite: boolean;
    }> = [
      {
        label: 'main increments +0.03 without drift',
        heroId: 'syn_ka_alpha',
        tier: 'main',
        initialDelta: 0.06,
        button: 'Win',
        expectedDelta: 0.09,
        expectPoolWrite: true,
      },
      {
        label: 'main clamps at +0.15 and skips redundant write',
        heroId: 'syn_ka_alpha',
        tier: 'main',
        initialDelta: 0.15,
        button: 'Win',
        expectedDelta: 0.15,
        expectPoolWrite: false,
      },
      {
        label: 'unfamiliar decrements -0.03',
        heroId: 'syn_ka_beta',
        tier: 'unfamiliar',
        initialDelta: 0,
        button: 'Loss',
        expectedDelta: -0.03,
        expectPoolWrite: true,
      },
      {
        label: 'muted stays muted on Win',
        heroId: 'syn_ka_gamma',
        tier: 'muted',
        initialDelta: -0.06,
        button: 'Win',
        expectedDelta: -0.03,
        expectPoolWrite: true,
      },
      {
        label: 'muted stays muted and clamps at -0.15 without redundant write',
        heroId: 'syn_ka_gamma',
        tier: 'muted',
        initialDelta: -0.15,
        button: 'Loss',
        expectedDelta: -0.15,
        expectPoolWrite: false,
      },
    ];

    for (const tc of cases) {
      const backing = makeMemoryBacking();
      backing.data.set(
        HERO_POOL_KEY,
        JSON.stringify({
          version: 1,
          entries: {
            [tc.heroId]: { tier: tc.tier, wlDelta: tc.initialDelta },
          },
        }),
      );
      seedLastMatch(backing, {
        heroId: tc.heroId,
        role: 'gold',
        lockedAtMs: BASE_TIME_MS - 10_000,
      });

      const { unmount } = render(createElement<AppProps>(App, { bundle, storage: backing }));
      fireEvent.click(screen.getByRole('button', { name: tc.button }));

      expect(screen.queryByRole('region', { name: 'Last match feedback' }), tc.label).toBeNull();
      expect(backing.data.has(LAST_MATCH_KEY), tc.label).toBe(false);
      expect(JSON.parse(backing.data.get(HERO_POOL_KEY) ?? '{}'), tc.label).toEqual({
        version: 1,
        entries: {
          [tc.heroId]: { tier: tc.tier, wlDelta: tc.expectedDelta },
        },
      });
      const poolWrites = backing.setItemCalls.filter(([key]) => key === HERO_POOL_KEY);
      expect(poolWrites.length, tc.label).toBe(tc.expectPoolWrite ? 1 : 0);
      unmount();
    }

    // Verify adjustPoolWlDelta returns same reference when already clamped.
    const validIds = new Set<HeroId>(Object.keys(bundle.heroes));
    let pool = adjustPoolWlDelta(
      Object.create(null) as Record<HeroId, { tier: 'comfort'; wlDelta?: number }>,
      'syn_ka_alpha',
      0.15,
      validIds,
    );
    expect(adjustPoolWlDelta(pool, 'syn_ka_alpha', WL_DELTA_STEP, validIds)).toBe(pool);
    pool = adjustPoolWlDelta(pool, 'syn_ka_alpha', -0.3, validIds);
    expect(pool['syn_ka_alpha']).toEqual({ tier: 'comfort', wlDelta: -0.15 });
    expect(adjustPoolWlDelta(pool, 'syn_ka_alpha', -WL_DELTA_STEP, validIds)).toBe(pool);
  });

  it('leaves heroPool and mahoraga_hero_pool_v1 completely unchanged when Dismiss (×) is clicked', () => {
    const bundle = createSyntheticWebBundle();

    // Unpooled hero: dismiss must NOT auto-add.
    const unpooledBacking = makeMemoryBacking();
    seedLastMatch(unpooledBacking, {
      heroId: 'syn_ka_alpha',
      role: 'gold',
      lockedAtMs: BASE_TIME_MS - 10_000,
    });
    const unpooledRender = render(createElement<AppProps>(App, { bundle, storage: unpooledBacking }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss last match feedback' }));

    expect(screen.queryByRole('region', { name: 'Last match feedback' })).toBeNull();
    expect(unpooledBacking.data.has(LAST_MATCH_KEY)).toBe(false);
    expect(unpooledBacking.data.has(HERO_POOL_KEY)).toBe(false);
    expect(
      unpooledBacking.setItemCalls.filter(([key]) => key === HERO_POOL_KEY),
    ).toHaveLength(0);
    unpooledRender.unmount();

    // Pooled hero: dismiss must NOT alter tier or wlDelta.
    const pooledBacking = makeMemoryBacking();
    const initialPoolJson = JSON.stringify({
      version: 1,
      entries: {
        syn_ka_beta: { tier: 'muted', wlDelta: -0.06 },
      },
    });
    pooledBacking.data.set(HERO_POOL_KEY, initialPoolJson);
    seedLastMatch(pooledBacking, {
      heroId: 'syn_ka_beta',
      role: 'mid',
      lockedAtMs: BASE_TIME_MS - 10_000,
    });
    render(createElement<AppProps>(App, { bundle, storage: pooledBacking }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss last match feedback' }));

    expect(screen.queryByRole('region', { name: 'Last match feedback' })).toBeNull();
    expect(pooledBacking.data.has(LAST_MATCH_KEY)).toBe(false);
    expect(pooledBacking.data.get(HERO_POOL_KEY)).toBe(initialPoolJson);
    expect(
      pooledBacking.setItemCalls.filter(([key]) => key === HERO_POOL_KEY),
    ).toHaveLength(0);
  });

  it('guards recordMatchFeedback when pendingFeedback expires before click', () => {
    const bundle = createSyntheticWebBundle();
    const backing = makeMemoryBacking();
    let clock = BASE_TIME_MS;
    seedLastMatch(backing, {
      heroId: 'syn_ka_alpha',
      role: 'gold',
      lockedAtMs: BASE_TIME_MS - 7_199_000,
    });

    const { result } = renderHook(() =>
      useDraftStore({ bundle, storage: backing, now: () => clock }),
    );
    expect(result.current.pendingFeedback?.heroId).toBe('syn_ka_alpha');

    // Jump clock past 2h without firing the timeout.
    clock = BASE_TIME_MS + 1000;
    let recorded = true;
    act(() => {
      recorded = result.current.recordMatchFeedback('win');
    });

    expect(recorded).toBe(false);
    expect(result.current.pendingFeedback).toBeNull();
    expect(Object.keys(result.current.heroPool)).toEqual([]);
    expect(backing.data.has(HERO_POOL_KEY)).toBe(false);
    expect(backing.data.has(LAST_MATCH_KEY)).toBe(true);
  });

  it('never steals focus on mount and does not intercept /, 1-4, Backspace, Ctrl+Z, Ctrl+Enter, or L', () => {
    const bundle = createSyntheticWebBundle();
    const backing = makeMemoryBacking();
    seedLastMatch(backing, {
      heroId: 'syn_ka_alpha',
      role: 'gold',
      lockedAtMs: BASE_TIME_MS - 5000,
    });

    render(createElement<AppProps>(App, { bundle, storage: backing }));
    const banner = screen.getByRole('region', { name: 'Last match feedback' });
    const winBtn = within(banner).getByRole('button', { name: 'Win' });
    const searchInput = screen.getByLabelText(/Search for/i) as HTMLInputElement;

    // No auto-focus on mount.
    expect(banner.contains(document.activeElement)).toBe(false);
    expect(document.activeElement).toBe(document.body);

    // `/` focuses search input even when a banner button currently has focus.
    winBtn.focus();
    expect(document.activeElement).toBe(winBtn);
    fireEvent.keyDown(winBtn, { key: '/' });
    expect(document.activeElement).toBe(searchInput);

    // `1`-`4`, `Backspace`, `Ctrl+Z`, `L`, and `Ctrl+Enter` all work while banner stays visible.
    fireEvent.change(searchInput, { target: { value: 'ka' } });
    fireEvent.keyDown(searchInput, { key: '1' });
    expect(document.querySelector('[data-slot-label="Your Hero"]')?.textContent).toContain('Kael-Syn');

    fireEvent.change(searchInput, { target: { value: 'ka' } });
    fireEvent.keyDown(searchInput, { key: '1' });
    expect(document.querySelector('[data-slot-label="Enemy 1"]')?.textContent).toContain('Karo-Syn');

    fireEvent.keyDown(searchInput, { key: 'Backspace' });
    expect(document.querySelector('[data-slot-label="Enemy 1"]')?.textContent).toContain('Empty');

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(document.querySelector('[data-slot-label="Enemy 1"]')?.textContent).toContain('Karo-Syn');

    winBtn.focus();
    fireEvent.keyDown(winBtn, { key: 'l' });
    expect(
      document.querySelector('[data-slot-label="Enemy 1"] .lane-badge--explicit')?.textContent,
    ).toBe('explicit');

    fireEvent.keyDown(winBtn, { key: 'Enter', ctrlKey: true });
    expect(
      screen.getByRole('region', { name: 'Blueprint Card' }).getAttribute('data-phase'),
    ).toBe('locked');
    // Banner cleared on new lock so newly locked lastMatch stays intact for next load.
    expect(screen.queryByRole('region', { name: 'Last match feedback' })).toBeNull();
  });

  it('surfaces storage-banner when removeItem fails during match feedback dismiss', () => {
    const bundle = createSyntheticWebBundle();
    const backing = makeMemoryBacking();
    seedLastMatch(backing, {
      heroId: 'syn_ka_alpha',
      role: 'gold',
      lockedAtMs: BASE_TIME_MS - 5000,
    });
    backing.removeItem = () => {
      const err = new Error('Storage denied');
      err.name = 'SecurityError';
      throw err;
    };

    render(createElement<AppProps>(App, { bundle, storage: backing }));
    expect(document.querySelector('.storage-banner')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss last match feedback' }));
    expect(screen.queryByRole('region', { name: 'Last match feedback' })).toBeNull();
    expect(document.querySelector('.storage-banner')).not.toBeNull();
  });
});
