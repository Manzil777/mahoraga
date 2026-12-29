import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DataBundle, Role, RuleEntry } from '@mahoraga/data/types';
import { generateThreatRules, mutateBuild } from '@mahoraga/engine';
import { createSyntheticWebBundle } from '../../data/fixtures/synthetic_web_bundle.ts';
import {
  computeTelemetrySummary,
  computeTelemetryUndoRate,
  exportTelemetryJson,
  readTelemetryEnabled,
  readTelemetryEntries,
  recordTelemetryLock,
  TELEMETRY_ENABLED_KEY,
  TELEMETRY_ENTRIES_KEY,
  toUtcDayBucket,
  writeTelemetryEnabled,
} from '../telemetry.ts';
import {
  createSafeStorage,
  LAST_MATCH_KEY,
  MAX_RECENT_HEROES,
  pushRecentHero,
  readRecentHeroes,
  RECENT_HEROES_KEY,
  type KeyValueStorage,
} from '../storage.ts';
import { resolveLaneOpponent, useDraftStore } from '../useDraftStore.ts';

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

describe('storage', () => {
  it('reads and writes normally when backing storage succeeds', () => {
    const backing = makeMemoryBacking();
    const storage = createSafeStorage(backing);

    expect(storage.isFallback()).toBe(false);
    storage.setItem('k', 'v');
    expect(storage.getItem('k')).toBe('v');
    storage.removeItem('k');
    expect(storage.getItem('k')).toBeNull();
    expect(storage.isFallback()).toBe(false);
  });

  it('degrades to in-memory Map on QuotaExceededError during setItem', () => {
    const backing = makeMemoryBacking();
    backing.data.set('k', 'old');
    backing.setItem = () => {
      const err = new Error('Quota exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    };

    const storage = createSafeStorage(backing);
    expect(storage.getItem('k')).toBe('old');
    expect(storage.isFallback()).toBe(false);

    expect(() => storage.setItem('k', 'new')).not.toThrow();
    expect(storage.isFallback()).toBe(true);
    expect(storage.getItem('k')).toBe('new');

    storage.removeItem('k');
    expect(storage.getItem('k')).toBeNull();
  });

  it('degrades to in-memory Map on SecurityError during getItem', () => {
    const backing: KeyValueStorage = {
      getItem: () => {
        const err = new Error('Access denied');
        err.name = 'SecurityError';
        throw err;
      },
      setItem: () => {},
      removeItem: () => {},
    };

    const storage = createSafeStorage(backing);
    expect(storage.getItem('k')).toBeNull();
    expect(storage.isFallback()).toBe(true);

    storage.setItem('k', 'in-mem');
    expect(storage.getItem('k')).toBe('in-mem');
  });

  it('degrades cleanly when reading localStorage getter throws SecurityError', () => {
    const storage = createSafeStorage(() => {
      const err = new Error('Blocked by Safari private mode');
      err.name = 'SecurityError';
      throw err;
    });

    expect(storage.getItem('k')).toBeNull();
    expect(storage.isFallback()).toBe(true);
    expect(() => storage.setItem('k', 'safe')).not.toThrow();
    expect(storage.getItem('k')).toBe('safe');
  });

  it('falls back when backing storage lacks removeItem and removeItem is called', () => {
    const data = new Map<string, string>();
    const storage = createSafeStorage({
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => {
        data.set(key, value);
      },
    });

    storage.setItem('k', 'val');
    expect(storage.isFallback()).toBe(false);
    storage.removeItem('k');
    expect(storage.isFallback()).toBe(true);
    expect(storage.getItem('k')).toBeNull();
  });

  it('maintains mahoraga_recent_v1 as a deduplicated bounded LRU list', () => {
    const storage = createSafeStorage(makeMemoryBacking());

    expect(MAX_RECENT_HEROES).toBe(10);
    expect(readRecentHeroes(storage)).toEqual([]);

    for (let i = 1; i <= 12; i += 1) {
      pushRecentHero(storage, `hero_${i}`);
    }

    expect(readRecentHeroes(storage)).toEqual([
      'hero_12',
      'hero_11',
      'hero_10',
      'hero_9',
      'hero_8',
      'hero_7',
      'hero_6',
      'hero_5',
      'hero_4',
      'hero_3',
    ]);

    pushRecentHero(storage, 'hero_7');
    expect(readRecentHeroes(storage)).toEqual([
      'hero_7',
      'hero_12',
      'hero_11',
      'hero_10',
      'hero_9',
      'hero_8',
      'hero_6',
      'hero_5',
      'hero_4',
      'hero_3',
    ]);
  });

  it('ignores malformed JSON, empty strings, and prototype keys in mahoraga_recent_v1', () => {
    const backing = makeMemoryBacking();
    const storage = createSafeStorage(backing);

    backing.data.set(RECENT_HEROES_KEY, '{not valid json');
    expect(readRecentHeroes(storage)).toEqual([]);

    backing.data.set(
      RECENT_HEROES_KEY,
      JSON.stringify([
        '__proto__',
        'constructor',
        'prototype',
        '',
        '   ',
        42,
        null,
        'syn_ka_alpha',
        'syn_ka_alpha',
        '  syn_ka_beta  ',
      ]),
    );
    expect(readRecentHeroes(storage)).toEqual(['syn_ka_alpha', 'syn_ka_beta']);

    expect(pushRecentHero(storage, '__proto__')).toEqual([
      'syn_ka_alpha',
      'syn_ka_beta',
    ]);
    expect(pushRecentHero(storage, 'constructor')).toEqual([
      'syn_ka_alpha',
      'syn_ka_beta',
    ]);
    expect(pushRecentHero(storage, 'prototype')).toEqual([
      'syn_ka_alpha',
      'syn_ka_beta',
    ]);
    expect(pushRecentHero(storage, '   ')).toEqual([
      'syn_ka_alpha',
      'syn_ka_beta',
    ]);
  });
});

describe('telemetry', () => {
  it('defaults enabled to false and treats recordTelemetryLock as a no-op when disabled', () => {
    const backing = makeMemoryBacking();
    const storage = createSafeStorage(backing);

    expect(readTelemetryEnabled(storage)).toBe(false);
    const result = recordTelemetryLock(storage, {
      nowMs: Date.UTC(2026, 11, 29, 23, 59, 59),
      lockDurationMs: 4200,
      selectionCount: 6,
      undoCount: 1,
    });

    expect(result).toEqual([]);
    expect(backing.data.has(TELEMETRY_ENTRIES_KEY)).toBe(false);

    backing.data.set(TELEMETRY_ENABLED_KEY, 'yes');
    expect(readTelemetryEnabled(storage)).toBe(false);
  });

  it('persists exact 6-key UTC dayBucket entries without timestamps when enabled', () => {
    const backing = makeMemoryBacking();
    const storage = createSafeStorage(backing);

    writeTelemetryEnabled(storage, true);
    expect(readTelemetryEnabled(storage)).toBe(true);

    const entries = recordTelemetryLock(storage, {
      nowMs: Date.UTC(2026, 11, 29, 23, 59, 59),
      lockDurationMs: 4200.6,
      selectionCount: 6,
      undoCount: 1,
    });

    expect(toUtcDayBucket(Date.UTC(2026, 11, 29, 23, 59, 59))).toBe('2026-12-29');
    expect(entries).toEqual([
      {
        dayBucket: '2026-12-29',
        mode: 'fast',
        lockDurationMs: 4201,
        selectionCount: 6,
        undoCount: 1,
        exportedPng: false,
      },
    ]);

    const rawStored = JSON.parse(
      backing.data.get(TELEMETRY_ENTRIES_KEY) ?? '[]',
    ) as Record<string, unknown>[];
    expect(Object.keys(rawStored[0] ?? {}).sort()).toEqual([
      'dayBucket',
      'exportedPng',
      'lockDurationMs',
      'mode',
      'selectionCount',
      'undoCount',
    ]);
  });

  it('strips unexpected fields and drops invalid entries when reading storage', () => {
    const backing = makeMemoryBacking();
    const storage = createSafeStorage(backing);

    backing.data.set(
      TELEMETRY_ENTRIES_KEY,
      JSON.stringify([
        {
          dayBucket: '2026-12-29',
          mode: 'full',
          lockDurationMs: 3000,
          selectionCount: 5,
          undoCount: 0,
          exportedPng: true,
          timestamp: 1798588799000,
          userId: 'should-be-stripped',
        },
        {
          dayBucket: '2026-02-30',
          mode: 'fast',
          lockDurationMs: 1000,
          selectionCount: 2,
          undoCount: 0,
          exportedPng: false,
        },
        {
          dayBucket: '2026-12-29T12:00:00Z',
          mode: 'fast',
          lockDurationMs: 1000,
          selectionCount: 2,
          undoCount: 0,
          exportedPng: false,
        },
        {
          dayBucket: '2026-12-29',
          mode: 'invalid',
          lockDurationMs: 1000,
          selectionCount: 2,
          undoCount: 0,
          exportedPng: false,
        },
        {
          dayBucket: '2026-12-29',
          mode: 'fast',
          lockDurationMs: -1,
          selectionCount: 2,
          undoCount: 0,
          exportedPng: false,
        },
      ]),
    );

    const entries = readTelemetryEntries(storage);
    expect(entries).toEqual([
      {
        dayBucket: '2026-12-29',
        mode: 'full',
        lockDurationMs: 3000,
        selectionCount: 5,
        undoCount: 0,
        exportedPng: true,
      },
    ]);
    expect(Object.keys(entries[0] ?? {}).sort()).toEqual([
      'dayBucket',
      'exportedPng',
      'lockDurationMs',
      'mode',
      'selectionCount',
      'undoCount',
    ]);
  });

  it('computes exact undo rate, summary metrics, and local-only JSON export', () => {
    expect(computeTelemetryUndoRate([])).toBe(0);
    expect(
      computeTelemetrySummary([]),
    ).toEqual({
      totalLocks: 0,
      totalSelections: 0,
      totalUndos: 0,
      undoErrorRate: 0,
      runsWithUndoRatio: 0,
      medianLockDurationMs: 0,
    });

    const entries = [
      {
        dayBucket: '2026-12-28',
        mode: 'fast' as const,
        lockDurationMs: 5000,
        selectionCount: 6,
        undoCount: 0,
        exportedPng: false,
      },
      {
        dayBucket: '2026-12-29',
        mode: 'fast' as const,
        lockDurationMs: 3000,
        selectionCount: 4,
        undoCount: 2,
        exportedPng: true,
      },
    ];

    expect(computeTelemetryUndoRate(entries)).toBe(0.2);
    expect(computeTelemetrySummary(entries)).toEqual({
      totalLocks: 2,
      totalSelections: 10,
      totalUndos: 2,
      undoErrorRate: 0.2,
      runsWithUndoRatio: 0.5,
      medianLockDurationMs: 4000,
    });

    const exported = JSON.parse(exportTelemetryJson(entries)) as {
      version: number;
      summary: ReturnType<typeof computeTelemetrySummary>;
      entries: typeof entries;
    };
    expect(exported.version).toBe(1);
    expect(exported.summary.undoErrorRate).toBe(0.2);
    expect(exported.entries).toEqual(entries);
  });
});

function makeLaneTestBundle(): DataBundle {
  const base = createSyntheticWebBundle();
  const alpha = base.heroes['syn_ka_alpha'];
  const beta = base.heroes['syn_ka_beta'];
  const gamma = base.heroes['syn_ka_gamma'];
  if (!alpha || !beta || !gamma) {
    throw new Error('Missing expected synthetic heroes');
  }
  return {
    ...base,
    heroes: {
      ...base.heroes,
      syn_secondary_a: {
        ...beta,
        id: 'syn_secondary_a',
        name: 'SecA-Syn',
        lanePositions: ['mid', 'gold'],
      },
      syn_primary_z: {
        ...alpha,
        id: 'syn_primary_z',
        name: 'PriZ-Syn',
        lanePositions: ['gold', 'mid'],
      },
      syn_primary_b: {
        ...alpha,
        id: 'syn_primary_b',
        name: 'PriB-Syn',
        lanePositions: ['gold', 'exp'],
      },
      syn_secondary_c: {
        ...gamma,
        id: 'syn_secondary_c',
        name: 'SecC-Syn',
        lanePositions: ['jungle', 'gold'],
      },
    },
  };
}

describe('resolveLaneOpponent', () => {
  it('prefers explicit lane opponent when present in enemies, else primary role then secondary with lexical tie-break', () => {
    const bundle = makeLaneTestBundle();

    // Primary beats secondary even when secondary is lexically earlier.
    expect(
      resolveLaneOpponent(
        'gold',
        ['syn_secondary_a', 'syn_primary_z'],
        null,
        bundle,
      ),
    ).toEqual({ laneOpponentId: 'syn_primary_z', source: 'inferred' });

    // Lexical tie-break across multiple primary matches (permutation invariant).
    expect(
      resolveLaneOpponent(
        'gold',
        ['syn_primary_z', 'syn_primary_b', 'syn_secondary_a'],
        null,
        bundle,
      ),
    ).toEqual({ laneOpponentId: 'syn_primary_b', source: 'inferred' });
    expect(
      resolveLaneOpponent(
        'gold',
        ['syn_secondary_a', 'syn_primary_b', 'syn_primary_z'],
        null,
        bundle,
      ),
    ).toEqual({ laneOpponentId: 'syn_primary_b', source: 'inferred' });

    // Falls back to secondary lanePositions lexically when no primary matches.
    expect(
      resolveLaneOpponent(
        'gold',
        ['syn_secondary_c', 'syn_secondary_a'],
        null,
        bundle,
      ),
    ).toEqual({ laneOpponentId: 'syn_secondary_a', source: 'inferred' });

    // Explicit override wins when present in enemyIds.
    expect(
      resolveLaneOpponent(
        'gold',
        ['syn_primary_b', 'syn_secondary_a'],
        'syn_secondary_a',
        bundle,
      ),
    ).toEqual({ laneOpponentId: 'syn_secondary_a', source: 'explicit' });

    // Explicit override ignored when absent from enemyIds.
    expect(
      resolveLaneOpponent(
        'gold',
        ['syn_primary_b'],
        'syn_secondary_a',
        bundle,
      ),
    ).toEqual({ laneOpponentId: 'syn_primary_b', source: 'inferred' });

    // Returns null when no enemy matches role.
    expect(
      resolveLaneOpponent('roam', ['syn_primary_b'], null, bundle),
    ).toEqual({ laneOpponentId: null, source: null });
  });

  it('agrees with generateThreatRules lane_opponent matchedEnemyIds[0] across precedence, permutations, explicit, prototype, and no-match cases', () => {
    const base = makeLaneTestBundle();
    const laneRule: RuleEntry = {
      id: 'syn_parity_lane',
      topicKey: 'parity_lane',
      precedence: 'lane_opponent',
      priority: 999,
      templateWhenBuilt: 'Lane check',
    };
    const bundle: DataBundle = {
      ...base,
      rules: {
        ...base.rules,
        rules: [laneRule, ...base.rules.rules],
      },
    };

    const cases: readonly {
      label: string;
      role: Role;
      enemyIds: string[];
      explicitLaneOpponentId: string | null;
      expected: string | null;
    }[] = [
      {
        label: 'primary beats secondary',
        role: 'gold',
        enemyIds: ['syn_secondary_a', 'syn_primary_z'],
        explicitLaneOpponentId: null,
        expected: 'syn_primary_z',
      },
      {
        label: 'lexical tie-break permutation A',
        role: 'gold',
        enemyIds: ['syn_primary_z', 'syn_primary_b', 'syn_secondary_a'],
        explicitLaneOpponentId: null,
        expected: 'syn_primary_b',
      },
      {
        label: 'lexical tie-break permutation B',
        role: 'gold',
        enemyIds: ['syn_secondary_a', 'syn_primary_b', 'syn_primary_z'],
        explicitLaneOpponentId: null,
        expected: 'syn_primary_b',
      },
      {
        label: 'secondary fallback',
        role: 'gold',
        enemyIds: ['syn_secondary_c', 'syn_secondary_a'],
        explicitLaneOpponentId: null,
        expected: 'syn_secondary_a',
      },
      {
        label: 'explicit valid laneOpponentId',
        role: 'gold',
        enemyIds: ['syn_primary_b', 'syn_secondary_a'],
        explicitLaneOpponentId: 'syn_secondary_a',
        expected: 'syn_secondary_a',
      },
      {
        label: 'explicit absent laneOpponentId',
        role: 'gold',
        enemyIds: ['syn_primary_b'],
        explicitLaneOpponentId: 'syn_secondary_a',
        expected: 'syn_primary_b',
      },
      {
        label: 'explicit prototype key (__proto__)',
        role: 'gold',
        enemyIds: ['syn_primary_b', 'syn_secondary_a'],
        explicitLaneOpponentId: '__proto__',
        expected: 'syn_primary_b',
      },
      {
        label: 'no-match',
        role: 'roam',
        enemyIds: ['syn_primary_b'],
        explicitLaneOpponentId: null,
        expected: null,
      },
    ];

    for (const tc of cases) {
      const storeResolved = resolveLaneOpponent(
        tc.role,
        tc.enemyIds,
        tc.explicitLaneOpponentId,
        bundle,
      );
      const input = {
        heroId: 'syn_ka_alpha',
        role: tc.role,
        enemyIds: tc.enemyIds,
        ...(tc.explicitLaneOpponentId !== null
          ? { laneOpponentId: tc.explicitLaneOpponentId }
          : {}),
      };
      const build = mutateBuild(input, bundle);
      const threat = generateThreatRules(input, build, bundle);
      const emittedLaneRule = threat.rules.find(
        (rule) => rule.id === 'syn_parity_lane',
      );
      const engineLaneOpponent = emittedLaneRule?.matchedEnemyIds[0] ?? null;

      expect(storeResolved.laneOpponentId, tc.label).toBe(tc.expected);
      expect(engineLaneOpponent, tc.label).toBe(tc.expected);
      expect(storeResolved.laneOpponentId, tc.label).toBe(engineLaneOpponent);
    }
  });
});

describe('useDraftStore', () => {
  it('supports role changes, auto-advancing selections, duplicate rejection, and unknown/prototype rejection', () => {
    const bundle = createSyntheticWebBundle();
    const backing = makeMemoryBacking();
    const { result } = renderHook(() =>
      useDraftStore({ bundle, storage: backing }),
    );

    expect(result.current.phase).toBe('draft');
    expect(result.current.role).toBe('gold');
    expect(result.current.activeSlot).toEqual({ kind: 'hero' });
    expect(result.current.telemetryEnabled).toBe(false);
    expect(result.current.storageFallback).toBe(false);

    // Reject unknown and prototype keys safely.
    act(() => {
      expect(result.current.selectHeroForActiveSlot('does_not_exist')).toBe(
        false,
      );
      expect(result.current.selectHeroForActiveSlot('__proto__')).toBe(false);
      expect(result.current.selectHeroForActiveSlot('constructor')).toBe(false);
      expect(result.current.selectHeroForActiveSlot('prototype')).toBe(false);
    });
    expect(result.current.heroId).toBeNull();
    expect(result.current.selectionCount).toBe(0);

    // Select hero -> auto-advances to enemy 0.
    act(() => {
      result.current.setRole('mid');
      expect(result.current.selectHeroForActiveSlot('syn_ka_beta')).toBe(true);
    });
    expect(result.current.role).toBe('mid');
    expect(result.current.heroId).toBe('syn_ka_beta');
    expect(result.current.activeSlot).toEqual({ kind: 'enemy', index: 0 });
    expect(result.current.selectionCount).toBe(1);
    expect(result.current.recentHeroIds).toEqual(['syn_ka_beta']);

    // Duplicate against own hero is rejected.
    act(() => {
      expect(result.current.selectHeroForActiveSlot('syn_ka_beta')).toBe(false);
    });
    expect(result.current.enemyIds).toEqual([]);
    expect(result.current.selectionCount).toBe(1);

    // Pick enemy 0 -> auto-advances to enemy 1; duplicate across enemies rejected.
    act(() => {
      expect(result.current.selectHeroForActiveSlot('syn_ka_alpha')).toBe(true);
      expect(result.current.selectHeroForActiveSlot('syn_ka_alpha')).toBe(
        false,
      );
      expect(
        result.current.selectHeroForActiveSlot('syn_ka_gamma', {
          autoAdvance: false,
        }),
      ).toBe(true);
    });
    expect(result.current.enemies).toEqual([
      'syn_ka_alpha',
      'syn_ka_gamma',
      null,
      null,
      null,
    ]);
    expect(result.current.activeSlot).toEqual({ kind: 'enemy', index: 1 });
    expect(result.current.selectionCount).toBe(3);
    expect(result.current.recentHeroIds).toEqual([
      'syn_ka_gamma',
      'syn_ka_alpha',
      'syn_ka_beta',
    ]);
  });

  it('tracks inferred vs explicit laneOpponentId and clears explicit override when replaced or cleared', () => {
    const bundle = makeLaneTestBundle();
    const backing = makeMemoryBacking();
    const { result } = renderHook(() =>
      useDraftStore({ bundle, initialRole: 'gold', storage: backing }),
    );

    act(() => {
      result.current.selectHeroForActiveSlot('syn_ka_alpha');
      result.current.selectHeroForActiveSlot('syn_secondary_a');
      result.current.selectHeroForActiveSlot('syn_primary_z');
    });

    expect(result.current.laneOpponentId).toBe('syn_primary_z');
    expect(result.current.laneOpponentSource).toBe('inferred');

    // Toggle explicit override onto secondary enemy, then toggle back to inferred.
    act(() => {
      result.current.toggleLaneOpponent('syn_secondary_a');
    });
    expect(result.current.explicitLaneOpponentId).toBe('syn_secondary_a');
    expect(result.current.laneOpponentId).toBe('syn_secondary_a');
    expect(result.current.laneOpponentSource).toBe('explicit');

    act(() => {
      result.current.toggleLaneOpponent('syn_secondary_a');
    });
    expect(result.current.explicitLaneOpponentId).toBeNull();
    expect(result.current.laneOpponentId).toBe('syn_primary_z');
    expect(result.current.laneOpponentSource).toBe('inferred');

    // Re-tag explicit enemy, then replace that slot -> explicit override clears.
    act(() => {
      result.current.toggleLaneOpponent('syn_secondary_a');
      result.current.setActiveSlot({ kind: 'enemy', index: 0 });
      result.current.selectHeroForActiveSlot('syn_ka_gamma');
    });
    expect(result.current.explicitLaneOpponentId).toBeNull();
    expect(result.current.laneOpponentId).toBe('syn_primary_z');
    expect(result.current.laneOpponentSource).toBe('inferred');

    // Re-tag primary_z, then clear its slot -> explicit override clears.
    act(() => {
      result.current.toggleLaneOpponent('syn_primary_z');
      result.current.clearSlot({ kind: 'enemy', index: 1 });
    });
    expect(result.current.explicitLaneOpponentId).toBeNull();
    expect(result.current.laneOpponentId).toBeNull();
    expect(result.current.laneOpponentSource).toBeNull();
    expect(result.current.activeSlot).toEqual({ kind: 'enemy', index: 1 });
  });

  it('supports popPreviousSlot and undo with monotonically incrementing undoCount', () => {
    const bundle = createSyntheticWebBundle();
    const backing = makeMemoryBacking();
    const { result } = renderHook(() =>
      useDraftStore({ bundle, storage: backing }),
    );

    // Empty undo and popPreviousSlot are no-ops.
    act(() => {
      expect(result.current.undo()).toBe(false);
      expect(result.current.popPreviousSlot()).toBe(false);
    });
    expect(result.current.undoCount).toBe(0);
    expect(result.current.canUndo).toBe(false);

    act(() => {
      result.current.selectHeroForActiveSlot('syn_ka_alpha');
      result.current.selectHeroForActiveSlot('syn_ka_beta');
      result.current.selectHeroForActiveSlot('syn_ka_gamma');
    });
    expect(result.current.activeSlot).toEqual({ kind: 'enemy', index: 2 });
    expect(result.current.selectionCount).toBe(3);
    expect(result.current.canUndo).toBe(true);

    // Backspace pops enemy 1 (syn_ka_gamma) and focuses it.
    act(() => {
      expect(result.current.popPreviousSlot()).toBe(true);
    });
    expect(result.current.enemies).toEqual([
      'syn_ka_beta',
      null,
      null,
      null,
      null,
    ]);
    expect(result.current.activeSlot).toEqual({ kind: 'enemy', index: 1 });
    expect(result.current.undoCount).toBe(1);

    // Ctrl+Z restores enemy 1 (syn_ka_gamma) and keeps undoCount monotonically rising.
    act(() => {
      expect(result.current.undo()).toBe(true);
    });
    expect(result.current.enemies).toEqual([
      'syn_ka_beta',
      'syn_ka_gamma',
      null,
      null,
      null,
    ]);
    expect(result.current.activeSlot).toEqual({ kind: 'enemy', index: 2 });
    expect(result.current.undoCount).toBe(2);
    expect(result.current.selectionCount).toBe(3);
  });

  it('writes lastMatch and telemetry only on explicit lockBlueprint, stays idempotent while locked, and preserves history on resetDraft', () => {
    const bundle = createSyntheticWebBundle();
    const backing = makeMemoryBacking();
    let clock = Date.UTC(2026, 11, 29, 10, 0, 0);
    const { result } = renderHook(() =>
      useDraftStore({
        bundle,
        initialRole: 'gold',
        storage: backing,
        now: () => clock,
      }),
    );

    // Cannot lock without a selected hero.
    act(() => {
      expect(result.current.lockBlueprint()).toBe(false);
    });
    expect(result.current.phase).toBe('draft');
    expect(backing.data.has(LAST_MATCH_KEY)).toBe(false);
    expect(backing.data.has(TELEMETRY_ENTRIES_KEY)).toBe(false);

    // Opt in to local telemetry.
    act(() => {
      result.current.setTelemetryEnabled(true);
    });
    expect(result.current.telemetryEnabled).toBe(true);
    expect(backing.data.get(TELEMETRY_ENABLED_KEY)).toBe('true');

    // Transient draft actions must NOT persist lastMatch or telemetry.
    clock += 1500;
    act(() => {
      result.current.selectHeroForActiveSlot('syn_ka_alpha');
      result.current.setRole('mid');
      result.current.selectHeroForActiveSlot('syn_ka_beta');
      result.current.popPreviousSlot();
      result.current.selectHeroForActiveSlot('syn_ka_gamma');
    });
    expect(result.current.lastMatch).toBeNull();
    expect(backing.data.has(LAST_MATCH_KEY)).toBe(false);
    expect(backing.data.has(TELEMETRY_ENTRIES_KEY)).toBe(false);

    // Explicit lock writes lastMatch and exactly 1 telemetry entry.
    clock += 2750; // Total elapsed: 4250ms
    act(() => {
      expect(result.current.lockBlueprint()).toBe(true);
      // Repeated lock while locked is idempotent.
      expect(result.current.lockBlueprint()).toBe(false);
      // Mutations while locked are ignored.
      result.current.setRole('exp');
      expect(result.current.selectHeroForActiveSlot('syn_ka_delta')).toBe(
        false,
      );
      expect(result.current.undo()).toBe(false);
      expect(result.current.popPreviousSlot()).toBe(false);
    });

    expect(result.current.phase).toBe('locked');
    expect(result.current.role).toBe('mid');
    expect(result.current.lastMatch).toEqual({
      heroId: 'syn_ka_alpha',
      role: 'mid',
      lockedAtMs: clock,
    });
    expect(result.current.telemetryEntries).toEqual([
      {
        dayBucket: '2026-12-29',
        mode: 'fast',
        lockDurationMs: 4250,
        selectionCount: 3,
        undoCount: 1,
        exportedPng: false,
      },
    ]);

    const exported = JSON.parse(result.current.exportTelemetry()) as {
      version: number;
      summary: { totalLocks: number; undoErrorRate: number };
      entries: unknown[];
    };
    expect(exported.version).toBe(1);
    expect(exported.summary.totalLocks).toBe(1);
    expect(exported.summary.undoErrorRate).toBeCloseTo(1 / 3);
    expect(exported.entries).toHaveLength(1);

    // unlockDraft re-opens editing without wiping state or writing telemetry.
    act(() => {
      result.current.unlockDraft();
    });
    expect(result.current.phase).toBe('draft');
    expect(result.current.heroId).toBe('syn_ka_alpha');
    expect(result.current.telemetryEntries).toHaveLength(1);

    // resetDraft clears active draft & counters while preserving recentHeroIds, lastMatch, and telemetry.
    clock += 10000;
    act(() => {
      result.current.resetDraft();
    });
    expect(result.current.heroId).toBeNull();
    expect(result.current.enemyIds).toEqual([]);
    expect(result.current.role).toBe('gold');
    expect(result.current.selectionCount).toBe(0);
    expect(result.current.undoCount).toBe(0);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.recentHeroIds).toEqual([
      'syn_ka_gamma',
      'syn_ka_beta',
      'syn_ka_alpha',
    ]);
    expect(result.current.lastMatch).not.toBeNull();
    expect(result.current.telemetryEntries).toHaveLength(1);
  });

  it('surfaces storageFallback reactively when injected storage throws QuotaExceededError or SecurityError', () => {
    const bundle = createSyntheticWebBundle();

    // Case 1: SecurityError on initial mount read.
    const throwingReadStorage: KeyValueStorage = {
      getItem: () => {
        const err = new Error('Blocked');
        err.name = 'SecurityError';
        throw err;
      },
      setItem: () => {},
      removeItem: () => {},
    };
    const securityHook = renderHook(() =>
      useDraftStore({ bundle, storage: throwingReadStorage }),
    );
    expect(securityHook.result.current.storageFallback).toBe(true);

    // Case 2: QuotaExceededError later during selection write.
    const quotaBacking = makeMemoryBacking();
    quotaBacking.setItem = () => {
      const err = new Error('Quota full');
      err.name = 'QuotaExceededError';
      throw err;
    };
    const quotaHook = renderHook(() =>
      useDraftStore({ bundle, storage: quotaBacking }),
    );
    expect(quotaHook.result.current.storageFallback).toBe(false);

    act(() => {
      expect(quotaHook.result.current.selectHeroForActiveSlot('syn_ka_alpha')).toBe(
        true,
      );
    });
    expect(quotaHook.result.current.storageFallback).toBe(true);
    expect(quotaHook.result.current.recentHeroIds).toEqual(['syn_ka_alpha']);
  });

  it('hydrates valid lastMatch and ignores corrupted or forbidden lastMatch payloads', () => {
    const bundle = createSyntheticWebBundle();

    const validBacking = makeMemoryBacking();
    validBacking.data.set(
      LAST_MATCH_KEY,
      JSON.stringify({ heroId: 'syn_ka_alpha', role: 'gold', lockedAtMs: 1234 }),
    );
    const validHook = renderHook(() =>
      useDraftStore({ bundle, storage: validBacking }),
    );
    expect(validHook.result.current.lastMatch).toEqual({
      heroId: 'syn_ka_alpha',
      role: 'gold',
      lockedAtMs: 1234,
    });

    const badBacking = makeMemoryBacking();
    badBacking.data.set(
      LAST_MATCH_KEY,
      JSON.stringify({ heroId: '__proto__', role: 'gold', lockedAtMs: 1234 }),
    );
    const badHook = renderHook(() =>
      useDraftStore({ bundle, storage: badBacking }),
    );
    expect(badHook.result.current.lastMatch).toBeNull();
  });

  it('handles clearSlot on empty slots, setRole undo, and popPreviousSlot wrapping from slot 0', () => {
    const bundle = createSyntheticWebBundle();
    const backing = makeMemoryBacking();
    const { result } = renderHook(() =>
      useDraftStore({ bundle, initialRole: 'gold', storage: backing }),
    );

    act(() => {
      result.current.clearSlot({ kind: 'enemy', index: 3 });
    });
    expect(result.current.activeSlot).toEqual({ kind: 'enemy', index: 3 });
    expect(result.current.canUndo).toBe(false);

    act(() => {
      result.current.setRole('roam');
      result.current.setActiveSlot({ kind: 'hero' });
      result.current.selectHeroForActiveSlot('syn_ka_alpha');
      result.current.selectHeroForActiveSlot('syn_ka_beta');
      result.current.setActiveSlot({ kind: 'hero' });
    });

    // From filled slot 0, nothing precedes it so popPreviousSlot clears last filled slot (enemy 0).
    act(() => {
      expect(result.current.popPreviousSlot()).toBe(true);
    });
    expect(result.current.heroId).toBe('syn_ka_alpha');
    expect(result.current.enemies).toEqual([null, null, null, null, null]);
    expect(result.current.activeSlot).toEqual({ kind: 'enemy', index: 0 });
    expect(result.current.undoCount).toBe(1);

    // Undo restores enemy 0, then undo removes enemy 0, then hero, then role.
    act(() => {
      expect(result.current.undo()).toBe(true);
      expect(result.current.undo()).toBe(true);
      expect(result.current.undo()).toBe(true);
      expect(result.current.undo()).toBe(true);
    });
    expect(result.current.role).toBe('gold');
    expect(result.current.heroId).toBeNull();
    expect(result.current.undoCount).toBe(5);
  });

  it('records telemetry only on the first lock of each draft, including when toggled on before relock, and resets after resetDraft', () => {
    const bundle = createSyntheticWebBundle();
    const backing = makeMemoryBacking();
    let clock = Date.UTC(2026, 11, 29, 12, 0, 0);
    const { result } = renderHook(() =>
      useDraftStore({
        bundle,
        initialRole: 'gold',
        storage: backing,
        now: () => clock,
      }),
    );

    act(() => {
      result.current.setTelemetryEnabled(true);
    });

    clock += 3500;
    act(() => {
      result.current.selectHeroForActiveSlot('syn_ka_alpha');
      expect(result.current.lockBlueprint()).toBe(true);
    });
    expect(result.current.telemetryEntries).toHaveLength(1);
    const firstEntry = result.current.telemetryEntries[0];
    expect(firstEntry?.lockDurationMs).toBe(3500);

    // Unlock, advance 30s, switch role & hero, and relock: phase/lastMatch update, telemetry stays length 1.
    clock += 30_000;
    act(() => {
      result.current.unlockDraft();
      result.current.setRole('mid');
      result.current.setActiveSlot({ kind: 'hero' });
      result.current.selectHeroForActiveSlot('syn_ka_beta');
      expect(result.current.lockBlueprint()).toBe(true);
    });
    expect(result.current.phase).toBe('locked');
    expect(result.current.lastMatch).toEqual({
      heroId: 'syn_ka_beta',
      role: 'mid',
      lockedAtMs: clock,
    });
    expect(result.current.telemetryEntries).toHaveLength(1);
    expect(result.current.telemetryEntries[0]).toEqual(firstEntry);

    // New draft after resetDraft records a fresh second entry.
    clock += 5000;
    act(() => {
      result.current.resetDraft();
    });
    clock += 2200;
    act(() => {
      result.current.selectHeroForActiveSlot('syn_ka_gamma');
      expect(result.current.lockBlueprint()).toBe(true);
    });
    expect(result.current.telemetryEntries).toHaveLength(2);
    expect(result.current.telemetryEntries[1]?.lockDurationMs).toBe(2200);

    // If telemetryEnabled was false on first lock and toggled true before relock, relock still must NOT record.
    const backing2 = makeMemoryBacking();
    let clock2 = Date.UTC(2026, 11, 29, 13, 0, 0);
    const hook2 = renderHook(() =>
      useDraftStore({
        bundle,
        initialRole: 'gold',
        storage: backing2,
        now: () => clock2,
      }),
    );

    clock2 += 2000;
    act(() => {
      hook2.result.current.selectHeroForActiveSlot('syn_ka_alpha');
      expect(hook2.result.current.lockBlueprint()).toBe(true);
    });
    expect(hook2.result.current.telemetryEntries).toEqual([]);

    clock2 += 30_000;
    act(() => {
      hook2.result.current.unlockDraft();
      hook2.result.current.setTelemetryEnabled(true);
      expect(hook2.result.current.lockBlueprint()).toBe(true);
    });
    expect(hook2.result.current.phase).toBe('locked');
    expect(hook2.result.current.telemetryEntries).toEqual([]);
  });
});
