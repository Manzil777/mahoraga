import { z } from 'zod';
import type {
  ArchetypeId,
  BootModifierId,
  DamageClass,
  DefenseChannel,
  EmblemEntry,
  EmblemSetup,
  EmblemTalent,
  GoldenStaffInteraction,
  GuardId,
  HeroEntry,
  HeroOverride,
  HeroPoolTier,
  HeroSelfTag,
  HeroWaiver,
  ItemAffinityMap,
  ItemCraftTier,
  ItemFlag,
  ItemTagEntry,
  PatchMeta,
  PatchSource,
  PoolPayload,
  PoolPayloadEntry,
  Role,
  RuleEntry,
  RulePrecedence,
  RulesBundle,
  SpellEntry,
  SpellSwapTrigger,
  StructuralGuardId,
  ThreatTag,
  ThreatTier,
  WaivableGuardId,
} from './types.ts';

export const ItemFlagSchema = z.enum([
  'lifebane',
  'anti_magic_burst',
  'aspd_slow',
  'is_active_equipment',
  'is_boots',
  'defensive',
  'has_crit_stat',
]) satisfies z.ZodType<ItemFlag>;

export const RoleSchema = z.enum([
  'gold',
  'mid',
  'exp',
  'jungle',
  'roam',
]) satisfies z.ZodType<Role>;

export const DamageClassSchema = z.enum([
  'physical',
  'magic',
  'universal',
]) satisfies z.ZodType<DamageClass>;

export const DefenseChannelSchema = z.enum([
  'physical',
  'magic',
  'universal',
  'none',
]) satisfies z.ZodType<DefenseChannel>;

export const ThreatTagSchema = z.enum([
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
]) satisfies z.ZodType<ThreatTag>;

export const ArchetypeIdSchema = z.enum([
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
]) satisfies z.ZodType<ArchetypeId>;

export const StructuralGuardIdSchema = z.enum([
  'EXACT_6_SLOTS',
  'SINGLE_BOOT_SLOT',
  'NO_DUPLICATE_ITEM',
]) satisfies z.ZodType<StructuralGuardId>;

export const WaivableGuardIdSchema = z.enum([
  'SINGLE_LIFEBANE_PER_HERO',
  'SINGLE_ACTIVE_EQUIPMENT',
  'NO_DUPLICATE_UNIQUE_PASSIVE',
  'DAMAGE_CLASS_INTEGRITY',
  'NO_CRIT_WITH_GOLDEN_STAFF',
]) satisfies z.ZodType<WaivableGuardId>;

export const GuardIdSchema = z.enum([
  ...StructuralGuardIdSchema.options,
  ...WaivableGuardIdSchema.options,
]) satisfies z.ZodType<GuardId>;

export const HeroSelfTagSchema = z.enum([
  'dash_dependent',
  'squishy',
  'channeled_ult',
  'aa_reliant',
  'healer_shielder',
  'engage_setter',
  'damage_roamer',
]) satisfies z.ZodType<HeroSelfTag>;

export const GoldenStaffInteractionSchema = z.enum([
  'none',
  'dead_value',
  'converts_to_aspd',
  'ult_passive_only',
]) satisfies z.ZodType<GoldenStaffInteraction>;

export const ItemCraftTierSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
]) satisfies z.ZodType<ItemCraftTier>;

export const ThreatTierSchema = z.enum([
  'T1',
  'T2',
  'T3',
  'T4',
]) satisfies z.ZodType<ThreatTier>;

export const BootModifierIdSchema = z.enum([
  'bloody_retribution',
  'ice_retribution',
  'flame_retribution',
  'favor',
  'conceal',
  'dire_hit',
  'encourage',
]) satisfies z.ZodType<BootModifierId>;

export const EmblemSetupSchema = z.strictObject({
  emblemId: z.string().min(1),
  tier1: z.string().min(1),
  tier2: z.string().min(1),
  tier3: z.string().min(1),
}) satisfies z.ZodType<EmblemSetup>;

export const HeroEntrySchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  aliases: z.array(z.string().min(1)),
  roles: z.array(RoleSchema).min(1),
  lanePositions: z.array(RoleSchema).min(1),
  archetypeId: ArchetypeIdSchema,
  damageClass: z.enum(['physical', 'magic']),
  threatTags: z.array(ThreatTagSchema).min(2).max(4),
  selfTags: z.array(HeroSelfTagSchema),
  squishiness: z.number().int().min(1).max(5),
  carryThreat: z.number().int().min(1).max(5),
  frontlinePenalty: z.number().int().min(0).max(3),
  pickPriority: z.number(),
  defaultSpell: z.string().min(1),
  emblemSetup: EmblemSetupSchema,
  level1Skill: z.string().min(1),
  maxOrder: z.array(z.string().min(1)),
  iconSlug: z.string().min(1),
}) satisfies z.ZodType<HeroEntry>;

export const ItemTagEntrySchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  cost: z.number().int().min(0),
  tier: ItemCraftTierSchema,
  damageClass: DamageClassSchema,
  defenseChannel: DefenseChannelSchema,
  buildsInto: z.array(z.string().min(1)),
  uniquePassiveIds: z.array(z.string().min(1)),
  flags: z.array(ItemFlagSchema),
  goldenStaffInteraction: GoldenStaffInteractionSchema,
  verifiedTooltipHash: z.string().min(1),
}) satisfies z.ZodType<ItemTagEntry>;

export const HeroWaiverSchema = z.strictObject({
  guardId: WaivableGuardIdSchema,
  reason: z.string().min(1),
  verifiedPatch: z.string().min(1),
}) satisfies z.ZodType<HeroWaiver>;

export const HeroOverrideSchema = z.strictObject({
  heroId: z.string().min(1),
  patchVerified: z.string().min(1),
  forcedBoots: z.string().min(1).optional(),
  forcedBlessing: BootModifierIdSchema.optional(),
  coreOverrides: z.array(z.string().min(1)).max(3).optional(),
  bannedItems: z.array(z.string().min(1)).optional(),
  waivers: z.array(HeroWaiverSchema).optional(),
  customRules: z.array(z.string().min(1)).optional(),
}) satisfies z.ZodType<HeroOverride>;

export const RulePrecedenceSchema = z.enum([
  'hero_override',
  'self_x_enemy',
  'enemy',
  'lane_opponent',
  'baseline',
]) satisfies z.ZodType<RulePrecedence>;

export const RuleEntrySchema = z.strictObject({
  id: z.string().min(1),
  topicKey: z.string().min(1),
  precedence: RulePrecedenceSchema,
  heroId: z.string().min(1).optional(),
  heroSelfTag: HeroSelfTagSchema.optional(),
  enemyTag: ThreatTagSchema.optional(),
  archetypeId: ArchetypeIdSchema.optional(),
  requiresBuiltItem: z.string().min(1).optional(),
  priority: z.number(),
  templateWhenBuilt: z.string().min(1),
  templateWhenAbsent: z.string().min(1).optional(),
}) satisfies z.ZodType<RuleEntry>;

export const RulesBundleSchema = z.strictObject({
  rules: z.array(RuleEntrySchema),
  archetypeBaselineRules: z
    .record(ArchetypeIdSchema, z.array(RuleEntrySchema))
    .superRefine((baselineMap, ctx) => {
      for (const [archetypeId, entries] of Object.entries(baselineMap)) {
        entries.forEach((entry, index) => {
          if (entry.priority !== 10) {
            ctx.addIssue({
              code: 'custom',
              path: [archetypeId, index, 'priority'],
              message: `Baseline rule "${entry.id}" for "${archetypeId}" must have priority 10 (got ${entry.priority}).`,
            });
          }
        });
      }
    }),
}) satisfies z.ZodType<RulesBundle>;

export const EmblemTalentSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  effect: z.string().min(1),
}) satisfies z.ZodType<EmblemTalent>;

export const EmblemSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  tier1: z.array(EmblemTalentSchema),
  tier2: z.array(EmblemTalentSchema),
  tier3: z.array(EmblemTalentSchema),
}) satisfies z.ZodType<EmblemEntry>;

export const SpellSwapTriggerSchema = z.strictObject({
  minTagCounts: z.partialRecord(ThreatTagSchema, z.number().int().positive()),
  minSquishiness: z.number().int().min(1).max(5).optional(),
  excludeRoles: z.array(RoleSchema).optional(),
  reason: z.string().min(1),
}) satisfies z.ZodType<SpellSwapTrigger>;

export const SpellEntrySchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  cooldownSec: z.number().int().positive(),
  swapTrigger: SpellSwapTriggerSchema.optional(),
}) satisfies z.ZodType<SpellEntry>;

export const PatchSourceSchema = z.strictObject({
  name: z.string().min(1),
  status: z.enum(['ok', 'fallback', 'skipped']),
  lastVerifiedAtUtc: z.iso.datetime().optional(),
}) satisfies z.ZodType<PatchSource>;

export const PatchMetaSchema = z.strictObject({
  patchVersion: z.string().min(1),
  syncedAtUtc: z.iso.datetime(),
  phase: z.enum(['v1.0', 'v1.1', 'v1.2']),
  sources: z.array(PatchSourceSchema),
}) satisfies z.ZodType<PatchMeta>;

export const ItemAffinitySchema = z.record(
  z.string().min(1),
  z.record(ArchetypeIdSchema, z.number().min(0).max(1.25)),
) satisfies z.ZodType<ItemAffinityMap>;

export const HeroesFileSchema = z.record(z.string().min(1), HeroEntrySchema);
export const ItemsFileSchema = z.record(z.string().min(1), ItemTagEntrySchema);
export const EmblemsFileSchema = z.record(z.string().min(1), EmblemSchema);
export const SpellsFileSchema = z.record(z.string().min(1), SpellEntrySchema);
export const OverridesFileSchema = z.record(
  z.string().min(1),
  HeroOverrideSchema,
);

export const HeroPoolTierSchema = z.enum([
  'main',
  'comfort',
  'unfamiliar',
  'muted',
]) satisfies z.ZodType<HeroPoolTier>;

export const PoolPayloadEntrySchema = z.strictObject({
  tier: HeroPoolTierSchema,
  wlDelta: z.number().finite().min(-0.15).max(0.15).optional(),
}) satisfies z.ZodType<PoolPayloadEntry>;

export const PoolPayloadSchema = z.strictObject({
  version: z.literal(1),
  entries: z.record(z.string().min(1), PoolPayloadEntrySchema),
}) satisfies z.ZodType<PoolPayload>;
