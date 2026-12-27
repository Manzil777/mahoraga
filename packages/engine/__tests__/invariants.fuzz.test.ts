import { describe, expect, it } from 'vitest';
import type {
  ArchetypeId,
  DataBundle,
  EngineInput,
  HeroEntry,
  HeroId,
  HeroOverride,
  ItemAffinityMap,
  ItemId,
  Role,
  RuleEntry,
  ThreatTag,
} from '@mahoraga/data/types';
import {
  ARCHETYPES,
  THREAT_MATRIX,
  generateThreatRules,
  mutateBuild,
  runGuards,
} from '../index.ts';
import { MAX_ITERATIONS } from '../guards.ts';
import {
  createSyntheticMutateBundle,
  makeSyntheticHero,
  makeSyntheticSpell,
} from './fixtures/synthetic_mutate.ts';
import {
  makeSyntheticBaselineMap,
  makeSyntheticRule,
} from './fixtures/synthetic_threat_rules.ts';

const ARCHETYPE_IDS = Object.keys(ARCHETYPES) as ArchetypeId[];
const ALL_THREAT_TAGS: readonly ThreatTag[] = [
  'heavy_heal_shield',
  'dash_lock',
  'magic_burst',
  'magic_dps',
  'phys_dive_burst',
  'atk_spd_onhit',
  'crit_mm',
  'high_hp_tank',
  'high_armor_stack',
  'heavy_cc',
  'excess_single_burst',
  'poke_siege',
];

function getOwn<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function nextInt(rng: () => number, minInclusive: number, maxInclusive: number): number {
  return minInclusive + Math.floor(rng() * (maxInclusive - minInclusive + 1));
}

function sampleDistinctEnemies(
  pool: readonly HeroId[],
  count: number,
  rng: () => number,
): HeroId[] {
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = nextInt(rng, 0, i);
    const current = copy[i];
    const swap = copy[j];
    if (current !== undefined && swap !== undefined) {
      copy[i] = swap;
      copy[j] = current;
    }
  }
  return copy.slice(0, count);
}

function permute<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) {
    return [[...items]];
  }
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += 1) {
    const head = items[i];
    if (head === undefined) {
      continue;
    }
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const tail of permute(rest)) {
      result.push([head, ...tail]);
    }
  }
  return result;
}

function zeroAffinityRow(): Record<ArchetypeId, number> {
  const row = {} as Record<ArchetypeId, number>;
  for (const archetypeId of ARCHETYPE_IDS) {
    row[archetypeId] = 0;
  }
  return row;
}

function createPermutationBundle(): {
  bundle: DataBundle;
  heroId: HeroId;
  enemyIds: readonly HeroId[];
} {
  const heroId = 'syn_perm_self_mage';
  const heroes: Record<string, HeroEntry> = {
    [heroId]: makeSyntheticHero(heroId, {
      archetypeId: 'mage_burst',
      damageClass: 'magic',
      roles: ['mid'],
      lanePositions: ['mid'],
      selfTags: ['squishy', 'dash_dependent'],
      squishiness: 4,
      carryThreat: 5,
      frontlinePenalty: 0,
      defaultSpell: 'synthetic_spell',
    }),
    syn_perm_enemy_mid: makeSyntheticHero('syn_perm_enemy_mid', {
      archetypeId: 'mage_burst',
      damageClass: 'magic',
      roles: ['mid'],
      lanePositions: ['mid'],
      threatTags: ['magic_burst', 'heavy_cc'],
      squishiness: 5,
      carryThreat: 5,
      frontlinePenalty: 0,
    }),
    syn_perm_enemy_gold: makeSyntheticHero('syn_perm_enemy_gold', {
      archetypeId: 'mm_crit',
      damageClass: 'physical',
      roles: ['gold'],
      lanePositions: ['gold'],
      threatTags: ['heavy_heal_shield', 'crit_mm'],
      squishiness: 5,
      carryThreat: 4,
      frontlinePenalty: 0,
    }),
    syn_perm_enemy_jungle: makeSyntheticHero('syn_perm_enemy_jungle', {
      archetypeId: 'assassin_phys_pen',
      damageClass: 'physical',
      roles: ['jungle'],
      lanePositions: ['jungle'],
      threatTags: ['phys_dive_burst', 'dash_lock'],
      squishiness: 4,
      carryThreat: 4,
      frontlinePenalty: 0,
    }),
    syn_perm_enemy_exp: makeSyntheticHero('syn_perm_enemy_exp', {
      archetypeId: 'fighter_sustain',
      damageClass: 'physical',
      roles: ['exp'],
      lanePositions: ['exp'],
      threatTags: ['heavy_cc', 'high_hp_tank'],
      squishiness: 2,
      carryThreat: 3,
      frontlinePenalty: 1,
    }),
    syn_perm_enemy_roam: makeSyntheticHero('syn_perm_enemy_roam', {
      archetypeId: 'support_enchanter',
      damageClass: 'magic',
      roles: ['roam'],
      lanePositions: ['roam'],
      threatTags: ['magic_burst', 'heavy_heal_shield'],
      squishiness: 4,
      carryThreat: 2,
      frontlinePenalty: 1,
    }),
  };

  // Synthetic affinities crafted to exercise contention, promotion, rush, and swap.
  const mageAffinityEntries: Array<[ItemId, number]> = [
    ['valkyries_shield', 1.2],
    ['glowing_wand', 1.0],
    ['winter_crown', 0.9],
    ['antique_cuirass', 0.8],
    ['blood_wings', 0.9],
    ['divine_glaive', 0.9],
    ['oracle', 0.8],
    ['immortality', 0.8],
  ];
  const itemAffinity: ItemAffinityMap = {};
  for (const [itemId, value] of mageAffinityEntries) {
    const row = zeroAffinityRow();
    row.mage_burst = value;
    itemAffinity[itemId] = row;
  }

  const rules: RuleEntry[] = [
    makeSyntheticRule({
      id: 'syn_perm_rule_override',
      topicKey: 'topic_valk_override',
      precedence: 'hero_override',
      heroId,
      requiresBuiltItem: 'valkyries_shield',
      priority: 90,
      templateWhenBuilt: 'Synthetic rule bound to built valkyries_shield.',
      templateWhenAbsent: 'Synthetic absent rule for valkyries_shield.',
    }),
    makeSyntheticRule({
      id: 'syn_perm_rule_antiheal',
      topicKey: 'topic_antiheal',
      precedence: 'enemy',
      enemyTag: 'heavy_heal_shield',
      requiresBuiltItem: 'glowing_wand',
      priority: 70,
      templateWhenBuilt: 'Synthetic anti-heal rule bound to glowing_wand.',
    }),
    makeSyntheticRule({
      id: 'syn_perm_rule_dash',
      topicKey: 'topic_dash_lock',
      precedence: 'self_x_enemy',
      heroSelfTag: 'dash_dependent',
      enemyTag: 'dash_lock',
      requiresBuiltItem: 'winter_crown',
      priority: 60,
      templateWhenBuilt: 'Synthetic built winter_crown rule.',
      templateWhenAbsent: 'Synthetic absent winter_crown warning.',
    }),
  ];

  const base = createSyntheticMutateBundle({
    heroes,
    spells: {
      purify: makeSyntheticSpell('purify', {
        cooldownSec: 90,
        swapTrigger: {
          minTagCounts: { heavy_cc: 2 },
          minSquishiness: 4,
          excludeRoles: ['jungle'],
          reason: 'Synthetic purify hint for heavy CC.',
        },
      }),
    },
    overrides: {
      [heroId]: {
        heroId,
        patchVerified: 'synthetic-0.0.0',
        customRules: ['syn_perm_rule_override'],
      },
    },
    itemAffinity,
  });

  const bundle: DataBundle = {
    ...base,
    rules: {
      rules,
      archetypeBaselineRules: makeSyntheticBaselineMap({
        mage_burst: [
          makeSyntheticRule({
            id: 'syn_perm_base_1',
            topicKey: 'topic_base_1',
            precedence: 'baseline',
            archetypeId: 'mage_burst',
            priority: 10,
            templateWhenBuilt: 'Synthetic baseline rule 1 for mage_burst.',
          }),
          makeSyntheticRule({
            id: 'syn_perm_base_2',
            topicKey: 'topic_base_2',
            precedence: 'baseline',
            archetypeId: 'mage_burst',
            priority: 10,
            templateWhenBuilt: 'Synthetic baseline rule 2 for mage_burst.',
          }),
        ],
      }),
    },
  };

  return {
    bundle,
    heroId,
    enemyIds: [
      'syn_perm_enemy_mid',
      'syn_perm_enemy_gold',
      'syn_perm_enemy_jungle',
      'syn_perm_enemy_exp',
      'syn_perm_enemy_roam',
    ],
  };
}

function collectReferencedItemIds(): Set<ItemId> {
  const ids = new Set<ItemId>();
  for (const row of THREAT_MATRIX) {
    for (const tierItems of Object.values(row.tiers)) {
      if (!tierItems) {
        continue;
      }
      for (const itemId of tierItems) {
        ids.add(itemId);
      }
    }
  }
  for (const archetypeId of ARCHETYPE_IDS) {
    const archetype = getOwn(ARCHETYPES, archetypeId);
    if (!archetype) {
      continue;
    }
    for (const itemId of archetype.coreItems) {
      ids.add(itemId);
    }
    for (const itemId of archetype.defaultFlexItems) {
      ids.add(itemId);
    }
  }
  return ids;
}

function createFuzzBundle(): {
  bundle: DataBundle;
  rosterIds: readonly HeroId[];
  enemyPoolIds: readonly HeroId[];
} {
  const rosterSpecs: Array<{
    archetypeId: ArchetypeId;
    roles: Role[];
    lanePositions: Role[];
    damageClass: 'physical' | 'magic';
    selfTags: HeroEntry['selfTags'];
    threatTags: ThreatTag[];
    squishiness: number;
    carryThreat: number;
    frontlinePenalty: number;
  }> = [
    {
      archetypeId: 'mm_trinity',
      roles: ['gold'],
      lanePositions: ['gold'],
      damageClass: 'physical',
      selfTags: ['squishy', 'aa_reliant'],
      threatTags: ['atk_spd_onhit', 'high_hp_tank'],
      squishiness: 4,
      carryThreat: 5,
      frontlinePenalty: 0,
    },
    {
      archetypeId: 'mm_crit',
      roles: ['gold'],
      lanePositions: ['gold'],
      damageClass: 'physical',
      selfTags: ['squishy', 'aa_reliant'],
      threatTags: ['crit_mm', 'poke_siege'],
      squishiness: 5,
      carryThreat: 5,
      frontlinePenalty: 0,
    },
    {
      archetypeId: 'mm_caster_pen',
      roles: ['gold', 'mid'],
      lanePositions: ['gold', 'mid'],
      damageClass: 'physical',
      selfTags: ['squishy', 'dash_dependent'],
      threatTags: ['excess_single_burst', 'high_armor_stack'],
      squishiness: 4,
      carryThreat: 4,
      frontlinePenalty: 0,
    },
    {
      archetypeId: 'mm_magic_dps',
      roles: ['gold', 'jungle'],
      lanePositions: ['gold'],
      damageClass: 'magic',
      selfTags: ['squishy', 'aa_reliant'],
      threatTags: ['magic_dps', 'atk_spd_onhit'],
      squishiness: 4,
      carryThreat: 5,
      frontlinePenalty: 0,
    },
    {
      archetypeId: 'mage_burst',
      roles: ['mid'],
      lanePositions: ['mid'],
      damageClass: 'magic',
      selfTags: ['squishy', 'dash_dependent'],
      threatTags: ['magic_burst', 'heavy_cc'],
      squishiness: 5,
      carryThreat: 5,
      frontlinePenalty: 0,
    },
    {
      archetypeId: 'mage_dps_burn',
      roles: ['mid', 'roam'],
      lanePositions: ['mid'],
      damageClass: 'magic',
      selfTags: ['squishy', 'channeled_ult'],
      threatTags: ['magic_dps', 'poke_siege', 'heavy_heal_shield'],
      squishiness: 4,
      carryThreat: 4,
      frontlinePenalty: 0,
    },
    {
      archetypeId: 'assassin_phys_pen',
      roles: ['jungle', 'exp'],
      lanePositions: ['jungle'],
      damageClass: 'physical',
      selfTags: ['dash_dependent', 'damage_roamer'],
      threatTags: ['phys_dive_burst', 'dash_lock'],
      squishiness: 4,
      carryThreat: 4,
      frontlinePenalty: 0,
    },
    {
      archetypeId: 'assassin_magic_dive',
      roles: ['jungle', 'mid'],
      lanePositions: ['jungle', 'mid'],
      damageClass: 'magic',
      selfTags: ['dash_dependent', 'squishy'],
      threatTags: ['magic_burst', 'dash_lock', 'excess_single_burst'],
      squishiness: 4,
      carryThreat: 4,
      frontlinePenalty: 0,
    },
    {
      archetypeId: 'fighter_sustain',
      roles: ['exp', 'jungle'],
      lanePositions: ['exp'],
      damageClass: 'physical',
      selfTags: ['channeled_ult'],
      threatTags: ['heavy_heal_shield', 'high_armor_stack'],
      squishiness: 2,
      carryThreat: 3,
      frontlinePenalty: 1,
    },
    {
      archetypeId: 'fighter_burst',
      roles: ['exp', 'roam'],
      lanePositions: ['exp'],
      damageClass: 'physical',
      selfTags: ['dash_dependent', 'damage_roamer'],
      threatTags: ['phys_dive_burst', 'dash_lock'],
      squishiness: 2,
      carryThreat: 3,
      frontlinePenalty: 1,
    },
    {
      archetypeId: 'fighter_magic_bruiser',
      roles: ['exp', 'mid'],
      lanePositions: ['exp'],
      damageClass: 'magic',
      selfTags: ['dash_dependent'],
      threatTags: ['magic_dps', 'heavy_heal_shield'],
      squishiness: 2,
      carryThreat: 3,
      frontlinePenalty: 1,
    },
    {
      archetypeId: 'tank_roam',
      roles: ['roam', 'exp'],
      lanePositions: ['roam'],
      damageClass: 'physical',
      selfTags: ['engage_setter'],
      threatTags: ['heavy_cc', 'high_hp_tank', 'high_armor_stack'],
      squishiness: 1,
      carryThreat: 1,
      frontlinePenalty: 3,
    },
    {
      archetypeId: 'tank_jungle',
      roles: ['jungle', 'roam'],
      lanePositions: ['jungle'],
      damageClass: 'magic',
      selfTags: ['engage_setter'],
      threatTags: ['high_hp_tank', 'heavy_cc'],
      squishiness: 1,
      carryThreat: 2,
      frontlinePenalty: 3,
    },
    {
      archetypeId: 'support_enchanter',
      roles: ['roam', 'mid'],
      lanePositions: ['roam'],
      damageClass: 'magic',
      selfTags: ['healer_shielder', 'squishy'],
      threatTags: ['heavy_heal_shield', 'heavy_cc', 'poke_siege'],
      squishiness: 4,
      carryThreat: 2,
      frontlinePenalty: 1,
    },
  ];

  const heroes: Record<string, HeroEntry> = {};
  const rosterIds: HeroId[] = [];
  for (const spec of rosterSpecs) {
    const heroId = `syn_fuzz_${spec.archetypeId}`;
    rosterIds.push(heroId);
    heroes[heroId] = makeSyntheticHero(heroId, {
      archetypeId: spec.archetypeId,
      roles: spec.roles,
      lanePositions: spec.lanePositions,
      damageClass: spec.damageClass,
      selfTags: spec.selfTags,
      threatTags: spec.threatTags,
      squishiness: spec.squishiness,
      carryThreat: spec.carryThreat,
      frontlinePenalty: spec.frontlinePenalty,
      defaultSpell: 'synthetic_spell',
    });
  }

  // Extra synthetic enemies so drafts stay rich with every threat tag.
  const extraEnemies: HeroEntry[] = [
    makeSyntheticHero('syn_fuzz_extra_cc_tank', {
      archetypeId: 'tank_roam',
      damageClass: 'physical',
      roles: ['roam'],
      lanePositions: ['roam'],
      threatTags: ['heavy_cc', 'high_hp_tank'],
      squishiness: 1,
      carryThreat: 1,
      frontlinePenalty: 3,
    }),
    makeSyntheticHero('syn_fuzz_extra_burst_mage', {
      archetypeId: 'mage_burst',
      damageClass: 'magic',
      roles: ['mid'],
      lanePositions: ['mid'],
      threatTags: ['magic_burst', 'excess_single_burst', 'heavy_cc'],
      squishiness: 5,
      carryThreat: 5,
      frontlinePenalty: 0,
    }),
    makeSyntheticHero('syn_fuzz_extra_dive_assassin', {
      archetypeId: 'assassin_phys_pen',
      damageClass: 'physical',
      roles: ['jungle'],
      lanePositions: ['jungle'],
      threatTags: ['phys_dive_burst', 'dash_lock', 'excess_single_burst'],
      squishiness: 4,
      carryThreat: 4,
      frontlinePenalty: 0,
    }),
    makeSyntheticHero('syn_fuzz_extra_sustain_fighter', {
      archetypeId: 'fighter_sustain',
      damageClass: 'physical',
      roles: ['exp'],
      lanePositions: ['exp'],
      threatTags: ['heavy_heal_shield', 'high_armor_stack', 'phys_dive_burst'],
      squishiness: 2,
      carryThreat: 3,
      frontlinePenalty: 1,
    }),
  ];
  for (const enemy of extraEnemies) {
    heroes[enemy.id] = enemy;
  }

  const overrides: Record<string, HeroOverride> = {
    syn_fuzz_mm_crit: {
      heroId: 'syn_fuzz_mm_crit',
      patchVerified: 'synthetic-0.0.0',
      forcedBoots: 'warrior_boots',
    },
    syn_fuzz_tank_jungle: {
      heroId: 'syn_fuzz_tank_jungle',
      patchVerified: 'synthetic-0.0.0',
      forcedBlessing: 'flame_retribution',
    },
    syn_fuzz_mm_caster_pen: {
      heroId: 'syn_fuzz_mm_caster_pen',
      patchVerified: 'synthetic-0.0.0',
      bannedItems: ['rose_gold_meteor', 'sea_halberd'],
    },
    syn_fuzz_mage_dps_burn: {
      heroId: 'syn_fuzz_mage_dps_burn',
      patchVerified: 'synthetic-0.0.0',
      coreOverrides: ['enchanted_talisman', 'starlium_scythe'],
      customRules: ['syn_fuzz_rule_override'],
    },
    syn_fuzz_support_enchanter: {
      heroId: 'syn_fuzz_support_enchanter',
      patchVerified: 'synthetic-0.0.0',
      waivers: [
        {
          guardId: 'SINGLE_ACTIVE_EQUIPMENT',
          reason: 'Synthetic fuzz waiver for active equipment.',
          verifiedPatch: 'synthetic-0.0.0',
        },
      ],
    },
  };

  const base = createSyntheticMutateBundle({
    heroes,
    spells: {
      purify: makeSyntheticSpell('purify', {
        cooldownSec: 90,
        swapTrigger: {
          minTagCounts: { heavy_cc: 2 },
          minSquishiness: 4,
          excludeRoles: ['jungle'],
          reason: 'Synthetic purify swap hint for heavy CC.',
        },
      }),
    },
    overrides,
  });

  // Synthetic itemAffinity covering items referenced in THREAT_MATRIX and ARCHETYPES.
  const referencedItemIds = [...collectReferencedItemIds()].sort();
  const itemAffinity: ItemAffinityMap = {};
  for (let itemIdx = 0; itemIdx < referencedItemIds.length; itemIdx += 1) {
    const itemId = referencedItemIds[itemIdx];
    if (!itemId) {
      continue;
    }
    const item = getOwn(base.items, itemId);
    if (!item || item.flags.includes('is_boots')) {
      continue;
    }
    const row = zeroAffinityRow();
    for (let archIdx = 0; archIdx < ARCHETYPE_IDS.length; archIdx += 1) {
      const archetypeId = ARCHETYPE_IDS[archIdx];
      if (!archetypeId) {
        continue;
      }
      const archetype = getOwn(ARCHETYPES, archetypeId);
      if (!archetype) {
        continue;
      }
      const isPureOffensive =
        !item.flags.includes('defensive') && !item.flags.includes('is_boots');
      if (
        isPureOffensive &&
        archetype.damageClass === 'universal' &&
        (itemId === 'sea_halberd' || itemId === 'glowing_wand')
      ) {
        // Deliberately non-zero so DAMAGE_CLASS_INTEGRITY pruning is exercised.
        row[archetypeId] = 0.55;
      } else if (
        item.damageClass === 'universal' ||
        item.damageClass === archetype.damageClass
      ) {
        const isDefaultFlex = archetype.defaultFlexItems.includes(itemId);
        const offset = ((itemIdx + archIdx) % 5) * 0.05;
        row[archetypeId] = Number(
          ((isDefaultFlex ? 1.0 : 0.8) + offset).toFixed(2),
        );
      } else if (item.flags.includes('defensive')) {
        row[archetypeId] = 0.75;
      } else {
        row[archetypeId] = 0;
      }
    }
    itemAffinity[itemId] = row;
  }

  const rules: RuleEntry[] = [
    makeSyntheticRule({
      id: 'syn_fuzz_rule_override',
      topicKey: 'topic_fuzz_override',
      precedence: 'hero_override',
      heroId: 'syn_fuzz_mage_dps_burn',
      priority: 95,
      templateWhenBuilt: 'Synthetic override rule for mage_dps_burn.',
    }),
    makeSyntheticRule({
      id: 'syn_fuzz_rule_winter',
      topicKey: 'topic_fuzz_winter',
      precedence: 'self_x_enemy',
      heroSelfTag: 'dash_dependent',
      enemyTag: 'dash_lock',
      requiresBuiltItem: 'winter_crown',
      priority: 75,
      templateWhenBuilt: 'Synthetic rule with built winter_crown.',
      templateWhenAbsent: 'Synthetic rule when winter_crown is unbuilt.',
    }),
    makeSyntheticRule({
      id: 'syn_fuzz_rule_antiheal_phys',
      topicKey: 'topic_fuzz_antiheal',
      precedence: 'enemy',
      enemyTag: 'heavy_heal_shield',
      requiresBuiltItem: 'sea_halberd',
      priority: 65,
      templateWhenBuilt: 'Synthetic rule bound to sea_halberd.',
    }),
    makeSyntheticRule({
      id: 'syn_fuzz_rule_antiheal_tank',
      topicKey: 'topic_fuzz_antiheal',
      precedence: 'enemy',
      enemyTag: 'heavy_heal_shield',
      requiresBuiltItem: 'dominance_ice',
      priority: 60,
      templateWhenBuilt: 'Synthetic rule bound to dominance_ice.',
    }),
    makeSyntheticRule({
      id: 'syn_fuzz_rule_lane_burst',
      topicKey: 'topic_fuzz_lane',
      precedence: 'lane_opponent',
      enemyTag: 'magic_burst',
      requiresBuiltItem: 'valkyries_shield',
      priority: 55,
      templateWhenBuilt: 'Synthetic lane burst rule bound to valkyries_shield.',
      templateWhenAbsent: 'Synthetic lane burst warning without valkyries_shield.',
    }),
  ];

  const baselineOverrides: Partial<Record<ArchetypeId, RuleEntry[]>> = {};
  for (const archetypeId of ARCHETYPE_IDS) {
    baselineOverrides[archetypeId] = [
      makeSyntheticRule({
        id: `syn_fuzz_base_${archetypeId}_1`,
        topicKey: `topic_base_${archetypeId}_1`,
        precedence: 'baseline',
        archetypeId,
        priority: 10,
        templateWhenBuilt: `Synthetic baseline 1 for ${archetypeId}.`,
      }),
      makeSyntheticRule({
        id: `syn_fuzz_base_${archetypeId}_2`,
        topicKey: `topic_base_${archetypeId}_2`,
        precedence: 'baseline',
        archetypeId,
        priority: 10,
        templateWhenBuilt: `Synthetic baseline 2 for ${archetypeId}.`,
      }),
      makeSyntheticRule({
        id: `syn_fuzz_base_${archetypeId}_3`,
        topicKey: `topic_base_${archetypeId}_3`,
        precedence: 'baseline',
        archetypeId,
        priority: 10,
        templateWhenBuilt: `Synthetic baseline 3 for ${archetypeId}.`,
      }),
      makeSyntheticRule({
        id: `syn_fuzz_base_${archetypeId}_4`,
        topicKey: `topic_base_${archetypeId}_4`,
        precedence: 'baseline',
        archetypeId,
        priority: 10,
        templateWhenBuilt: `Synthetic baseline 4 for ${archetypeId}.`,
      }),
    ];
  }

  const bundle: DataBundle = {
    ...base,
    rules: {
      rules,
      archetypeBaselineRules: makeSyntheticBaselineMap(baselineOverrides),
    },
    itemAffinity,
  };

  return {
    bundle,
    rosterIds,
    enemyPoolIds: Object.keys(heroes).sort(),
  };
}

describe('engine invariants and fuzz suite (slice 10)', () => {
  it('bounds guard iteration limit to MAX_ITERATIONS === 10', () => {
    expect(MAX_ITERATIONS).toBe(10);
  });

  it('produces bit-for-bit identical output across all 5! = 120 enemy permutations', () => {
    const { bundle, heroId, enemyIds } = createPermutationBundle();
    const permutations = permute(enemyIds);
    expect(permutations).toHaveLength(120);
    expect(new Set(permutations.map((perm) => perm.join('|'))).size).toBe(120);

    const baseInput: EngineInput = {
      heroId,
      role: 'mid',
      enemyIds: [...enemyIds],
    };
    const baselineBuild = mutateBuild(baseInput, bundle);
    const baselineThreatRules = generateThreatRules(
      baseInput,
      baselineBuild,
      bundle,
    );
    const baselineJson = JSON.stringify({
      build: baselineBuild,
      threatRules: baselineThreatRules,
    });

    // Verify the baseline draft exercises every optional output path.
    expect(baselineBuild.slots[0].itemId).toBe('tough_boots');
    expect(baselineBuild.slots[3]).toMatchObject({
      slotIndex: 4,
      itemId: 'valkyries_shield',
      origin: 'flex',
      tier: 'T1',
    });
    expect(baselineBuild.slots[4]).toMatchObject({
      slotIndex: 5,
      itemId: 'holy_crystal',
      origin: 'core',
    });
    expect(baselineBuild.slots[5]).toMatchObject({
      slotIndex: 6,
      itemId: 'glowing_wand',
      origin: 'flex',
      tier: 'T2',
    });
    expect(baselineBuild.rushTrigger).not.toBeNull();
    expect(baselineBuild.rushTrigger?.kind).toBe('build_path_rush');
    expect(baselineBuild.lateGameSwap).not.toBeNull();
    expect(baselineBuild.spellSwapHint).not.toBeNull();
    expect(baselineBuild.spellSwapHint?.spellId).toBe('purify');
    expect(
      baselineBuild.guardLogs.filter((log) => log.severity === 'error'),
    ).toEqual([]);
    expect(
      baselineThreatRules.rules.some((rule) => rule.precedence !== 'baseline'),
    ).toBe(true);
    expect(
      baselineThreatRules.rules.some((rule) => rule.precedence === 'baseline'),
    ).toBe(true);

    for (const permutedEnemyIds of permutations) {
      const input: EngineInput = {
        heroId,
        role: 'mid',
        enemyIds: permutedEnemyIds,
      };
      const build = mutateBuild(input, bundle);
      const threatRules = generateThreatRules(input, build, bundle);
      expect(JSON.stringify({ build, threatRules })).toBe(baselineJson);
    }
  });

  it('satisfies all invariants across 1,470 seeded synthetic roster x role drafts under <10ms P99', () => {
    const { bundle, rosterIds, enemyPoolIds } = createFuzzBundle();
    expect(rosterIds).toHaveLength(ARCHETYPE_IDS.length);

    // Confirm synthetic roster covers all 12 threat tags and THREAT_MATRIX/ARCHETYPES items exist.
    const coveredTags = new Set<ThreatTag>();
    for (const enemyId of enemyPoolIds) {
      const enemy = getOwn(bundle.heroes, enemyId);
      if (enemy) {
        for (const tag of enemy.threatTags) {
          coveredTags.add(tag);
        }
      }
    }
    for (const tag of ALL_THREAT_TAGS) {
      expect(coveredTags.has(tag)).toBe(true);
    }
    for (const itemId of collectReferencedItemIds()) {
      expect(Object.hasOwn(bundle.items, itemId)).toBe(true);
    }

    const rng = createMulberry32(0x5eed10f2);
    const iterationsPerArchetype = 105;

    // Warm up before timing.
    const warmupHeroId = rosterIds[0];
    if (warmupHeroId) {
      for (let w = 0; w < 5; w += 1) {
        const warmupInput: EngineInput = {
          heroId: warmupHeroId,
          role: 'gold',
          enemyIds: enemyPoolIds
            .filter((id) => id !== warmupHeroId)
            .slice(0, w + 1),
        };
        const warmupBuild = mutateBuild(warmupInput, bundle);
        generateThreatRules(warmupInput, warmupBuild, bundle);
      }
    }

    const durationsMs: number[] = [];
    let totalRuns = 0;
    let jungleRuns = 0;
    let roamRuns = 0;
    let buildPathRushCount = 0;
    let tempSurvivalHoldCount = 0;
    let lateGameSwapCount = 0;
    let spellSwapHintCount = 0;

    for (const heroId of rosterIds) {
      const hero = getOwn(bundle.heroes, heroId);
      if (!hero) {
        throw new Error(`Missing synthetic hero "${heroId}".`);
      }
      const archetype = getOwn(ARCHETYPES, hero.archetypeId);
      if (!archetype) {
        throw new Error(`Missing archetype "${hero.archetypeId}".`);
      }
      const override = getOwn(bundle.overrides, hero.id);
      const coreIds = override?.coreOverrides ?? archetype.coreItems;
      const roleChoices: Role[] = [
        ...new Set<Role>([...hero.lanePositions, 'jungle', 'roam']),
      ];
      const eligibleEnemies = enemyPoolIds.filter((id) => id !== hero.id);

      for (let i = 0; i < iterationsPerArchetype; i += 1) {
        const role = roleChoices[i % roleChoices.length] ?? 'mid';
        const enemyCount = nextInt(rng, 0, 5);
        const enemyIds = sampleDistinctEnemies(eligibleEnemies, enemyCount, rng);
        const laneOpponentId =
          enemyIds.length > 0 && rng() < 0.5
            ? enemyIds[nextInt(rng, 0, enemyIds.length - 1)]
            : undefined;
        const input: EngineInput = {
          heroId: hero.id,
          role,
          enemyIds,
          ...(laneOpponentId !== undefined ? { laneOpponentId } : {}),
        };

        const startMs = Date.now();
        const build = mutateBuild(input, bundle);
        const threatRules = generateThreatRules(input, build, bundle);
        durationsMs.push(Date.now() - startMs);
        totalRuns += 1;

        // Exact 6 distinct valid slots indexed 1..6.
        expect(build.slots).toHaveLength(6);
        const slotItemIds = new Set<ItemId>();
        for (let s = 0; s < build.slots.length; s += 1) {
          const slot = build.slots[s];
          expect(slot).toBeDefined();
          if (!slot) {
            continue;
          }
          expect(slot.slotIndex).toBe(s + 1);
          expect(Object.hasOwn(bundle.items, slot.itemId)).toBe(true);
          slotItemIds.add(slot.itemId);
        }
        expect(slotItemIds.size).toBe(6);

        // Zero guard errors and no convergence failures.
        expect(
          build.guardLogs.filter((log) => log.severity === 'error'),
        ).toEqual([]);
        expect(
          build.guardLogs.some(
            (log) => log.guardId === 'GUARD_CONVERGENCE_FAILURE',
          ),
        ).toBe(false);

        // Re-running runGuards directly on the emitted build converges cleanly within MAX_ITERATIONS.
        const directGuard = runGuards(
          build.slots.map((slot, idx) =>
            idx === 0 && slot.kind === 'boot'
              ? { itemId: slot.itemId, bootModifier: slot.modifier }
              : { itemId: slot.itemId },
          ),
          {
            heroId: hero.id,
            waivers: override?.waivers,
            bannedItems: override?.bannedItems,
            coreItemIds: coreIds,
            rejectedIds: override?.bannedItems ?? [],
            archetypeId: hero.archetypeId,
            archetypeDamageClass: archetype.damageClass,
            fallbackCandidates: [...archetype.defaultFlexItems],
          },
          bundle,
        );
        expect(directGuard.converged).toBe(true);
        expect(
          directGuard.logs.filter((log) => log.severity === 'error'),
        ).toEqual([]);
        expect(
          directGuard.logs.some(
            (log) => log.guardId === 'GUARD_CONVERGENCE_FAILURE',
          ),
        ).toBe(false);
        expect(directGuard.slots.map((slot) => slot.itemId)).toEqual(
          build.slots.map((slot) => slot.itemId),
        );

        // Role-locked spell and boot modifier invariants.
        if (role === 'jungle') {
          jungleRuns += 1;
          expect(build.spell).toBe('retribution');
          expect(build.slots[0].modifier?.kind).toBe('retribution');
          expect(build.spellSwapHint?.spellId).not.toBe('purify');
        }
        if (role === 'roam') {
          roamRuns += 1;
          expect(build.slots[0].modifier?.kind).toBe('roam_blessing');
          expect(['favor', 'conceal', 'dire_hit', 'encourage']).toContain(
            build.slots[0].modifier?.id,
          );
        }

        // rushTrigger invariants.
        if (build.rushTrigger !== null) {
          const rush = build.rushTrigger;
          expect([1, 2, 3]).toContain(rush.afterSlot);
          const component = getOwn(bundle.items, rush.componentId);
          expect(component).toBeDefined();
          expect(component?.tier).toBe(2);
          if (archetype.damageClass !== 'physical') {
            expect(rush.componentId).not.toBe('magic_blade');
          }
          if (rush.kind === 'build_path_rush') {
            buildPathRushCount += 1;
            expect(rush.targetSlot).toBeDefined();
            if (rush.targetSlot !== undefined) {
              expect(rush.targetSlot).toBeGreaterThanOrEqual(rush.afterSlot + 2);
              expect(rush.targetSlot).toBeLessThanOrEqual(6);
              expect(rush.targetItemId).toBe(
                build.slots[rush.targetSlot - 1]?.itemId,
              );
            }
            expect(component?.buildsInto).toContain(rush.targetItemId);
            expect(rush.sellAtSlot).toBeUndefined();
          } else {
            tempSurvivalHoldCount += 1;
            expect(rush.sellAtSlot).toBe(5);
            expect(rush.targetSlot).toBeUndefined();
            expect(rush.targetItemId).toBeUndefined();
          }
        }

        // lateGameSwap invariants.
        if (build.lateGameSwap !== null) {
          lateGameSwapCount += 1;
          const swap = build.lateGameSwap;
          expect(swap.replaceSlot).toBe(1);
          const swapItem = getOwn(bundle.items, swap.itemId);
          expect(swapItem).toBeDefined();
          expect(swapItem?.flags.includes('is_boots')).toBe(false);
          expect(slotItemIds.has(swap.itemId)).toBe(false);

          const swapGuard = runGuards(
            [
              { itemId: swap.itemId },
              ...build.slots.slice(1).map((slot) => ({ itemId: slot.itemId })),
            ],
            {
              heroId: hero.id,
              allowBootlessLateGame: true,
              waivers: override?.waivers,
              bannedItems: override?.bannedItems,
              coreItemIds: coreIds,
              rejectedIds: override?.bannedItems ?? [],
              fallbackCandidates: [],
              archetypeId: hero.archetypeId,
              archetypeDamageClass: archetype.damageClass,
            },
            bundle,
          );
          expect(swapGuard.converged).toBe(true);
          expect(
            swapGuard.logs.filter((log) => log.severity === 'error'),
          ).toEqual([]);
          expect(swapGuard.slots[0]?.itemId).toBe(swap.itemId);
        }

        if (build.spellSwapHint !== null) {
          spellSwapHintCount += 1;
        }

        // Threat rules invariants.
        expect(threatRules.rules.length).toBeLessThanOrEqual(5);
        for (const rule of threatRules.rules) {
          if (rule.boundItemId !== undefined) {
            expect(slotItemIds.has(rule.boundItemId)).toBe(true);
          }
        }
        expect(threatRules.targetPriority.length).toBeLessThanOrEqual(3);
      }
    }

    expect(totalRuns).toBe(1470);
    expect(jungleRuns).toBeGreaterThan(0);
    expect(roamRuns).toBeGreaterThan(0);
    expect(buildPathRushCount).toBeGreaterThan(0);
    expect(tempSurvivalHoldCount).toBeGreaterThan(0);
    expect(lateGameSwapCount).toBeGreaterThan(0);
    expect(spellSwapHintCount).toBeGreaterThan(0);

    const sortedDurations = [...durationsMs].sort((a, b) => a - b);
    const p99Index = Math.min(
      sortedDurations.length - 1,
      Math.ceil(sortedDurations.length * 0.99) - 1,
    );
    const p99Ms = sortedDurations[p99Index] ?? 0;
    expect(p99Ms).toBeLessThan(10);
  });

  it.todo(
    'fuzzes full 134-hero real patch 2.2.38 roster x 10 drafts (pending Slice #11)',
  );
});
