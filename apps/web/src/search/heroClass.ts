import type { ArchetypeId } from '@mahoraga/data/types';

export type HeroClass =
  | 'tank'
  | 'fighter'
  | 'assassin'
  | 'mage'
  | 'mm'
  | 'support';

export type HeroClassTab = 'all' | HeroClass;

export const HERO_CLASS_TABS: ReadonlyArray<{
  id: HeroClassTab;
  label: string;
}> = [
  { id: 'all', label: 'All' },
  { id: 'tank', label: 'Tank' },
  { id: 'fighter', label: 'Fighter' },
  { id: 'assassin', label: 'Assassin' },
  { id: 'mage', label: 'Mage' },
  { id: 'mm', label: 'MM' },
  { id: 'support', label: 'Support' },
];

const HERO_CLASS_BY_PREFIX: Record<string, HeroClass> = {
  tank: 'tank',
  fighter: 'fighter',
  assassin: 'assassin',
  mage: 'mage',
  mm: 'mm',
  support: 'support',
};

export function deriveHeroClass(
  archetypeId: ArchetypeId | string,
): HeroClass | null {
  const underscoreIndex = archetypeId.indexOf('_');
  if (underscoreIndex <= 0) {
    return null;
  }
  const prefix = archetypeId.slice(0, underscoreIndex);
  if (!Object.hasOwn(HERO_CLASS_BY_PREFIX, prefix)) {
    return null;
  }
  return HERO_CLASS_BY_PREFIX[prefix] ?? null;
}

export function matchesHeroClassTab(
  archetypeId: ArchetypeId | string,
  tab: HeroClassTab,
): boolean {
  if (tab === 'all') {
    return true;
  }
  return deriveHeroClass(archetypeId) === tab;
}
