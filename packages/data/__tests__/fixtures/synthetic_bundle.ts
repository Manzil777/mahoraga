import type {
  ArchetypeId,
  DataBundle,
  EmblemEntry,
  HeroEntry,
  HeroOverride,
  ItemAffinityMap,
  ItemTagEntry,
  PatchMeta,
  RuleEntry,
  RulesBundle,
  SpellEntry,
} from '../../types.ts';

export const ALL_ARCHETYPE_IDS: readonly ArchetypeId[] = [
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

export function makeSyntheticAffinityRow(value: number): Record<ArchetypeId, number> {
  return {
    mm_trinity: value,
    mm_crit: value,
    mm_caster_pen: value,
    mm_magic_dps: value,
    mage_burst: value,
    mage_dps_burn: value,
    assassin_phys_pen: value,
    assassin_magic_dive: value,
    fighter_sustain: value,
    fighter_burst: value,
    fighter_magic_bruiser: value,
    tank_roam: value,
    tank_jungle: value,
    support_enchanter: value,
  };
}

export function makeSyntheticBaselineRules(): Record<ArchetypeId, RuleEntry[]> {
  return {
    mm_trinity: [makeSyntheticRule('syn_rule_base_mm_trinity', 'baseline', 10, 'mm_trinity')],
    mm_crit: [makeSyntheticRule('syn_rule_base_mm_crit', 'baseline', 10, 'mm_crit')],
    mm_caster_pen: [makeSyntheticRule('syn_rule_base_mm_caster_pen', 'baseline', 10, 'mm_caster_pen')],
    mm_magic_dps: [makeSyntheticRule('syn_rule_base_mm_magic_dps', 'baseline', 10, 'mm_magic_dps')],
    mage_burst: [makeSyntheticRule('syn_rule_base_mage_burst', 'baseline', 10, 'mage_burst')],
    mage_dps_burn: [makeSyntheticRule('syn_rule_base_mage_dps_burn', 'baseline', 10, 'mage_dps_burn')],
    assassin_phys_pen: [
      makeSyntheticRule('syn_rule_base_assassin_phys_pen', 'baseline', 10, 'assassin_phys_pen'),
    ],
    assassin_magic_dive: [
      makeSyntheticRule('syn_rule_base_assassin_magic_dive', 'baseline', 10, 'assassin_magic_dive'),
    ],
    fighter_sustain: [
      makeSyntheticRule('syn_rule_base_fighter_sustain', 'baseline', 10, 'fighter_sustain'),
    ],
    fighter_burst: [makeSyntheticRule('syn_rule_base_fighter_burst', 'baseline', 10, 'fighter_burst')],
    fighter_magic_bruiser: [
      makeSyntheticRule('syn_rule_base_fighter_magic_bruiser', 'baseline', 10, 'fighter_magic_bruiser'),
    ],
    tank_roam: [makeSyntheticRule('syn_rule_base_tank_roam', 'baseline', 10, 'tank_roam')],
    tank_jungle: [makeSyntheticRule('syn_rule_base_tank_jungle', 'baseline', 10, 'tank_jungle')],
    support_enchanter: [
      makeSyntheticRule('syn_rule_base_support_enchanter', 'baseline', 10, 'support_enchanter'),
    ],
  };
}

export function makeSyntheticRule(
  id: string,
  precedence: RuleEntry['precedence'],
  priority: number,
  archetypeId?: ArchetypeId,
): RuleEntry {
  return {
    id,
    topicKey: `syn_topic_${id}`,
    precedence,
    ...(archetypeId ? { archetypeId } : {}),
    priority,
    templateWhenBuilt: `Synthetic built guidance for ${id}.`,
    templateWhenAbsent: `Synthetic absent guidance for ${id}.`,
  };
}

export function makeSyntheticHero(overrides: Partial<HeroEntry> = {}): HeroEntry {
  return {
    id: 'syn_hero_alpha',
    name: 'Synthetic Alpha',
    aliases: ['syn', 'alp'],
    roles: ['gold'],
    lanePositions: ['gold'],
    archetypeId: 'mm_trinity',
    damageClass: 'physical',
    threatTags: ['atk_spd_onhit', 'crit_mm'],
    selfTags: ['aa_reliant', 'squishy'],
    squishiness: 4,
    carryThreat: 5,
    frontlinePenalty: 0,
    pickPriority: 10,
    defaultSpell: 'syn_spell_dash',
    emblemSetup: {
      emblemId: 'syn_emblem_core',
      tier1: 'syn_talent_t1_a',
      tier2: 'syn_talent_t2_a',
      tier3: 'syn_talent_t3_a',
    },
    level1Skill: 'Skill 1',
    maxOrder: ['Skill 1', 'Skill 2', 'Ultimate'],
    iconSlug: 'syn_hero_alpha',
    ...overrides,
  };
}

export function makeSyntheticItem(overrides: Partial<ItemTagEntry> = {}): ItemTagEntry {
  return {
    id: 'syn_item_blade',
    name: 'Synthetic Blade',
    cost: 2000,
    tier: 3,
    damageClass: 'physical',
    defenseChannel: 'none',
    buildsInto: [],
    uniquePassiveIds: ['syn_passive_alpha'],
    flags: [],
    goldenStaffInteraction: 'none',
    verifiedTooltipHash: '0'.repeat(64),
    ...overrides,
  };
}

export function makeSyntheticOverride(overrides: Partial<HeroOverride> = {}): HeroOverride {
  return {
    heroId: 'syn_hero_alpha',
    patchVerified: '0.0.0-syn',
    forcedBoots: 'syn_item_boots',
    forcedBlessing: 'conceal',
    coreOverrides: ['syn_item_blade'],
    bannedItems: ['syn_item_banned'],
    waivers: [
      {
        guardId: 'SINGLE_LIFEBANE_PER_HERO',
        reason: 'Synthetic waiver rationale.',
        verifiedPatch: '0.0.0-syn',
      },
    ],
    customRules: ['syn_rule_custom'],
    ...overrides,
  };
}

export function makeSyntheticEmblem(overrides: Partial<EmblemEntry> = {}): EmblemEntry {
  return {
    id: 'syn_emblem_core',
    name: 'Synthetic Core Emblem',
    tier1: [{ id: 'syn_talent_t1_a', name: 'Talent T1 A', effect: 'Synthetic T1 effect.' }],
    tier2: [{ id: 'syn_talent_t2_a', name: 'Talent T2 A', effect: 'Synthetic T2 effect.' }],
    tier3: [{ id: 'syn_talent_t3_a', name: 'Talent T3 A', effect: 'Synthetic T3 effect.' }],
    ...overrides,
  };
}

export function makeSyntheticSpell(overrides: Partial<SpellEntry> = {}): SpellEntry {
  return {
    id: 'syn_spell_dash',
    name: 'Synthetic Dash',
    cooldownSec: 120,
    swapTrigger: {
      minTagCounts: { heavy_cc: 2 },
      minSquishiness: 4,
      excludeRoles: ['jungle'],
      reason: 'Synthetic spell swap reason.',
    },
    ...overrides,
  };
}

export function makeSyntheticPatchMeta(overrides: Partial<PatchMeta> = {}): PatchMeta {
  return {
    patchVersion: '0.0.0-syn',
    syncedAtUtc: '2026-12-25T00:00:00Z',
    phase: 'v1.0',
    sources: [
      {
        name: 'syn_source',
        status: 'ok',
        lastVerifiedAtUtc: '2026-12-25T00:00:00Z',
      },
    ],
    ...overrides,
  };
}

export function makeSyntheticRulesBundle(overrides: Partial<RulesBundle> = {}): RulesBundle {
  return {
    rules: [makeSyntheticRule('syn_rule_custom', 'hero_override', 100)],
    archetypeBaselineRules: makeSyntheticBaselineRules(),
    ...overrides,
  };
}

export function makeSyntheticItemAffinity(): ItemAffinityMap {
  return {
    syn_item_boots: makeSyntheticAffinityRow(0),
    syn_item_blade: makeSyntheticAffinityRow(1.0),
    syn_item_component: makeSyntheticAffinityRow(0.5),
  };
}

export function makeSyntheticBundle(): DataBundle {
  const boots = makeSyntheticItem({
    id: 'syn_item_boots',
    name: 'Synthetic Boots',
    cost: 700,
    tier: 2,
    damageClass: 'universal',
    defenseChannel: 'universal',
    uniquePassiveIds: [],
    flags: ['is_boots'],
  });
  const component = makeSyntheticItem({
    id: 'syn_item_component',
    name: 'Synthetic Component',
    cost: 600,
    tier: 2,
    damageClass: 'physical',
    defenseChannel: 'magic',
    buildsInto: ['syn_item_blade'],
    uniquePassiveIds: [],
    flags: ['defensive'],
  });
  const blade = makeSyntheticItem();
  const alpha = makeSyntheticHero();
  const beta = makeSyntheticHero({
    id: 'syn_hero_beta',
    name: 'Synthetic Beta',
    aliases: ['bet'],
    roles: ['roam'],
    lanePositions: ['roam'],
    archetypeId: 'tank_roam',
    damageClass: 'physical',
    threatTags: ['heavy_cc', 'high_hp_tank'],
    selfTags: ['engage_setter'],
    squishiness: 1,
    carryThreat: 1,
    frontlinePenalty: 3,
    iconSlug: 'syn_hero_beta',
  });

  return {
    patch: '0.0.0-syn',
    heroes: {
      [alpha.id]: alpha,
      [beta.id]: beta,
    },
    items: {
      [boots.id]: boots,
      [component.id]: component,
      [blade.id]: blade,
    },
    emblems: {
      syn_emblem_core: makeSyntheticEmblem(),
    },
    spells: {
      syn_spell_dash: makeSyntheticSpell(),
    },
    rules: makeSyntheticRulesBundle(),
    overrides: {
      [alpha.id]: makeSyntheticOverride(),
    },
    itemAffinity: makeSyntheticItemAffinity(),
  };
}
