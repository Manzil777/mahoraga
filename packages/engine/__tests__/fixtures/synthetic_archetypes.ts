// Synthetic test fixtures for archetypes.test.ts ONLY.
// All costs, hashes, and hero attributes below are structural synthetic placeholders —
// NOT real MLBB patch data or ITEM_AFFINITY values.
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
    threatTags: [],
    selfTags: [],
    squishiness: 2,
    carryThreat: 3,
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

export const SYNTHETIC_PRD_ITEMS: Record<string, ItemTagEntry> = {
  // Boots (5)
  swift_boots: makeItem('swift_boots', {
    tier: 2,
    damageClass: 'physical',
    defenseChannel: 'none',
    flags: ['is_boots'],
  }),
  tough_boots: makeItem('tough_boots', {
    tier: 2,
    damageClass: 'universal',
    defenseChannel: 'magic',
    flags: ['is_boots', 'defensive'],
  }),
  arcane_boots: makeItem('arcane_boots', {
    tier: 2,
    damageClass: 'magic',
    defenseChannel: 'none',
    flags: ['is_boots'],
  }),
  magic_shoes: makeItem('magic_shoes', {
    tier: 2,
    damageClass: 'universal',
    defenseChannel: 'none',
    flags: ['is_boots'],
  }),
  warrior_boots: makeItem('warrior_boots', {
    tier: 2,
    damageClass: 'universal',
    defenseChannel: 'physical',
    flags: ['is_boots', 'defensive'],
  }),

  // Physical offense & hybrid items (16)
  corrosion_scythe: makeItem('corrosion_scythe', {
    damageClass: 'physical',
  }),
  demon_hunter_sword: makeItem('demon_hunter_sword', {
    damageClass: 'physical',
  }),
  golden_staff: makeItem('golden_staff', {
    damageClass: 'physical',
  }),
  malefic_gun: makeItem('malefic_gun', {
    damageClass: 'physical',
    uniquePassiveIds: ['synthetic_armor_buster'],
  }),
  wind_of_nature: makeItem('wind_of_nature', {
    damageClass: 'physical',
    defenseChannel: 'physical',
    flags: ['is_active_equipment', 'defensive'],
  }),
  rose_gold_meteor: makeItem('rose_gold_meteor', {
    damageClass: 'physical',
    defenseChannel: 'universal',
    flags: ['defensive'],
  }),
  sea_halberd: makeItem('sea_halberd', {
    damageClass: 'physical',
    flags: ['lifebane'],
    uniquePassiveIds: ['synthetic_lifebane_phys'],
  }),
  haas_claws: makeItem('haas_claws', {
    damageClass: 'physical',
    flags: ['has_crit_stat'],
    goldenStaffInteraction: 'converts_to_aspd',
  }),
  berserkers_fury: makeItem('berserkers_fury', {
    damageClass: 'physical',
    flags: ['has_crit_stat'],
    goldenStaffInteraction: 'dead_value',
  }),
  windtalker: makeItem('windtalker', {
    damageClass: 'physical',
    flags: ['has_crit_stat'],
    goldenStaffInteraction: 'ult_passive_only',
  }),
  blade_of_the_heptaseas: makeItem('blade_of_the_heptaseas', {
    damageClass: 'physical',
  }),
  malefic_roar: makeItem('malefic_roar', {
    damageClass: 'physical',
    uniquePassiveIds: ['synthetic_armor_buster'],
  }),
  blade_of_despair: makeItem('blade_of_despair', {
    damageClass: 'physical',
  }),
  hunter_strike: makeItem('hunter_strike', {
    damageClass: 'physical',
  }),
  war_axe: makeItem('war_axe', {
    damageClass: 'physical',
  }),
  queens_wings: makeItem('queens_wings', {
    damageClass: 'physical',
    defenseChannel: 'universal',
    flags: ['defensive'],
  }),

  // Magic offense, support & active items (15)
  feather_of_heaven: makeItem('feather_of_heaven', {
    damageClass: 'magic',
  }),
  starlium_scythe: makeItem('starlium_scythe', {
    damageClass: 'magic',
  }),
  holy_crystal: makeItem('holy_crystal', {
    damageClass: 'magic',
  }),
  divine_glaive: makeItem('divine_glaive', {
    damageClass: 'magic',
  }),
  concentrated_energy: makeItem('concentrated_energy', {
    damageClass: 'magic',
  }),
  winter_crown: makeItem('winter_crown', {
    damageClass: 'universal',
    defenseChannel: 'universal',
    flags: ['is_active_equipment', 'defensive'],
  }),
  genius_wand: makeItem('genius_wand', {
    damageClass: 'magic',
  }),
  lightning_truncheon: makeItem('lightning_truncheon', {
    damageClass: 'magic',
  }),
  glowing_wand: makeItem('glowing_wand', {
    damageClass: 'magic',
    flags: ['lifebane'],
    uniquePassiveIds: ['synthetic_lifebane_magic'],
  }),
  blood_wings: makeItem('blood_wings', {
    damageClass: 'magic',
  }),
  enchanted_talisman: makeItem('enchanted_talisman', {
    damageClass: 'magic',
  }),
  ice_queen_wand: makeItem('ice_queen_wand', {
    damageClass: 'magic',
  }),
  flask_of_the_oasis: makeItem('flask_of_the_oasis', {
    damageClass: 'magic',
  }),
  fleeting_time: makeItem('fleeting_time', {
    damageClass: 'magic',
  }),
  wishing_lantern: makeItem('wishing_lantern', {
    damageClass: 'magic',
  }),

  // Defense items (10)
  oracle: makeItem('oracle', {
    damageClass: 'universal',
    defenseChannel: 'magic',
    flags: ['defensive'],
  }),
  brute_force_breastplate: makeItem('brute_force_breastplate', {
    damageClass: 'universal',
    defenseChannel: 'universal',
    flags: ['defensive'],
  }),
  dominance_ice: makeItem('dominance_ice', {
    damageClass: 'universal',
    defenseChannel: 'physical',
    flags: ['lifebane', 'defensive'],
    uniquePassiveIds: ['synthetic_lifebane_tank'],
  }),
  immortality: makeItem('immortality', {
    damageClass: 'universal',
    defenseChannel: 'universal',
    flags: ['defensive'],
  }),
  antique_cuirass: makeItem('antique_cuirass', {
    damageClass: 'universal',
    defenseChannel: 'physical',
    flags: ['defensive'],
  }),
  valkyries_shield: makeItem('valkyries_shield', {
    damageClass: 'universal',
    defenseChannel: 'magic',
    flags: ['defensive'],
  }),
  guardian_helmet: makeItem('guardian_helmet', {
    damageClass: 'universal',
    defenseChannel: 'universal',
    flags: ['defensive'],
  }),
  radiant_armor: makeItem('radiant_armor', {
    damageClass: 'universal',
    defenseChannel: 'magic',
    flags: ['defensive'],
  }),
  chastise_pauldron: makeItem('chastise_pauldron', {
    damageClass: 'universal',
    defenseChannel: 'physical',
    flags: ['defensive', 'aspd_slow'],
  }),
  blade_armor: makeItem('blade_armor', {
    damageClass: 'universal',
    defenseChannel: 'physical',
    flags: ['defensive'],
  }),

  // Tier-2 rush components (4)
  magic_blade: makeItem('magic_blade', {
    tier: 2,
    damageClass: 'physical',
    defenseChannel: 'magic',
    buildsInto: ['rose_gold_meteor'],
    flags: ['defensive'],
  }),
  silence_robe: makeItem('silence_robe', {
    tier: 2,
    damageClass: 'universal',
    defenseChannel: 'magic',
    buildsInto: ['valkyries_shield', 'radiant_armor', 'oracle'],
    flags: ['defensive'],
  }),
  steel_legplates: makeItem('steel_legplates', {
    tier: 2,
    damageClass: 'universal',
    defenseChannel: 'physical',
    buildsInto: ['dominance_ice', 'blade_armor'],
    flags: ['defensive'],
  }),
  dreadnaught_armor: makeItem('dreadnaught_armor', {
    tier: 2,
    damageClass: 'universal',
    defenseChannel: 'physical',
    buildsInto: ['antique_cuirass'],
    flags: ['defensive'],
  }),
};

const HERO_BY_ARCHETYPE: Record<ArchetypeId, HeroEntry> = {
  mm_trinity: makeHero('synthetic_mm_trinity', {
    archetypeId: 'mm_trinity',
    damageClass: 'physical',
    squishiness: 4,
  }),
  mm_crit: makeHero('synthetic_mm_crit', {
    archetypeId: 'mm_crit',
    damageClass: 'physical',
    squishiness: 4,
  }),
  mm_caster_pen: makeHero('synthetic_mm_caster_pen', {
    archetypeId: 'mm_caster_pen',
    damageClass: 'physical',
    squishiness: 4,
  }),
  mm_magic_dps: makeHero('synthetic_mm_magic_dps', {
    archetypeId: 'mm_magic_dps',
    damageClass: 'magic',
    squishiness: 4,
  }),
  mage_burst: makeHero('synthetic_mage_burst', {
    archetypeId: 'mage_burst',
    damageClass: 'magic',
    roles: ['mid'],
    lanePositions: ['mid'],
    squishiness: 4,
  }),
  mage_dps_burn: makeHero('synthetic_mage_dps_burn', {
    archetypeId: 'mage_dps_burn',
    damageClass: 'magic',
    roles: ['mid'],
    lanePositions: ['mid'],
    squishiness: 4,
  }),
  assassin_phys_pen: makeHero('synthetic_assassin_phys_pen', {
    archetypeId: 'assassin_phys_pen',
    damageClass: 'physical',
    roles: ['jungle'],
    lanePositions: ['jungle'],
    selfTags: ['dash_dependent'],
    squishiness: 3,
  }),
  assassin_magic_dive: makeHero('synthetic_assassin_magic_dive', {
    archetypeId: 'assassin_magic_dive',
    damageClass: 'magic',
    roles: ['jungle'],
    lanePositions: ['jungle'],
    selfTags: ['dash_dependent'],
    squishiness: 3,
  }),
  fighter_sustain: makeHero('synthetic_fighter_sustain', {
    archetypeId: 'fighter_sustain',
    damageClass: 'physical',
    roles: ['exp'],
    lanePositions: ['exp'],
    squishiness: 2,
  }),
  fighter_burst: makeHero('synthetic_fighter_burst', {
    archetypeId: 'fighter_burst',
    damageClass: 'physical',
    roles: ['exp'],
    lanePositions: ['exp'],
    squishiness: 2,
  }),
  fighter_magic_bruiser: makeHero('synthetic_fighter_magic_bruiser', {
    archetypeId: 'fighter_magic_bruiser',
    damageClass: 'magic',
    roles: ['exp'],
    lanePositions: ['exp'],
    squishiness: 2,
  }),
  tank_roam: makeHero('synthetic_tank_roam', {
    archetypeId: 'tank_roam',
    damageClass: 'physical',
    roles: ['roam'],
    lanePositions: ['roam'],
    selfTags: ['engage_setter'],
    squishiness: 1,
    frontlinePenalty: 3,
  }),
  tank_jungle: makeHero('synthetic_tank_jungle', {
    archetypeId: 'tank_jungle',
    damageClass: 'magic',
    roles: ['jungle'],
    lanePositions: ['jungle'],
    selfTags: ['engage_setter'],
    squishiness: 1,
    frontlinePenalty: 3,
  }),
  support_enchanter: makeHero('synthetic_support_enchanter', {
    archetypeId: 'support_enchanter',
    damageClass: 'magic',
    roles: ['roam'],
    lanePositions: ['roam'],
    selfTags: ['healer_shielder'],
    squishiness: 3,
  }),
};

export function createSyntheticArchetypesBundle(): DataBundle {
  const heroes: Record<string, HeroEntry> = {};
  for (const hero of Object.values(HERO_BY_ARCHETYPE)) {
    heroes[hero.id] = hero;
  }

  heroes.enemy_dash = makeHero('enemy_dash', {
    threatTags: ['dash_lock'],
  });
  heroes.enemy_heal = makeHero('enemy_heal', {
    threatTags: ['heavy_heal_shield'],
  });
  heroes.enemy_tank = makeHero('enemy_tank', {
    threatTags: ['high_hp_tank'],
  });
  heroes.enemy_magic_burst = makeHero('enemy_magic_burst', {
    threatTags: ['magic_burst'],
  });
  heroes.enemy_poke = makeHero('enemy_poke', {
    threatTags: ['poke_siege'],
  });
  heroes.enemy_phys_dive = makeHero('enemy_phys_dive', {
    threatTags: ['phys_dive_burst'],
  });
  heroes.enemy_crit = makeHero('enemy_crit', {
    threatTags: ['crit_mm'],
  });
  heroes.enemy_aspd = makeHero('enemy_aspd', {
    threatTags: ['atk_spd_onhit'],
  });
  heroes.enemy_cc = makeHero('enemy_cc', {
    threatTags: ['heavy_cc'],
  });
  heroes.enemy_excess_burst = makeHero('enemy_excess_burst', {
    threatTags: ['excess_single_burst'],
  });
  heroes.enemy_magic_and_excess = makeHero('enemy_magic_and_excess', {
    threatTags: ['magic_burst', 'excess_single_burst'],
  });
  heroes.enemy_armor = makeHero('enemy_armor', {
    threatTags: ['high_armor_stack'],
  });
  heroes.enemy_magic_dps = makeHero('enemy_magic_dps', {
    threatTags: ['magic_dps'],
  });

  heroes.hero_dash_tanky = makeHero('hero_dash_tanky', {
    selfTags: ['dash_dependent'],
    squishiness: 1,
  });
  heroes.hero_squishy_static = makeHero('hero_squishy_static', {
    selfTags: [],
    squishiness: 4,
  });
  heroes.hero_tanky_static = makeHero('hero_tanky_static', {
    selfTags: [],
    squishiness: 3,
  });

  const emptyBaseline = {} as Record<ArchetypeId, []>;

  return {
    patch: 'synthetic-0.0.0',
    heroes,
    items: SYNTHETIC_PRD_ITEMS,
    emblems: {},
    spells: {},
    rules: {
      rules: [],
      archetypeBaselineRules: emptyBaseline,
    },
    overrides: {},
    itemAffinity: {},
  };
}
