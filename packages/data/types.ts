export type HeroId = string;
export type ItemId = string;
export type SpellId = string;

export type Role = 'gold' | 'mid' | 'exp' | 'jungle' | 'roam';
export type DamageClass = 'physical' | 'magic' | 'universal';
export type DefenseChannel = 'physical' | 'magic' | 'universal' | 'none';

export type ThreatTag =
  | 'heavy_heal_shield'
  | 'dash_lock'
  | 'magic_burst'
  | 'magic_dps'
  | 'phys_dive_burst'
  | 'atk_spd_onhit'
  | 'crit_mm'
  | 'high_hp_tank'
  | 'high_armor_stack'
  | 'heavy_cc'
  | 'excess_single_burst'
  | 'poke_siege';

export type ArchetypeId =
  | 'mm_trinity'
  | 'mm_crit'
  | 'mm_caster_pen'
  | 'mm_magic_dps'
  | 'mage_burst'
  | 'mage_dps_burn'
  | 'assassin_phys_pen'
  | 'assassin_magic_dive'
  | 'fighter_sustain'
  | 'fighter_burst'
  | 'fighter_magic_bruiser'
  | 'tank_roam'
  | 'tank_jungle'
  | 'support_enchanter';

export type StructuralGuardId =
  | 'EXACT_6_SLOTS'
  | 'SINGLE_BOOT_SLOT'
  | 'NO_DUPLICATE_ITEM';

export type WaivableGuardId =
  | 'SINGLE_LIFEBANE_PER_HERO'
  | 'SINGLE_ACTIVE_EQUIPMENT'
  | 'NO_DUPLICATE_UNIQUE_PASSIVE'
  | 'DAMAGE_CLASS_INTEGRITY'
  | 'NO_CRIT_WITH_GOLDEN_STAFF';

export type GuardId = StructuralGuardId | WaivableGuardId;

export type HeroSelfTag =
  | 'dash_dependent'
  | 'squishy'
  | 'channeled_ult'
  | 'aa_reliant'
  | 'healer_shielder'
  | 'engage_setter'
  | 'damage_roamer';

export type ItemFlag =
  | 'lifebane'
  | 'anti_magic_burst'
  | 'aspd_slow'
  | 'is_active_equipment'
  | 'is_boots'
  | 'defensive'
  | 'has_crit_stat';

export type GoldenStaffInteraction =
  | 'none'
  | 'dead_value'
  | 'converts_to_aspd'
  | 'ult_passive_only';

export type ItemCraftTier = 1 | 2 | 3;
export type ThreatTier = 'T1' | 'T2' | 'T3' | 'T4';

export type BootModifier =
  | {
      kind: 'retribution';
      id: 'bloody_retribution' | 'ice_retribution' | 'flame_retribution';
    }
  | {
      kind: 'roam_blessing';
      id: 'favor' | 'conceal' | 'dire_hit' | 'encourage';
    };

export type BootModifierId = BootModifier['id'];

export interface BootSlot {
  slotIndex: 1;
  kind: 'boot';
  itemId: ItemId;
  modifier: BootModifier | null;
  overridden: boolean;
  reason?: string;
}

export interface ItemSlot {
  slotIndex: 2 | 3 | 4 | 5 | 6;
  kind: 'item';
  itemId: ItemId;
  origin: 'core' | 'flex' | 'override' | 'default_flex' | 'fallback';
  tier?: ThreatTier;
  matchedEnemyIds?: HeroId[];
  reason?: string;
}

export type BuildSlot = BootSlot | ItemSlot;

export interface RushTrigger {
  kind: 'build_path_rush' | 'temp_survival_hold';
  afterSlot: 1 | 2 | 3;
  componentId: ItemId;
  targetSlot?: 3 | 4 | 5 | 6;
  targetItemId?: ItemId;
  sellAtSlot?: 5;
  reason: string;
}

export interface LateGameSwap {
  replaceSlot: 1;
  itemId: ItemId;
  reason: string;
}

export interface EmblemSetup {
  emblemId: string;
  tier1: string;
  tier2: string;
  tier3: string;
}

export interface GuardLog {
  guardId:
    | GuardId
    | 'HERO_BANNED_ITEM'
    | 'GUARD_FALLBACK'
    | 'GUARD_CONVERGENCE_FAILURE';
  severity: 'error' | 'warn' | 'waived';
  itemId: ItemId;
  replacementId?: ItemId;
  reason: string;
}

export interface BuildOutput {
  patch: string;
  slots: [BootSlot, ItemSlot, ItemSlot, ItemSlot, ItemSlot, ItemSlot];
  rushTrigger: RushTrigger | null;
  lateGameSwap: LateGameSwap | null;
  spell: SpellId;
  spellSwapHint: { spellId: SpellId; reason: string } | null;
  emblem: EmblemSetup;
  guardLogs: GuardLog[];
}

export interface EngineInput {
  heroId: HeroId;
  role: Role;
  enemyIds: HeroId[];
  allyIds?: HeroId[];
  laneOpponentId?: HeroId;
}

export interface HeroEntry {
  id: HeroId;
  name: string;
  aliases: string[];
  roles: Role[];
  lanePositions: Role[];
  archetypeId: ArchetypeId;
  damageClass: 'physical' | 'magic';
  threatTags: ThreatTag[];
  selfTags: HeroSelfTag[];
  squishiness: number;
  carryThreat: number;
  frontlinePenalty: number;
  pickPriority: number;
  defaultSpell: SpellId;
  emblemSetup: EmblemSetup;
  level1Skill: string;
  maxOrder: string[];
  iconSlug: string;
}

export interface ItemTagEntry {
  id: ItemId;
  name: string;
  cost: number;
  tier: ItemCraftTier;
  damageClass: DamageClass;
  defenseChannel: DefenseChannel;
  buildsInto: ItemId[];
  uniquePassiveIds: string[];
  flags: ItemFlag[];
  goldenStaffInteraction: GoldenStaffInteraction;
  verifiedTooltipHash: string;
}

export interface HeroWaiver {
  guardId: WaivableGuardId;
  reason: string;
  verifiedPatch: string;
}

export interface HeroOverride {
  heroId: HeroId;
  patchVerified: string;
  forcedBoots?: ItemId;
  forcedBlessing?: BootModifierId;
  coreOverrides?: ItemId[];
  bannedItems?: ItemId[];
  waivers?: HeroWaiver[];
  customRules?: string[];
}

export type RulePrecedence =
  | 'hero_override'
  | 'self_x_enemy'
  | 'enemy'
  | 'lane_opponent'
  | 'baseline';

export interface RuleEntry {
  id: string;
  topicKey: string;
  precedence: RulePrecedence;
  heroId?: HeroId;
  heroSelfTag?: HeroSelfTag;
  enemyTag?: ThreatTag;
  archetypeId?: ArchetypeId;
  requiresBuiltItem?: ItemId;
  priority: number;
  templateWhenBuilt: string;
  templateWhenAbsent?: string;
}

export interface RulesBundle {
  rules: RuleEntry[];
  archetypeBaselineRules: Record<ArchetypeId, RuleEntry[]>;
}

export interface EmblemTalent {
  id: string;
  name: string;
  effect: string;
}

export interface EmblemEntry {
  id: string;
  name: string;
  tier1: EmblemTalent[];
  tier2: EmblemTalent[];
  tier3: EmblemTalent[];
}

export interface SpellSwapTrigger {
  minTagCounts: Partial<Record<ThreatTag, number>>;
  minSquishiness?: number;
  excludeRoles?: Role[];
  reason: string;
}

export interface SpellEntry {
  id: SpellId;
  name: string;
  cooldownSec: number;
  swapTrigger?: SpellSwapTrigger;
}

export interface PatchSource {
  name: string;
  status: 'ok' | 'fallback' | 'skipped';
  lastVerifiedAtUtc?: string;
}

export interface PatchMeta {
  patchVersion: string;
  syncedAtUtc: string;
  phase: 'v1.0' | 'v1.1' | 'v1.2';
  sources: PatchSource[];
}

export type ItemAffinityMap = Record<ItemId, Record<ArchetypeId, number>>;

export interface DataBundle {
  patch: string;
  heroes: Record<HeroId, HeroEntry>;
  items: Record<ItemId, ItemTagEntry>;
  emblems: Record<string, EmblemEntry>;
  spells: Record<SpellId, SpellEntry>;
  rules: RulesBundle;
  overrides: Record<HeroId, HeroOverride>;
  itemAffinity: ItemAffinityMap;
}

export interface GuardSlotInput {
  itemId: ItemId;
  bootModifier?: BootModifier | null;
}

export interface GuardContext {
  heroId: HeroId;
  allowBootlessLateGame?: boolean;
  waivers?: HeroWaiver[];
  bannedItems?: ItemId[];
  defaultSlots?: readonly GuardSlotInput[];
  fallbackCandidates?: ItemId[];
  archetypeId?: ArchetypeId;
}

export interface GuardResult {
  slots: GuardSlotInput[];
  logs: GuardLog[];
  converged: boolean;
  rejectedIds: ItemId[];
}

export type TargetPriorityLabel =
  | 'Target Priority'
  | 'Priority CC / Peel Targets';

export interface ThreatRuleItem {
  id: string;
  topicKey: string;
  precedence: RulePrecedence;
  text: string;
  matchedEnemyIds: HeroId[];
  boundItemId?: ItemId;
}

export interface TargetPriorityEntry {
  heroId: HeroId;
  score: number;
  squishiness: number;
}

export interface ThreatRulesOutput {
  rules: ThreatRuleItem[];
  targetPriorityLabel: TargetPriorityLabel;
  targetPriority: TargetPriorityEntry[];
}

export type CorePinPolicy = 'pin_all' | 'allow_slot4_survival';

export interface ArchetypeDef {
  id: ArchetypeId;
  damageClass: DamageClass;
  coreItems: readonly ItemId[];
  corePinPolicy: CorePinPolicy;
  defaultBoots: ItemId;
  defaultFlexItems: readonly ItemId[];
}

export interface ThreatMatrixRow {
  tag: ThreatTag;
  gate: 'always' | 'dash_lock';
  tiers: Partial<Record<ThreatTier, readonly ItemId[]>>;
}

export type HeroPoolTier = 'main' | 'comfort' | 'unfamiliar' | 'muted';

export interface PoolPayloadEntry {
  tier: HeroPoolTier;
  wlDelta?: number;
}

export interface PoolPayload {
  version: 1;
  entries: Record<HeroId, PoolPayloadEntry>;
}
