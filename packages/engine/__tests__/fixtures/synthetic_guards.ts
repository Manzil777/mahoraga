// Synthetic test fixtures for guards.test.ts ONLY. Not real MLBB patch data.
import type {
  ArchetypeId,
  DataBundle,
  HeroEntry,
  ItemTagEntry,
} from '@mahoraga/data/types';

function makeItem(
  id: string,
  overrides: Partial<ItemTagEntry> = {},
): ItemTagEntry {
  return {
    id,
    name: `Synthetic ${id}`,
    cost: 1000,
    tier: 3,
    damageClass: 'universal',
    defenseChannel: 'universal',
    buildsInto: [],
    uniquePassiveIds: [],
    flags: [],
    goldenStaffInteraction: 'none',
    verifiedTooltipHash: `synthetic_hash_${id}`,
    ...overrides,
  };
}

function makeHero(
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
    threatTags: ['crit_mm', 'atk_spd_onhit'],
    selfTags: ['aa_reliant'],
    squishiness: 4,
    carryThreat: 4,
    frontlinePenalty: 0,
    pickPriority: 1,
    defaultSpell: 'synthetic_spell',
    emblemSetup: {
      emblemId: 'synthetic_emblem',
      tier1: 't1',
      tier2: 't2',
      tier3: 't3',
    },
    level1Skill: 'S1',
    maxOrder: ['S1', 'S2'],
    iconSlug: id,
    ...overrides,
  };
}

export function createSyntheticGuardBundle(): DataBundle {
  const items: Record<string, ItemTagEntry> = {
    tough_boots: makeItem('tough_boots', {
      defenseChannel: 'magic',
      flags: ['is_boots', 'defensive'],
    }),
    warrior_boots: makeItem('warrior_boots', {
      defenseChannel: 'physical',
      flags: ['is_boots', 'defensive'],
    }),
    swift_boots: makeItem('swift_boots', {
      damageClass: 'physical',
      defenseChannel: 'none',
      flags: ['is_boots'],
    }),
    golden_staff: makeItem('golden_staff', {
      damageClass: 'physical',
      defenseChannel: 'none',
    }),
    corrosion_scythe: makeItem('corrosion_scythe', {
      damageClass: 'physical',
      defenseChannel: 'none',
    }),
    demon_hunter_sword: makeItem('demon_hunter_sword', {
      damageClass: 'physical',
      defenseChannel: 'none',
    }),
    berserkers_fury: makeItem('berserkers_fury', {
      damageClass: 'physical',
      defenseChannel: 'none',
      flags: ['has_crit_stat'],
      goldenStaffInteraction: 'dead_value',
    }),
    haas_claws: makeItem('haas_claws', {
      damageClass: 'physical',
      defenseChannel: 'none',
      flags: ['has_crit_stat'],
      goldenStaffInteraction: 'converts_to_aspd',
    }),
    windtalker: makeItem('windtalker', {
      damageClass: 'physical',
      defenseChannel: 'none',
      flags: ['has_crit_stat'],
      goldenStaffInteraction: 'ult_passive_only',
    }),
    sea_halberd: makeItem('sea_halberd', {
      damageClass: 'physical',
      defenseChannel: 'none',
      flags: ['lifebane'],
      uniquePassiveIds: ['synthetic_lifebane_phys'],
    }),
    glowing_wand: makeItem('glowing_wand', {
      damageClass: 'magic',
      defenseChannel: 'none',
      flags: ['lifebane'],
      uniquePassiveIds: ['synthetic_lifebane_magic'],
    }),
    dominance_ice: makeItem('dominance_ice', {
      damageClass: 'universal',
      defenseChannel: 'physical',
      flags: ['lifebane', 'defensive'],
      uniquePassiveIds: ['synthetic_lifebane_tank'],
    }),
    winter_crown: makeItem('winter_crown', {
      damageClass: 'universal',
      defenseChannel: 'universal',
      flags: ['is_active_equipment', 'defensive'],
    }),
    wind_of_nature: makeItem('wind_of_nature', {
      damageClass: 'physical',
      defenseChannel: 'physical',
      flags: ['is_active_equipment', 'defensive'],
    }),
    malefic_roar: makeItem('malefic_roar', {
      damageClass: 'physical',
      defenseChannel: 'none',
      uniquePassiveIds: ['armor_buster'],
    }),
    malefic_gun: makeItem('malefic_gun', {
      damageClass: 'physical',
      defenseChannel: 'none',
      uniquePassiveIds: ['armor_buster'],
    }),
    blade_of_despair: makeItem('blade_of_despair', {
      damageClass: 'physical',
      defenseChannel: 'none',
    }),
    holy_crystal: makeItem('holy_crystal', {
      damageClass: 'magic',
      defenseChannel: 'none',
    }),
    universal_blade: makeItem('universal_blade', {
      damageClass: 'universal',
      defenseChannel: 'none',
    }),
    immortality: makeItem('immortality', {
      damageClass: 'universal',
      defenseChannel: 'universal',
      flags: ['defensive'],
    }),
    guardian_helmet: makeItem('guardian_helmet', {
      damageClass: 'universal',
      defenseChannel: 'universal',
      flags: ['defensive'],
    }),
    valkyries_shield: makeItem('valkyries_shield', {
      damageClass: 'universal',
      defenseChannel: 'magic',
      flags: ['defensive'],
    }),
    antique_cuirass: makeItem('antique_cuirass', {
      damageClass: 'universal',
      defenseChannel: 'physical',
      flags: ['defensive'],
    }),
    radiant_armor: makeItem('radiant_armor', {
      damageClass: 'universal',
      defenseChannel: 'magic',
      flags: ['defensive'],
    }),
    oracle: makeItem('oracle', {
      damageClass: 'universal',
      defenseChannel: 'magic',
      flags: ['defensive'],
    }),
    rose_gold_meteor: makeItem('rose_gold_meteor', {
      damageClass: 'physical',
      defenseChannel: 'universal',
      flags: ['defensive'],
    }),
    brute_force_breastplate: makeItem('brute_force_breastplate', {
      damageClass: 'universal',
      defenseChannel: 'universal',
      flags: ['defensive'],
    }),
    // Extra synthetic colliding items for MAX_ITERATIONS exhaustion testing.
    bad_crit_01: makeItem('bad_crit_01', {
      damageClass: 'physical',
      defenseChannel: 'none',
      flags: ['has_crit_stat'],
      goldenStaffInteraction: 'dead_value',
    }),
    bad_crit_02: makeItem('bad_crit_02', {
      damageClass: 'physical',
      defenseChannel: 'none',
      flags: ['has_crit_stat'],
      goldenStaffInteraction: 'dead_value',
    }),
    bad_crit_03: makeItem('bad_crit_03', {
      damageClass: 'physical',
      defenseChannel: 'none',
      flags: ['has_crit_stat'],
      goldenStaffInteraction: 'dead_value',
    }),
    bad_crit_04: makeItem('bad_crit_04', {
      damageClass: 'physical',
      defenseChannel: 'none',
      flags: ['has_crit_stat'],
      goldenStaffInteraction: 'dead_value',
    }),
    bad_crit_05: makeItem('bad_crit_05', {
      damageClass: 'physical',
      defenseChannel: 'none',
      flags: ['has_crit_stat'],
      goldenStaffInteraction: 'dead_value',
    }),
    bad_crit_06: makeItem('bad_crit_06', {
      damageClass: 'physical',
      defenseChannel: 'none',
      flags: ['has_crit_stat'],
      goldenStaffInteraction: 'dead_value',
    }),
    bad_crit_07: makeItem('bad_crit_07', {
      damageClass: 'physical',
      defenseChannel: 'none',
      flags: ['has_crit_stat'],
      goldenStaffInteraction: 'dead_value',
    }),
    bad_crit_08: makeItem('bad_crit_08', {
      damageClass: 'physical',
      defenseChannel: 'none',
      flags: ['has_crit_stat'],
      goldenStaffInteraction: 'dead_value',
    }),
    bad_crit_09: makeItem('bad_crit_09', {
      damageClass: 'physical',
      defenseChannel: 'none',
      flags: ['has_crit_stat'],
      goldenStaffInteraction: 'dead_value',
    }),
    bad_crit_10: makeItem('bad_crit_10', {
      damageClass: 'physical',
      defenseChannel: 'none',
      flags: ['has_crit_stat'],
      goldenStaffInteraction: 'dead_value',
    }),
    bad_crit_11: makeItem('bad_crit_11', {
      damageClass: 'physical',
      defenseChannel: 'none',
      flags: ['has_crit_stat'],
      goldenStaffInteraction: 'dead_value',
    }),
  };

  const heroes: Record<string, HeroEntry> = {
    synthetic_mm_hero: makeHero('synthetic_mm_hero', {
      archetypeId: 'mm_trinity',
      damageClass: 'physical',
      roles: ['gold'],
      lanePositions: ['gold'],
    }),
    synthetic_mage_hero: makeHero('synthetic_mage_hero', {
      archetypeId: 'mage_burst',
      damageClass: 'magic',
      roles: ['mid'],
      lanePositions: ['mid'],
      threatTags: ['magic_burst', 'poke_siege'],
      selfTags: ['squishy'],
    }),
    synthetic_tank_roam_hero: makeHero('synthetic_tank_roam_hero', {
      archetypeId: 'tank_roam',
      damageClass: 'physical',
      roles: ['roam'],
      lanePositions: ['roam'],
      threatTags: ['heavy_cc', 'high_hp_tank'],
      selfTags: ['engage_setter'],
      squishiness: 1,
      carryThreat: 1,
      frontlinePenalty: 3,
    }),
    synthetic_tank_jungle_hero: makeHero('synthetic_tank_jungle_hero', {
      archetypeId: 'tank_jungle',
      damageClass: 'magic',
      roles: ['jungle'],
      lanePositions: ['jungle'],
      threatTags: ['heavy_cc', 'high_hp_tank'],
      selfTags: ['engage_setter'],
      squishiness: 1,
      carryThreat: 2,
      frontlinePenalty: 3,
    }),
    synthetic_waived_hero: makeHero('synthetic_waived_hero', {
      archetypeId: 'mm_trinity',
      damageClass: 'physical',
      roles: ['gold'],
      lanePositions: ['gold'],
    }),
  };

  const emptyBaseline = {} as Record<ArchetypeId, []>;

  return {
    patch: 'synthetic-0.0.0',
    heroes,
    items,
    emblems: {},
    spells: {},
    rules: {
      rules: [],
      archetypeBaselineRules: emptyBaseline,
    },
    overrides: {
      synthetic_waived_hero: {
        heroId: 'synthetic_waived_hero',
        patchVerified: 'synthetic-0.0.0',
        bannedItems: ['blade_of_despair'],
        waivers: [
          {
            guardId: 'SINGLE_LIFEBANE_PER_HERO',
            reason: 'Override lifebane waiver',
            verifiedPatch: 'synthetic-0.0.0',
          },
        ],
      },
    },
    itemAffinity: {},
  };
}
