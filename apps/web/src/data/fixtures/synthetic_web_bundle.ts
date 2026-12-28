// Synthetic DataBundle fixture for apps/web Track B development & testing ONLY.
// Zero real MLBB Patch 2.2.38 stats, costs, hashes, emblems, spells, or ITEM_AFFINITY values.
// Never place synthetic files under packages/data/*.json.
import type {
  ArchetypeId,
  DataBundle,
  EmblemEntry,
  HeroEntry,
  ItemAffinityMap,
  ItemTagEntry,
  Role,
  RuleEntry,
  RulesBundle,
  SpellEntry,
} from '@mahoraga/data/types';

export const SYNTHETIC_PATCH = 'synthetic-0.0.0';
const SYNTHETIC_HASH = '0'.repeat(64);

const ALL_ARCHETYPES: readonly ArchetypeId[] = [
  'mm_trinity',
  'mm_crit',
  'mm_caster_pen',
  'mm_magic_dps',
  'mage_burst',
  'mage_dps_burn',
  'assassin_phys_pen',
  'assassin_magic_dive',
  'fighter_sustain',
  'fighter_burst',
  'fighter_magic_bruiser',
  'tank_roam',
  'tank_jungle',
  'support_enchanter',
];

function makeItem(
  id: string,
  overrides: Partial<ItemTagEntry> = {},
): ItemTagEntry {
  const tier = overrides.tier ?? 3;
  return {
    id,
    name: `[SYN] ${id}`,
    cost: tier === 2 ? 500 : 1000,
    tier,
    damageClass: 'universal',
    defenseChannel: 'none',
    buildsInto: [],
    uniquePassiveIds: [],
    flags: [],
    goldenStaffInteraction: 'none',
    verifiedTooltipHash: SYNTHETIC_HASH,
    ...overrides,
  };
}

function makeAffinityRow(
  valueByArchetype: Partial<Record<ArchetypeId, number>>,
): Record<ArchetypeId, number> {
  const row = {} as Record<ArchetypeId, number>;
  for (const arch of ALL_ARCHETYPES) {
    row[arch] = valueByArchetype[arch] ?? 0;
  }
  return row;
}

function makeHero(
  id: string,
  name: string,
  aliases: string[],
  overrides: Partial<HeroEntry> & {
    roles: Role[];
    lanePositions: Role[];
    archetypeId: ArchetypeId;
    damageClass: 'physical' | 'magic';
  },
): HeroEntry {
  return {
    id,
    name,
    aliases,
    threatTags: ['magic_burst', 'heavy_cc'],
    selfTags: ['squishy'],
    squishiness: 4,
    carryThreat: 4,
    frontlinePenalty: 0,
    pickPriority: 50,
    defaultSpell: 'syn_flicker',
    emblemSetup: {
      emblemId: 'syn_emblem_core',
      tier1: 'syn_t1_swift',
      tier2: 'syn_t2_focus',
      tier3: 'syn_t3_surge',
    },
    level1Skill: 'S1',
    maxOrder: ['S1', 'S2', 'S3'],
    iconSlug: id,
    ...overrides,
  };
}

const SYNTHETIC_ITEMS: Record<string, ItemTagEntry> = {
  // Boots (5)
  swift_boots: makeItem('swift_boots', {
    tier: 2,
    damageClass: 'physical',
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
    flags: ['is_boots'],
  }),
  magic_shoes: makeItem('magic_shoes', {
    tier: 2,
    damageClass: 'universal',
    flags: ['is_boots'],
  }),
  warrior_boots: makeItem('warrior_boots', {
    tier: 2,
    damageClass: 'universal',
    defenseChannel: 'physical',
    flags: ['is_boots', 'defensive'],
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

  // Physical offense & hybrid (16)
  corrosion_scythe: makeItem('corrosion_scythe', { damageClass: 'physical' }),
  demon_hunter_sword: makeItem('demon_hunter_sword', { damageClass: 'physical' }),
  golden_staff: makeItem('golden_staff', { damageClass: 'physical' }),
  malefic_gun: makeItem('malefic_gun', {
    damageClass: 'physical',
    uniquePassiveIds: ['syn_armor_buster'],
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
    uniquePassiveIds: ['syn_lifebane_phys'],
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
    uniquePassiveIds: ['syn_armor_buster'],
  }),
  blade_of_despair: makeItem('blade_of_despair', { damageClass: 'physical' }),
  hunter_strike: makeItem('hunter_strike', { damageClass: 'physical' }),
  war_axe: makeItem('war_axe', { damageClass: 'physical' }),
  queens_wings: makeItem('queens_wings', {
    damageClass: 'physical',
    defenseChannel: 'universal',
    flags: ['defensive'],
  }),

  // Magic offense, support & active (15)
  feather_of_heaven: makeItem('feather_of_heaven', { damageClass: 'magic' }),
  starlium_scythe: makeItem('starlium_scythe', { damageClass: 'magic' }),
  holy_crystal: makeItem('holy_crystal', { damageClass: 'magic' }),
  divine_glaive: makeItem('divine_glaive', { damageClass: 'magic' }),
  concentrated_energy: makeItem('concentrated_energy', { damageClass: 'magic' }),
  winter_crown: makeItem('winter_crown', {
    damageClass: 'universal',
    defenseChannel: 'universal',
    flags: ['is_active_equipment', 'defensive'],
  }),
  genius_wand: makeItem('genius_wand', { damageClass: 'magic' }),
  lightning_truncheon: makeItem('lightning_truncheon', { damageClass: 'magic' }),
  glowing_wand: makeItem('glowing_wand', {
    damageClass: 'magic',
    flags: ['lifebane'],
    uniquePassiveIds: ['syn_lifebane_magic'],
  }),
  blood_wings: makeItem('blood_wings', { damageClass: 'magic' }),
  enchanted_talisman: makeItem('enchanted_talisman', { damageClass: 'magic' }),
  ice_queen_wand: makeItem('ice_queen_wand', { damageClass: 'magic' }),
  flask_of_the_oasis: makeItem('flask_of_the_oasis', { damageClass: 'magic' }),
  fleeting_time: makeItem('fleeting_time', { damageClass: 'magic' }),
  wishing_lantern: makeItem('wishing_lantern', { damageClass: 'magic' }),

  // Defense (10)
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
    uniquePassiveIds: ['syn_lifebane_tank'],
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
};

// Includes 5 synthetic "ka*" heroes to exercise 5-way collision resolution.
const SYNTHETIC_HEROES: Record<string, HeroEntry> = {
  syn_ka_alpha: makeHero('syn_ka_alpha', 'Kael-Syn', ['ka1', 'kls'], {
    roles: ['gold'],
    lanePositions: ['gold'],
    archetypeId: 'mm_trinity',
    damageClass: 'physical',
    threatTags: ['atk_spd_onhit', 'crit_mm'],
    selfTags: ['aa_reliant', 'squishy'],
    pickPriority: 95,
  }),
  syn_ka_beta: makeHero('syn_ka_beta', 'Karo-Syn', ['ka2', 'krs'], {
    roles: ['mid'],
    lanePositions: ['mid'],
    archetypeId: 'mage_burst',
    damageClass: 'magic',
    threatTags: ['magic_burst', 'poke_siege'],
    selfTags: ['squishy'],
    pickPriority: 92,
  }),
  syn_ka_gamma: makeHero('syn_ka_gamma', 'Kavi-Syn', ['ka3', 'kvs'], {
    roles: ['jungle'],
    lanePositions: ['jungle'],
    archetypeId: 'assassin_phys_pen',
    damageClass: 'physical',
    threatTags: ['phys_dive_burst', 'dash_lock'],
    selfTags: ['dash_dependent', 'squishy'],
    squishiness: 3,
    defaultSpell: 'retribution',
    pickPriority: 88,
  }),
  syn_ka_delta: makeHero('syn_ka_delta', 'Kazu-Syn', ['ka4', 'kzs'], {
    roles: ['exp'],
    lanePositions: ['exp'],
    archetypeId: 'fighter_sustain',
    damageClass: 'physical',
    threatTags: ['heavy_heal_shield', 'heavy_cc'],
    selfTags: [],
    squishiness: 2,
    carryThreat: 3,
    frontlinePenalty: 1,
    pickPriority: 84,
  }),
  syn_ka_epsilon: makeHero('syn_ka_epsilon', 'Kana-Syn', ['ka5', 'kns'], {
    roles: ['roam'],
    lanePositions: ['roam'],
    archetypeId: 'support_enchanter',
    damageClass: 'magic',
    threatTags: ['heavy_heal_shield', 'poke_siege'],
    selfTags: ['healer_shielder'],
    squishiness: 3,
    carryThreat: 2,
    frontlinePenalty: 1,
    pickPriority: 80,
  }),
  syn_tank_roam: makeHero('syn_tank_roam', 'Boro-Syn', ['brs', 'tank1'], {
    roles: ['roam'],
    lanePositions: ['roam'],
    archetypeId: 'tank_roam',
    damageClass: 'physical',
    threatTags: ['heavy_cc', 'high_hp_tank'],
    selfTags: ['engage_setter'],
    squishiness: 1,
    carryThreat: 2,
    frontlinePenalty: 3,
    pickPriority: 76,
  }),
  syn_tank_jungle: makeHero('syn_tank_jungle', 'Duro-Syn', ['drs', 'tjg'], {
    roles: ['jungle'],
    lanePositions: ['jungle'],
    archetypeId: 'tank_jungle',
    damageClass: 'magic',
    threatTags: ['high_hp_tank', 'high_armor_stack'],
    selfTags: ['engage_setter'],
    squishiness: 1,
    carryThreat: 2,
    frontlinePenalty: 3,
    defaultSpell: 'retribution',
    pickPriority: 72,
  }),
  syn_mm_crit: makeHero('syn_mm_crit', 'Lina-Syn', ['lns', 'mmc'], {
    roles: ['gold'],
    lanePositions: ['gold'],
    archetypeId: 'mm_crit',
    damageClass: 'physical',
    threatTags: ['crit_mm', 'excess_single_burst'],
    selfTags: ['aa_reliant', 'squishy'],
    pickPriority: 70,
  }),
  syn_mm_caster: makeHero('syn_mm_caster', 'Remo-Syn', ['rms', 'mmk'], {
    roles: ['gold'],
    lanePositions: ['gold'],
    archetypeId: 'mm_caster_pen',
    damageClass: 'physical',
    threatTags: ['phys_dive_burst', 'high_armor_stack'],
    selfTags: ['squishy'],
    pickPriority: 68,
  }),
  syn_mm_magic: makeHero('syn_mm_magic', 'Nori-Syn', ['nrs', 'mmm'], {
    roles: ['gold'],
    lanePositions: ['gold'],
    archetypeId: 'mm_magic_dps',
    damageClass: 'magic',
    threatTags: ['magic_dps', 'atk_spd_onhit'],
    selfTags: ['aa_reliant', 'squishy'],
    pickPriority: 64,
  }),
  syn_mage_burn: makeHero('syn_mage_burn', 'Vela-Syn', ['vls', 'mgb'], {
    roles: ['mid'],
    lanePositions: ['mid'],
    archetypeId: 'mage_dps_burn',
    damageClass: 'magic',
    threatTags: ['magic_dps', 'poke_siege'],
    selfTags: ['squishy'],
    pickPriority: 62,
  }),
  syn_ass_magic: makeHero('syn_ass_magic', 'Zeno-Syn', ['zns', 'amg'], {
    roles: ['jungle'],
    lanePositions: ['jungle'],
    archetypeId: 'assassin_magic_dive',
    damageClass: 'magic',
    threatTags: ['magic_burst', 'dash_lock'],
    selfTags: ['dash_dependent', 'squishy'],
    squishiness: 3,
    defaultSpell: 'retribution',
    pickPriority: 58,
  }),
  syn_fgt_burst: makeHero('syn_fgt_burst', 'Taro-Syn', ['trs', 'fgb'], {
    roles: ['exp'],
    lanePositions: ['exp'],
    archetypeId: 'fighter_burst',
    damageClass: 'physical',
    threatTags: ['phys_dive_burst', 'excess_single_burst'],
    selfTags: [],
    squishiness: 2,
    carryThreat: 3,
    frontlinePenalty: 1,
    pickPriority: 56,
  }),
  syn_fgt_magic: makeHero('syn_fgt_magic', 'Sora-Syn', ['srs', 'fgm'], {
    roles: ['exp'],
    lanePositions: ['exp'],
    archetypeId: 'fighter_magic_bruiser',
    damageClass: 'magic',
    threatTags: ['magic_dps', 'heavy_heal_shield'],
    selfTags: [],
    squishiness: 2,
    carryThreat: 3,
    frontlinePenalty: 1,
    pickPriority: 54,
  }),
};

const SYNTHETIC_EMBLEMS: Record<string, EmblemEntry> = {
  syn_emblem_core: {
    id: 'syn_emblem_core',
    name: '[SYN] Core Emblem',
    tier1: [{ id: 'syn_t1_swift', name: '[SYN] Swift', effect: 'Synthetic T1 stat placeholder.' }],
    tier2: [{ id: 'syn_t2_focus', name: '[SYN] Focus', effect: 'Synthetic T2 stat placeholder.' }],
    tier3: [{ id: 'syn_t3_surge', name: '[SYN] Surge', effect: 'Synthetic T3 stat placeholder.' }],
  },
};

const SYNTHETIC_SPELLS: Record<string, SpellEntry> = {
  retribution: {
    id: 'retribution',
    name: '[SYN] Retribution',
    cooldownSec: 35,
  },
  syn_flicker: {
    id: 'syn_flicker',
    name: '[SYN] Flicker',
    cooldownSec: 120,
  },
  syn_purify: {
    id: 'syn_purify',
    name: '[SYN] Purify',
    cooldownSec: 90,
    swapTrigger: {
      minTagCounts: { heavy_cc: 2 },
      minSquishiness: 4,
      excludeRoles: ['jungle'],
      reason: 'Synthetic high-CC swap hint.',
    },
  },
};

function makeBaselineRules(): Record<ArchetypeId, RuleEntry[]> {
  const map = {} as Record<ArchetypeId, RuleEntry[]>;
  for (const arch of ALL_ARCHETYPES) {
    map[arch] = [1, 2, 3, 4].map((index) => ({
      id: `syn_base_${arch}_${index}`,
      topicKey: `syn_topic_${index}`,
      precedence: 'baseline',
      archetypeId: arch,
      priority: 10,
      templateWhenBuilt: `[SYN] Baseline rule ${index} for ${arch}.`,
    }));
  }
  return map;
}

const SYNTHETIC_RULES: RulesBundle = {
  rules: [],
  archetypeBaselineRules: makeBaselineRules(),
};

const SYNTHETIC_AFFINITY: ItemAffinityMap = {
  rose_gold_meteor: makeAffinityRow({
    mm_trinity: 1.0,
    mm_crit: 0.9,
    mm_caster_pen: 1.0,
    assassin_phys_pen: 0.85,
    fighter_burst: 0.9,
  }),
  wind_of_nature: makeAffinityRow({
    mm_trinity: 1.05,
    mm_crit: 1.0,
    mm_caster_pen: 0.95,
  }),
  winter_crown: makeAffinityRow({
    mage_burst: 1.1,
    mage_dps_burn: 1.0,
    assassin_magic_dive: 1.0,
    mm_magic_dps: 0.9,
    fighter_magic_bruiser: 0.95,
    support_enchanter: 0.9,
  }),
  sea_halberd: makeAffinityRow({
    mm_trinity: 0.95,
    mm_crit: 0.95,
    mm_caster_pen: 0.9,
    assassin_phys_pen: 0.85,
    fighter_burst: 0.85,
  }),
  glowing_wand: makeAffinityRow({
    mage_burst: 1.0,
    mage_dps_burn: 1.0,
    support_enchanter: 0.95,
    mm_magic_dps: 0.85,
    assassin_magic_dive: 0.85,
    fighter_magic_bruiser: 0.9,
  }),
  dominance_ice: makeAffinityRow({
    tank_roam: 1.1,
    tank_jungle: 1.1,
    fighter_sustain: 1.0,
  }),
  antique_cuirass: makeAffinityRow({
    tank_roam: 1.0,
    tank_jungle: 1.0,
    fighter_sustain: 0.9,
  }),
  valkyries_shield: makeAffinityRow({
    tank_roam: 1.0,
    tank_jungle: 1.0,
    support_enchanter: 0.9,
    fighter_sustain: 0.85,
  }),
  radiant_armor: makeAffinityRow({
    tank_roam: 0.95,
    tank_jungle: 0.95,
    fighter_sustain: 0.8,
  }),
  immortality: makeAffinityRow({
    tank_roam: 0.9,
    tank_jungle: 0.9,
    support_enchanter: 0.85,
    fighter_sustain: 0.9,
    fighter_burst: 0.85,
    assassin_phys_pen: 0.8,
  }),
};

export function createSyntheticWebBundle(): DataBundle {
  return {
    patch: SYNTHETIC_PATCH,
    heroes: SYNTHETIC_HEROES,
    items: SYNTHETIC_ITEMS,
    emblems: SYNTHETIC_EMBLEMS,
    spells: SYNTHETIC_SPELLS,
    rules: SYNTHETIC_RULES,
    overrides: {},
    itemAffinity: SYNTHETIC_AFFINITY,
  };
}
