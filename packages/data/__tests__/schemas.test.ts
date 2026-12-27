import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  ArchetypeIdSchema,
  EmblemsFileSchema,
  EmblemSchema,
  GuardIdSchema,
  HeroEntrySchema,
  HeroesFileSchema,
  HeroOverrideSchema,
  HeroPoolTierSchema,
  ItemAffinitySchema,
  ItemCraftTierSchema,
  ItemFlagSchema,
  ItemsFileSchema,
  ItemTagEntrySchema,
  OverridesFileSchema,
  PatchMetaSchema,
  PoolPayloadEntrySchema,
  PoolPayloadSchema,
  RulesBundleSchema,
  SpellEntrySchema,
  SpellsFileSchema,
  ThreatTagSchema,
  ThreatTierSchema,
  WaivableGuardIdSchema,
} from '../schemas.ts';
import type {
  ArchetypeId,
  EmblemEntry,
  GuardId,
  HeroEntry,
  HeroOverride,
  HeroPoolTier,
  ItemAffinityMap,
  ItemCraftTier,
  ItemFlag,
  ItemTagEntry,
  PatchMeta,
  PoolPayload,
  PoolPayloadEntry,
  RulesBundle,
  SpellEntry,
  ThreatTag,
  ThreatTier,
  WaivableGuardId,
} from '../types.ts';
import {
  ALL_ARCHETYPE_IDS,
  makeSyntheticAffinityRow,
  makeSyntheticBundle,
  makeSyntheticEmblem,
  makeSyntheticHero,
  makeSyntheticItem,
  makeSyntheticItemAffinity,
  makeSyntheticOverride,
  makeSyntheticPatchMeta,
  makeSyntheticRule,
  makeSyntheticRulesBundle,
  makeSyntheticSpell,
} from './fixtures/synthetic_bundle.ts';

type AssertEqual<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

const _typeChecks: [
  AssertEqual<z.infer<typeof ItemFlagSchema>, ItemFlag>,
  AssertEqual<z.infer<typeof ThreatTagSchema>, ThreatTag>,
  AssertEqual<z.infer<typeof ArchetypeIdSchema>, ArchetypeId>,
  AssertEqual<z.infer<typeof GuardIdSchema>, GuardId>,
  AssertEqual<z.infer<typeof WaivableGuardIdSchema>, WaivableGuardId>,
  AssertEqual<z.infer<typeof ItemCraftTierSchema>, ItemCraftTier>,
  AssertEqual<z.infer<typeof ThreatTierSchema>, ThreatTier>,
  AssertEqual<z.infer<typeof HeroEntrySchema>, HeroEntry>,
  AssertEqual<z.infer<typeof ItemTagEntrySchema>, ItemTagEntry>,
  AssertEqual<z.infer<typeof HeroOverrideSchema>, HeroOverride>,
  AssertEqual<z.infer<typeof EmblemSchema>, EmblemEntry>,
  AssertEqual<z.infer<typeof SpellEntrySchema>, SpellEntry>,
  AssertEqual<z.infer<typeof PatchMetaSchema>, PatchMeta>,
  AssertEqual<z.infer<typeof RulesBundleSchema>, RulesBundle>,
  AssertEqual<z.infer<typeof ItemAffinitySchema>, ItemAffinityMap>,
  AssertEqual<z.infer<typeof HeroPoolTierSchema>, HeroPoolTier>,
  AssertEqual<z.infer<typeof PoolPayloadEntrySchema>, PoolPayloadEntry>,
  AssertEqual<z.infer<typeof PoolPayloadSchema>, PoolPayload>,
] = [
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
];

describe('closed data schemas', () => {
  it('keeps schema-inferred types aligned with pure TS contracts', () => {
    expect(_typeChecks.every(Boolean)).toBe(true);
    expect(ArchetypeIdSchema.options).toHaveLength(14);
    expect(ThreatTagSchema.options).toHaveLength(12);
    expect(GuardIdSchema.options).toHaveLength(8);
    expect(WaivableGuardIdSchema.options).toHaveLength(5);
  });

  it('parses valid synthetic bundle files', () => {
    const bundle = makeSyntheticBundle();
    expect(HeroesFileSchema.safeParse(bundle.heroes).success).toBe(true);
    expect(ItemsFileSchema.safeParse(bundle.items).success).toBe(true);
    expect(EmblemsFileSchema.safeParse(bundle.emblems).success).toBe(true);
    expect(SpellsFileSchema.safeParse(bundle.spells).success).toBe(true);
    expect(OverridesFileSchema.safeParse(bundle.overrides).success).toBe(true);
    expect(RulesBundleSchema.safeParse(bundle.rules).success).toBe(true);
    expect(ItemAffinitySchema.safeParse(bundle.itemAffinity).success).toBe(true);
    expect(PatchMetaSchema.safeParse(makeSyntheticPatchMeta()).success).toBe(true);
  });

  it('rejects unknown keys on closed objects', () => {
    expect(HeroEntrySchema.safeParse({ ...makeSyntheticHero(), extra: true }).success).toBe(false);
    expect(ItemTagEntrySchema.safeParse({ ...makeSyntheticItem(), extra: true }).success).toBe(false);
    expect(HeroOverrideSchema.safeParse({ ...makeSyntheticOverride(), extra: true }).success).toBe(
      false,
    );
    expect(EmblemSchema.safeParse({ ...makeSyntheticEmblem(), extra: true }).success).toBe(false);
    expect(SpellEntrySchema.safeParse({ ...makeSyntheticSpell(), extra: true }).success).toBe(false);
    expect(PatchMetaSchema.safeParse({ ...makeSyntheticPatchMeta(), extra: true }).success).toBe(
      false,
    );
    expect(RulesBundleSchema.safeParse({ ...makeSyntheticRulesBundle(), extra: true }).success).toBe(
      false,
    );
    expect(
      RuleEntryWithExtra(),
    ).toBe(false);
  });

  it('validates ItemCraftTier as 1 | 2 | 3 and rejects 0, 4, or ThreatTier strings', () => {
    expect(ItemCraftTierSchema.safeParse(1).success).toBe(true);
    expect(ItemCraftTierSchema.safeParse(2).success).toBe(true);
    expect(ItemCraftTierSchema.safeParse(3).success).toBe(true);
    expect(ItemCraftTierSchema.safeParse(0).success).toBe(false);
    expect(ItemCraftTierSchema.safeParse(4).success).toBe(false);
    expect(ItemCraftTierSchema.safeParse('T1').success).toBe(false);
    expect(ThreatTierSchema.safeParse('T1').success).toBe(true);
    expect(ThreatTierSchema.safeParse(1).success).toBe(false);
    expect(ItemTagEntrySchema.safeParse({ ...makeSyntheticItem(), tier: 4 }).success).toBe(false);
    expect(ItemTagEntrySchema.safeParse({ ...makeSyntheticItem(), cost: -1 }).success).toBe(false);
  });

  it('enforces HeroEntry threatTags (2..4), squishiness (1..5), carryThreat (1..5), and frontlinePenalty (0..3)', () => {
    expect(HeroEntrySchema.safeParse(makeSyntheticHero({ threatTags: ['heavy_cc'] })).success).toBe(
      false,
    );
    expect(
      HeroEntrySchema.safeParse(
        makeSyntheticHero({
          threatTags: ['heavy_cc', 'magic_burst', 'magic_dps', 'poke_siege', 'dash_lock'],
        }),
      ).success,
    ).toBe(false);
    expect(HeroEntrySchema.safeParse(makeSyntheticHero({ squishiness: 0 })).success).toBe(false);
    expect(HeroEntrySchema.safeParse(makeSyntheticHero({ squishiness: 6 })).success).toBe(false);
    expect(HeroEntrySchema.safeParse(makeSyntheticHero({ carryThreat: 0 })).success).toBe(false);
    expect(HeroEntrySchema.safeParse(makeSyntheticHero({ carryThreat: 6 })).success).toBe(false);
    expect(HeroEntrySchema.safeParse(makeSyntheticHero({ frontlinePenalty: -1 })).success).toBe(
      false,
    );
    expect(HeroEntrySchema.safeParse(makeSyntheticHero({ frontlinePenalty: 4 })).success).toBe(false);
    expect(HeroEntrySchema.safeParse(makeSyntheticHero({ frontlinePenalty: 0 })).success).toBe(true);
    expect(HeroEntrySchema.safeParse(makeSyntheticHero({ frontlinePenalty: 3 })).success).toBe(true);
  });

  it('rejects structural guard waivers and >3 coreOverrides in HeroOverrideSchema', () => {
    for (const guardId of ['EXACT_6_SLOTS', 'SINGLE_BOOT_SLOT', 'NO_DUPLICATE_ITEM'] as const) {
      const result = HeroOverrideSchema.safeParse({
        ...makeSyntheticOverride(),
        waivers: [
          {
            guardId,
            reason: 'Illegal structural waiver.',
            verifiedPatch: '0.0.0-syn',
          },
        ],
      });
      expect(result.success).toBe(false);
    }

    expect(
      HeroOverrideSchema.safeParse(
        makeSyntheticOverride({
          coreOverrides: ['syn_item_1', 'syn_item_2', 'syn_item_3'],
        }),
      ).success,
    ).toBe(true);
    expect(
      HeroOverrideSchema.safeParse(
        makeSyntheticOverride({
          coreOverrides: ['syn_item_1', 'syn_item_2', 'syn_item_3', 'syn_item_4'],
        }),
      ).success,
    ).toBe(false);
  });

  it('accepts partial and empty minTagCounts in SpellEntrySchema while rejecting unknown tags or non-positive counts', () => {
    expect(
      SpellEntrySchema.safeParse(
        makeSyntheticSpell({
          swapTrigger: {
            minTagCounts: { heavy_cc: 2 },
            reason: 'Partial tag map.',
          },
        }),
      ).success,
    ).toBe(true);
    expect(
      SpellEntrySchema.safeParse(
        makeSyntheticSpell({
          swapTrigger: {
            minTagCounts: {},
            reason: 'Empty tag map.',
          },
        }),
      ).success,
    ).toBe(true);
    expect(
      SpellEntrySchema.safeParse(
        makeSyntheticSpell({
          swapTrigger: {
            minTagCounts: { heavy_cc: 0 },
            reason: 'Zero count should fail.',
          },
        }),
      ).success,
    ).toBe(false);
    expect(
      SpellEntrySchema.safeParse({
        ...makeSyntheticSpell(),
        swapTrigger: {
          minTagCounts: { unknown_tag: 1 },
          reason: 'Unknown tag should fail.',
        },
      }).success,
    ).toBe(false);
  });

  it('requires all 14 ArchetypeId keys and baseline rule priority === 10 in RulesBundleSchema', () => {
    const valid = makeSyntheticRulesBundle();
    expect(Object.keys(valid.archetypeBaselineRules).sort()).toEqual([...ALL_ARCHETYPE_IDS].sort());
    expect(RulesBundleSchema.safeParse(valid).success).toBe(true);

    const missingKey = makeSyntheticRulesBundle();
    const partialBaseline = { ...missingKey.archetypeBaselineRules } as Partial<
      RulesBundle['archetypeBaselineRules']
    >;
    delete partialBaseline.tank_roam;
    expect(
      RulesBundleSchema.safeParse({
        rules: missingKey.rules,
        archetypeBaselineRules: partialBaseline,
      }).success,
    ).toBe(false);

    const badPriority = makeSyntheticRulesBundle();
    badPriority.archetypeBaselineRules.mm_trinity = [
      makeSyntheticRule('syn_rule_bad_prio', 'baseline', 15, 'mm_trinity'),
    ];
    const badResult = RulesBundleSchema.safeParse(badPriority);
    expect(badResult.success).toBe(false);
    if (!badResult.success) {
      expect(badResult.error.issues[0]?.path).toEqual([
        'archetypeBaselineRules',
        'mm_trinity',
        0,
        'priority',
      ]);
    }
  });

  it('enforces [0, 1.25] values and all 14 ArchetypeId keys in ItemAffinitySchema', () => {
    const valid = makeSyntheticItemAffinity();
    expect(ItemAffinitySchema.safeParse(valid).success).toBe(true);

    const tooLow = makeSyntheticItemAffinity();
    tooLow.syn_item_blade = { ...makeSyntheticAffinityRow(1.0), mm_trinity: -0.01 };
    expect(ItemAffinitySchema.safeParse(tooLow).success).toBe(false);

    const tooHigh = makeSyntheticItemAffinity();
    tooHigh.syn_item_blade = { ...makeSyntheticAffinityRow(1.0), mm_trinity: 1.26 };
    expect(ItemAffinitySchema.safeParse(tooHigh).success).toBe(false);

    const atBounds = makeSyntheticItemAffinity();
    atBounds.syn_item_blade = {
      ...makeSyntheticAffinityRow(1.0),
      mm_trinity: 0,
      mage_burst: 1.25,
    };
    expect(ItemAffinitySchema.safeParse(atBounds).success).toBe(true);

    const missingArchetype = { ...valid.syn_item_blade } as Partial<
      Record<ArchetypeId, number>
    >;
    delete missingArchetype.support_enchanter;
    expect(
      ItemAffinitySchema.safeParse({
        ...valid,
        syn_item_blade: missingArchetype,
      }).success,
    ).toBe(false);
  });

  it('validates ISO datetimes in PatchMetaSchema', () => {
    expect(
      PatchMetaSchema.safeParse(makeSyntheticPatchMeta({ syncedAtUtc: 'not-a-date' })).success,
    ).toBe(false);
    expect(
      PatchMetaSchema.safeParse(
        makeSyntheticPatchMeta({
          sources: [{ name: 'syn', status: 'fallback', lastVerifiedAtUtc: '2026-12-25' }],
        }),
      ).success,
    ).toBe(false);
  });

  it('accepts 2-char and 5-char hero aliases in HeroEntrySchema', () => {
    expect(
      HeroEntrySchema.safeParse(
        makeSyntheticHero({ aliases: ['yz', 'minsi', 'lance'] }),
      ).success,
    ).toBe(true);
  });

  it('rejects empty record keys on top-level map schemas', () => {
    expect(HeroesFileSchema.safeParse({ '': makeSyntheticHero() }).success).toBe(false);
    expect(ItemsFileSchema.safeParse({ '': makeSyntheticItem() }).success).toBe(false);
  });
});

function RuleEntryWithExtra(): boolean {
  const bundle = makeSyntheticRulesBundle();
  return RulesBundleSchema.safeParse({
    ...bundle,
    rules: [{ ...makeSyntheticRule('syn_rule_x', 'enemy', 5), extra: 1 }],
  }).success;
}
