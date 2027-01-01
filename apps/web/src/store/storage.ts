import type { HeroId } from '@mahoraga/data/types';

export const RECENT_HEROES_KEY = 'mahoraga_recent_v1';
export const LAST_MATCH_KEY = 'mahoraga_last_match_v1';
export const HERO_POOL_KEY = 'mahoraga_hero_pool_v1';
export const MAX_RECENT_HEROES = 10;

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface SafeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  isFallback(): boolean;
}

export type StorageBacking =
  | KeyValueStorage
  | (() => KeyValueStorage | null | undefined);

const FORBIDDEN_IDS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

function normalizeHeroId(value: unknown): HeroId | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || FORBIDDEN_IDS.has(trimmed)) {
    return null;
  }
  return trimmed;
}

function normalizeLimit(maxItems: number): number {
  if (!Number.isFinite(maxItems)) {
    return MAX_RECENT_HEROES;
  }
  return Math.max(0, Math.trunc(maxItems));
}

export function createSafeStorage(backing?: StorageBacking): SafeStorage {
  const memory = new Map<string, string>();
  let fallback = false;

  const resolveBacking = (): KeyValueStorage | null => {
    if (fallback) {
      return null;
    }
    if (typeof backing === 'function') {
      try {
        return backing() ?? null;
      } catch {
        fallback = true;
        return null;
      }
    }
    if (backing !== undefined) {
      return backing;
    }
    try {
      return typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
      fallback = true;
      return null;
    }
  };

  return {
    getItem(key: string): string | null {
      const target = resolveBacking();
      if (!target) {
        fallback = true;
        return memory.get(key) ?? null;
      }
      try {
        const value = target.getItem(key);
        if (value !== null) {
          memory.set(key, value);
        } else {
          memory.delete(key);
        }
        return value;
      } catch {
        fallback = true;
        return memory.get(key) ?? null;
      }
    },

    setItem(key: string, value: string): void {
      memory.set(key, value);
      const target = resolveBacking();
      if (!target) {
        fallback = true;
        return;
      }
      try {
        target.setItem(key, value);
      } catch {
        fallback = true;
      }
    },

    removeItem(key: string): void {
      memory.delete(key);
      const target = resolveBacking();
      if (!target || typeof target.removeItem !== 'function') {
        fallback = true;
        return;
      }
      try {
        target.removeItem(key);
      } catch {
        fallback = true;
      }
    },

    isFallback(): boolean {
      return fallback;
    },
  };
}

export function readRecentHeroes(
  storage: SafeStorage,
  maxItems: number = MAX_RECENT_HEROES,
): HeroId[] {
  const limit = normalizeLimit(maxItems);
  if (limit === 0) {
    return [];
  }

  const raw = storage.getItem(RECENT_HEROES_KEY);
  if (raw === null) {
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) {
    return [];
  }

  const seen = new Set<HeroId>();
  const result: HeroId[] = [];
  for (const item of parsed) {
    const id = normalizeHeroId(item);
    if (id === null || seen.has(id)) {
      continue;
    }
    seen.add(id);
    result.push(id);
    if (result.length >= limit) {
      break;
    }
  }
  return result;
}

export function pushRecentHero(
  storage: SafeStorage,
  heroId: HeroId,
  maxItems: number = MAX_RECENT_HEROES,
): HeroId[] {
  const limit = normalizeLimit(maxItems);
  const current = readRecentHeroes(storage, limit);
  const normalized = normalizeHeroId(heroId);
  if (normalized === null || limit === 0) {
    return current;
  }

  const next = [
    normalized,
    ...current.filter((existing) => existing !== normalized),
  ].slice(0, limit);
  storage.setItem(RECENT_HEROES_KEY, JSON.stringify(next));
  return next;
}
