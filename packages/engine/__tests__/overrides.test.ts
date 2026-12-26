import { describe, expect, it } from 'vitest';
import type { ArchetypeId, HeroEntry, HeroWaiver } from '@mahoraga/data/types';
import * as engineApi from '../index.ts';
import {
  createSyntheticMutateBundle,
  makeSyntheticHero,
} from './fixtures/synthetic_mutate.ts';
import {
  makeSyntheticBaselineMap,
  makeSyntheticRule,
} from './fixtures/synthetic_threat_rules.ts';

function makeAffinityRow(
  archetypeId: ArchetypeId,
  value: number,
): Record<ArchetypeId, number> {
  const row = {} as Record<ArchetypeId, number>;
  for (const key of Object.keys(engineApi.ARCHETYPES) as ArchetypeId[]) {
    row[key] = key === archetypeId ? value : 0;
  }
  return row;
}

function getHero(
  heroes: Record<string, HeroEntry>,
  heroId: string,
): HeroEntry {
  const hero = Object.hasOwn(heroes, heroId) ? heroes[heroId] : undefined;
  if (!hero) {
    throw new Error(`Missing synthetic hero "${heroId}".`);
  }
  return hero;
}

const APPROVED_PUBLIC_EXPORTS = [
  'ARCHETYPES',
  'FRONTLINE_ARCHETYPES',
  'RUSH_COMPONENTS_BY_CLASS',
  'THREAT_MATRIX',
  'TIER_BASE_WEIGHT',
  'UNIVERSAL_DEFENSE_FALLBACKS',
  'generateThreatRules',
  'mutateBuild',
  'resolveCandidateThreat',
  'runGuards',
] as const;

describe('engine public API (slice 10)', () => {
  it('re-exports only the 10 approved public engine symbols', () => {
    expect(Object.keys(engineApi).sort()).toEqual([...APPROVED_PUBLIC_EXPORTS]);
    for (const exportName of APPROVED_PUBLIC_EXPORTS) {
      expect(Object.hasOwn(engineApi, exportName)).toBe(true);
      expect(engineApi[exportName]).toBeDefined();
    }
  });

  it('applies forcedBoots and forcedBlessing overrides for jungle and roam', () => {
    const bundle = createSyntheticMutateBundle({
      heroes: {
        enemy_cc_2: makeSyntheticHero('enemy_cc_2', {
          threatTags: ['heavy_cc'],
        }),
      },
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          forcedBoots: 'warrior_boots',
        },
        synthetic_tank_jungle: {
          heroId: 'synthetic_tank_jungle',
          patchVerified: 'synthetic-0.0.0',
          forcedBlessing: 'flame_retribution',
        },
        synthetic_support_enchanter: {
          heroId: 'synthetic_support_enchanter',
          patchVerified: 'synthetic-0.0.0',
          forcedBlessing: 'conceal',
        },
      },
    });

    const mmHero = getHero(bundle.heroes, 'synthetic_mm_trinity');
    const mmBuild = engineApi.mutateBuild(
      {
        heroId: mmHero.id,
        role: 'gold',
        enemyIds: ['enemy_cc', 'enemy_cc_2'],
      },
      bundle,
    );
    expect(mmBuild.slots[0]).toMatchObject({
      slotIndex: 1,
      kind: 'boot',
      itemId: 'warrior_boots',
      modifier: null,
      overridden: true,
    });
    expect(mmBuild.slots[0].reason).toBe('Forced by hero override.');
    expect(
      mmBuild.guardLogs.filter((log) => log.severity === 'error'),
    ).toEqual([]);

    const jungleHero = getHero(bundle.heroes, 'synthetic_tank_jungle');
    const jungleBuild = engineApi.mutateBuild(
      {
        heroId: jungleHero.id,
        role: 'jungle',
        enemyIds: [],
      },
      bundle,
    );
    expect(jungleBuild.spell).toBe('retribution');
    expect(jungleBuild.slots[0].modifier).toEqual({
      kind: 'retribution',
      id: 'flame_retribution',
    });
    expect(
      jungleBuild.guardLogs.filter((log) => log.severity === 'error'),
    ).toEqual([]);

    const roamHero = getHero(bundle.heroes, 'synthetic_support_enchanter');
    const roamBuild = engineApi.mutateBuild(
      {
        heroId: roamHero.id,
        role: 'roam',
        enemyIds: [],
      },
      bundle,
    );
    expect(roamBuild.slots[0].modifier).toEqual({
      kind: 'roam_blessing',
      id: 'conceal',
    });
    expect(
      roamBuild.guardLogs.filter((log) => log.severity === 'error'),
    ).toEqual([]);
  });

  it('applies coreOverrides and excludes bannedItems except explicit core or runGuards warnings', () => {
    const bannedSelectionItems = [
      'rose_gold_meteor',
      'malefic_gun',
      'wind_of_nature',
      'sea_halberd',
      'immortality',
    ];
    const firstUniversalFallback = engineApi.UNIVERSAL_DEFENSE_FALLBACKS[0];
    expect(firstUniversalFallback).toBe('immortality');

    const bundle = createSyntheticMutateBundle({
      heroes: {
        synthetic_mm_unbanned: makeSyntheticHero('synthetic_mm_unbanned', {
          archetypeId: 'mm_trinity',
          damageClass: 'physical',
          squishiness: 4,
        }),
        synthetic_mm_banned: makeSyntheticHero('synthetic_mm_banned', {
          archetypeId: 'mm_trinity',
          damageClass: 'physical',
          squishiness: 4,
        }),
        synthetic_mm_core_banned: makeSyntheticHero('synthetic_mm_core_banned', {
          archetypeId: 'mm_trinity',
          damageClass: 'physical',
          squishiness: 4,
        }),
      },
      itemAffinity: {
        rose_gold_meteor: makeAffinityRow('mm_trinity', 2.0),
        valkyries_shield: makeAffinityRow('mm_trinity', 1.0),
      },
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: ['blade_of_the_heptaseas', 'hunter_strike'],
        },
        synthetic_mm_banned: {
          heroId: 'synthetic_mm_banned',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: ['blade_of_the_heptaseas'],
          bannedItems: bannedSelectionItems,
        },
        synthetic_mm_unbanned: {
          heroId: 'synthetic_mm_unbanned',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: ['blade_of_the_heptaseas'],
        },
        synthetic_mm_core_banned: {
          heroId: 'synthetic_mm_core_banned',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: ['blade_of_the_heptaseas', 'hunter_strike'],
          bannedItems: ['hunter_strike'],
        },
      },
    });

    const coreOverrideBuild = engineApi.mutateBuild(
      { heroId: 'synthetic_mm_trinity', role: 'gold', enemyIds: [] },
      bundle,
    );
    expect(coreOverrideBuild.slots[1]).toEqual({
      slotIndex: 2,
      kind: 'item',
      itemId: 'blade_of_the_heptaseas',
      origin: 'override',
    });
    expect(coreOverrideBuild.slots[2]).toEqual({
      slotIndex: 3,
      kind: 'item',
      itemId: 'hunter_strike',
      origin: 'override',
    });
    for (const slot of coreOverrideBuild.slots.slice(3)) {
      if (slot.kind === 'item') {
        expect(slot.origin).not.toBe('core');
        expect(slot.origin).not.toBe('override');
      }
    }

    const unbannedBuild = engineApi.mutateBuild(
      {
        heroId: 'synthetic_mm_unbanned',
        role: 'gold',
        enemyIds: ['enemy_magic_burst'],
      },
      bundle,
    );
    const unbannedIds = unbannedBuild.slots.map((slot) => slot.itemId);
    expect(unbannedIds).toContain('rose_gold_meteor');
    expect(unbannedIds).toContain('malefic_gun');

    const bannedBuild = engineApi.mutateBuild(
      {
        heroId: 'synthetic_mm_banned',
        role: 'gold',
        enemyIds: ['enemy_magic_burst'],
      },
      bundle,
    );
    const bannedBuildIds = bannedBuild.slots.map((slot) => slot.itemId);
    for (const bannedId of bannedSelectionItems) {
      expect(bannedBuildIds).not.toContain(bannedId);
      expect(bannedBuild.lateGameSwap?.itemId).not.toBe(bannedId);
    }
    expect(bannedBuildIds).toContain('valkyries_shield');
    expect(bannedBuildIds).toContain('guardian_helmet');
    expect(bannedBuild.guardLogs).toEqual([]);

    const coreBannedBuild = engineApi.mutateBuild(
      { heroId: 'synthetic_mm_core_banned', role: 'gold', enemyIds: [] },
      bundle,
    );
    expect(coreBannedBuild.slots[2]).toEqual({
      slotIndex: 3,
      kind: 'item',
      itemId: 'hunter_strike',
      origin: 'override',
    });
    expect(
      coreBannedBuild.guardLogs.filter((log) => log.severity === 'error'),
    ).toEqual([]);
    expect(coreBannedBuild.guardLogs).toContainEqual(
      expect.objectContaining({
        guardId: 'HERO_BANNED_ITEM',
        severity: 'warn',
        itemId: 'hunter_strike',
      }),
    );

    const directGuardResult = engineApi.runGuards(
      [
        { itemId: 'swift_boots' },
        { itemId: 'corrosion_scythe' },
        { itemId: 'demon_hunter_sword' },
        { itemId: 'blade_of_despair' },
        { itemId: 'oracle' },
        { itemId: 'immortality' },
      ],
      {
        heroId: 'synthetic_mm_unbanned',
        bannedItems: ['immortality'],
      },
      bundle,
    );
    expect(directGuardResult.converged).toBe(true);
    expect(directGuardResult.slots.map((slot) => slot.itemId)).toContain(
      'immortality',
    );
    expect(directGuardResult.logs).toContainEqual(
      expect.objectContaining({
        guardId: 'HERO_BANNED_ITEM',
        severity: 'warn',
        itemId: 'immortality',
      }),
    );
  });

  it('honors waivers for all 5 waivable guards and refuses to waive all 3 structural guards', () => {
    const bundle = createSyntheticMutateBundle({
      heroes: {
        syn_waive_lifebane: makeSyntheticHero('syn_waive_lifebane', {
          archetypeId: 'mm_trinity',
          damageClass: 'physical',
        }),
        syn_waive_active: makeSyntheticHero('syn_waive_active', {
          archetypeId: 'mm_trinity',
          damageClass: 'physical',
        }),
        syn_waive_conceal: makeSyntheticHero('syn_waive_conceal', {
          archetypeId: 'support_enchanter',
          damageClass: 'magic',
          roles: ['roam'],
          lanePositions: ['roam'],
          selfTags: ['healer_shielder'],
        }),
        syn_waive_passive: makeSyntheticHero('syn_waive_passive', {
          archetypeId: 'mm_trinity',
          damageClass: 'physical',
        }),
        syn_waive_damage_class: makeSyntheticHero('syn_waive_damage_class', {
          archetypeId: 'mm_trinity',
          damageClass: 'physical',
        }),
        syn_waive_tank_class: makeSyntheticHero('syn_waive_tank_class', {
          archetypeId: 'tank_roam',
          damageClass: 'physical',
        }),
        syn_waive_gs: makeSyntheticHero('syn_waive_gs', {
          archetypeId: 'mm_trinity',
          damageClass: 'physical',
        }),
      },
      overrides: {
        syn_waive_lifebane: {
          heroId: 'syn_waive_lifebane',
          patchVerified: 'synthetic-0.0.0',
          waivers: [
            {
              guardId: 'SINGLE_LIFEBANE_PER_HERO',
              reason: 'Synthetic lifebane waiver',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
        syn_waive_active: {
          heroId: 'syn_waive_active',
          patchVerified: 'synthetic-0.0.0',
          waivers: [
            {
              guardId: 'SINGLE_ACTIVE_EQUIPMENT',
              reason: 'Synthetic dual active waiver',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
        syn_waive_conceal: {
          heroId: 'syn_waive_conceal',
          patchVerified: 'synthetic-0.0.0',
          forcedBlessing: 'conceal',
          coreOverrides: ['winter_crown'],
          waivers: [
            {
              guardId: 'SINGLE_ACTIVE_EQUIPMENT',
              reason: 'Synthetic conceal active waiver',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
        syn_waive_passive: {
          heroId: 'syn_waive_passive',
          patchVerified: 'synthetic-0.0.0',
          waivers: [
            {
              guardId: 'NO_DUPLICATE_UNIQUE_PASSIVE',
              reason: 'Synthetic duplicate passive waiver',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
        syn_waive_damage_class: {
          heroId: 'syn_waive_damage_class',
          patchVerified: 'synthetic-0.0.0',
          waivers: [
            {
              guardId: 'DAMAGE_CLASS_INTEGRITY',
              reason: 'Synthetic damage class waiver',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
        syn_waive_tank_class: {
          heroId: 'syn_waive_tank_class',
          patchVerified: 'synthetic-0.0.0',
          waivers: [
            {
              guardId: 'DAMAGE_CLASS_INTEGRITY',
              reason: 'Synthetic universal archetype waiver',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
        syn_waive_gs: {
          heroId: 'syn_waive_gs',
          patchVerified: 'synthetic-0.0.0',
          waivers: [
            {
              guardId: 'NO_CRIT_WITH_GOLDEN_STAFF',
              reason: 'Synthetic golden staff crit waiver',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
      },
    });

    const lifebaneRes = engineApi.runGuards(
      [
        { itemId: 'swift_boots' },
        { itemId: 'sea_halberd' },
        { itemId: 'dominance_ice' },
        { itemId: 'oracle' },
        { itemId: 'guardian_helmet' },
        { itemId: 'immortality' },
      ],
      { heroId: 'syn_waive_lifebane' },
      bundle,
    );
    expect(lifebaneRes.converged).toBe(true);
    expect(lifebaneRes.slots.map((s) => s.itemId)).toEqual([
      'swift_boots',
      'sea_halberd',
      'dominance_ice',
      'oracle',
      'guardian_helmet',
      'immortality',
    ]);
    expect(lifebaneRes.logs).toContainEqual({
      guardId: 'SINGLE_LIFEBANE_PER_HERO',
      severity: 'waived',
      itemId: 'dominance_ice',
      reason: 'Synthetic lifebane waiver',
    });

    const activeRes = engineApi.runGuards(
      [
        { itemId: 'swift_boots' },
        { itemId: 'wind_of_nature' },
        { itemId: 'winter_crown' },
        { itemId: 'oracle' },
        { itemId: 'guardian_helmet' },
        { itemId: 'immortality' },
      ],
      { heroId: 'syn_waive_active' },
      bundle,
    );
    expect(activeRes.converged).toBe(true);
    expect(activeRes.slots.map((s) => s.itemId)).toEqual([
      'swift_boots',
      'wind_of_nature',
      'winter_crown',
      'oracle',
      'guardian_helmet',
      'immortality',
    ]);
    expect(activeRes.logs).toContainEqual({
      guardId: 'SINGLE_ACTIVE_EQUIPMENT',
      severity: 'waived',
      itemId: 'winter_crown',
      reason: 'Synthetic dual active waiver',
    });

    const concealGuardRes = engineApi.runGuards(
      [
        {
          itemId: 'tough_boots',
          bootModifier: { kind: 'roam_blessing', id: 'conceal' },
        },
        { itemId: 'winter_crown' },
        { itemId: 'oracle' },
        { itemId: 'guardian_helmet' },
        { itemId: 'antique_cuirass' },
        { itemId: 'immortality' },
      ],
      { heroId: 'syn_waive_conceal' },
      bundle,
    );
    expect(concealGuardRes.converged).toBe(true);
    expect(concealGuardRes.slots[1]?.itemId).toBe('winter_crown');
    expect(concealGuardRes.logs).toContainEqual({
      guardId: 'SINGLE_ACTIVE_EQUIPMENT',
      severity: 'waived',
      itemId: 'winter_crown',
      reason: 'Synthetic conceal active waiver',
    });

    const concealBuild = engineApi.mutateBuild(
      { heroId: 'syn_waive_conceal', role: 'roam', enemyIds: [] },
      bundle,
    );
    expect(concealBuild.slots[0].modifier).toEqual({
      kind: 'roam_blessing',
      id: 'conceal',
    });
    expect(concealBuild.slots[1]).toEqual({
      slotIndex: 2,
      kind: 'item',
      itemId: 'winter_crown',
      origin: 'override',
    });
    expect(concealBuild.guardLogs).toContainEqual({
      guardId: 'SINGLE_ACTIVE_EQUIPMENT',
      severity: 'waived',
      itemId: 'winter_crown',
      reason: 'Synthetic conceal active waiver',
    });

    const passiveRes = engineApi.runGuards(
      [
        { itemId: 'swift_boots' },
        { itemId: 'malefic_gun' },
        { itemId: 'malefic_roar' },
        { itemId: 'oracle' },
        { itemId: 'guardian_helmet' },
        { itemId: 'immortality' },
      ],
      { heroId: 'syn_waive_passive' },
      bundle,
    );
    expect(passiveRes.converged).toBe(true);
    expect(passiveRes.slots.map((s) => s.itemId)).toEqual([
      'swift_boots',
      'malefic_gun',
      'malefic_roar',
      'oracle',
      'guardian_helmet',
      'immortality',
    ]);
    expect(passiveRes.logs).toContainEqual({
      guardId: 'NO_DUPLICATE_UNIQUE_PASSIVE',
      severity: 'waived',
      itemId: 'malefic_roar',
      reason: 'Synthetic duplicate passive waiver',
    });

    const physClassRes = engineApi.runGuards(
      [
        { itemId: 'swift_boots' },
        { itemId: 'holy_crystal' },
        { itemId: 'corrosion_scythe' },
        { itemId: 'oracle' },
        { itemId: 'guardian_helmet' },
        { itemId: 'immortality' },
      ],
      { heroId: 'syn_waive_damage_class' },
      bundle,
    );
    expect(physClassRes.converged).toBe(true);
    expect(physClassRes.slots[1]?.itemId).toBe('holy_crystal');
    expect(physClassRes.logs).toContainEqual({
      guardId: 'DAMAGE_CLASS_INTEGRITY',
      severity: 'waived',
      itemId: 'holy_crystal',
      reason: 'Synthetic damage class waiver',
    });

    const tankClassRes = engineApi.runGuards(
      [
        { itemId: 'tough_boots' },
        { itemId: 'sea_halberd' },
        { itemId: 'antique_cuirass' },
        { itemId: 'oracle' },
        { itemId: 'guardian_helmet' },
        { itemId: 'immortality' },
      ],
      { heroId: 'syn_waive_tank_class' },
      bundle,
    );
    expect(tankClassRes.converged).toBe(true);
    expect(tankClassRes.slots[1]?.itemId).toBe('sea_halberd');
    expect(tankClassRes.logs).toContainEqual({
      guardId: 'DAMAGE_CLASS_INTEGRITY',
      severity: 'waived',
      itemId: 'sea_halberd',
      reason: 'Synthetic universal archetype waiver',
    });

    const gsRes = engineApi.runGuards(
      [
        { itemId: 'swift_boots' },
        { itemId: 'golden_staff' },
        { itemId: 'berserkers_fury' },
        { itemId: 'oracle' },
        { itemId: 'guardian_helmet' },
        { itemId: 'immortality' },
      ],
      { heroId: 'syn_waive_gs' },
      bundle,
    );
    expect(gsRes.converged).toBe(true);
    expect(gsRes.slots.map((s) => s.itemId)).toEqual([
      'swift_boots',
      'golden_staff',
      'berserkers_fury',
      'oracle',
      'guardian_helmet',
      'immortality',
    ]);
    expect(gsRes.logs).toContainEqual({
      guardId: 'NO_CRIT_WITH_GOLDEN_STAFF',
      severity: 'waived',
      itemId: 'berserkers_fury',
      reason: 'Synthetic golden staff crit waiver',
    });

    const illegalStructuralWaivers = [
      {
        guardId: 'EXACT_6_SLOTS',
        reason: 'Attempted waiver on structural guard',
        verifiedPatch: 'synthetic-0.0.0',
      },
      {
        guardId: 'SINGLE_BOOT_SLOT',
        reason: 'Attempted waiver on structural guard',
        verifiedPatch: 'synthetic-0.0.0',
      },
      {
        guardId: 'NO_DUPLICATE_ITEM',
        reason: 'Attempted waiver on structural guard',
        verifiedPatch: 'synthetic-0.0.0',
      },
    ] as unknown as HeroWaiver[];

    const exact6Res = engineApi.runGuards(
      [
        { itemId: 'swift_boots' },
        { itemId: 'corrosion_scythe' },
        { itemId: 'demon_hunter_sword' },
        { itemId: 'oracle' },
        { itemId: 'immortality' },
      ],
      {
        heroId: 'synthetic_mm_trinity',
        waivers: illegalStructuralWaivers,
      },
      bundle,
    );
    expect(exact6Res.converged).toBe(false);
    expect(exact6Res.logs.some((log) => log.severity === 'waived')).toBe(false);
    expect(exact6Res.logs).toContainEqual(
      expect.objectContaining({
        guardId: 'EXACT_6_SLOTS',
        severity: 'error',
      }),
    );

    const missingBootRes = engineApi.runGuards(
      [
        { itemId: 'winter_crown' },
        { itemId: 'corrosion_scythe' },
        { itemId: 'demon_hunter_sword' },
        { itemId: 'oracle' },
        { itemId: 'guardian_helmet' },
        { itemId: 'immortality' },
      ],
      {
        heroId: 'synthetic_mm_trinity',
        waivers: illegalStructuralWaivers,
        fallbackCandidates: ['swift_boots'],
      },
      bundle,
    );
    expect(missingBootRes.converged).toBe(true);
    expect(missingBootRes.slots[0]?.itemId).toBe('swift_boots');
    expect(missingBootRes.logs.some((log) => log.severity === 'waived')).toBe(
      false,
    );
    expect(missingBootRes.logs).toContainEqual(
      expect.objectContaining({
        guardId: 'SINGLE_BOOT_SLOT',
        severity: 'error',
        itemId: 'winter_crown',
      }),
    );

    const duplicateBootRes = engineApi.runGuards(
      [
        { itemId: 'swift_boots' },
        { itemId: 'warrior_boots' },
        { itemId: 'demon_hunter_sword' },
        { itemId: 'oracle' },
        { itemId: 'guardian_helmet' },
        { itemId: 'immortality' },
      ],
      {
        heroId: 'synthetic_mm_trinity',
        waivers: illegalStructuralWaivers,
        fallbackCandidates: ['blade_of_despair'],
      },
      bundle,
    );
    expect(duplicateBootRes.converged).toBe(true);
    expect(duplicateBootRes.slots[1]?.itemId).toBe('blade_of_despair');
    expect(
      duplicateBootRes.logs.some((log) => log.severity === 'waived'),
    ).toBe(false);
    expect(duplicateBootRes.logs).toContainEqual(
      expect.objectContaining({
        guardId: 'SINGLE_BOOT_SLOT',
        severity: 'error',
        itemId: 'warrior_boots',
      }),
    );

    const duplicateItemRes = engineApi.runGuards(
      [
        { itemId: 'swift_boots' },
        { itemId: 'corrosion_scythe' },
        { itemId: 'demon_hunter_sword' },
        { itemId: 'oracle' },
        { itemId: 'immortality' },
        { itemId: 'immortality' },
      ],
      {
        heroId: 'synthetic_mm_trinity',
        waivers: illegalStructuralWaivers,
        fallbackCandidates: ['guardian_helmet'],
      },
      bundle,
    );
    expect(duplicateItemRes.converged).toBe(true);
    expect(new Set(duplicateItemRes.slots.map((s) => s.itemId)).size).toBe(6);
    expect(
      duplicateItemRes.logs.some((log) => log.severity === 'waived'),
    ).toBe(false);
    expect(duplicateItemRes.logs).toContainEqual(
      expect.objectContaining({
        guardId: 'NO_DUPLICATE_ITEM',
        severity: 'error',
        itemId: 'immortality',
      }),
    );
  });

  it('prefers hero_override customRules on topicKey and respects requiresBuiltItem binding end-to-end', () => {
    const baseBundle = createSyntheticMutateBundle({
      heroes: {
        syn_custom_built: makeSyntheticHero('syn_custom_built', {
          archetypeId: 'mm_trinity',
          damageClass: 'physical',
        }),
        syn_custom_absent: makeSyntheticHero('syn_custom_absent', {
          archetypeId: 'mm_trinity',
          damageClass: 'physical',
        }),
        syn_custom_strict_absent: makeSyntheticHero('syn_custom_strict_absent', {
          archetypeId: 'mm_trinity',
          damageClass: 'physical',
        }),
        syn_no_custom_rule: makeSyntheticHero('syn_no_custom_rule', {
          archetypeId: 'mm_trinity',
          damageClass: 'physical',
        }),
      },
      overrides: {
        syn_custom_built: {
          heroId: 'syn_custom_built',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: ['winter_crown'],
          customRules: ['syn_override_anti_dive_with_fallback'],
        },
        syn_custom_absent: {
          heroId: 'syn_custom_absent',
          patchVerified: 'synthetic-0.0.0',
          bannedItems: ['winter_crown'],
          customRules: ['syn_override_anti_dive_with_fallback'],
        },
        syn_custom_strict_absent: {
          heroId: 'syn_custom_strict_absent',
          patchVerified: 'synthetic-0.0.0',
          bannedItems: ['winter_crown'],
          customRules: ['syn_override_anti_dive_strict'],
        },
      },
    });
    const bundle = {
      ...baseBundle,
      rules: {
        rules: [
          makeSyntheticRule({
            id: 'syn_enemy_anti_dive',
            topicKey: 'anti_dive',
            precedence: 'enemy',
            priority: 95,
            enemyTag: 'phys_dive_burst',
            templateWhenBuilt: 'Generic anti-dive rule.',
          }),
          makeSyntheticRule({
            id: 'syn_override_anti_dive_with_fallback',
            topicKey: 'anti_dive',
            precedence: 'hero_override',
            priority: 20,
            enemyTag: 'phys_dive_burst',
            requiresBuiltItem: 'winter_crown',
            templateWhenBuilt: 'Override active with winter_crown.',
            templateWhenAbsent: 'Override active without winter_crown.',
          }),
          makeSyntheticRule({
            id: 'syn_override_anti_dive_strict',
            topicKey: 'anti_dive',
            precedence: 'hero_override',
            priority: 20,
            enemyTag: 'phys_dive_burst',
            requiresBuiltItem: 'winter_crown',
            templateWhenBuilt: 'Strict override when winter_crown is built.',
          }),
        ],
        archetypeBaselineRules: makeSyntheticBaselineMap(),
      },
    };

    const builtInput = {
      heroId: 'syn_custom_built',
      role: 'gold' as const,
      enemyIds: ['enemy_phys_dive'],
    };
    const builtOutput = engineApi.mutateBuild(builtInput, bundle);
    expect(builtOutput.slots.map((slot) => slot.itemId)).toContain(
      'winter_crown',
    );
    const builtRules = engineApi.generateThreatRules(
      builtInput,
      builtOutput,
      bundle,
    );
    expect(builtRules.rules).toHaveLength(1);
    expect(builtRules.rules[0]).toEqual({
      id: 'syn_override_anti_dive_with_fallback',
      topicKey: 'anti_dive',
      precedence: 'hero_override',
      text: 'Override active with winter_crown.',
      matchedEnemyIds: ['enemy_phys_dive'],
      boundItemId: 'winter_crown',
    });

    const absentInput = {
      heroId: 'syn_custom_absent',
      role: 'gold' as const,
      enemyIds: ['enemy_phys_dive'],
    };
    const absentOutput = engineApi.mutateBuild(absentInput, bundle);
    expect(absentOutput.slots.map((slot) => slot.itemId)).not.toContain(
      'winter_crown',
    );
    const absentRules = engineApi.generateThreatRules(
      absentInput,
      absentOutput,
      bundle,
    );
    expect(absentRules.rules).toHaveLength(1);
    expect(absentRules.rules[0]).toEqual({
      id: 'syn_override_anti_dive_with_fallback',
      topicKey: 'anti_dive',
      precedence: 'hero_override',
      text: 'Override active without winter_crown.',
      matchedEnemyIds: ['enemy_phys_dive'],
    });
    expect(
      Object.hasOwn(absentRules.rules[0] ?? {}, 'boundItemId'),
    ).toBe(false);

    const strictAbsentInput = {
      heroId: 'syn_custom_strict_absent',
      role: 'gold' as const,
      enemyIds: ['enemy_phys_dive'],
    };
    const strictAbsentOutput = engineApi.mutateBuild(strictAbsentInput, bundle);
    expect(strictAbsentOutput.slots.map((slot) => slot.itemId)).not.toContain(
      'winter_crown',
    );
    const strictAbsentRules = engineApi.generateThreatRules(
      strictAbsentInput,
      strictAbsentOutput,
      bundle,
    );
    expect(strictAbsentRules.rules).toHaveLength(1);
    expect(strictAbsentRules.rules[0]).toEqual({
      id: 'syn_enemy_anti_dive',
      topicKey: 'anti_dive',
      precedence: 'enemy',
      text: 'Generic anti-dive rule.',
      matchedEnemyIds: ['enemy_phys_dive'],
    });

    const noCustomInput = {
      heroId: 'syn_no_custom_rule',
      role: 'gold' as const,
      enemyIds: ['enemy_phys_dive'],
    };
    const noCustomOutput = engineApi.mutateBuild(noCustomInput, bundle);
    const noCustomRules = engineApi.generateThreatRules(
      noCustomInput,
      noCustomOutput,
      bundle,
    );
    expect(noCustomRules.rules).toHaveLength(1);
    expect(noCustomRules.rules[0]?.id).toBe('syn_enemy_anti_dive');
  });

  describe('real mechanical kit exceptions (pending slice #11 patch data)', () => {
    it.todo('Obsidia override contract matches verified patch 2.2.38 data');
    it.todo('Fanny override contract matches verified patch 2.2.38 data');
    it.todo('Wanwan override contract matches verified patch 2.2.38 data');
    it.todo('Esmeralda override contract matches verified patch 2.2.38 data');
  });
});
