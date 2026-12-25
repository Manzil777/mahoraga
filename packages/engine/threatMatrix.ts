import type {
  DataBundle,
  HeroEntry,
  HeroId,
  ItemId,
  ThreatMatrixRow,
  ThreatTag,
  ThreatTier,
} from '@mahoraga/data/types';

export const TIER_BASE_WEIGHT: Record<ThreatTier, number> = {
  T1: 100,
  T2: 85,
  T3: 70,
  T4: 55,
};

const TIER_PRIORITY: readonly ThreatTier[] = ['T1', 'T2', 'T3', 'T4'];

export const THREAT_MATRIX: readonly ThreatMatrixRow[] = [
  {
    tag: 'heavy_heal_shield',
    gate: 'always',
    tiers: {
      T2: ['sea_halberd', 'glowing_wand', 'dominance_ice'],
    },
  },
  {
    tag: 'dash_lock',
    gate: 'dash_lock',
    tiers: {
      T1: ['winter_crown', 'rose_gold_meteor'],
      T4: ['immortality'],
    },
  },
  {
    tag: 'magic_burst',
    gate: 'always',
    tiers: {
      T1: ['valkyries_shield', 'rose_gold_meteor', 'winter_crown'],
      T4: ['oracle'],
    },
  },
  {
    tag: 'magic_dps',
    gate: 'always',
    tiers: {
      T1: ['radiant_armor', 'rose_gold_meteor'],
      T4: ['oracle'],
    },
  },
  {
    tag: 'phys_dive_burst',
    gate: 'always',
    tiers: {
      T1: ['wind_of_nature', 'winter_crown', 'antique_cuirass'],
      T4: ['immortality'],
    },
  },
  {
    tag: 'atk_spd_onhit',
    gate: 'always',
    tiers: {
      T1: ['wind_of_nature', 'winter_crown'],
      T4: ['chastise_pauldron', 'blade_armor'],
    },
  },
  {
    tag: 'crit_mm',
    gate: 'always',
    tiers: {
      T1: ['wind_of_nature', 'blade_armor'],
      T4: ['chastise_pauldron'],
    },
  },
  {
    tag: 'high_hp_tank',
    gate: 'always',
    tiers: {
      T3: ['demon_hunter_sword', 'wishing_lantern', 'glowing_wand'],
    },
  },
  {
    tag: 'high_armor_stack',
    gate: 'always',
    tiers: {
      T3: ['malefic_roar', 'malefic_gun', 'divine_glaive'],
    },
  },
  {
    tag: 'heavy_cc',
    gate: 'always',
    tiers: {
      T1: ['winter_crown', 'brute_force_breastplate'],
      T4: ['immortality'],
    },
  },
  {
    tag: 'excess_single_burst',
    gate: 'always',
    tiers: {
      T1: ['winter_crown', 'rose_gold_meteor', 'guardian_helmet'],
      T4: ['immortality'],
    },
  },
  {
    tag: 'poke_siege',
    gate: 'always',
    tiers: {
      T4: ['valkyries_shield', 'radiant_armor', 'guardian_helmet', 'oracle'],
    },
  },
];

export interface ThreatResolutionContext {
  hero: HeroEntry;
  enemyIds: readonly HeroId[];
}

export interface CandidateThreatResolution {
  effectiveTier: ThreatTier;
  tierBase: number;
  matchedEnemyIds: HeroId[];
  hitCount: number;
  matchedTags: ThreatTag[];
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function isGateOpen(
  gate: ThreatMatrixRow['gate'],
  hero: HeroEntry,
): boolean {
  if (gate === 'always') {
    return true;
  }
  return hero.selfTags.includes('dash_dependent') || hero.squishiness >= 4;
}

export function resolveCandidateThreat(
  itemId: ItemId,
  context: ThreatResolutionContext,
  bundle: DataBundle,
): CandidateThreatResolution | null {
  const enemyById = new Map<HeroId, HeroEntry>();
  for (const enemyId of context.enemyIds) {
    if (enemyById.has(enemyId) || !Object.hasOwn(bundle.heroes, enemyId)) {
      continue;
    }
    const enemy = bundle.heroes[enemyId];
    if (enemy !== undefined) {
      enemyById.set(enemyId, enemy);
    }
  }
  const enemies = [...enemyById.values()].sort((a, b) =>
    compareIds(a.id, b.id),
  );

  for (const tier of TIER_PRIORITY) {
    const matchedEnemyIdSet = new Set<HeroId>();
    const matchedTagSet = new Set<ThreatTag>();

    for (const row of THREAT_MATRIX) {
      const tierItems = row.tiers[tier];
      if (!tierItems || !tierItems.includes(itemId)) {
        continue;
      }
      if (!isGateOpen(row.gate, context.hero)) {
        continue;
      }

      let tagMatched = false;
      for (const enemy of enemies) {
        if (enemy.threatTags.includes(row.tag)) {
          matchedEnemyIdSet.add(enemy.id);
          tagMatched = true;
        }
      }
      if (tagMatched) {
        matchedTagSet.add(row.tag);
      }
    }

    if (matchedEnemyIdSet.size > 0) {
      const matchedEnemyIds = [...matchedEnemyIdSet].sort(compareIds);
      const matchedTags = [...matchedTagSet].sort(compareIds);
      return {
        effectiveTier: tier,
        tierBase: TIER_BASE_WEIGHT[tier],
        matchedEnemyIds,
        hitCount: matchedEnemyIds.length,
        matchedTags,
      };
    }
  }

  return null;
}
