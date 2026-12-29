import type { HeroEntry, HeroId, Role } from '@mahoraga/data/types';

export type HeroSearchMatchKind = 'alias' | 'context' | 'prefix' | 'fuzzy';

export interface HeroSearchBoostHook {
  isMain?: boolean;
  wlDelta?: number;
}

export interface HeroSearchOptions {
  role?: Role;
  pickedHeroIds?: ReadonlySet<HeroId> | readonly HeroId[];
  targetSlotKind?: 'hero' | 'enemy';
  limit?: number;
  getBoostHook?: (heroId: HeroId) => HeroSearchBoostHook | undefined;
}

export interface HeroSearchResult {
  hero: HeroEntry;
  matchKind: HeroSearchMatchKind;
  contextScore: number;
}

interface RankedCandidate {
  hero: HeroEntry;
  matchKind: HeroSearchMatchKind;
  tier: number;
  fuzzySubRank: number;
  contextScore: number;
}

const DEFAULT_LIMIT = 4;
const UNPICKED_BOOST = 1000;
const ROLE_BOOST = 100;
const MAIN_HOOK_BOOST = 50;
const WL_DELTA_CLAMP = 0.15;

const FORBIDDEN_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit) || limit < 0) {
    return DEFAULT_LIMIT;
  }
  if (limit === 0) {
    return 0;
  }
  return Math.floor(limit);
}

function toPickedSet(
  pickedHeroIds: HeroSearchOptions['pickedHeroIds'],
): ReadonlySet<HeroId> {
  if (pickedHeroIds === undefined) {
    return new Set();
  }
  if ('has' in pickedHeroIds) {
    return pickedHeroIds;
  }
  return new Set(pickedHeroIds);
}

function isSubsequence(needle: string, haystack: string): boolean {
  let needleIdx = 0;
  for (let i = 0; i < haystack.length && needleIdx < needle.length; i += 1) {
    if (haystack[i] === needle[needleIdx]) {
      needleIdx += 1;
    }
  }
  return needleIdx === needle.length;
}

function computeContextScore(
  hero: HeroEntry,
  pickedSet: ReadonlySet<HeroId>,
  options: HeroSearchOptions | undefined,
): number {
  let score = pickedSet.has(hero.id) ? 0 : UNPICKED_BOOST;

  if (options?.targetSlotKind !== 'enemy') {
    if (options?.role !== undefined && hero.roles.includes(options.role)) {
      score += ROLE_BOOST;
    }

    const boost = options?.getBoostHook?.(hero.id);
    if (boost !== undefined) {
      if (boost.isMain) {
        score += MAIN_HOOK_BOOST;
      }
      if (typeof boost.wlDelta === 'number' && Number.isFinite(boost.wlDelta)) {
        score += clamp(boost.wlDelta, -WL_DELTA_CLAMP, WL_DELTA_CLAMP) * 100;
      }
    }
  }

  if (typeof hero.pickPriority === 'number' && Number.isFinite(hero.pickPriority)) {
    score += hero.pickPriority;
  }

  return score;
}

function classifyMatch(
  q: string,
  hero: HeroEntry,
): { matchKind: HeroSearchMatchKind; tier: number; fuzzySubRank: number } | null {
  const aliasesLower = hero.aliases.map((alias) => alias.toLowerCase());
  if (aliasesLower.some((alias) => alias === q)) {
    return { matchKind: 'alias', tier: 0, fuzzySubRank: 0 };
  }

  const nameLower = hero.name.toLowerCase();
  const idLower = hero.id.toLowerCase();
  if (
    nameLower.startsWith(q) ||
    idLower.startsWith(q) ||
    aliasesLower.some((alias) => alias.startsWith(q))
  ) {
    return { matchKind: 'prefix', tier: 1, fuzzySubRank: 0 };
  }

  if (
    nameLower.includes(q) ||
    idLower.includes(q) ||
    aliasesLower.some((alias) => alias.includes(q))
  ) {
    return { matchKind: 'fuzzy', tier: 2, fuzzySubRank: 0 };
  }

  if (
    isSubsequence(q, nameLower) ||
    isSubsequence(q, idLower) ||
    aliasesLower.some((alias) => isSubsequence(q, alias))
  ) {
    return { matchKind: 'fuzzy', tier: 2, fuzzySubRank: 1 };
  }

  return null;
}

export function rankHeroes(
  query: string,
  heroes: Record<HeroId, HeroEntry>,
  options?: HeroSearchOptions,
): HeroSearchResult[] {
  const limit = normalizeLimit(options?.limit);
  if (limit === 0) {
    return [];
  }

  const q = query.trim().toLowerCase();
  const pickedSet = toPickedSet(options?.pickedHeroIds);
  const candidates: RankedCandidate[] = [];

  for (const id of Object.keys(heroes)) {
    if (FORBIDDEN_KEYS.has(id) || !Object.hasOwn(heroes, id)) {
      continue;
    }
    const hero = heroes[id];
    if (!hero) {
      continue;
    }

    const contextScore = computeContextScore(hero, pickedSet, options);

    if (q === '') {
      candidates.push({
        hero,
        matchKind: 'context',
        tier: 0,
        fuzzySubRank: 0,
        contextScore,
      });
      continue;
    }

    const match = classifyMatch(q, hero);
    if (match === null) {
      continue;
    }

    candidates.push({
      hero,
      matchKind: match.matchKind,
      tier: match.tier,
      fuzzySubRank: match.fuzzySubRank,
      contextScore,
    });
  }

  candidates.sort(
    (a, b) =>
      a.tier - b.tier ||
      a.fuzzySubRank - b.fuzzySubRank ||
      b.contextScore - a.contextScore ||
      compareIds(a.hero.id, b.hero.id),
  );

  return candidates.slice(0, limit).map(({ hero, matchKind, contextScore }) => ({
    hero,
    matchKind,
    contextScore,
  }));
}
