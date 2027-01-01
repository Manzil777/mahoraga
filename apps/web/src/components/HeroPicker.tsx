import { type KeyboardEvent, type RefObject, useMemo } from 'react';
import type { DataBundle, HeroEntry, HeroId, Role } from '@mahoraga/data/types';
import { renderHeroBadgeSvg } from '../graphics/svgBadges.ts';
import { rankHeroes } from '../search/heroSearch.ts';
import {
  formatPoolTierLabel,
  getHeroPoolBoostHook,
  getHeroPoolEntry,
  type HeroPoolMap,
} from '../store/heroPool.ts';
import type {
  DraftSlot,
  EnemySlots,
  LaneOpponentSource,
} from '../store/useDraftStore.ts';

export interface HeroPickerProps {
  bundle: DataBundle;
  role: Role;
  heroId: HeroId | null;
  enemies: EnemySlots;
  activeSlot: DraftSlot;
  laneOpponentId: HeroId | null;
  laneOpponentSource: LaneOpponentSource;
  query: string;
  heroPool?: HeroPoolMap;
  onQueryChange: (query: string) => void;
  onSelectSlot: (slot: DraftSlot) => void;
  onSelectHero: (
    heroId: HeroId,
    options?: { autoAdvance?: boolean },
  ) => boolean;
  onClearSlot: (slot: DraftSlot) => void;
  onPopPreviousSlot: () => boolean;
  onToggleLaneOpponent: (enemyHeroId: HeroId) => void;
  disabled?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
}

const SLOT_DEFS: ReadonlyArray<{ slot: DraftSlot; label: string }> = [
  { slot: { kind: 'hero' }, label: 'Your Hero' },
  { slot: { kind: 'enemy', index: 0 }, label: 'Enemy 1' },
  { slot: { kind: 'enemy', index: 1 }, label: 'Enemy 2' },
  { slot: { kind: 'enemy', index: 2 }, label: 'Enemy 3' },
  { slot: { kind: 'enemy', index: 3 }, label: 'Enemy 4' },
  { slot: { kind: 'enemy', index: 4 }, label: 'Enemy 5' },
];

function getOwn<T>(record: Record<string, T>, key: string | undefined): T | undefined {
  if (key === undefined || !Object.hasOwn(record, key)) {
    return undefined;
  }
  return record[key];
}

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function isSameSlot(a: DraftSlot, b: DraftSlot): boolean {
  if (a.kind !== b.kind) {
    return false;
  }
  if (a.kind === 'hero') {
    return true;
  }
  return b.kind === 'enemy' && a.index === b.index;
}

function formatSlotLabel(slot: DraftSlot): string {
  return slot.kind === 'hero' ? 'Your Hero' : `Enemy ${slot.index + 1}`;
}

function heroBadgeUri(hero: HeroEntry, size: number): string {
  return svgToDataUri(
    renderHeroBadgeSvg({
      id: hero.id,
      name: hero.name,
      iconSlug: hero.iconSlug,
      archetypeId: hero.archetypeId,
      damageClass: hero.damageClass,
      role: hero.roles[0],
      size,
    }),
  );
}

export function HeroPicker({
  bundle,
  role,
  heroId,
  enemies,
  activeSlot,
  laneOpponentId,
  laneOpponentSource,
  query,
  heroPool,
  onQueryChange,
  onSelectSlot,
  onSelectHero,
  onClearSlot,
  onPopPreviousSlot,
  onToggleLaneOpponent,
  disabled = false,
  inputRef,
}: HeroPickerProps) {
  const pickedHeroIds = useMemo(() => {
    const picked = new Set<HeroId>();
    if (heroId !== null) {
      picked.add(heroId);
    }
    for (const enemyId of enemies) {
      if (enemyId !== null) {
        picked.add(enemyId);
      }
    }
    return picked;
  }, [heroId, enemies]);

  const matches = useMemo(
    () =>
      rankHeroes(query, bundle.heroes, {
        role,
        pickedHeroIds,
        targetSlotKind: activeSlot.kind,
        limit: 4,
        ...(heroPool !== undefined
          ? {
              getBoostHook: (id: HeroId) => getHeroPoolBoostHook(heroPool, id),
            }
          : {}),
      }),
    [query, bundle.heroes, role, pickedHeroIds, activeSlot.kind, heroPool],
  );

  const commitHero = (targetHeroId: HeroId) => {
    if (disabled || pickedHeroIds.has(targetHeroId)) {
      return;
    }
    if (onSelectHero(targetHeroId, { autoAdvance: true })) {
      onQueryChange('');
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) {
      return;
    }

    const hasModifier = event.ctrlKey || event.metaKey || event.altKey;

    if (event.key === 'Escape' && !hasModifier) {
      event.preventDefault();
      onQueryChange('');
      return;
    }

    if (event.key === 'Backspace' && !hasModifier && query.length === 0) {
      event.preventDefault();
      onPopPreviousSlot();
      return;
    }

    if (!hasModifier && !event.shiftKey && /^[1-4]$/.test(event.key)) {
      const index = Number(event.key) - 1;
      const match = matches[index];
      if (match) {
        event.preventDefault();
        commitHero(match.hero.id);
      }
      return;
    }

    if (
      !hasModifier &&
      !event.shiftKey &&
      (event.key === 'Enter' ||
        (event.key === 'Tab' && query.trim().length > 0))
    ) {
      const firstUnpicked = matches.find(
        (match) => !pickedHeroIds.has(match.hero.id),
      );
      if (firstUnpicked) {
        event.preventDefault();
        commitHero(firstUnpicked.hero.id);
      }
    }
  };

  const activeSlotLabel = formatSlotLabel(activeSlot);

  return (
    <section className="picker-panel" aria-label="Draft hero picker">
      <div className="slot-grid" role="group" aria-label="Draft slots">
        {SLOT_DEFS.map(({ slot, label }) => {
          const filledId =
            slot.kind === 'hero' ? heroId : enemies[slot.index];
          const hero =
            filledId !== null ? getOwn(bundle.heroes, filledId) : undefined;
          const isActive = isSameSlot(slot, activeSlot);
          const isLaneOpponent =
            slot.kind === 'enemy' &&
            filledId !== null &&
            filledId === laneOpponentId;

          const chipClasses = ['slot-chip'];
          if (slot.kind === 'hero') chipClasses.push('slot-chip--hero');
          if (slot.kind === 'enemy' && slot.index === enemies.length - 1) {
            chipClasses.push('slot-chip--enemy-last');
          }
          if (isActive) chipClasses.push('slot-chip--active');
          if (filledId !== null) chipClasses.push('slot-chip--filled');

          return (
            <div
              key={label}
              className={chipClasses.join(' ')}
              data-slot-kind={slot.kind}
              data-slot-label={label}
            >
              <button
                type="button"
                className="slot-chip__select"
                aria-pressed={isActive}
                disabled={disabled}
                onClick={() => onSelectSlot(slot)}
              >
                <span className="slot-chip__label">{label}</span>
                <span className="slot-chip__body">
                  {hero ? (
                    <>
                      <img
                        src={heroBadgeUri(hero, 24)}
                        alt=""
                        aria-hidden="true"
                        width={24}
                        height={24}
                        className="slot-chip__badge"
                      />
                      <span className="slot-chip__name">{hero.name}</span>
                    </>
                  ) : (
                    <span className="slot-chip__empty">
                      {filledId ?? 'Empty'}
                    </span>
                  )}
                </span>
              </button>

              <div className="slot-chip__controls">
                {slot.kind === 'hero' &&
                  filledId !== null &&
                  heroPool !== undefined &&
                  (() => {
                    const poolEntry = getHeroPoolEntry(heroPool, filledId);
                    return poolEntry !== undefined ? (
                      <span
                        className={`pool-chip pool-chip--${poolEntry.tier}`}
                        data-pool-tier={poolEntry.tier}
                      >
                        {formatPoolTierLabel(poolEntry.tier)}
                      </span>
                    ) : null;
                  })()}

                {slot.kind === 'enemy' && filledId !== null && (
                  <>
                    <button
                      type="button"
                      className={
                        isLaneOpponent
                          ? 'lane-toggle lane-toggle--active'
                          : 'lane-toggle'
                      }
                      aria-pressed={isLaneOpponent}
                      aria-label={
                        isLaneOpponent
                          ? `Untag ${hero?.name ?? filledId} as lane opponent`
                          : `Tag ${hero?.name ?? filledId} as lane opponent`
                      }
                      title="Toggle lane opponent (L)"
                      disabled={disabled}
                      onClick={() => onToggleLaneOpponent(filledId)}
                    >
                      Lane
                    </button>
                    {isLaneOpponent && laneOpponentSource !== null && (
                      <span
                        className={
                          laneOpponentSource === 'explicit'
                            ? 'lane-badge lane-badge--explicit'
                            : 'lane-badge lane-badge--inferred'
                        }
                      >
                        {laneOpponentSource}
                      </span>
                    )}
                  </>
                )}

                {filledId !== null && !disabled && (
                  <button
                    type="button"
                    className="slot-chip__clear"
                    aria-label={`Clear ${label}`}
                    onClick={() => onClearSlot(slot)}
                  >
                    ×
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="picker-search">
        <label className="picker-search__label" htmlFor="hero-search-input">
          Search for <strong>{activeSlotLabel}</strong>
        </label>
        <input
          id="hero-search-input"
          ref={inputRef}
          type="text"
          className="picker-search__input"
          value={query}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          placeholder="Type alias or hero name (e.g. ka)…"
          aria-describedby="picker-key-hints"
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        <p id="picker-key-hints" className="picker-hints">
          <kbd>/</kbd> Focus · <kbd>1–4</kbd> Select · <kbd>Enter</kbd> Next (
          <kbd>Tab</kbd> when typing) · <kbd>Esc</kbd> Clear · <kbd>Backspace</kbd>{' '}
          Undo · <kbd>L</kbd> Lane
        </p>
      </div>

      {matches.length === 0 ? (
        <p className="match-empty">No matching heroes for “{query}”.</p>
      ) : (
        <ul className="match-list" aria-label="Hero matches">
          {matches.map((result, index) => {
            const isPicked = pickedHeroIds.has(result.hero.id);
            const primaryRole = result.hero.roles[0] ?? 'flex';
            const poolEntry =
              activeSlot.kind === 'hero' && heroPool !== undefined
                ? getHeroPoolEntry(heroPool, result.hero.id)
                : undefined;
            return (
              <li key={result.hero.id} className="match-list__item">
                <button
                  type="button"
                  className={
                    isPicked
                      ? 'match-item match-item--picked'
                      : 'match-item'
                  }
                  disabled={disabled || isPicked}
                  onClick={() => commitHero(result.hero.id)}
                >
                  <kbd className="keycap">[{index + 1}]</kbd>
                  <img
                    src={heroBadgeUri(result.hero, 32)}
                    alt=""
                    aria-hidden="true"
                    width={32}
                    height={32}
                    className="match-item__badge"
                  />
                  <span className="match-item__main">
                    <span className="match-item__name">{result.hero.name}</span>
                    <span className="match-item__meta">
                      {primaryRole} · {result.hero.archetypeId}
                    </span>
                  </span>
                  <span className="match-item__tags">
                    {poolEntry !== undefined && (
                      <span
                        className={`pool-chip pool-chip--${poolEntry.tier}`}
                        data-pool-tier={poolEntry.tier}
                      >
                        {formatPoolTierLabel(poolEntry.tier)}
                      </span>
                    )}
                    <span className="match-kind">{result.matchKind}</span>
                    {isPicked && <span className="picked-tag">Picked</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
