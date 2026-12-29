import { useEffect, useMemo, useState } from 'react';
import type { DataBundle, HeroEntry, HeroId, Role } from '@mahoraga/data/types';
import { renderHeroBadgeSvg } from '../graphics/svgBadges.ts';
import {
  HERO_CLASS_TABS,
  type HeroClassTab,
  matchesHeroClassTab,
} from '../search/heroClass.ts';
import { rankHeroes } from '../search/heroSearch.ts';
import type { DraftSlot, EnemySlots } from '../store/useDraftStore.ts';

export interface MobileBottomSheetProps {
  bundle: DataBundle;
  role: Role;
  heroId: HeroId | null;
  enemies: EnemySlots;
  activeSlot: DraftSlot;
  recentHeroIds: readonly HeroId[];
  onSelectHero: (
    heroId: HeroId,
    options?: { autoAdvance?: boolean },
  ) => boolean;
  onClose: () => void;
  disabled?: boolean;
}

const DEFAULT_META_LIMIT = 10;

const FORBIDDEN_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function normalizePriority(value: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function normalizeLimit(limit: number): number {
  if (!Number.isFinite(limit)) {
    return DEFAULT_META_LIMIT;
  }
  if (limit <= 0) {
    return 0;
  }
  return Math.floor(limit);
}

function getValidOwnHero(
  heroes: Record<HeroId, HeroEntry>,
  id: string,
): HeroEntry | undefined {
  if (
    id.trim().length === 0 ||
    FORBIDDEN_KEYS.has(id) ||
    !Object.hasOwn(heroes, id)
  ) {
    return undefined;
  }
  return heroes[id];
}

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function heroBadgeUri(hero: HeroEntry): string {
  return svgToDataUri(
    renderHeroBadgeSvg({
      id: hero.id,
      name: hero.name,
      iconSlug: hero.iconSlug,
      archetypeId: hero.archetypeId,
      damageClass: hero.damageClass,
      role: hero.roles[0],
      size: 48,
    }),
  );
}

function formatSlotLabel(slot: DraftSlot): string {
  return slot.kind === 'hero' ? 'Your Hero' : `Enemy ${slot.index + 1}`;
}

function collectPickedHeroIds(
  heroId: HeroId | null,
  enemies: EnemySlots,
): Set<HeroId> {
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
}

interface HeroTileProps {
  hero: HeroEntry;
  className: string;
  isPicked: boolean;
  disabled: boolean;
  onPick: (heroId: HeroId) => void;
}

function HeroTile({
  hero,
  className,
  isPicked,
  disabled,
  onPick,
}: HeroTileProps) {
  return (
    <button
      type="button"
      className={isPicked ? `${className} hero-tile--picked` : className}
      disabled={disabled || isPicked}
      aria-label={isPicked ? `${hero.name} (Picked)` : hero.name}
      onClick={() => onPick(hero.id)}
    >
      <img
        src={heroBadgeUri(hero)}
        alt=""
        aria-hidden="true"
        width={48}
        height={48}
        className="mobile-tile__badge"
      />
      <span className="mobile-tile__name">{hero.name}</span>
      {isPicked && <span className="mobile-tile__picked-tag">Picked</span>}
    </button>
  );
}

export function MobileBottomSheet({
  bundle,
  role,
  heroId,
  enemies,
  activeSlot,
  recentHeroIds,
  onSelectHero,
  onClose,
  disabled = false,
}: MobileBottomSheetProps) {
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<HeroClassTab>('all');
  const activeSlotLabel = formatSlotLabel(activeSlot);
  const trimmedQuery = query.trim();

  const pickedHeroIds = useMemo(
    () => collectPickedHeroIds(heroId, enemies),
    [heroId, enemies],
  );

  const topMetaRecent = useMemo(
    () =>
      buildTopMetaRecentHeroes(
        bundle.heroes,
        recentHeroIds,
        DEFAULT_META_LIMIT,
      ),
    [bundle.heroes, recentHeroIds],
  );

  const gridHeroes = useMemo(() => {
    const filteredHeroes: Record<HeroId, HeroEntry> = {};
    const filteredList: HeroEntry[] = [];
    for (const id of Object.keys(bundle.heroes)) {
      const hero = getValidOwnHero(bundle.heroes, id);
      if (!hero || !matchesHeroClassTab(hero.archetypeId, activeTab)) {
        continue;
      }
      filteredHeroes[id] = hero;
      filteredList.push(hero);
    }

    if (trimmedQuery === '') {
      filteredList.sort(
        (a, b) =>
          normalizePriority(b.pickPriority) - normalizePriority(a.pickPriority) ||
          compareIds(a.id, b.id),
      );
      return filteredList;
    }

    if (filteredList.length === 0) {
      return [];
    }

    return rankHeroes(query, filteredHeroes, {
      role,
      pickedHeroIds,
      targetSlotKind: activeSlot.kind,
      limit: filteredList.length,
    }).map((result) => result.hero);
  }, [bundle.heroes, activeTab, trimmedQuery, query, role, pickedHeroIds, activeSlot.kind]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const handlePickHero = (targetHeroId: HeroId) => {
    if (disabled || pickedHeroIds.has(targetHeroId)) {
      return;
    }
    if (onSelectHero(targetHeroId, { autoAdvance: true })) {
      onClose();
    }
  };

  return (
    <div
      className="mobile-sheet-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="mobile-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={`Pick ${activeSlotLabel}`}
      >
        <div className="mobile-sheet__header">
          <h2 className="mobile-sheet__title">Pick {activeSlotLabel}</h2>
          <button
            type="button"
            className="mobile-sheet__close"
            aria-label="Close hero picker"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <input
          type="text"
          className="mobile-sheet__search"
          aria-label={`Search ${activeSlotLabel}`}
          placeholder="Search hero or alias..."
          value={query}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setQuery(event.target.value)}
        />

        <div
          className="class-tabs"
          role="tablist"
          aria-label="Hero class filter"
        >
          {HERO_CLASS_TABS.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={
                  isSelected ? 'class-tab class-tab--active' : 'class-tab'
                }
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {trimmedQuery === '' && (
          <section
            className="mobile-sheet__section"
            aria-label="Recent and meta heroes"
          >
            <h3 className="mobile-sheet__section-title">Meta &amp; Recent</h3>
            <div className="quick-tap-strip">
              {topMetaRecent.map((hero) => (
                <HeroTile
                  key={hero.id}
                  hero={hero}
                  className="quick-tap-tile"
                  isPicked={pickedHeroIds.has(hero.id)}
                  disabled={disabled}
                  onPick={handlePickHero}
                />
              ))}
            </div>
          </section>
        )}

        <section className="mobile-sheet__section" aria-label="Hero grid">
          <h3 className="mobile-sheet__section-title">Heroes</h3>
          {gridHeroes.length === 0 ? (
            <p className="mobile-sheet__empty">
              No matching heroes for “{trimmedQuery}”.
            </p>
          ) : (
            <div className="hero-grid">
              {gridHeroes.map((hero) => (
                <HeroTile
                  key={hero.id}
                  hero={hero}
                  className="hero-grid-tile"
                  isPicked={pickedHeroIds.has(hero.id)}
                  disabled={disabled}
                  onPick={handlePickHero}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export function buildTopMetaRecentHeroes(
  heroes: Record<HeroId, HeroEntry>,
  recentHeroIds: readonly HeroId[],
  limit: number = DEFAULT_META_LIMIT,
): HeroEntry[] {
  const maxItems = normalizeLimit(limit);
  if (maxItems === 0) {
    return [];
  }

  const seen = new Set<HeroId>();
  const result: HeroEntry[] = [];

  for (const id of recentHeroIds) {
    if (result.length >= maxItems) {
      return result;
    }
    if (typeof id !== 'string' || seen.has(id)) {
      continue;
    }
    const hero = getValidOwnHero(heroes, id);
    if (!hero) {
      continue;
    }
    seen.add(id);
    result.push(hero);
  }

  if (result.length >= maxItems) {
    return result;
  }

  const backfill: HeroEntry[] = [];
  for (const id of Object.keys(heroes)) {
    if (seen.has(id)) {
      continue;
    }
    const hero = getValidOwnHero(heroes, id);
    if (!hero) {
      continue;
    }
    backfill.push(hero);
  }

  backfill.sort(
    (a, b) =>
      normalizePriority(b.pickPriority) - normalizePriority(a.pickPriority) ||
      compareIds(a.id, b.id),
  );

  for (const hero of backfill) {
    result.push(hero);
    if (result.length >= maxItems) {
      break;
    }
  }

  return result;
}
