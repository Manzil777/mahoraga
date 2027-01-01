import type {
  HeroId,
  HeroPoolTier,
  PoolPayload,
  PoolPayloadEntry,
} from '@mahoraga/data/types';
import type { HeroSearchBoostHook } from '../search/heroSearch.ts';
import { HERO_POOL_KEY, type SafeStorage } from './storage.ts';

export const WL_DELTA_STEP = 0.03;
export const WL_DELTA_MIN = -0.15;
export const WL_DELTA_MAX = 0.15;

export const HERO_POOL_TIERS = [
  'main',
  'comfort',
  'unfamiliar',
  'muted',
] as const satisfies readonly HeroPoolTier[];

export type HeroPoolMap = Record<HeroId, PoolPayloadEntry>;

const VALID_TIERS: ReadonlySet<string> = new Set<string>(HERO_POOL_TIERS);

const FORBIDDEN_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

const TIER_LABELS: Record<HeroPoolTier, string> = {
  main: 'Main',
  comfort: 'Comfort',
  unfamiliar: 'Unfamiliar',
  muted: 'Muted',
};

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasForbiddenOwnKey(record: Record<string, unknown>): boolean {
  for (const key of Object.getOwnPropertyNames(record)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return true;
    }
  }
  return false;
}

function isAllowedHeroId(
  heroId: string,
  validHeroIds: ReadonlySet<HeroId>,
): boolean {
  return (
    heroId.length > 0 &&
    !FORBIDDEN_KEYS.has(heroId) &&
    validHeroIds.has(heroId)
  );
}

function createEmptyHeroPool(): HeroPoolMap {
  return Object.create(null) as HeroPoolMap;
}

export function isHeroPoolTier(value: unknown): value is HeroPoolTier {
  return typeof value === 'string' && VALID_TIERS.has(value);
}

export function clampWlDelta(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  const clamped = Math.min(WL_DELTA_MAX, Math.max(WL_DELTA_MIN, value));
  const rounded = Math.round(clamped * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function cloneEntry(entry: PoolPayloadEntry): PoolPayloadEntry {
  if (typeof entry.wlDelta === 'number' && Number.isFinite(entry.wlDelta)) {
    return { tier: entry.tier, wlDelta: clampWlDelta(entry.wlDelta) };
  }
  return { tier: entry.tier };
}

function clonePoolSorted(pool: HeroPoolMap): HeroPoolMap {
  const next = createEmptyHeroPool();
  const sortedIds = Object.keys(pool).sort(compareIds);
  for (const heroId of sortedIds) {
    if (FORBIDDEN_KEYS.has(heroId) || !Object.hasOwn(pool, heroId)) {
      continue;
    }
    const entry = pool[heroId];
    if (entry !== undefined && isHeroPoolTier(entry.tier)) {
      next[heroId] = cloneEntry(entry);
    }
  }
  return next;
}

export function getHeroPoolEntry(
  pool: HeroPoolMap,
  heroId: HeroId,
): PoolPayloadEntry | undefined {
  if (FORBIDDEN_KEYS.has(heroId) || !Object.hasOwn(pool, heroId)) {
    return undefined;
  }
  const entry = pool[heroId];
  if (entry === undefined || !isHeroPoolTier(entry.tier)) {
    return undefined;
  }
  return entry;
}

export function sanitizeHeroPool(
  raw: unknown,
  validHeroIds: ReadonlySet<HeroId>,
): HeroPoolMap {
  const result = createEmptyHeroPool();
  if (!isPlainRecord(raw)) {
    return result;
  }

  for (const key of Object.getOwnPropertyNames(raw)) {
    if (FORBIDDEN_KEYS.has(key) || (key !== 'version' && key !== 'entries')) {
      return result;
    }
  }

  const version = Object.hasOwn(raw, 'version') ? raw['version'] : undefined;
  const entries = Object.hasOwn(raw, 'entries') ? raw['entries'] : undefined;
  if (version !== 1 || !isPlainRecord(entries)) {
    return result;
  }

  const entryKeys = Object.getOwnPropertyNames(entries).sort(compareIds);
  for (const heroId of entryKeys) {
    if (!isAllowedHeroId(heroId, validHeroIds)) {
      continue;
    }
    if (!Object.hasOwn(entries, heroId)) {
      continue;
    }
    const rawEntry = entries[heroId];
    if (!isPlainRecord(rawEntry) || hasForbiddenOwnKey(rawEntry)) {
      continue;
    }
    const tier = Object.hasOwn(rawEntry, 'tier') ? rawEntry['tier'] : undefined;
    if (!isHeroPoolTier(tier)) {
      continue;
    }

    const rawDelta = Object.hasOwn(rawEntry, 'wlDelta')
      ? rawEntry['wlDelta']
      : undefined;
    result[heroId] =
      typeof rawDelta === 'number' && Number.isFinite(rawDelta)
        ? { tier, wlDelta: clampWlDelta(rawDelta) }
        : { tier };
  }

  return result;
}

export function readHeroPool(
  storage: SafeStorage,
  validHeroIds: ReadonlySet<HeroId>,
): HeroPoolMap {
  const raw = storage.getItem(HERO_POOL_KEY);
  if (raw === null) {
    return createEmptyHeroPool();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return createEmptyHeroPool();
  }

  return sanitizeHeroPool(parsed, validHeroIds);
}

export function writeHeroPool(storage: SafeStorage, pool: HeroPoolMap): void {
  const payload: PoolPayload = {
    version: 1,
    entries: clonePoolSorted(pool),
  };
  storage.setItem(HERO_POOL_KEY, JSON.stringify(payload));
}

export function setPoolTier(
  pool: HeroPoolMap,
  heroId: HeroId,
  tier: HeroPoolTier | null,
  validHeroIds: ReadonlySet<HeroId>,
): HeroPoolMap {
  if (!isAllowedHeroId(heroId, validHeroIds)) {
    return pool;
  }

  const existing = getHeroPoolEntry(pool, heroId);
  if (tier === null) {
    if (existing === undefined) {
      return pool;
    }
    const next = clonePoolSorted(pool);
    delete next[heroId];
    return next;
  }

  if (!isHeroPoolTier(tier) || existing?.tier === tier) {
    return pool;
  }

  const next = clonePoolSorted(pool);
  next[heroId] =
    existing?.wlDelta !== undefined && Number.isFinite(existing.wlDelta)
      ? { tier, wlDelta: clampWlDelta(existing.wlDelta) }
      : { tier };
  return clonePoolSorted(next);
}

export function adjustPoolWlDelta(
  pool: HeroPoolMap,
  heroId: HeroId,
  delta: number,
  validHeroIds: ReadonlySet<HeroId>,
): HeroPoolMap {
  if (!isAllowedHeroId(heroId, validHeroIds) || !Number.isFinite(delta)) {
    return pool;
  }

  const existing = getHeroPoolEntry(pool, heroId);
  const tier: HeroPoolTier = existing !== undefined ? existing.tier : 'comfort';
  const baseDelta =
    existing?.wlDelta !== undefined && Number.isFinite(existing.wlDelta)
      ? existing.wlDelta
      : 0;
  const nextDelta = clampWlDelta(baseDelta + delta);

  if (existing !== undefined && existing.wlDelta === nextDelta) {
    return pool;
  }

  const next = clonePoolSorted(pool);
  next[heroId] = { tier, wlDelta: nextDelta };
  return clonePoolSorted(next);
}

export function getHeroPoolBoostHook(
  pool: HeroPoolMap,
  heroId: HeroId,
): HeroSearchBoostHook | undefined {
  const entry = getHeroPoolEntry(pool, heroId);
  if (entry === undefined) {
    return undefined;
  }
  if (typeof entry.wlDelta === 'number' && Number.isFinite(entry.wlDelta)) {
    return {
      isMain: entry.tier === 'main',
      wlDelta: clampWlDelta(entry.wlDelta),
    };
  }
  return {
    isMain: entry.tier === 'main',
  };
}

export function formatPoolTierLabel(tier: HeroPoolTier): string {
  return TIER_LABELS[tier];
}

export function formatWlDelta(delta: number | undefined): string | null {
  if (typeof delta !== 'number' || !Number.isFinite(delta)) {
    return null;
  }
  const clamped = clampWlDelta(delta);
  if (clamped === 0) {
    return null;
  }
  return clamped > 0 ? `+${clamped.toFixed(2)}` : clamped.toFixed(2);
}

export function arePoolTiersEqual(a: HeroPoolMap, b: HeroPoolMap): boolean {
  const keysA: HeroId[] = [];
  for (const heroId of Object.keys(a)) {
    if (getHeroPoolEntry(a, heroId) !== undefined) {
      keysA.push(heroId);
    }
  }

  let countB = 0;
  for (const heroId of Object.keys(b)) {
    if (getHeroPoolEntry(b, heroId) !== undefined) {
      countB += 1;
    }
  }

  if (keysA.length !== countB) {
    return false;
  }

  for (const heroId of keysA) {
    const entryA = getHeroPoolEntry(a, heroId);
    const entryB = getHeroPoolEntry(b, heroId);
    if (entryA === undefined || entryB === undefined || entryA.tier !== entryB.tier) {
      return false;
    }
  }

  return true;
}

export function mergeIncomingPool(
  local: HeroPoolMap,
  incoming: HeroPoolMap,
): HeroPoolMap {
  const next = createEmptyHeroPool();
  const sortedIds = Object.keys(incoming).sort(compareIds);

  for (const heroId of sortedIds) {
    const incomingEntry = getHeroPoolEntry(incoming, heroId);
    if (incomingEntry === undefined) {
      continue;
    }
    const localEntry = getHeroPoolEntry(local, heroId);
    if (
      incomingEntry.wlDelta !== undefined &&
      Number.isFinite(incomingEntry.wlDelta)
    ) {
      next[heroId] = {
        tier: incomingEntry.tier,
        wlDelta: clampWlDelta(incomingEntry.wlDelta),
      };
    } else if (
      localEntry?.wlDelta !== undefined &&
      Number.isFinite(localEntry.wlDelta)
    ) {
      next[heroId] = {
        tier: incomingEntry.tier,
        wlDelta: clampWlDelta(localEntry.wlDelta),
      };
    } else {
      next[heroId] = { tier: incomingEntry.tier };
    }
  }

  return next;
}

export function stripWlDeltaForShare(pool: HeroPoolMap): PoolPayload {
  const entries = Object.create(null) as Record<HeroId, PoolPayloadEntry>;
  const sortedIds = Object.keys(pool).sort(compareIds);

  for (const heroId of sortedIds) {
    const entry = getHeroPoolEntry(pool, heroId);
    if (entry !== undefined) {
      entries[heroId] = { tier: entry.tier };
    }
  }

  return {
    version: 1,
    entries,
  };
}
