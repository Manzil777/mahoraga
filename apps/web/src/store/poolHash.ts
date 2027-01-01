import { encodePoolCodePure } from '@mahoraga/data/poolCodecPure';
import type { HeroId } from '@mahoraga/data/types';
import { type HeroPoolMap, stripWlDeltaForShare } from './heroPool.ts';

export const POOL_HASH_PREFIX = '#pool=';

export function extractPoolCodeFromHash(hash: string): string | null {
  if (typeof hash !== 'string' || !hash.startsWith(POOL_HASH_PREFIX)) {
    return null;
  }
  return hash.slice(POOL_HASH_PREFIX.length);
}

export function extractPoolCodeFromInput(rawInput: string): string {
  const trimmed = rawInput.trim();
  const markerIndex = trimmed.indexOf(POOL_HASH_PREFIX);
  if (markerIndex !== -1) {
    return trimmed.slice(markerIndex + POOL_HASH_PREFIX.length);
  }
  return trimmed;
}

export function buildPoolShareHash(
  pool: HeroPoolMap,
  validHeroIds: ReadonlySet<HeroId>,
): string {
  const payload = stripWlDeltaForShare(pool);
  return `${POOL_HASH_PREFIX}${encodePoolCodePure(payload, validHeroIds)}`;
}

export function buildPoolShareUrl(
  pool: HeroPoolMap,
  validHeroIds: ReadonlySet<HeroId>,
): string {
  const hash = buildPoolShareHash(pool, validHeroIds);
  if (typeof window === 'undefined') {
    return hash;
  }
  const origin =
    window.location.origin === 'null' ? '' : window.location.origin;
  return `${origin}${window.location.pathname}${window.location.search}${hash}`;
}

export function clearPoolHash(): void {
  if (typeof window === 'undefined') {
    return;
  }
  if (window.location.hash.startsWith(POOL_HASH_PREFIX)) {
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}`,
    );
  }
}
