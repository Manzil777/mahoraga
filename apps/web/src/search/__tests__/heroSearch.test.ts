import { describe, expect, it } from 'vitest';
import type { HeroEntry, HeroId } from '@mahoraga/data/types';
import { createSyntheticWebBundle } from '../../data/fixtures/synthetic_web_bundle.ts';
import { rankHeroes } from '../heroSearch.ts';

function makeHeroMap(): Record<HeroId, HeroEntry> {
  return { ...createSyntheticWebBundle().heroes };
}

describe('rankHeroes', () => {
  it('ranks exact curated alias above prefix and fuzzy matches even with lower pickPriority', () => {
    const base = makeHeroMap();
    const alpha = base['syn_ka_alpha'];
    const epsilon = base['syn_ka_epsilon'];
    if (!alpha || !epsilon) {
      throw new Error('Missing expected synthetic heroes');
    }

    const heroes: Record<HeroId, HeroEntry> = {
      ...base,
      syn_prefix_high: {
        ...alpha,
        id: 'syn_prefix_high',
        name: 'Ka50-Syn',
        aliases: ['ka50'],
        pickPriority: 999,
      },
      syn_ka_epsilon: {
        ...epsilon,
        pickPriority: 10,
      },
    };

    const results = rankHeroes('  KA5  ', heroes, { role: 'gold' });
    expect(results.map((r) => [r.hero.id, r.matchKind])).toEqual([
      ['syn_ka_epsilon', 'alias'],
      ['syn_prefix_high', 'prefix'],
    ]);
  });

  it('applies role, unpicked, pickPriority, and optional v1.1 boost hook for hero slots, and omits role/hook boosts for enemy slots', () => {
    const base = makeHeroMap();
    const alpha = base['syn_ka_alpha'];
    const beta = base['syn_ka_beta'];
    const gamma = base['syn_ka_gamma'];
    if (!alpha || !beta || !gamma) {
      throw new Error('Missing expected synthetic heroes');
    }

    const heroes: Record<HeroId, HeroEntry> = {
      syn_a: {
        ...alpha,
        id: 'syn_a',
        name: 'Zed-Syn',
        aliases: ['za'],
        roles: ['gold'],
        pickPriority: 50,
      },
      syn_b: {
        ...beta,
        id: 'syn_b',
        name: 'Zel-Syn',
        aliases: ['zb'],
        roles: ['mid'],
        pickPriority: 60,
      },
      syn_c: {
        ...gamma,
        id: 'syn_c',
        name: 'Zen-Syn',
        aliases: ['zc'],
        roles: ['mid'],
        pickPriority: 55,
      },
    };

    // Hero slot: role boost (+100) puts syn_a (1150) ahead of syn_b (1060) and syn_c (1055).
    const heroResults = rankHeroes('ze', heroes, {
      role: 'gold',
      targetSlotKind: 'hero',
    });
    expect(heroResults.map((r) => [r.hero.id, r.contextScore])).toEqual([
      ['syn_a', 1150],
      ['syn_b', 1060],
      ['syn_c', 1055],
    ]);

    // Enemy slot: omits role boost AND omits getBoostHook (isMain / wlDelta).
    const enemyResults = rankHeroes('ze', heroes, {
      role: 'gold',
      targetSlotKind: 'enemy',
      pickedHeroIds: new Set(['syn_b']),
      getBoostHook: (id) =>
        id === 'syn_c' ? { isMain: true, wlDelta: 0.5 } : undefined,
    });
    expect(enemyResults.map((r) => [r.hero.id, r.contextScore])).toEqual([
      ['syn_c', 1055],
      ['syn_a', 1050],
      ['syn_b', 60],
    ]);

    // Hero slot with getBoostHook: isMain (+50) and wlDelta clamped to [-0.15, 0.15] * 100.
    const hookedResults = rankHeroes('ze', heroes, {
      role: 'roam',
      targetSlotKind: 'hero',
      getBoostHook: (id) => {
        if (id === 'syn_a') return { isMain: true, wlDelta: 0.99 }; // +50 + 15 = +65 => 1115
        if (id === 'syn_b') return { wlDelta: -0.99 }; // -15 => 1045
        if (id === 'syn_c') return { wlDelta: Number.NaN }; // ignored => 1055
        return undefined;
      },
    });
    expect(hookedResults.map((r) => [r.hero.id, r.contextScore])).toEqual([
      ['syn_a', 1115],
      ['syn_c', 1055],
      ['syn_b', 1045],
    ]);
  });

  it('orders prefix before fuzzy substring and contiguous substring before non-contiguous subsequence', () => {
    const base = makeHeroMap();
    const alpha = base['syn_ka_alpha'];
    if (!alpha) {
      throw new Error('Missing expected synthetic heroes');
    }

    const heroes: Record<HeroId, HeroEntry> = {
      syn_subseq: {
        ...alpha,
        id: 'syn_subseq',
        name: 'A-B-C-Syn',
        aliases: ['zz1'],
        pickPriority: 500,
      },
      syn_substr: {
        ...alpha,
        id: 'syn_substr',
        name: 'xxabcxx',
        aliases: ['zz2'],
        pickPriority: 200,
      },
      syn_prefix: {
        ...alpha,
        id: 'syn_prefix',
        name: 'Abcd-Syn',
        aliases: ['zz3'],
        pickPriority: 100,
      },
      syn_alias: {
        ...alpha,
        id: 'syn_alias',
        name: 'Other-Syn',
        aliases: ['abc'],
        pickPriority: 1,
      },
      syn_nomatch: {
        ...alpha,
        id: 'syn_nomatch',
        name: 'Qwert',
        aliases: ['qw'],
        pickPriority: 999,
      },
    };

    const results = rankHeroes('abc', heroes);
    expect(results.map((r) => [r.hero.id, r.matchKind])).toEqual([
      ['syn_alias', 'alias'],
      ['syn_prefix', 'prefix'],
      ['syn_substr', 'fuzzy'],
      ['syn_subseq', 'fuzzy'],
    ]);
  });

  it('resolves 5-way synthetic ka collision to top 4 and promotes the 5th when one is picked', () => {
    const heroes = makeHeroMap();

    const firstPass = rankHeroes('ka', heroes);
    expect(firstPass).toHaveLength(4);
    expect(firstPass.map((r) => r.hero.id)).toEqual([
      'syn_ka_alpha',
      'syn_ka_beta',
      'syn_ka_gamma',
      'syn_ka_delta',
    ]);
    expect(firstPass.every((r) => r.matchKind === 'prefix')).toBe(true);

    const afterPickingAlpha = rankHeroes('ka', heroes, {
      pickedHeroIds: ['syn_ka_alpha'],
    });
    expect(afterPickingAlpha).toHaveLength(4);
    expect(afterPickingAlpha.map((r) => r.hero.id)).toEqual([
      'syn_ka_beta',
      'syn_ka_gamma',
      'syn_ka_delta',
      'syn_ka_epsilon',
    ]);
  });

  it('returns context-boosted top 4 on empty query and sanitizes limit', () => {
    const heroes = makeHeroMap();

    const empty = rankHeroes('   ', heroes, { role: 'roam' });
    expect(empty).toHaveLength(4);
    expect(empty.every((r) => r.matchKind === 'context')).toBe(true);
    // Both roam heroes (syn_ka_epsilon: 80, syn_tank_roam: 76) jump ahead of gold/mid/jungle.
    expect(empty.map((r) => r.hero.id)).toEqual([
      'syn_ka_epsilon',
      'syn_tank_roam',
      'syn_ka_alpha',
      'syn_ka_beta',
    ]);

    expect(rankHeroes('ka', heroes, { limit: 0 })).toEqual([]);
    expect(rankHeroes('ka', heroes, { limit: -5 })).toHaveLength(4);
    expect(rankHeroes('ka', heroes, { limit: Number.NaN })).toHaveLength(4);
    expect(rankHeroes('ka', heroes, { limit: 2 })).toHaveLength(2);
  });

  it('breaks ties lexically by hero.id and handles prototype keys safely without throwing', () => {
    const base = makeHeroMap();
    const alpha = base['syn_ka_alpha'];
    if (!alpha) {
      throw new Error('Missing expected synthetic heroes');
    }

    const heroes: Record<HeroId, HeroEntry> = {
      syn_tie_z: {
        ...alpha,
        id: 'syn_tie_z',
        name: 'Tia-Syn',
        aliases: ['tz'],
        pickPriority: 50,
      },
      syn_tie_a: {
        ...alpha,
        id: 'syn_tie_a',
        name: 'Tia-Syn',
        aliases: ['ta'],
        pickPriority: 50,
      },
    };
    Object.defineProperty(heroes, '__proto__', {
      enumerable: true,
      value: { ...alpha, id: '__proto__', name: 'Proto', aliases: ['proto'] },
    });
    Object.defineProperty(heroes, 'constructor', {
      enumerable: true,
      value: {
        ...alpha,
        id: 'constructor',
        name: 'Constructor',
        aliases: ['ctor'],
      },
    });

    expect(() => rankHeroes('__proto__', heroes)).not.toThrow();
    expect(rankHeroes('__proto__', heroes)).toEqual([]);
    expect(() => rankHeroes('constructor', heroes)).not.toThrow();
    expect(rankHeroes('constructor', heroes)).toEqual([]);
    expect(() => rankHeroes('toString', heroes)).not.toThrow();
    expect(rankHeroes('toString', heroes)).toEqual([]);

    const tieResults = rankHeroes('tia', heroes);
    expect(tieResults.map((r) => r.hero.id)).toEqual([
      'syn_tie_a',
      'syn_tie_z',
    ]);
  });
});
