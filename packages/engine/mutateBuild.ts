import type {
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
  Role,
  SpellEntry,
  SpellId,
  ThreatTag,
  WaivableGuardId,
} from '@mahoraga/data/types';
import { ARCHETYPES, UNIVERSAL_DEFENSE_FALLBACKS } from './archetypes.ts';
import { runGuards } from './guards.ts';

type RetributionId = Extract<BootModifier, { kind: 'retribution' }>['id'];
type RoamBlessingId = Extract<BootModifier, { kind: 'roam_blessing' }>['id'];

const PHYSICAL_BOOT_TAGS: readonly ThreatTag[] = [
  'phys_dive_burst',
  'atk_spd_onhit',
  'crit_mm',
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
  const items: PlannedItem[] = coreIds.map((itemId) => ({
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

  // Step 4: Baseline under-fill from defaultFlexItems, then UNIVERSAL_DEFENSE_FALLBACKS.
  const fallbackSources: Array<{
    list: readonly ItemId[];
    origin: ItemSlot['origin'];
  }> = [
    { list: archetype.defaultFlexItems, origin: 'default_flex' },
    { list: UNIVERSAL_DEFENSE_FALLBACKS, origin: 'fallback' },
  ];

  let pickedFlex = 0;
  for (const source of fallbackSources) {
    for (const candidateId of source.list) {
      if (pickedFlex >= flexBudget) {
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
      items.push({ itemId: candidateId, origin: source.origin });
      pickedFlex += 1;
    }
  }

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
  ): ItemSlot => ({
    slotIndex,
    kind: 'item',
    itemId: guardSlot.itemId,
    origin:
      planned && guardSlot.itemId === planned.itemId
        ? planned.origin
        : 'fallback',
  });

  const slots: [BootSlot, ItemSlot, ItemSlot, ItemSlot, ItemSlot, ItemSlot] = [
    finalBootSlot,
    buildItemSlot(2, slot1, items[0]),
    buildItemSlot(3, slot2, items[1]),
    buildItemSlot(4, slot3, items[2]),
    buildItemSlot(5, slot4, items[3]),
    buildItemSlot(6, slot5, items[4]),
  ];

  return {
    patch: bundle.patch,
    slots,
    rushTrigger: null,
    lateGameSwap: null,
    spell,
    spellSwapHint,
    emblem: { ...hero.emblemSetup },
    guardLogs: guardResult.logs,
  };
}
