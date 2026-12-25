import type { ArchetypeDef, ArchetypeId, ThreatMatrixRow } from '@mahoraga/data/types';
import { describe, expect, it } from 'vitest';
import {
  ARCHETYPES,
  FRONTLINE_ARCHETYPES,
  RUSH_COMPONENTS_BY_CLASS,
  UNIVERSAL_DEFENSE_FALLBACKS,
} from '../archetypes.ts';
import { runGuards } from '../guards.ts';
import {
  isGateOpen,
  resolveCandidateThreat,
  THREAT_MATRIX,
  TIER_BASE_WEIGHT,
} from '../threatMatrix.ts';
import {
  createSyntheticArchetypesBundle,
  SYNTHETIC_PRD_ITEMS,
} from './fixtures/synthetic_archetypes.ts';

const EXPECTED_ARCHETYPES: Record<ArchetypeId, ArchetypeDef> = {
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

const EXPECTED_THREAT_MATRIX: readonly ThreatMatrixRow[] = [
  {
    tag: 'heavy_heal_shield',
    gate: 'always',
    tiers: { T2: ['sea_halberd', 'glowing_wand', 'dominance_ice'] },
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

describe('archetypes registry', () => {
  it('defines all 14 concrete archetypes matching PRD Section 8.1', () => {
    const ids = Object.keys(ARCHETYPES).sort();
    expect(ids).toHaveLength(14);
    expect(ids).toEqual(Object.keys(EXPECTED_ARCHETYPES).sort());
    expect(ARCHETYPES).toEqual(EXPECTED_ARCHETYPES);
  });

  it('defines the exact 4 frontline archetypes', () => {
    expect([...FRONTLINE_ARCHETYPES].sort()).toEqual([
      'fighter_sustain',
      'support_enchanter',
      'tank_jungle',
      'tank_roam',
    ]);
  });

  it('defines the exact 6 universal defense fallbacks', () => {
    expect(UNIVERSAL_DEFENSE_FALLBACKS).toEqual([
      'immortality',
      'guardian_helmet',
      'valkyries_shield',
      'antique_cuirass',
      'radiant_armor',
      'oracle',
    ]);
  });

  it('defines rush components by class with magic and universal excluding magic_blade', () => {
    expect(RUSH_COMPONENTS_BY_CLASS).toEqual({
      physical: [
        'magic_blade',
        'silence_robe',
        'steel_legplates',
        'dreadnaught_armor',
      ],
      magic: ['silence_robe', 'steel_legplates', 'dreadnaught_armor'],
      universal: ['silence_robe', 'steel_legplates', 'dreadnaught_armor'],
    });
    expect(RUSH_COMPONENTS_BY_CLASS.magic).not.toContain('magic_blade');
    expect(RUSH_COMPONENTS_BY_CLASS.universal).not.toContain('magic_blade');
  });

  it('references only concrete item IDs present in the 50-item synthetic PRD catalog', () => {
    expect(Object.keys(SYNTHETIC_PRD_ITEMS)).toHaveLength(50);

    for (const archetype of Object.values(ARCHETYPES)) {
      expect(SYNTHETIC_PRD_ITEMS).toHaveProperty(archetype.defaultBoots);
      for (const itemId of archetype.coreItems) {
        expect(SYNTHETIC_PRD_ITEMS).toHaveProperty(itemId);
      }
      for (const itemId of archetype.defaultFlexItems) {
        expect(SYNTHETIC_PRD_ITEMS).toHaveProperty(itemId);
      }
    }

    for (const itemId of UNIVERSAL_DEFENSE_FALLBACKS) {
      expect(SYNTHETIC_PRD_ITEMS).toHaveProperty(itemId);
    }

    for (const list of Object.values(RUSH_COMPONENTS_BY_CLASS)) {
      for (const itemId of list) {
        expect(SYNTHETIC_PRD_ITEMS).toHaveProperty(itemId);
      }
    }

    for (const row of THREAT_MATRIX) {
      for (const tierItems of Object.values(row.tiers)) {
        for (const itemId of tierItems ?? []) {
          expect(SYNTHETIC_PRD_ITEMS).toHaveProperty(itemId);
        }
      }
    }
  });

  it('passes runGuards with converged: true and zero errors/warns for all 14 archetypes at 0 enemies', () => {
    const bundle = createSyntheticArchetypesBundle();

    for (const archetype of Object.values(ARCHETYPES)) {
      const heroId = `synthetic_${archetype.id}`;
      const defaultIds = [
        archetype.defaultBoots,
        ...archetype.coreItems,
        ...archetype.defaultFlexItems,
      ].slice(0, 6);

      expect(defaultIds).toHaveLength(6);

      const slots = defaultIds.map((itemId) => ({ itemId }));
      const result = runGuards(
        slots,
        {
          heroId,
          archetypeId: archetype.id,
          coreItemIds: archetype.coreItems,
          archetypeDamageClass: archetype.damageClass,
          fallbackCandidates: [...archetype.defaultFlexItems],
        },
        bundle,
      );

      expect(bundle.itemAffinity).toEqual({});
      expect(bundle.patch).toMatch(/^synthetic-/);
      expect(result.converged, archetype.id).toBe(true);
      expect(result.slots.map((s) => s.itemId), archetype.id).toEqual(
        defaultIds,
      );
      expect(result.logs, archetype.id).toEqual([]);
    }
  });
});

describe('threatMatrix registry', () => {
  it('defines exact TIER_BASE_WEIGHT values', () => {
    expect(TIER_BASE_WEIGHT).toEqual({
      T1: 100,
      T2: 85,
      T3: 70,
      T4: 55,
    });
  });

  it('defines all 12 threat-matrix rows matching PRD Section 8.2', () => {
    expect(THREAT_MATRIX).toHaveLength(12);
    expect(THREAT_MATRIX).toEqual(EXPECTED_THREAT_MATRIX);
  });
});

describe('isGateOpen', () => {
  it('evaluates always and dash_lock trigger gates', () => {
    const bundle = createSyntheticArchetypesBundle();
    const dashTanky = bundle.heroes.hero_dash_tanky!;
    const squishyStatic = bundle.heroes.hero_squishy_static!;
    const tankyStatic = bundle.heroes.hero_tanky_static!;

    expect(isGateOpen('always', tankyStatic)).toBe(true);
    expect(isGateOpen('dash_lock', dashTanky)).toBe(true);
    expect(isGateOpen('dash_lock', squishyStatic)).toBe(true);
    expect(isGateOpen('dash_lock', tankyStatic)).toBe(false);
  });
});

describe('resolveCandidateThreat', () => {
  it('enforces dash_lock gate for dash_dependent and squishiness >= 4', () => {
    const bundle = createSyntheticArchetypesBundle();

    expect(
      resolveCandidateThreat(
        'rose_gold_meteor',
        { hero: bundle.heroes.hero_tanky_static!, enemyIds: ['enemy_dash'] },
        bundle,
      ),
    ).toBeNull();

    expect(
      resolveCandidateThreat(
        'rose_gold_meteor',
        { hero: bundle.heroes.hero_dash_tanky!, enemyIds: ['enemy_dash'] },
        bundle,
      ),
    ).toEqual({
      effectiveTier: 'T1',
      tierBase: 100,
      matchedEnemyIds: ['enemy_dash'],
      hitCount: 1,
      matchedTags: ['dash_lock'],
    });

    expect(
      resolveCandidateThreat(
        'winter_crown',
        { hero: bundle.heroes.hero_squishy_static!, enemyIds: ['enemy_dash'] },
        bundle,
      ),
    ).toEqual({
      effectiveTier: 'T1',
      tierBase: 100,
      matchedEnemyIds: ['enemy_dash'],
      hitCount: 1,
      matchedTags: ['dash_lock'],
    });
  });

  it('uses highest-priority effectiveTier only and never unions across lower tiers', () => {
    const bundle = createSyntheticArchetypesBundle();
    const hero = bundle.heroes.hero_squishy_static!;

    // glowing_wand hits T2 heavy_heal_shield and T3 high_hp_tank: only T2 counts.
    expect(
      resolveCandidateThreat(
        'glowing_wand',
        { hero, enemyIds: ['enemy_tank', 'enemy_heal'] },
        bundle,
      ),
    ).toEqual({
      effectiveTier: 'T2',
      tierBase: 85,
      matchedEnemyIds: ['enemy_heal'],
      hitCount: 1,
      matchedTags: ['heavy_heal_shield'],
    });

    // Without T2 hits, falls through to T3.
    expect(
      resolveCandidateThreat(
        'glowing_wand',
        { hero, enemyIds: ['enemy_tank'] },
        bundle,
      ),
    ).toEqual({
      effectiveTier: 'T3',
      tierBase: 70,
      matchedEnemyIds: ['enemy_tank'],
      hitCount: 1,
      matchedTags: ['high_hp_tank'],
    });
  });

  it('resolves T1 vs T4 precedence for valkyries_shield, blade_armor, and gated immortality', () => {
    const bundle = createSyntheticArchetypesBundle();
    const tankyStatic = bundle.heroes.hero_tanky_static!;
    const dashTanky = bundle.heroes.hero_dash_tanky!;

    expect(
      resolveCandidateThreat(
        'valkyries_shield',
        { hero: tankyStatic, enemyIds: ['enemy_poke', 'enemy_magic_burst'] },
        bundle,
      ),
    ).toEqual({
      effectiveTier: 'T1',
      tierBase: 100,
      matchedEnemyIds: ['enemy_magic_burst'],
      hitCount: 1,
      matchedTags: ['magic_burst'],
    });

    expect(
      resolveCandidateThreat(
        'valkyries_shield',
        { hero: tankyStatic, enemyIds: ['enemy_poke'] },
        bundle,
      ),
    ).toEqual({
      effectiveTier: 'T4',
      tierBase: 55,
      matchedEnemyIds: ['enemy_poke'],
      hitCount: 1,
      matchedTags: ['poke_siege'],
    });

    expect(
      resolveCandidateThreat(
        'blade_armor',
        { hero: tankyStatic, enemyIds: ['enemy_aspd', 'enemy_crit'] },
        bundle,
      ),
    ).toEqual({
      effectiveTier: 'T1',
      tierBase: 100,
      matchedEnemyIds: ['enemy_crit'],
      hitCount: 1,
      matchedTags: ['crit_mm'],
    });

    expect(
      resolveCandidateThreat(
        'blade_armor',
        { hero: tankyStatic, enemyIds: ['enemy_aspd'] },
        bundle,
      ),
    ).toEqual({
      effectiveTier: 'T4',
      tierBase: 55,
      matchedEnemyIds: ['enemy_aspd'],
      hitCount: 1,
      matchedTags: ['atk_spd_onhit'],
    });

    // immortality is T4 in all 4 rows; dash_lock only triggers when the gate is open.
    expect(
      resolveCandidateThreat(
        'immortality',
        { hero: tankyStatic, enemyIds: ['enemy_dash'] },
        bundle,
      ),
    ).toBeNull();

    expect(
      resolveCandidateThreat(
        'immortality',
        { hero: dashTanky, enemyIds: ['enemy_dash'] },
        bundle,
      ),
    ).toEqual({
      effectiveTier: 'T4',
      tierBase: 55,
      matchedEnemyIds: ['enemy_dash'],
      hitCount: 1,
      matchedTags: ['dash_lock'],
    });

    expect(
      resolveCandidateThreat(
        'immortality',
        { hero: tankyStatic, enemyIds: ['enemy_dash', 'enemy_phys_dive', 'enemy_cc'] },
        bundle,
      ),
    ).toEqual({
      effectiveTier: 'T4',
      tierBase: 55,
      matchedEnemyIds: ['enemy_cc', 'enemy_phys_dive'],
      hitCount: 2,
      matchedTags: ['heavy_cc', 'phys_dive_burst'],
    });
  });

  it('counts distinct enemy IDs across multiple tags at the same effectiveTier', () => {
    const bundle = createSyntheticArchetypesBundle();
    const hero = bundle.heroes.hero_squishy_static!;

    // Single enemy carrying both magic_burst and excess_single_burst counts as hitCount: 1.
    expect(
      resolveCandidateThreat(
        'rose_gold_meteor',
        { hero, enemyIds: ['enemy_magic_and_excess'] },
        bundle,
      ),
    ).toEqual({
      effectiveTier: 'T1',
      tierBase: 100,
      matchedEnemyIds: ['enemy_magic_and_excess'],
      hitCount: 1,
      matchedTags: ['excess_single_burst', 'magic_burst'],
    });

    // Two distinct enemies matching different T1 tags union to hitCount: 2.
    expect(
      resolveCandidateThreat(
        'winter_crown',
        { hero, enemyIds: ['enemy_phys_dive', 'enemy_magic_burst'] },
        bundle,
      ),
    ).toEqual({
      effectiveTier: 'T1',
      tierBase: 100,
      matchedEnemyIds: ['enemy_magic_burst', 'enemy_phys_dive'],
      hitCount: 2,
      matchedTags: ['magic_burst', 'phys_dive_burst'],
    });
  });

  it('returns null for zero-hit scenarios and ignores unknown items', () => {
    const bundle = createSyntheticArchetypesBundle();
    const hero = bundle.heroes.hero_squishy_static!;

    expect(
      resolveCandidateThreat('glowing_wand', { hero, enemyIds: [] }, bundle),
    ).toBeNull();
    expect(
      resolveCandidateThreat(
        'glowing_wand',
        { hero, enemyIds: ['enemy_poke', 'enemy_armor'] },
        bundle,
      ),
    ).toBeNull();
    expect(
      resolveCandidateThreat(
        'unknown_item',
        { hero, enemyIds: ['enemy_magic_burst'] },
        bundle,
      ),
    ).toBeNull();
  });

  it('is invariant to duplicate and permuted enemyIds', () => {
    const bundle = createSyntheticArchetypesBundle();
    const hero = bundle.heroes.hero_squishy_static!;

    const first = resolveCandidateThreat(
      'winter_crown',
      {
        hero,
        enemyIds: [
          'enemy_phys_dive',
          'enemy_cc',
          'enemy_phys_dive',
          'enemy_magic_burst',
        ],
      },
      bundle,
    );
    const second = resolveCandidateThreat(
      'winter_crown',
      {
        hero,
        enemyIds: ['enemy_magic_burst', 'enemy_phys_dive', 'enemy_cc'],
      },
      bundle,
    );

    expect(first).toEqual(second);
    expect(first).toEqual({
      effectiveTier: 'T1',
      tierBase: 100,
      matchedEnemyIds: ['enemy_cc', 'enemy_magic_burst', 'enemy_phys_dive'],
      hitCount: 3,
      matchedTags: ['heavy_cc', 'magic_burst', 'phys_dive_burst'],
    });
  });

  it('safely handles prototype-property enemy IDs and item IDs via Object.hasOwn', () => {
    const bundle = createSyntheticArchetypesBundle();
    const hero = bundle.heroes.hero_squishy_static!;

    expect(
      resolveCandidateThreat(
        'glowing_wand',
        {
          hero,
          enemyIds: ['toString', '__proto__', 'constructor', 'enemy_heal'],
        },
        bundle,
      ),
    ).toEqual({
      effectiveTier: 'T2',
      tierBase: 85,
      matchedEnemyIds: ['enemy_heal'],
      hitCount: 1,
      matchedTags: ['heavy_heal_shield'],
    });

    expect(
      resolveCandidateThreat(
        'toString',
        { hero, enemyIds: ['enemy_magic_burst'] },
        bundle,
      ),
    ).toBeNull();
    expect(
      resolveCandidateThreat(
        '__proto__',
        { hero, enemyIds: ['enemy_magic_burst'] },
        bundle,
      ),
    ).toBeNull();
  });
});
