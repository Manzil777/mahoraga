import type {
  ArchetypeId,
  BootModifier,
  BootModifierId,
  BootSlot,
  BuildOutput,
  DamageClass,
  DataBundle,
  EngineInput,
  GuardSlotInput,
  HeroEntry,
  HeroId,
  HeroWaiver,
  ItemId,
  ItemSlot,
  ItemTagEntry,
  LateGameSwap,
  Role,
  RushTrigger,
  SpellEntry,
  SpellId,
  ThreatTag,
  ThreatTier,
  WaivableGuardId,
} from '@mahoraga/data/types';
import {
  ARCHETYPES,
  FRONTLINE_ARCHETYPES,
  RUSH_COMPONENTS_BY_CLASS,
  UNIVERSAL_DEFENSE_FALLBACKS,
} from './archetypes.ts';
import { runGuards } from './guards.ts';
import { resolveCandidateThreat } from './threatMatrix.ts';

type RetributionId = Extract<BootModifier, { kind: 'retribution' }>['id'];
type RoamBlessingId = Extract<BootModifier, { kind: 'roam_blessing' }>['id'];

const PHYSICAL_BOOT_TAGS: readonly ThreatTag[] = [
  'phys_dive_burst',
  'atk_spd_onhit',
  'crit_mm',
];

const LETHAL_RUSH_TAGS: readonly ThreatTag[] = [
  'magic_burst',
  'phys_dive_burst',
  'excess_single_burst',
  'crit_mm',
  'atk_spd_onhit',
  'dash_lock',
];

const CONDITIONAL_CHANNEL_RUSH_TAGS: readonly ThreatTag[] = [
  'excess_single_burst',
  'dash_lock',
];

const PHYSICAL_DIRECT_RUSH_TAGS: readonly ThreatTag[] = [
  'phys_dive_burst',
  'crit_mm',
  'atk_spd_onhit',
];

const RETRIBUTION_IDS: ReadonlySet<string> = new Set<RetributionId>([
  'bloody_retribution',
  'ice_retribution',
  'flame_retribution',
]);

const ROAM_BLESSING_IDS: ReadonlySet<string> = new Set<RoamBlessingId>([
  'favor',
  'conceal',
  'dire_hit',
  'encourage',
]);

function isRetributionId(
  id: BootModifierId | undefined,
): id is RetributionId {
  return id !== undefined && RETRIBUTION_IDS.has(id);
}

function isRoamBlessingId(
  id: BootModifierId | undefined,
): id is RoamBlessingId {
  return id !== undefined && ROAM_BLESSING_IDS.has(id);
}

function getOwn<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function resolveEnemies(
  enemyIds: readonly HeroId[],
  bundle: DataBundle,
): HeroEntry[] {
  const byId = new Map<HeroId, HeroEntry>();
  for (const enemyId of enemyIds) {
    const enemy = getOwn(bundle.heroes, enemyId);
    if (enemy && !byId.has(enemy.id)) {
      byId.set(enemy.id, enemy);
    }
  }
  return [...byId.values()].sort((a, b) => compareIds(a.id, b.id));
}

function uniqueHeroesWith(
  enemies: readonly HeroEntry[],
  tags: readonly ThreatTag[],
): number {
  let count = 0;
  for (const enemy of enemies) {
    if (tags.some((tag) => enemy.threatTags.includes(tag))) {
      count += 1;
    }
  }
  return count;
}

function selectBoot(
  enemies: readonly HeroEntry[],
  defaultBoots: ItemId,
  forcedBoots: ItemId | undefined,
): Pick<BootSlot, 'itemId' | 'overridden' | 'reason'> {
  if (forcedBoots !== undefined) {
    return {
      itemId: forcedBoots,
      overridden: true,
      reason: 'Forced by hero override.',
    };
  }

  const ccCount = uniqueHeroesWith(enemies, ['heavy_cc']);
  const magicBurstCount = uniqueHeroesWith(enemies, ['magic_burst']);
  if (ccCount >= 2 || magicBurstCount >= 2) {
    return {
      itemId: 'tough_boots',
      overridden: false,
      reason: `Selected tough_boots (heavy_cc=${ccCount}, magic_burst=${magicBurstCount}).`,
    };
  }

  const physThreatCount = uniqueHeroesWith(enemies, PHYSICAL_BOOT_TAGS);
  if (physThreatCount >= 3 && ccCount < 2) {
    return {
      itemId: 'warrior_boots',
      overridden: false,
      reason: `Selected warrior_boots (phys_threat=${physThreatCount}, heavy_cc=${ccCount}).`,
    };
  }

  return { itemId: defaultBoots, overridden: false };
}

function selectRoleSpellAndModifier(
  role: Role,
  hero: HeroEntry,
  forcedBlessing: BootModifierId | undefined,
): { spell: SpellId; modifier: BootModifier | null } {
  if (role === 'jungle') {
    const id: RetributionId = isRetributionId(forcedBlessing)
      ? forcedBlessing
      : hero.archetypeId === 'tank_jungle'
        ? 'bloody_retribution'
        : hero.archetypeId.startsWith('assassin_') ||
            hero.archetypeId === 'fighter_burst'
          ? 'flame_retribution'
          : 'ice_retribution';
    return {
      spell: 'retribution',
      modifier: { kind: 'retribution', id },
    };
  }

  if (role === 'roam') {
    const id: RoamBlessingId = isRoamBlessingId(forcedBlessing)
      ? forcedBlessing
      : hero.selfTags.includes('healer_shielder')
        ? 'favor'
        : hero.selfTags.includes('engage_setter')
          ? 'conceal'
          : hero.selfTags.includes('damage_roamer')
            ? 'dire_hit'
            : 'encourage';
    return {
      spell: hero.defaultSpell,
      modifier: { kind: 'roam_blessing', id },
    };
  }

  return { spell: hero.defaultSpell, modifier: null };
}

function findSpellSwapHint(
  role: Role,
  hero: HeroEntry,
  enemies: readonly HeroEntry[],
  lockedSpell: SpellId,
  spells: Record<SpellId, SpellEntry>,
): { spellId: SpellId; reason: string } | null {
  const candidates: SpellEntry[] = [];
  for (const key of Object.keys(spells)) {
    const entry = getOwn(spells, key);
    if (entry?.swapTrigger) {
      candidates.push(entry);
    }
  }
  candidates.sort((a, b) => compareIds(a.id, b.id));

  for (const spellEntry of candidates) {
    const trigger = spellEntry.swapTrigger;
    if (!trigger) {
      continue;
    }
    if (spellEntry.id === lockedSpell) {
      continue;
    }
    if (trigger.excludeRoles?.includes(role)) {
      continue;
    }
    if (
      trigger.minSquishiness !== undefined &&
      hero.squishiness < trigger.minSquishiness
    ) {
      continue;
    }

    let definedCount = 0;
    let allMatched = true;
    for (const tag of Object.keys(trigger.minTagCounts) as ThreatTag[]) {
      const minCount = getOwn(trigger.minTagCounts, tag);
      if (minCount === undefined) {
        continue;
      }
      definedCount += 1;
      if (uniqueHeroesWith(enemies, [tag]) < minCount) {
        allMatched = false;
        break;
      }
    }

    if (definedCount > 0 && allMatched) {
      return { spellId: spellEntry.id, reason: trigger.reason };
    }
  }

  return null;
}

function isPureOffensive(item: ItemTagEntry): boolean {
  return !item.flags.includes('defensive') && !item.flags.includes('is_boots');
}

function buildWaiverSet(
  waivers: readonly HeroWaiver[] | undefined,
): ReadonlySet<WaivableGuardId> {
  const set = new Set<WaivableGuardId>();
  for (const waiver of waivers ?? []) {
    set.add(waiver.guardId);
  }
  return set;
}

function wouldCollide(
  candidate: ItemTagEntry,
  existingItems: readonly ItemTagEntry[],
  concealActive: boolean,
  hero: HeroEntry,
  archetypeDamageClass: DamageClass,
  waivedGuards: ReadonlySet<WaivableGuardId>,
): boolean {
  if (!waivedGuards.has('DAMAGE_CLASS_INTEGRITY') && isPureOffensive(candidate)) {
    const blockedOnUniversal = archetypeDamageClass === 'universal';
    const mismatchedClass =
      candidate.damageClass !== 'universal' &&
      candidate.damageClass !== hero.damageClass;
    if (blockedOnUniversal || mismatchedClass) {
      return true;
    }
  }

  if (
    !waivedGuards.has('SINGLE_LIFEBANE_PER_HERO') &&
    candidate.flags.includes('lifebane') &&
    existingItems.some((item) => item.flags.includes('lifebane'))
  ) {
    return true;
  }

  if (
    !waivedGuards.has('SINGLE_ACTIVE_EQUIPMENT') &&
    candidate.flags.includes('is_active_equipment') &&
    (concealActive ||
      existingItems.some((item) => item.flags.includes('is_active_equipment')))
  ) {
    return true;
  }

  if (
    !waivedGuards.has('NO_DUPLICATE_UNIQUE_PASSIVE') &&
    candidate.uniquePassiveIds.length > 0
  ) {
    for (const existing of existingItems) {
      if (
        candidate.uniquePassiveIds.some((passiveId) =>
          existing.uniquePassiveIds.includes(passiveId),
        )
      ) {
        return true;
      }
    }
  }

  if (!waivedGuards.has('NO_CRIT_WITH_GOLDEN_STAFF')) {
    const hasGoldenStaff = existingItems.some(
      (item) => item.id === 'golden_staff',
    );
    if (candidate.goldenStaffInteraction === 'dead_value' && hasGoldenStaff) {
      return true;
    }
    if (
      candidate.id === 'golden_staff' &&
      existingItems.some(
        (item) => item.goldenStaffInteraction === 'dead_value',
      )
    ) {
      return true;
    }
  }

  return false;
}

interface PlannedItem {
  itemId: ItemId;
  origin: ItemSlot['origin'];
  tier?: ThreatTier;
  matchedEnemyIds?: HeroId[];
  score?: number;
  hitCount?: number;
}

interface ScoredCandidate {
  itemId: ItemId;
  effectiveTier: ThreatTier;
  matchedEnemyIds: HeroId[];
  hitCount: number;
  score: number;
}

function computeDecay(
  effectiveTier: ThreatTier,
  defenseChannel: ItemTagEntry['defenseChannel'],
  hitCount: number,
  pickedInTier: Record<ThreatTier, number>,
  coveredChannels: ReadonlySet<'physical' | 'magic'>,
  archetypeId: ArchetypeId,
): number {
  const n = pickedInTier[effectiveTier];
  if (n === 0) {
    return 1;
  }
  if (effectiveTier === 'T1') {
    if (FRONTLINE_ARCHETYPES.has(archetypeId)) {
      return 0.75 ** n;
    }
    const isUncoveredChannel =
      ((defenseChannel === 'physical' || defenseChannel === 'magic') &&
        !coveredChannels.has(defenseChannel) &&
        hitCount >= 2) ||
      (defenseChannel === 'universal' &&
        coveredChannels.size < 2 &&
        hitCount >= 2);
    return isUncoveredChannel ? 0.72 : 0.45 ** n;
  }
  return 0.6 ** n;
}

function compareScoredCandidates(
  a: ScoredCandidate,
  b: ScoredCandidate,
  defaultFlexItems: readonly ItemId[],
): number {
  if (b.score !== a.score) {
    return b.score - a.score;
  }
  if (b.hitCount !== a.hitCount) {
    return b.hitCount - a.hitCount;
  }
  const aIdx = defaultFlexItems.indexOf(a.itemId);
  const bIdx = defaultFlexItems.indexOf(b.itemId);
  const aRank = aIdx === -1 ? Number.POSITIVE_INFINITY : aIdx;
  const bRank = bIdx === -1 ? Number.POSITIVE_INFINITY : bIdx;
  if (aRank !== bRank) {
    return aRank - bRank;
  }
  return compareIds(a.itemId, b.itemId);
}

interface ScoringState {
  hero: HeroEntry;
  enemyIds: readonly HeroId[];
  archetypeDamageClass: DamageClass;
  defaultFlexItems: readonly ItemId[];
  existingItems: readonly ItemTagEntry[];
  concealActive: boolean;
  waivedGuards: ReadonlySet<WaivableGuardId>;
  used: ReadonlySet<ItemId>;
  rejectedIds: ReadonlySet<ItemId>;
  prunedIds: Set<ItemId>;
  pickedInTier: Record<ThreatTier, number>;
  coveredChannels: ReadonlySet<'physical' | 'magic'>;
}

function scoreStep3Candidates(
  state: ScoringState,
  bundle: DataBundle,
): ScoredCandidate[] {
  const hasGoldenStaff = state.existingItems.some(
    (item) => item.id === 'golden_staff',
  );
  const scored: ScoredCandidate[] = [];

  for (const candidateId of Object.keys(bundle.itemAffinity)) {
    if (
      state.used.has(candidateId) ||
      state.rejectedIds.has(candidateId) ||
      state.prunedIds.has(candidateId)
    ) {
      continue;
    }

    const affinityRow = getOwn(bundle.itemAffinity, candidateId);
    const affinity = affinityRow
      ? getOwn(affinityRow, state.hero.archetypeId)
      : undefined;
    if (affinity === undefined || !(affinity > 0)) {
      continue;
    }

    const candidateItem = getOwn(bundle.items, candidateId);
    if (!candidateItem || candidateItem.flags.includes('is_boots')) {
      continue;
    }

    if (
      wouldCollide(
        candidateItem,
        state.existingItems,
        state.concealActive,
        state.hero,
        state.archetypeDamageClass,
        state.waivedGuards,
      )
    ) {
      state.prunedIds.add(candidateId);
      continue;
    }

    let gsPenalty = 1;
    if (hasGoldenStaff) {
      if (candidateItem.goldenStaffInteraction === 'dead_value') {
        state.prunedIds.add(candidateId);
        continue;
      }
      if (
        candidateItem.goldenStaffInteraction === 'converts_to_aspd' ||
        candidateItem.goldenStaffInteraction === 'ult_passive_only'
      ) {
        gsPenalty = 0.65;
      }
    }

    const resolution = resolveCandidateThreat(
      candidateId,
      { hero: state.hero, enemyIds: state.enemyIds },
      bundle,
    );
    if (resolution === null || resolution.hitCount === 0) {
      continue;
    }

    const vol = 1 + 0.12 * Math.min(resolution.hitCount - 1, 3);
    const decay = computeDecay(
      resolution.effectiveTier,
      candidateItem.defenseChannel,
      resolution.hitCount,
      state.pickedInTier,
      state.coveredChannels,
      state.hero.archetypeId,
    );
    const score = resolution.tierBase * affinity * vol * decay * gsPenalty;

    scored.push({
      itemId: candidateId,
      effectiveTier: resolution.effectiveTier,
      matchedEnemyIds: resolution.matchedEnemyIds,
      hitCount: resolution.hitCount,
      score,
    });
  }

  scored.sort((a, b) =>
    compareScoredCandidates(a, b, state.defaultFlexItems),
  );
  return scored;
}

interface FlexPickResult {
  flexPicks: PlannedItem[];
  pickedInTier: Record<ThreatTier, number>;
  coveredChannels: Set<'physical' | 'magic'>;
}

function pickFlexItems(
  flexBudget: number,
  hero: HeroEntry,
  enemyIds: readonly HeroId[],
  archetypeDamageClass: DamageClass,
  defaultFlexItems: readonly ItemId[],
  used: Set<ItemId>,
  rejectedIds: ReadonlySet<ItemId>,
  existingItems: ItemTagEntry[],
  concealActive: boolean,
  waivedGuards: ReadonlySet<WaivableGuardId>,
  bundle: DataBundle,
): FlexPickResult {
  const pickedInTier: Record<ThreatTier, number> = {
    T1: 0,
    T2: 0,
    T3: 0,
    T4: 0,
  };
  const coveredChannels = new Set<'physical' | 'magic'>();
  const prunedIds = new Set<ItemId>();
  const flexPicks: PlannedItem[] = [];

  for (let iteration = 0; iteration < flexBudget; iteration += 1) {
    const scored = scoreStep3Candidates(
      {
        hero,
        enemyIds,
        archetypeDamageClass,
        defaultFlexItems,
        existingItems,
        concealActive,
        waivedGuards,
        used,
        rejectedIds,
        prunedIds,
        pickedInTier,
        coveredChannels,
      },
      bundle,
    );
    const top = scored[0];
    if (!top) {
      break;
    }

    const topItem = getOwn(bundle.items, top.itemId);
    if (!topItem) {
      break;
    }

    flexPicks.push({
      itemId: top.itemId,
      origin: 'flex',
      tier: top.effectiveTier,
      matchedEnemyIds: top.matchedEnemyIds,
      score: top.score,
      hitCount: top.hitCount,
    });
    used.add(top.itemId);
    existingItems.push(topItem);
    pickedInTier[top.effectiveTier] += 1;

    if (top.effectiveTier === 'T1') {
      if (topItem.defenseChannel === 'physical') {
        coveredChannels.add('physical');
      } else if (topItem.defenseChannel === 'magic') {
        coveredChannels.add('magic');
      } else if (topItem.defenseChannel === 'universal') {
        coveredChannels.add('physical');
        coveredChannels.add('magic');
      }
    }
  }

  return { flexPicks, pickedInTier, coveredChannels };
}

function selectLateGameSwap(
  hero: HeroEntry,
  archetypeDamageClass: DamageClass,
  defaultFlexItems: readonly ItemId[],
  enemyIds: readonly HeroId[],
  coreIds: readonly ItemId[],
  finalBootSlot: BootSlot,
  itemSlots: readonly [ItemSlot, ItemSlot, ItemSlot, ItemSlot, ItemSlot],
  pickedInTier: Record<ThreatTier, number>,
  coveredChannels: ReadonlySet<'physical' | 'magic'>,
  waivedGuards: ReadonlySet<WaivableGuardId>,
  overrideWaivers: HeroWaiver[] | undefined,
  overrideBannedItems: ItemId[] | undefined,
  swapRejectedIds: ReadonlySet<ItemId>,
  bundle: DataBundle,
): LateGameSwap | null {
  const finalUsedIds = new Set<ItemId>([
    finalBootSlot.itemId,
    ...itemSlots.map((slot) => slot.itemId),
  ]);
  const existingPostBootItems: ItemTagEntry[] = [];
  for (const slot of itemSlots) {
    const entry = getOwn(bundle.items, slot.itemId);
    if (entry) {
      existingPostBootItems.push(entry);
    }
  }

  const scoredPool = scoreStep3Candidates(
    {
      hero,
      enemyIds,
      archetypeDamageClass,
      defaultFlexItems,
      existingItems: existingPostBootItems,
      concealActive: false,
      waivedGuards,
      used: finalUsedIds,
      rejectedIds: swapRejectedIds,
      prunedIds: new Set<ItemId>(),
      pickedInTier,
      coveredChannels,
    },
    bundle,
  );

  const orderedCandidates: ItemId[] = [];
  const seenCandidates = new Set<ItemId>();
  const sources: readonly (readonly ItemId[])[] = [
    scoredPool.map((candidate) => candidate.itemId),
    defaultFlexItems,
    UNIVERSAL_DEFENSE_FALLBACKS,
  ];
  for (const source of sources) {
    for (const candidateId of source) {
      if (!seenCandidates.has(candidateId)) {
        seenCandidates.add(candidateId);
        orderedCandidates.push(candidateId);
      }
    }
  }

  const [item1, item2, item3, item4, item5] = itemSlots;
  for (const candidateId of orderedCandidates) {
    if (finalUsedIds.has(candidateId) || swapRejectedIds.has(candidateId)) {
      continue;
    }
    const candidateItem = getOwn(bundle.items, candidateId);
    if (!candidateItem || candidateItem.flags.includes('is_boots')) {
      continue;
    }

    const swapSlots: GuardSlotInput[] = [
      { itemId: candidateId },
      { itemId: item1.itemId },
      { itemId: item2.itemId },
      { itemId: item3.itemId },
      { itemId: item4.itemId },
      { itemId: item5.itemId },
    ];
    const swapResult = runGuards(
      swapSlots,
      {
        heroId: hero.id,
        allowBootlessLateGame: true,
        waivers: overrideWaivers,
        bannedItems: overrideBannedItems,
        coreItemIds: coreIds,
        rejectedIds: [...swapRejectedIds],
        fallbackCandidates: [],
        archetypeId: hero.archetypeId,
        archetypeDamageClass,
      },
      bundle,
    );

    if (
      swapResult.converged &&
      !swapResult.logs.some((log) => log.severity === 'error') &&
      swapResult.slots[0]?.itemId === candidateId
    ) {
      return {
        replaceSlot: 1,
        itemId: candidateId,
        reason: `Replace ${finalBootSlot.itemId} with ${candidateId} in late game.`,
      };
    }
  }

  return null;
}

function orderWithSurvivalPromotion(
  coreItems: readonly PlannedItem[],
  flexPicks: readonly PlannedItem[],
  corePinPolicy: 'pin_all' | 'allow_slot4_survival',
): PlannedItem[] {
  if (corePinPolicy === 'pin_all') {
    return [...coreItems, ...flexPicks];
  }

  const t1FlexIndex = flexPicks.findIndex(
    (item) =>
      item.origin === 'flex' &&
      item.tier === 'T1' &&
      ((item.hitCount ?? 0) >= 2 || (item.score ?? 0) >= 100),
  );
  if (t1FlexIndex === -1) {
    return [...coreItems, ...flexPicks];
  }

  const t1Flex = flexPicks[t1FlexIndex];
  if (!t1Flex) {
    return [...coreItems, ...flexPicks];
  }
  const remainingFlex = flexPicks.filter((_, idx) => idx !== t1FlexIndex);

  if (coreItems.length === 3) {
    const [c0, c1, c2] = coreItems;
    if (c0 && c1 && c2) {
      return [c0, c1, t1Flex, c2, ...remainingFlex];
    }
  }
  if (coreItems.length === 2) {
    const [c0, c1] = coreItems;
    if (c0 && c1) {
      return [c0, c1, t1Flex, ...remainingFlex];
    }
  }
  if (coreItems.length === 1) {
    const [c0] = coreItems;
    if (c0) {
      return [c0, t1Flex, ...remainingFlex];
    }
  }
  if (coreItems.length === 0) {
    return [t1Flex, ...remainingFlex];
  }

  return [...coreItems, ...flexPicks];
}

function hasAnyTag(enemy: HeroEntry, tags: readonly ThreatTag[]): boolean {
  return tags.some((tag) => enemy.threatTags.includes(tag));
}

function matchesRushComponentChannel(
  component: ItemTagEntry,
  enemy: HeroEntry,
): boolean {
  if (component.defenseChannel === 'magic') {
    return (
      enemy.threatTags.includes('magic_burst') ||
      (enemy.damageClass === 'magic' &&
        hasAnyTag(enemy, CONDITIONAL_CHANNEL_RUSH_TAGS))
    );
  }
  if (component.defenseChannel === 'physical') {
    return (
      hasAnyTag(enemy, PHYSICAL_DIRECT_RUSH_TAGS) ||
      (enemy.damageClass === 'physical' &&
        hasAnyTag(enemy, CONDITIONAL_CHANNEL_RUSH_TAGS))
    );
  }
  if (component.defenseChannel === 'universal') {
    return true;
  }
  return false;
}

function selectRushAfterSlot(
  coreCount: number,
  laneIsLethal: boolean,
  hasNonLaneDiver: boolean,
): 1 | 2 | 3 | null {
  if (coreCount === 0) {
    return null;
  }
  if (coreCount === 1) {
    return laneIsLethal ? 1 : null;
  }
  if (coreCount === 2) {
    return laneIsLethal || hasNonLaneDiver ? 2 : null;
  }
  if (coreCount === 3) {
    return laneIsLethal ? 2 : hasNonLaneDiver ? 3 : null;
  }
  return null;
}

interface RushCandidate {
  trigger: RushTrigger;
  matchesLaneOpponent: boolean;
  parentScore: number;
  cost: number;
}

function isRushSlotSuppressed(
  component: ItemTagEntry,
  itemSlots: readonly ItemSlot[],
  afterSlot: 1 | 2 | 3,
  bundle: DataBundle,
): boolean {
  for (const slot of itemSlots) {
    if (slot.slotIndex > afterSlot + 1) {
      continue;
    }
    if (component.buildsInto.includes(slot.itemId)) {
      return true;
    }
    if (slot.tier === 'T1') {
      const builtItem = getOwn(bundle.items, slot.itemId);
      if (
        builtItem &&
        (builtItem.defenseChannel === component.defenseChannel ||
          builtItem.defenseChannel === 'universal')
      ) {
        return true;
      }
    }
  }
  return false;
}

function findRushBuildPathTarget(
  component: ItemTagEntry,
  itemSlots: readonly ItemSlot[],
  afterSlot: 1 | 2 | 3,
  flexScoresByItemId: ReadonlyMap<ItemId, number>,
): { slotIndex: 3 | 4 | 5 | 6; itemId: ItemId; parentScore: number } | null {
  let best: {
    slotIndex: 3 | 4 | 5 | 6;
    itemId: ItemId;
    parentScore: number;
  } | null = null;

  for (const slot of itemSlots) {
    if (slot.slotIndex < afterSlot + 2 || slot.slotIndex === 2) {
      continue;
    }
    if (!component.buildsInto.includes(slot.itemId)) {
      continue;
    }
    const parentScore =
      slot.origin === 'flex'
        ? (flexScoresByItemId.get(slot.itemId) ?? 0)
        : 0;
    if (
      best === null ||
      parentScore > best.parentScore ||
      (parentScore === best.parentScore && slot.slotIndex < best.slotIndex)
    ) {
      best = {
        slotIndex: slot.slotIndex,
        itemId: slot.itemId,
        parentScore,
      };
    }
  }

  return best;
}

function selectRushTrigger(
  input: EngineInput,
  archetypeDamageClass: DamageClass,
  coreCount: number,
  enemies: readonly HeroEntry[],
  itemSlots: readonly ItemSlot[],
  flexScoresByItemId: ReadonlyMap<ItemId, number>,
  rejectedIds: ReadonlySet<ItemId>,
  bundle: DataBundle,
): RushTrigger | null {
  const enemyById = new Map<HeroId, HeroEntry>();
  for (const enemy of enemies) {
    enemyById.set(enemy.id, enemy);
  }
  const laneOpponent =
    input.laneOpponentId !== undefined && enemyById.has(input.laneOpponentId)
      ? enemyById.get(input.laneOpponentId)
      : (enemies.find((enemy) => enemy.lanePositions[0] === input.role) ??
        enemies.find((enemy) => enemy.lanePositions.includes(input.role)));
  const lethalEnemies = enemies.filter((enemy) =>
    hasAnyTag(enemy, LETHAL_RUSH_TAGS),
  );
  const laneIsLethal =
    laneOpponent !== undefined && hasAnyTag(laneOpponent, LETHAL_RUSH_TAGS);
  const hasNonLaneDiver = lethalEnemies.some(
    (enemy) => enemy.id !== laneOpponent?.id,
  );
  const afterSlot = selectRushAfterSlot(
    coreCount,
    laneIsLethal,
    hasNonLaneDiver,
  );
  if (afterSlot === null) {
    return null;
  }

  const eligibleComponents =
    getOwn(RUSH_COMPONENTS_BY_CLASS, archetypeDamageClass) ?? [];
  const candidates: RushCandidate[] = [];

  for (const componentId of eligibleComponents) {
    if (rejectedIds.has(componentId)) {
      continue;
    }
    const component = getOwn(bundle.items, componentId);
    if (!component || component.tier !== 2) {
      continue;
    }
    const matchedLethal = lethalEnemies.filter((enemy) =>
      matchesRushComponentChannel(component, enemy),
    );
    if (matchedLethal.length === 0) {
      continue;
    }
    if (isRushSlotSuppressed(component, itemSlots, afterSlot, bundle)) {
      continue;
    }

    const matchesLaneOpponent =
      laneOpponent !== undefined &&
      matchedLethal.some((enemy) => enemy.id === laneOpponent.id);
    const target = findRushBuildPathTarget(
      component,
      itemSlots,
      afterSlot,
      flexScoresByItemId,
    );
    if (target !== null) {
      candidates.push({
        trigger: {
          kind: 'build_path_rush',
          afterSlot,
          componentId,
          targetSlot: target.slotIndex,
          targetItemId: target.itemId,
          reason: `Buy ${componentId} (${component.cost}g) after Slot ${afterSlot} -> finishes into Slot ${target.slotIndex} ${target.itemId}`,
        },
        matchesLaneOpponent,
        parentScore: target.parentScore,
        cost: component.cost,
      });
    } else {
      candidates.push({
        trigger: {
          kind: 'temp_survival_hold',
          afterSlot,
          componentId,
          sellAtSlot: 5,
          reason: `Temp ${componentId} (${component.cost}g) after Slot ${afterSlot} — hold until Slot 5, then sell`,
        },
        matchesLaneOpponent,
        parentScore: 0,
        cost: component.cost,
      });
    }
  }

  candidates.sort((a, b) => {
    const aKindRank = a.trigger.kind === 'build_path_rush' ? 0 : 1;
    const bKindRank = b.trigger.kind === 'build_path_rush' ? 0 : 1;
    if (aKindRank !== bKindRank) {
      return aKindRank - bKindRank;
    }
    if (a.matchesLaneOpponent !== b.matchesLaneOpponent) {
      return a.matchesLaneOpponent ? -1 : 1;
    }
    if (b.parentScore !== a.parentScore) {
      return b.parentScore - a.parentScore;
    }
    if (a.cost !== b.cost) {
      return a.cost - b.cost;
    }
    return compareIds(a.trigger.componentId, b.trigger.componentId);
  });

  return candidates[0]?.trigger ?? null;
}

export function mutateBuild(
  input: EngineInput,
  bundle: DataBundle,
): BuildOutput {
  const hero = getOwn(bundle.heroes, input.heroId);
  if (!hero) {
    throw new Error(`Unknown heroId "${input.heroId}".`);
  }

  const archetype = getOwn(ARCHETYPES, hero.archetypeId);
  if (!archetype) {
    throw new Error(
      `Unknown archetypeId "${hero.archetypeId}" for hero "${hero.id}".`,
    );
  }

  // Step 0: Pre-mutation overrides ingestion.
  const override = getOwn(bundle.overrides, hero.id);
  const rejectedIds = new Set<ItemId>(override?.bannedItems ?? []);
  const waivedGuards = buildWaiverSet(override?.waivers);
  const enemies = resolveEnemies(input.enemyIds, bundle);

  // Step 1: Slot-1 boots, modifier, battle spell, and swap hint.
  const bootChoice = selectBoot(
    enemies,
    archetype.defaultBoots,
    override?.forcedBoots,
  );
  const { spell, modifier } = selectRoleSpellAndModifier(
    input.role,
    hero,
    override?.forcedBlessing,
  );
  const spellSwapHint = findSpellSwapHint(
    input.role,
    hero,
    enemies,
    spell,
    bundle.spells,
  );
  const bootSlot: BootSlot = {
    slotIndex: 1,
    kind: 'boot',
    itemId: bootChoice.itemId,
    modifier,
    overridden: bootChoice.overridden,
    ...(bootChoice.reason !== undefined ? { reason: bootChoice.reason } : {}),
  };

  // Step 2: Core lock and flex budget.
  const coreIds = override?.coreOverrides ?? archetype.coreItems;
  const coreOrigin: ItemSlot['origin'] = override?.coreOverrides
    ? 'override'
    : 'core';
  const flexBudget = Math.max(0, 5 - coreIds.length);
  const coreItems: PlannedItem[] = coreIds.map((itemId) => ({
    itemId,
    origin: coreOrigin,
  }));
  const used = new Set<ItemId>([bootSlot.itemId, ...coreIds]);

  const concealActive =
    modifier?.kind === 'roam_blessing' && modifier.id === 'conceal';
  const existingItems: ItemTagEntry[] = [];
  for (const id of [bootSlot.itemId, ...coreIds]) {
    const entry = getOwn(bundle.items, id);
    if (entry) {
      existingItems.push(entry);
    }
  }

  // Step 3: Coverage-aware iterative greedy pick-and-rescore.
  const enemyIds = enemies.map((enemy) => enemy.id);
  const { flexPicks, pickedInTier, coveredChannels } = pickFlexItems(
    flexBudget,
    hero,
    enemyIds,
    archetype.damageClass,
    archetype.defaultFlexItems,
    used,
    rejectedIds,
    existingItems,
    concealActive,
    waivedGuards,
    bundle,
  );

  // Step 4: Under-fill from defaultFlexItems, then UNIVERSAL_DEFENSE_FALLBACKS.
  const fallbackSources: Array<{
    list: readonly ItemId[];
    origin: ItemSlot['origin'];
  }> = [
    { list: archetype.defaultFlexItems, origin: 'default_flex' },
    { list: UNIVERSAL_DEFENSE_FALLBACKS, origin: 'fallback' },
  ];

  for (const source of fallbackSources) {
    for (const candidateId of source.list) {
      if (flexPicks.length >= flexBudget) {
        break;
      }
      if (used.has(candidateId) || rejectedIds.has(candidateId)) {
        continue;
      }
      const candidateItem = getOwn(bundle.items, candidateId);
      if (!candidateItem || candidateItem.flags.includes('is_boots')) {
        continue;
      }
      if (
        wouldCollide(
          candidateItem,
          existingItems,
          concealActive,
          hero,
          archetype.damageClass,
          waivedGuards,
        )
      ) {
        continue;
      }
      used.add(candidateId);
      existingItems.push(candidateItem);
      flexPicks.push({ itemId: candidateId, origin: source.origin });
    }
  }

  const items: PlannedItem[] = orderWithSurvivalPromotion(
    coreItems,
    flexPicks,
    archetype.corePinPolicy,
  );

  // Step 5: Terminating guard DAG integration.
  const guardSlots: GuardSlotInput[] = [
    { itemId: bootSlot.itemId, bootModifier: bootSlot.modifier },
    ...items.map((item) => ({ itemId: item.itemId })),
  ];
  const guardResult = runGuards(
    guardSlots,
    {
      heroId: hero.id,
      waivers: override?.waivers,
      bannedItems: override?.bannedItems,
      coreItemIds: coreIds,
      rejectedIds: [...rejectedIds],
      fallbackCandidates: [...archetype.defaultFlexItems],
      archetypeId: hero.archetypeId,
      archetypeDamageClass: archetype.damageClass,
    },
    bundle,
  );

  const [slot0, slot1, slot2, slot3, slot4, slot5] = guardResult.slots;
  if (!slot0 || !slot1 || !slot2 || !slot3 || !slot4 || !slot5) {
    throw new Error(
      `Build for hero "${hero.id}" did not resolve to 6 slots (received ${guardResult.slots.length}).`,
    );
  }

  const bootUnchanged = slot0.itemId === bootSlot.itemId;
  const finalBootSlot: BootSlot = {
    slotIndex: 1,
    kind: 'boot',
    itemId: slot0.itemId,
    modifier:
      slot0.bootModifier !== undefined ? slot0.bootModifier : bootSlot.modifier,
    overridden: bootUnchanged ? bootSlot.overridden : false,
    ...(bootUnchanged && bootSlot.reason !== undefined
      ? { reason: bootSlot.reason }
      : {}),
  };

  const buildItemSlot = (
    slotIndex: ItemSlot['slotIndex'],
    guardSlot: GuardSlotInput,
    planned: PlannedItem | undefined,
  ): ItemSlot => {
    if (planned && guardSlot.itemId === planned.itemId) {
      if (
        planned.origin === 'flex' &&
        planned.tier !== undefined &&
        planned.matchedEnemyIds !== undefined
      ) {
        return {
          slotIndex,
          kind: 'item',
          itemId: guardSlot.itemId,
          origin: 'flex',
          tier: planned.tier,
          matchedEnemyIds: [...planned.matchedEnemyIds],
        };
      }
      return {
        slotIndex,
        kind: 'item',
        itemId: guardSlot.itemId,
        origin: planned.origin,
      };
    }
    return {
      slotIndex,
      kind: 'item',
      itemId: guardSlot.itemId,
      origin: 'fallback',
    };
  };

  const flexScoresByItemId = new Map<ItemId, number>();
  for (const pick of flexPicks) {
    if (pick.score !== undefined) {
      flexScoresByItemId.set(pick.itemId, pick.score);
    }
  }

  const itemSlots: [ItemSlot, ItemSlot, ItemSlot, ItemSlot, ItemSlot] = [
    buildItemSlot(2, slot1, items[0]),
    buildItemSlot(3, slot2, items[1]),
    buildItemSlot(4, slot3, items[2]),
    buildItemSlot(5, slot4, items[3]),
    buildItemSlot(6, slot5, items[4]),
  ];

  const slots: [BootSlot, ItemSlot, ItemSlot, ItemSlot, ItemSlot, ItemSlot] = [
    finalBootSlot,
    ...itemSlots,
  ];

  // Step 6: Early Tier-2 rushTrigger (max 1 primary pill).
  const swapRejectedIds = new Set<ItemId>([
    ...rejectedIds,
    ...guardResult.rejectedIds,
  ]);
  const rushTrigger = selectRushTrigger(
    input,
    archetype.damageClass,
    coreIds.length,
    enemies,
    itemSlots,
    flexScoresByItemId,
    swapRejectedIds,
    bundle,
  );

  // Step 7: Guard-validated bootless lateGameSwap.
  const lateGameSwap = selectLateGameSwap(
    hero,
    archetype.damageClass,
    archetype.defaultFlexItems,
    enemyIds,
    coreIds,
    finalBootSlot,
    itemSlots,
    pickedInTier,
    coveredChannels,
    waivedGuards,
    override?.waivers,
    override?.bannedItems,
    swapRejectedIds,
    bundle,
  );

  return {
    patch: bundle.patch,
    slots,
    rushTrigger,
    lateGameSwap,
    spell,
    spellSwapHint,
    emblem: { ...hero.emblemSetup },
    guardLogs: guardResult.logs,
  };
}
