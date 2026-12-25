import type {
  ArchetypeId,
  BuildOutput,
  DataBundle,
  EmblemEntry,
  EngineInput,
  HeroEntry,
  HeroOverride,
  ItemTagEntry,
  RuleEntry,
  SpellEntry,
} from '@mahoraga/data/types';

export const ALL_SYNTHETIC_ARCHETYPES: readonly ArchetypeId[] = [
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

export function makeSyntheticHero(overrides: Partial<HeroEntry> & { id: string }): HeroEntry {
  return {
    name: `Synthetic ${overrides.id}`,
    aliases: [],
    roles: ['gold'],
    lanePositions: ['gold'],
    archetypeId: 'mm_trinity',
    damageClass: 'physical',
    threatTags: ['atk_spd_onhit', 'crit_mm'],
    selfTags: ['squishy'],
    squishiness: 4,
    carryThreat: 4,
    frontlinePenalty: 0,
    pickPriority: 10,
    defaultSpell: 'syn_spell_dash',
    emblemSetup: {
      emblemId: 'syn_emblem_core',
      tier1: 'syn_t1',
      tier2: 'syn_t2',
      tier3: 'syn_t3',
    },
    level1Skill: 'S1',
    maxOrder: ['S1', 'S2', 'Ult'],
    iconSlug: overrides.id,
    ...overrides,
  };
}

export function makeSyntheticItem(id: string): ItemTagEntry {
  return {
    id,
    name: `Synthetic ${id}`,
    cost: 2000,
    tier: 3,
    damageClass: 'universal',
    defenseChannel: 'none',
    buildsInto: [],
    uniquePassiveIds: [],
    flags: [],
    goldenStaffInteraction: 'none',
    verifiedTooltipHash: 'syn_hash',
  };
}

export function makeSyntheticBaselineMap(
  overrides: Partial<Record<ArchetypeId, RuleEntry[]>> = {},
): Record<ArchetypeId, RuleEntry[]> {
  const base = Object.fromEntries(
    ALL_SYNTHETIC_ARCHETYPES.map((archetypeId) => [archetypeId, [] as RuleEntry[]]),
  ) as Record<ArchetypeId, RuleEntry[]>;
  return {
    ...base,
    ...overrides,
  };
}

export function makeSyntheticRule(
  overrides: Partial<RuleEntry> & { id: string; topicKey: string },
): RuleEntry {
  return {
    precedence: 'enemy',
    priority: 50,
    templateWhenBuilt: `Built rule text for ${overrides.id}.`,
    ...overrides,
  };
}

export function makeSyntheticBuild(itemIds: readonly [string, string, string, string, string, string]): BuildOutput {
  return {
    patch: '0.0.0-synthetic',
    slots: [
      {
        slotIndex: 1,
        kind: 'boot',
        itemId: itemIds[0],
        modifier: null,
        overridden: false,
      },
      { slotIndex: 2, kind: 'item', itemId: itemIds[1], origin: 'core' },
      { slotIndex: 3, kind: 'item', itemId: itemIds[2], origin: 'core' },
      { slotIndex: 4, kind: 'item', itemId: itemIds[3], origin: 'flex' },
      { slotIndex: 5, kind: 'item', itemId: itemIds[4], origin: 'flex' },
      { slotIndex: 6, kind: 'item', itemId: itemIds[5], origin: 'flex' },
    ],
    rushTrigger: null,
    lateGameSwap: null,
    spell: 'syn_spell_dash',
    spellSwapHint: null,
    emblem: {
      emblemId: 'syn_emblem_core',
      tier1: 'syn_t1',
      tier2: 'syn_t2',
      tier3: 'syn_t3',
    },
    guardLogs: [],
  };
}

export function makeSyntheticBundle(options?: {
  heroes?: HeroEntry[];
  rules?: RuleEntry[];
  archetypeBaselineRules?: Partial<Record<ArchetypeId, RuleEntry[]>>;
  overrides?: Record<string, HeroOverride>;
}): DataBundle {
  const defaultHeroes: HeroEntry[] = [
    makeSyntheticHero({
      id: 'syn_self_mm',
      archetypeId: 'mm_trinity',
      roles: ['gold'],
      lanePositions: ['gold'],
      selfTags: ['squishy', 'dash_dependent', 'aa_reliant'],
    }),
    makeSyntheticHero({
      id: 'syn_self_tank',
      archetypeId: 'tank_roam',
      roles: ['roam'],
      lanePositions: ['roam'],
      selfTags: ['engage_setter'],
      squishiness: 1,
      carryThreat: 1,
      frontlinePenalty: 3,
    }),
    makeSyntheticHero({
      id: 'syn_self_support',
      archetypeId: 'support_enchanter',
      roles: ['roam'],
      lanePositions: ['roam'],
      selfTags: ['healer_shielder'],
      squishiness: 4,
      carryThreat: 1,
      frontlinePenalty: 1,
    }),
    makeSyntheticHero({
      id: 'syn_enemy_mm',
      archetypeId: 'mm_crit',
      roles: ['gold'],
      lanePositions: ['gold'],
      threatTags: ['crit_mm', 'atk_spd_onhit'],
      squishiness: 5,
      carryThreat: 5,
      frontlinePenalty: 0,
    }),
    makeSyntheticHero({
      id: 'syn_enemy_mage',
      archetypeId: 'mage_burst',
      roles: ['mid'],
      lanePositions: ['mid'],
      threatTags: ['magic_burst', 'heavy_cc'],
      squishiness: 5,
      carryThreat: 5,
      frontlinePenalty: 0,
    }),
    makeSyntheticHero({
      id: 'syn_enemy_assassin',
      archetypeId: 'assassin_phys_pen',
      roles: ['jungle'],
      lanePositions: ['jungle'],
      threatTags: ['phys_dive_burst', 'dash_lock'],
      squishiness: 4,
      carryThreat: 4,
      frontlinePenalty: 0,
    }),
    makeSyntheticHero({
      id: 'syn_enemy_fighter_dive',
      archetypeId: 'fighter_burst',
      roles: ['exp'],
      lanePositions: ['exp'],
      threatTags: ['phys_dive_burst', 'dash_lock'],
      squishiness: 2,
      carryThreat: 3,
      frontlinePenalty: 1,
    }),
    makeSyntheticHero({
      id: 'syn_enemy_fighter_plain',
      archetypeId: 'fighter_sustain',
      roles: ['exp'],
      lanePositions: ['exp'],
      threatTags: ['heavy_heal_shield', 'high_armor_stack'],
      squishiness: 2,
      carryThreat: 3,
      frontlinePenalty: 1,
    }),
    makeSyntheticHero({
      id: 'syn_enemy_support',
      archetypeId: 'support_enchanter',
      roles: ['roam'],
      lanePositions: ['roam'],
      threatTags: ['heavy_heal_shield', 'heavy_cc'],
      squishiness: 4,
      carryThreat: 2,
      frontlinePenalty: 1,
    }),
    makeSyntheticHero({
      id: 'syn_enemy_tank',
      archetypeId: 'tank_roam',
      roles: ['roam'],
      lanePositions: ['roam'],
      threatTags: ['high_hp_tank', 'heavy_cc'],
      squishiness: 1,
      carryThreat: 1,
      frontlinePenalty: 3,
    }),
  ];

  const heroesList = options?.heroes ?? defaultHeroes;
  const heroes = Object.fromEntries(heroesList.map((hero) => [hero.id, hero]));

  const itemIds = [
    'syn_boots',
    'syn_core_a',
    'syn_core_b',
    'syn_flex_a',
    'syn_flex_b',
    'syn_winter_crown',
    'syn_unbuilt_item',
  ];
  const items = Object.fromEntries(itemIds.map((id) => [id, makeSyntheticItem(id)]));

  const emblem: EmblemEntry = {
    id: 'syn_emblem_core',
    name: 'Synthetic Emblem',
    tier1: [{ id: 'syn_t1', name: 'T1', effect: 'Synthetic' }],
    tier2: [{ id: 'syn_t2', name: 'T2', effect: 'Synthetic' }],
    tier3: [{ id: 'syn_t3', name: 'T3', effect: 'Synthetic' }],
  };

  const spell: SpellEntry = {
    id: 'syn_spell_dash',
    name: 'Synthetic Dash',
    cooldownSec: 120,
  };

  const itemAffinity = Object.fromEntries(
    itemIds.map((id) => [
      id,
      Object.fromEntries(ALL_SYNTHETIC_ARCHETYPES.map((arch) => [arch, 100])),
    ]),
  ) as DataBundle['itemAffinity'];

  return {
    patch: '0.0.0-synthetic',
    heroes,
    items,
    emblems: { [emblem.id]: emblem },
    spells: { [spell.id]: spell },
    rules: {
      rules: options?.rules ?? [],
      archetypeBaselineRules: makeSyntheticBaselineMap(options?.archetypeBaselineRules),
    },
    overrides: options?.overrides ?? {},
    itemAffinity,
  };
}

export function makeSyntheticInput(overrides: Partial<EngineInput> = {}): EngineInput {
  return {
    heroId: 'syn_self_mm',
    role: 'gold',
    enemyIds: [
      'syn_enemy_mm',
      'syn_enemy_mage',
      'syn_enemy_assassin',
      'syn_enemy_fighter_plain',
      'syn_enemy_tank',
    ],
    ...overrides,
  };
}
