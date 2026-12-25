import type {
  ArchetypeDef,
  ArchetypeId,
  DamageClass,
  ItemId,
} from '@mahoraga/data/types';

export const ARCHETYPES: Record<ArchetypeId, ArchetypeDef> = {
  mm_trinity: {
    id: 'mm_trinity',
    damageClass: 'physical',
    coreItems: ['corrosion_scythe', 'demon_hunter_sword', 'golden_staff'],
    corePinPolicy: 'pin_all',
    defaultBoots: 'swift_boots',
    defaultFlexItems: [
      'malefic_gun',
      'wind_of_nature',
      'rose_gold_meteor',
      'sea_halberd',
    ],
  },
  mm_crit: {
    id: 'mm_crit',
    damageClass: 'physical',
    coreItems: ['haas_claws', 'berserkers_fury', 'windtalker'],
    corePinPolicy: 'pin_all',
    defaultBoots: 'swift_boots',
    defaultFlexItems: [
      'malefic_gun',
      'wind_of_nature',
      'rose_gold_meteor',
      'sea_halberd',
    ],
  },
  mm_caster_pen: {
    id: 'mm_caster_pen',
    damageClass: 'physical',
    coreItems: ['blade_of_the_heptaseas', 'malefic_roar'],
    corePinPolicy: 'allow_slot4_survival',
    defaultBoots: 'tough_boots',
    defaultFlexItems: [
      'blade_of_despair',
      'wind_of_nature',
      'rose_gold_meteor',
      'sea_halberd',
    ],
  },
  mm_magic_dps: {
    id: 'mm_magic_dps',
    damageClass: 'magic',
    coreItems: ['feather_of_heaven', 'starlium_scythe'],
    corePinPolicy: 'allow_slot4_survival',
    defaultBoots: 'arcane_boots',
    defaultFlexItems: [
      'holy_crystal',
      'divine_glaive',
      'concentrated_energy',
      'winter_crown',
    ],
  },
  mage_burst: {
    id: 'mage_burst',
    damageClass: 'magic',
    coreItems: ['genius_wand', 'lightning_truncheon', 'holy_crystal'],
    corePinPolicy: 'allow_slot4_survival',
    defaultBoots: 'arcane_boots',
    defaultFlexItems: [
      'divine_glaive',
      'winter_crown',
      'glowing_wand',
      'blood_wings',
    ],
  },
  mage_dps_burn: {
    id: 'mage_dps_burn',
    damageClass: 'magic',
    coreItems: ['enchanted_talisman', 'glowing_wand'],
    corePinPolicy: 'allow_slot4_survival',
    defaultBoots: 'magic_shoes',
    defaultFlexItems: [
      'ice_queen_wand',
      'divine_glaive',
      'winter_crown',
      'blood_wings',
    ],
  },
  assassin_phys_pen: {
    id: 'assassin_phys_pen',
    damageClass: 'physical',
    coreItems: ['hunter_strike', 'blade_of_the_heptaseas'],
    corePinPolicy: 'allow_slot4_survival',
    defaultBoots: 'tough_boots',
    defaultFlexItems: [
      'malefic_roar',
      'blade_of_despair',
      'rose_gold_meteor',
      'immortality',
    ],
  },
  assassin_magic_dive: {
    id: 'assassin_magic_dive',
    damageClass: 'magic',
    coreItems: ['genius_wand', 'holy_crystal'],
    corePinPolicy: 'allow_slot4_survival',
    defaultBoots: 'arcane_boots',
    defaultFlexItems: [
      'divine_glaive',
      'winter_crown',
      'glowing_wand',
      'blood_wings',
    ],
  },
  fighter_sustain: {
    id: 'fighter_sustain',
    damageClass: 'physical',
    coreItems: ['war_axe', 'queens_wings'],
    corePinPolicy: 'allow_slot4_survival',
    defaultBoots: 'tough_boots',
    defaultFlexItems: [
      'oracle',
      'brute_force_breastplate',
      'dominance_ice',
      'immortality',
    ],
  },
  fighter_burst: {
    id: 'fighter_burst',
    damageClass: 'physical',
    coreItems: ['blade_of_the_heptaseas'],
    corePinPolicy: 'allow_slot4_survival',
    defaultBoots: 'tough_boots',
    defaultFlexItems: [
      'hunter_strike',
      'malefic_roar',
      'rose_gold_meteor',
      'brute_force_breastplate',
      'immortality',
    ],
  },
  fighter_magic_bruiser: {
    id: 'fighter_magic_bruiser',
    damageClass: 'magic',
    coreItems: ['concentrated_energy', 'starlium_scythe'],
    corePinPolicy: 'allow_slot4_survival',
    defaultBoots: 'tough_boots',
    defaultFlexItems: [
      'holy_crystal',
      'divine_glaive',
      'oracle',
      'winter_crown',
    ],
  },
  tank_roam: {
    id: 'tank_roam',
    damageClass: 'universal',
    coreItems: [],
    corePinPolicy: 'allow_slot4_survival',
    defaultBoots: 'tough_boots',
    defaultFlexItems: [
      'dominance_ice',
      'antique_cuirass',
      'valkyries_shield',
      'guardian_helmet',
      'immortality',
    ],
  },
  tank_jungle: {
    id: 'tank_jungle',
    damageClass: 'universal',
    coreItems: ['guardian_helmet'],
    corePinPolicy: 'allow_slot4_survival',
    defaultBoots: 'tough_boots',
    defaultFlexItems: [
      'dominance_ice',
      'antique_cuirass',
      'valkyries_shield',
      'radiant_armor',
      'immortality',
    ],
  },
  support_enchanter: {
    id: 'support_enchanter',
    damageClass: 'magic',
    coreItems: ['flask_of_the_oasis'],
    corePinPolicy: 'allow_slot4_survival',
    defaultBoots: 'magic_shoes',
    defaultFlexItems: [
      'fleeting_time',
      'glowing_wand',
      'valkyries_shield',
      'immortality',
      'winter_crown',
    ],
  },
};

export const FRONTLINE_ARCHETYPES: ReadonlySet<ArchetypeId> = new Set([
  'tank_roam',
  'tank_jungle',
  'fighter_sustain',
  'support_enchanter',
]);

export const UNIVERSAL_DEFENSE_FALLBACKS: readonly ItemId[] = [
  'immortality',
  'guardian_helmet',
  'valkyries_shield',
  'antique_cuirass',
  'radiant_armor',
  'oracle',
];

export const RUSH_COMPONENTS_BY_CLASS: Record<DamageClass, readonly ItemId[]> =
  {
    physical: [
      'magic_blade',
      'silence_robe',
      'steel_legplates',
      'dreadnaught_armor',
    ],
    magic: ['silence_robe', 'steel_legplates', 'dreadnaught_armor'],
    universal: ['silence_robe', 'steel_legplates', 'dreadnaught_armor'],
  };
