// Synthetic test fixtures for mutateBuild.test.ts ONLY.
// All hero attributes, spell cooldowns, overrides, and item entries below are
// structural synthetic placeholders — NOT real MLBB patch data or ITEM_AFFINITY values.
import type {
  DataBundle,
  HeroEntry,
  HeroOverride,
  ItemAffinityMap,
  ItemTagEntry,
  SpellEntry,
} from '@mahoraga/data/types';
import {
  createSyntheticArchetypesBundle,
  SYNTHETIC_PRD_ITEMS,
} from './synthetic_archetypes.ts';

export function makeSyntheticItem(
  id: string,
  overrides: Partial<ItemTagEntry> = {},
): ItemTagEntry {
  const tier = overrides.tier ?? 3;
  return {
    id,
    name: `Synthetic ${id}`,
    cost: tier === 2 ? 500 : 1000,
    tier,
    damageClass: 'universal',
    defenseChannel: 'none',
    buildsInto: [],
    uniquePassiveIds: [],
    flags: [],
    goldenStaffInteraction: 'none',
    verifiedTooltipHash: `synthetic_hash_${id}`,
    ...overrides,
  };
}

export function makeSyntheticSpell(
  id: string,
  overrides: Partial<SpellEntry> = {},
): SpellEntry {
  return {
    id,
    name: `Synthetic ${id}`,
    cooldownSec: 60,
    ...overrides,
  };
}

export function makeSyntheticHero(
  id: string,
  overrides: Partial<HeroEntry> = {},
): HeroEntry {
  return {
    id,
    name: `Synthetic ${id}`,
    aliases: [id],
    roles: ['gold'],
    lanePositions: ['gold'],
    archetypeId: 'mm_trinity',
    damageClass: 'physical',
    threatTags: [],
    selfTags: [],
    squishiness: 4,
    carryThreat: 3,
    frontlinePenalty: 0,
    pickPriority: 1,
    defaultSpell: 'synthetic_default_spell',
    emblemSetup: {
      emblemId: 'synthetic_emblem',
      tier1: 'synthetic_t1',
      tier2: 'synthetic_t2',
      tier3: 'synthetic_t3',
    },
    level1Skill: 'S1',
    maxOrder: ['S1', 'S2'],
    iconSlug: id,
    ...overrides,
  };
}

export interface SyntheticMutateBundleOptions {
  heroes?: Record<string, HeroEntry>;
  items?: Record<string, ItemTagEntry>;
  spells?: Record<string, SpellEntry>;
  overrides?: Record<string, HeroOverride>;
  itemAffinity?: ItemAffinityMap;
}

export function createSyntheticMutateBundle(
  options: SyntheticMutateBundleOptions = {},
): DataBundle {
  const base = createSyntheticArchetypesBundle();
  return {
    ...base,
    heroes: {
      ...base.heroes,
      ...(options.heroes ?? {}),
    },
    items: {
      ...SYNTHETIC_PRD_ITEMS,
      ...(options.items ?? {}),
    },
    spells: {
      retribution: makeSyntheticSpell('retribution'),
      synthetic_spell: makeSyntheticSpell('synthetic_spell'),
      ...(options.spells ?? {}),
    },
    overrides: {
      ...(options.overrides ?? {}),
    },
    itemAffinity: options.itemAffinity ?? {},
  };
}
