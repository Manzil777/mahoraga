import { type MouseEvent, type RefObject, useMemo, useState } from 'react';
import type { HeroEntry, HeroId, HeroPoolTier } from '@mahoraga/data/types';
import {
  formatPoolTierLabel,
  formatWlDelta,
  getHeroPoolEntry,
  HERO_POOL_TIERS,
  isHeroPoolTier,
  type HeroPoolMap,
} from '../store/heroPool.ts';
import { PoolShareControls } from './PoolShareControls.tsx';

export interface HeroPoolPanelProps {
  heroes: Record<HeroId, HeroEntry>;
  heroPool: HeroPoolMap;
  validHeroIds?: ReadonlySet<HeroId>;
  onSetTier: (heroId: HeroId, tier: HeroPoolTier | null) => void;
  onLoadPoolCode?: (rawCode: string) => boolean;
  open?: boolean;
  onToggle?: () => void;
  detailsRef?: RefObject<HTMLDetailsElement | null>;
  summaryRef?: RefObject<HTMLElement | null>;
}

const FORBIDDEN_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function HeroPoolPanel({
  heroes,
  heroPool,
  validHeroIds,
  onSetTier,
  onLoadPoolCode,
  open,
  onToggle,
  detailsRef,
  summaryRef,
}: HeroPoolPanelProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? open : internalOpen;

  const handleSummaryClick = (event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    if (isControlled) {
      onToggle?.();
    } else {
      setInternalOpen((prev) => !prev);
    }
  };
  const sortedHeroes = useMemo(() => {
    const list: HeroEntry[] = [];
    for (const id of Object.keys(heroes)) {
      if (FORBIDDEN_KEYS.has(id) || !Object.hasOwn(heroes, id)) {
        continue;
      }
      const hero = heroes[id];
      if (hero !== undefined) {
        list.push(hero);
      }
    }
    list.sort(
      (a, b) => compareIds(a.name, b.name) || compareIds(a.id, b.id),
    );
    return list;
  }, [heroes]);

  const counts = useMemo(() => {
    const summary: Record<HeroPoolTier, number> = {
      main: 0,
      comfort: 0,
      unfamiliar: 0,
      muted: 0,
    };
    for (const hero of sortedHeroes) {
      const entry = getHeroPoolEntry(heroPool, hero.id);
      if (entry !== undefined) {
        summary[entry.tier] += 1;
      }
    }
    return summary;
  }, [heroPool, sortedHeroes]);

  return (
    <details ref={detailsRef} className="hero-pool-disclosure" open={isOpen}>
      <summary
        ref={summaryRef}
        className="hero-pool-disclosure__summary"
        onClick={handleSummaryClick}
      >
        Hero Pool
      </summary>
      <div className="hero-pool-panel">
        <div className="hero-pool-panel__header">
          <h2 className="hero-pool-panel__title">Local Hero Pool</h2>
          <p className="hero-pool-panel__hint">
            Stored locally in this browser. Main heroes rank higher when picking
            Your Hero.
          </p>
        </div>

        <dl className="hero-pool-counts">
          {HERO_POOL_TIERS.map((tier) => (
            <div key={tier} className={`hero-pool-count hero-pool-count--${tier}`}>
              <dt>{formatPoolTierLabel(tier)}</dt>
              <dd data-testid={`pool-count-${tier}`}>{counts[tier]}</dd>
            </div>
          ))}
        </dl>

        {validHeroIds !== undefined && onLoadPoolCode !== undefined && (
          <PoolShareControls
            heroPool={heroPool}
            validHeroIds={validHeroIds}
            onLoadPoolCode={onLoadPoolCode}
          />
        )}

        <ul className="hero-pool-list" aria-label="Hero pool roster">
          {sortedHeroes.map((hero) => {
            const entry = getHeroPoolEntry(heroPool, hero.id);
            const deltaLabel = formatWlDelta(entry?.wlDelta);
            const deltaClass =
              deltaLabel !== null && deltaLabel.startsWith('-')
                ? 'pool-delta pool-delta--neg'
                : 'pool-delta pool-delta--pos';

            return (
              <li key={hero.id} className="hero-pool-row">
                <div className="hero-pool-row__info">
                  <span className="hero-pool-row__name">{hero.name}</span>
                  {deltaLabel !== null && (
                    <span className={deltaClass}>{deltaLabel}</span>
                  )}
                </div>

                <div className="hero-pool-row__controls">
                  <select
                    className="hero-pool-select"
                    aria-label={`Pool tier for ${hero.name}`}
                    value={entry?.tier ?? ''}
                    onChange={(event) => {
                      const rawValue = event.target.value;
                      if (rawValue === '') {
                        onSetTier(hero.id, null);
                      } else if (isHeroPoolTier(rawValue)) {
                        onSetTier(hero.id, rawValue);
                      }
                    }}
                  >
                    <option value="">Unassigned</option>
                    {HERO_POOL_TIERS.map((tier) => (
                      <option key={tier} value={tier}>
                        {formatPoolTierLabel(tier)}
                      </option>
                    ))}
                  </select>

                  {entry !== undefined && (
                    <button
                      type="button"
                      className="hero-pool-clear"
                      aria-label={`Clear pool tier for ${hero.name}`}
                      onClick={() => onSetTier(hero.id, null)}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </details>
  );
}
