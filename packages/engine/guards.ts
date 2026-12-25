import type {
  DamageClass,
  DataBundle,
  GuardContext,
  GuardLog,
  GuardResult,
  GuardSlotInput,
  HeroEntry,
  HeroWaiver,
  ItemId,
  ItemTagEntry,
  WaivableGuardId,
} from '@mahoraga/data/types';

export const MAX_ITERATIONS = 10;

const UNIVERSAL_DEFENSE_FALLBACKS: readonly ItemId[] = [
  'immortality',
  'guardian_helmet',
  'valkyries_shield',
  'antique_cuirass',
  'radiant_armor',
  'oracle',
];

const WAIVABLE_GUARD_IDS: ReadonlySet<string> = new Set<WaivableGuardId>([
  'SINGLE_LIFEBANE_PER_HERO',
  'SINGLE_ACTIVE_EQUIPMENT',
  'NO_DUPLICATE_UNIQUE_PASSIVE',
  'DAMAGE_CLASS_INTEGRITY',
  'NO_CRIT_WITH_GOLDEN_STAFF',
]);

export interface RunGuardsContext extends GuardContext {
  coreItemIds?: readonly ItemId[];
  rejectedIds?: readonly ItemId[];
  archetypeDamageClass?: DamageClass;
}

interface Violation {
  guardId: GuardLog['guardId'];
  victimIndex: number;
  needsBoot: boolean;
  reason: string;
}

interface Evaluation {
  violation: Violation | null;
  advisories: GuardLog[];
}

interface ReplacementCandidate {
  itemId: ItemId;
  source: 'fallbackCandidates' | 'universal';
}

function getOwn<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function cloneSlot(slot: GuardSlotInput): GuardSlotInput {
  if (slot.bootModifier === undefined) {
    return { itemId: slot.itemId };
  }
  return {
    itemId: slot.itemId,
    bootModifier: slot.bootModifier ? { ...slot.bootModifier } : null,
  };
}

function canonicalState(slots: readonly GuardSlotInput[]): string {
  return slots.map((slot) => slot.itemId).join('|');
}

function isPureOffensive(item: ItemTagEntry): boolean {
  return !item.flags.includes('defensive') && !item.flags.includes('is_boots');
}

function isConcealBoot(
  slots: readonly GuardSlotInput[],
  allowBootless: boolean,
): boolean {
  if (allowBootless) {
    return false;
  }
  const modifier = slots[0]?.bootModifier;
  return modifier?.kind === 'roam_blessing' && modifier.id === 'conceal';
}

function pickEvictionVictim(
  indices: readonly number[],
  slots: readonly GuardSlotInput[],
  coreSet: ReadonlySet<ItemId>,
  allowBootless: boolean,
): number {
  const sorted = [...indices].sort((a, b) => {
    const aProtectedBoot = !allowBootless && a === 0;
    const bProtectedBoot = !allowBootless && b === 0;
    if (aProtectedBoot !== bProtectedBoot) {
      return aProtectedBoot ? 1 : -1;
    }

    const aItemId = slots[a]?.itemId ?? '';
    const bItemId = slots[b]?.itemId ?? '';
    const aCore = coreSet.has(aItemId);
    const bCore = coreSet.has(bItemId);
    if (aCore !== bCore) {
      return aCore ? 1 : -1;
    }

    return b - a;
  });

  return sorted[0] ?? indices[0] ?? 0;
}

function pickGoldenStaffVictim(
  goldenStaffIndex: number,
  deadValueIndex: number,
  slots: readonly GuardSlotInput[],
  coreSet: ReadonlySet<ItemId>,
  allowBootless: boolean,
): number {
  const gsProtectedBoot = !allowBootless && goldenStaffIndex === 0;
  const deadProtectedBoot = !allowBootless && deadValueIndex === 0;
  if (gsProtectedBoot !== deadProtectedBoot) {
    return deadProtectedBoot ? goldenStaffIndex : deadValueIndex;
  }

  const gsCore = coreSet.has(slots[goldenStaffIndex]?.itemId ?? '');
  const deadCore = coreSet.has(slots[deadValueIndex]?.itemId ?? '');
  if (!deadCore) {
    return deadValueIndex;
  }
  if (!gsCore) {
    return goldenStaffIndex;
  }
  return deadValueIndex >= goldenStaffIndex ? deadValueIndex : goldenStaffIndex;
}

function buildWaiverMap(
  waivers: readonly HeroWaiver[],
): Map<WaivableGuardId, HeroWaiver> {
  const map = new Map<WaivableGuardId, HeroWaiver>();
  for (const waiver of waivers) {
    if (
      WAIVABLE_GUARD_IDS.has(waiver.guardId) &&
      !map.has(waiver.guardId)
    ) {
      map.set(waiver.guardId, waiver);
    }
  }
  return map;
}

function pushUniqueAdvisories(
  target: GuardLog[],
  seenKeys: Set<string>,
  advisories: readonly GuardLog[],
): void {
  for (const entry of advisories) {
    const key = `${entry.guardId}|${entry.severity}|${entry.itemId}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      target.push(entry);
    }
  }
}

function evaluateGuards(
  slots: readonly GuardSlotInput[],
  bundle: DataBundle,
  hero: HeroEntry | undefined,
  archetypeDamageClass: DamageClass | undefined,
  allowBootless: boolean,
  coreSet: ReadonlySet<ItemId>,
  waiverMap: ReadonlyMap<WaivableGuardId, HeroWaiver>,
  bannedSet: ReadonlySet<ItemId>,
): Evaluation {
  const advisories: GuardLog[] = [];

  // Structural Guard 2: SINGLE_BOOT_SLOT (strictly non-waivable).
  if (!allowBootless) {
    const slot0 = slots[0];
    const slot0Item = slot0 ? getOwn(bundle.items, slot0.itemId) : undefined;
    if (!slot0Item || !slot0Item.flags.includes('is_boots')) {
      return {
        violation: {
          guardId: 'SINGLE_BOOT_SLOT',
          victimIndex: 0,
          needsBoot: true,
          reason: `Slot 1 item "${slot0?.itemId ?? ''}" is missing or does not have is_boots.`,
        },
        advisories,
      };
    }

    for (let i = 1; i < slots.length; i++) {
      const slot = slots[i];
      const item = slot ? getOwn(bundle.items, slot.itemId) : undefined;
      if (item?.flags.includes('is_boots')) {
        return {
          violation: {
            guardId: 'SINGLE_BOOT_SLOT',
            victimIndex: i,
            needsBoot: false,
            reason: `Boot item "${item.id}" is forbidden outside Slot 1.`,
          },
          advisories,
        };
      }
    }
  } else {
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const item = slot ? getOwn(bundle.items, slot.itemId) : undefined;
      if (item?.flags.includes('is_boots')) {
        return {
          violation: {
            guardId: 'SINGLE_BOOT_SLOT',
            victimIndex: i,
            needsBoot: false,
            reason: `Boot item "${item.id}" is forbidden when allowBootlessLateGame is enabled.`,
          },
          advisories,
        };
      }
    }
  }

  // Structural Guard: unknown itemId (never waivable, prevents throws).
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (!slot || !getOwn(bundle.items, slot.itemId)) {
      return {
        violation: {
          guardId: 'GUARD_FALLBACK',
          victimIndex: i,
          needsBoot: !allowBootless && i === 0,
          reason: `Unknown itemId "${slot?.itemId ?? ''}" is missing from bundle.items.`,
        },
        advisories,
      };
    }
  }

  // Structural Guard 3: NO_DUPLICATE_ITEM (strictly non-waivable).
  const itemIndices = new Map<ItemId, number[]>();
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (!slot) {
      continue;
    }
    const existing = itemIndices.get(slot.itemId);
    if (existing) {
      existing.push(i);
    } else {
      itemIndices.set(slot.itemId, [i]);
    }
  }
  for (const [itemId, indices] of itemIndices) {
    if (indices.length > 1) {
      const victimIndex = pickEvictionVictim(
        indices,
        slots,
        coreSet,
        allowBootless,
      );
      return {
        violation: {
          guardId: 'NO_DUPLICATE_ITEM',
          victimIndex,
          needsBoot: false,
          reason: `Duplicate item "${itemId}" appears in multiple slots.`,
        },
        advisories,
      };
    }
  }

  // Waivable Guard 7: DAMAGE_CLASS_INTEGRITY.
  // Evaluated before pairwise collisions so individually illegal items are
  // evicted without sacrificing legal items (e.g., dominance_ice on tanks).
  const damageClassWaiver = waiverMap.get('DAMAGE_CLASS_INTEGRITY');
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const item = slot ? getOwn(bundle.items, slot.itemId) : undefined;
    if (!item || !isPureOffensive(item)) {
      continue;
    }

    const blockedOnUniversal = archetypeDamageClass === 'universal';
    const mismatchedHeroClass =
      hero !== undefined &&
      item.damageClass !== 'universal' &&
      item.damageClass !== hero.damageClass;

    if (blockedOnUniversal || mismatchedHeroClass) {
      const reason = blockedOnUniversal
        ? `Pure offensive item "${item.id}" is forbidden on universal archetype.`
        : `Pure offensive item "${item.id}" (${item.damageClass}) conflicts with hero damageClass (${hero?.damageClass}).`;

      if (damageClassWaiver) {
        advisories.push({
          guardId: 'DAMAGE_CLASS_INTEGRITY',
          severity: 'waived',
          itemId: item.id,
          reason: damageClassWaiver.reason,
        });
      } else {
        return {
          violation: {
            guardId: 'DAMAGE_CLASS_INTEGRITY',
            victimIndex: i,
            needsBoot: false,
            reason,
          },
          advisories,
        };
      }
    }
  }

  // Waivable Guard 4: SINGLE_LIFEBANE_PER_HERO.
  const lifebaneIndices: number[] = [];
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const item = slot ? getOwn(bundle.items, slot.itemId) : undefined;
    if (item?.flags.includes('lifebane')) {
      lifebaneIndices.push(i);
    }
  }
  if (lifebaneIndices.length > 1) {
    const waiver = waiverMap.get('SINGLE_LIFEBANE_PER_HERO');
    if (waiver) {
      for (const idx of lifebaneIndices.slice(1)) {
        const itemId = slots[idx]?.itemId ?? '';
        advisories.push({
          guardId: 'SINGLE_LIFEBANE_PER_HERO',
          severity: 'waived',
          itemId,
          reason: waiver.reason,
        });
      }
    } else {
      const victimIndex = pickEvictionVictim(
        lifebaneIndices,
        slots,
        coreSet,
        allowBootless,
      );
      const evictedId = slots[victimIndex]?.itemId ?? '';
      return {
        violation: {
          guardId: 'SINGLE_LIFEBANE_PER_HERO',
          victimIndex,
          needsBoot: false,
          reason: `Multiple lifebane items conflict; evicting "${evictedId}".`,
        },
        advisories,
      };
    }
  }

  // Waivable Guard 5: SINGLE_ACTIVE_EQUIPMENT (includes Slot-1 conceal unless bootless).
  const activeIndices: number[] = [];
  const concealActive = isConcealBoot(slots, allowBootless);
  if (concealActive) {
    activeIndices.push(0);
  }
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const item = slot ? getOwn(bundle.items, slot.itemId) : undefined;
    if (item?.flags.includes('is_active_equipment') && !activeIndices.includes(i)) {
      activeIndices.push(i);
    }
  }
  if (activeIndices.length > 1) {
    const waiver = waiverMap.get('SINGLE_ACTIVE_EQUIPMENT');
    if (waiver) {
      for (const idx of activeIndices.slice(1)) {
        const itemId = slots[idx]?.itemId ?? '';
        advisories.push({
          guardId: 'SINGLE_ACTIVE_EQUIPMENT',
          severity: 'waived',
          itemId,
          reason: waiver.reason,
        });
      }
    } else {
      const victimIndex = pickEvictionVictim(
        activeIndices,
        slots,
        coreSet,
        allowBootless,
      );
      const evictedId = slots[victimIndex]?.itemId ?? '';
      return {
        violation: {
          guardId: 'SINGLE_ACTIVE_EQUIPMENT',
          victimIndex,
          needsBoot: false,
          reason: concealActive
            ? `Active equipment "${evictedId}" conflicts with Slot-1 roam blessing conceal.`
            : `Multiple active equipment items conflict; evicting "${evictedId}".`,
        },
        advisories,
      };
    }
  }

  // Waivable Guard 6: NO_DUPLICATE_UNIQUE_PASSIVE.
  const passiveIndices = new Map<string, number[]>();
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const item = slot ? getOwn(bundle.items, slot.itemId) : undefined;
    if (!item) {
      continue;
    }
    for (const passiveId of item.uniquePassiveIds) {
      const existing = passiveIndices.get(passiveId);
      if (existing) {
        if (!existing.includes(i)) {
          existing.push(i);
        }
      } else {
        passiveIndices.set(passiveId, [i]);
      }
    }
  }
  const passiveWaiver = waiverMap.get('NO_DUPLICATE_UNIQUE_PASSIVE');
  for (const [passiveId, indices] of passiveIndices) {
    if (indices.length <= 1) {
      continue;
    }
    if (passiveWaiver) {
      for (const idx of indices.slice(1)) {
        const itemId = slots[idx]?.itemId ?? '';
        advisories.push({
          guardId: 'NO_DUPLICATE_UNIQUE_PASSIVE',
          severity: 'waived',
          itemId,
          reason: passiveWaiver.reason,
        });
      }
    } else {
      const victimIndex = pickEvictionVictim(
        indices,
        slots,
        coreSet,
        allowBootless,
      );
      const evictedId = slots[victimIndex]?.itemId ?? '';
      return {
        violation: {
          guardId: 'NO_DUPLICATE_UNIQUE_PASSIVE',
          victimIndex,
          needsBoot: false,
          reason: `Duplicate unique passive "${passiveId}" across slots; evicting "${evictedId}".`,
        },
        advisories,
      };
    }
  }

  // Waivable Guard 8: NO_CRIT_WITH_GOLDEN_STAFF.
  const goldenStaffIndex = slots.findIndex(
    (slot) => slot.itemId === 'golden_staff',
  );
  if (goldenStaffIndex !== -1) {
    const gsWaiver = waiverMap.get('NO_CRIT_WITH_GOLDEN_STAFF');
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (!slot || slot.itemId === 'golden_staff') {
        continue;
      }
      const item = getOwn(bundle.items, slot.itemId);
      if (!item) {
        continue;
      }
      if (item.goldenStaffInteraction === 'dead_value') {
        if (gsWaiver) {
          advisories.push({
            guardId: 'NO_CRIT_WITH_GOLDEN_STAFF',
            severity: 'waived',
            itemId: item.id,
            reason: gsWaiver.reason,
          });
        } else {
          const victimIndex = pickGoldenStaffVictim(
            goldenStaffIndex,
            i,
            slots,
            coreSet,
            allowBootless,
          );
          const evictedId = slots[victimIndex]?.itemId ?? '';
          return {
            violation: {
              guardId: 'NO_CRIT_WITH_GOLDEN_STAFF',
              victimIndex,
              needsBoot: false,
              reason: `Item "${item.id}" has dead crit value with golden_staff; evicting "${evictedId}".`,
            },
            advisories,
          };
        }
      } else if (
        item.goldenStaffInteraction === 'converts_to_aspd' ||
        item.goldenStaffInteraction === 'ult_passive_only'
      ) {
        advisories.push({
          guardId: 'NO_CRIT_WITH_GOLDEN_STAFF',
          severity: 'warn',
          itemId: item.id,
          reason: `Item "${item.id}" interacts as ${item.goldenStaffInteraction} with golden_staff.`,
        });
      }
    }
  }

  // Heuristic preference warning (non-evicting): HERO_BANNED_ITEM.
  for (const slot of slots) {
    if (bannedSet.has(slot.itemId)) {
      advisories.push({
        guardId: 'HERO_BANNED_ITEM',
        severity: 'warn',
        itemId: slot.itemId,
        reason: `Item "${slot.itemId}" is listed in bannedItems for this hero.`,
      });
    }
  }

  return { violation: null, advisories };
}

function pickReplacement(
  currentSlots: readonly GuardSlotInput[],
  rejectedSet: ReadonlySet<ItemId>,
  needsBoot: boolean,
  fallbackCandidates: readonly ItemId[],
  bundle: DataBundle,
): ReplacementCandidate | null {
  const currentIds = new Set(currentSlots.map((slot) => slot.itemId));
  const sources: Array<{
    list: readonly ItemId[];
    source: 'fallbackCandidates' | 'universal';
  }> = [
    { list: fallbackCandidates, source: 'fallbackCandidates' },
    { list: UNIVERSAL_DEFENSE_FALLBACKS, source: 'universal' },
  ];

  for (const { list, source } of sources) {
    for (const candidateId of list) {
      const item = getOwn(bundle.items, candidateId);
      if (!item) {
        continue;
      }
      if (currentIds.has(candidateId) || rejectedSet.has(candidateId)) {
        continue;
      }
      const isBoot = item.flags.includes('is_boots');
      if (needsBoot !== isBoot) {
        continue;
      }
      return { itemId: candidateId, source };
    }
  }

  return null;
}

function revertToDefault(
  currentSlots: GuardSlotInput[],
  defaultSlots: readonly GuardSlotInput[] | undefined,
): GuardSlotInput[] {
  return defaultSlots ? defaultSlots.map(cloneSlot) : currentSlots;
}

export function runGuards(
  slots: readonly GuardSlotInput[],
  context: RunGuardsContext,
  bundle: DataBundle,
): GuardResult {
  const allowBootless = context.allowBootlessLateGame === true;
  let currentSlots = slots.map((slot, index) => {
    if (allowBootless && index === 0) {
      return { itemId: slot.itemId };
    }
    return cloneSlot(slot);
  });
  const logs: GuardLog[] = [];
  const seenAdvisoryKeys = new Set<string>();
  const rejectedSet = new Set<ItemId>(context.rejectedIds ?? []);

  const hero = getOwn(bundle.heroes, context.heroId);
  const override = getOwn(bundle.overrides, context.heroId);
  const waivers = context.waivers ?? override?.waivers ?? [];
  const waiverMap = buildWaiverMap(waivers);
  const bannedSet = new Set<ItemId>(
    context.bannedItems ?? override?.bannedItems ?? [],
  );
  const coreSet = new Set<ItemId>(context.coreItemIds ?? []);
  const archetypeId = context.archetypeId ?? hero?.archetypeId;
  const archetypeDamageClass: DamageClass | undefined =
    context.archetypeDamageClass ??
    (archetypeId === 'tank_roam' || archetypeId === 'tank_jungle'
      ? 'universal'
      : undefined);
  const fallbackCandidates = context.fallbackCandidates ?? [];

  // Structural Guard 1: EXACT_6_SLOTS (strictly non-waivable).
  if (currentSlots.length !== 6) {
    logs.push({
      guardId: 'EXACT_6_SLOTS',
      severity: 'error',
      itemId: currentSlots[0]?.itemId ?? '',
      reason: `Expected exactly 6 slots, received ${currentSlots.length}.`,
    });
    return {
      slots: revertToDefault(currentSlots, context.defaultSlots),
      logs,
      converged: false,
      rejectedIds: [...rejectedSet],
    };
  }

  const visitedStates = new Set<string>([canonicalState(currentSlots)]);

  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
    const { violation, advisories } = evaluateGuards(
      currentSlots,
      bundle,
      hero,
      archetypeDamageClass,
      allowBootless,
      coreSet,
      waiverMap,
      bannedSet,
    );

    if (!violation) {
      pushUniqueAdvisories(logs, seenAdvisoryKeys, advisories);
      return {
        slots: currentSlots,
        logs,
        converged: true,
        rejectedIds: [...rejectedSet],
      };
    }

    const victimSlot = currentSlots[violation.victimIndex];
    const evictedId = victimSlot?.itemId ?? '';
    rejectedSet.add(evictedId);

    const replacement = pickReplacement(
      currentSlots,
      rejectedSet,
      violation.needsBoot,
      fallbackCandidates,
      bundle,
    );

    if (!replacement) {
      logs.push({
        guardId: violation.guardId,
        severity: 'error',
        itemId: evictedId,
        reason: violation.reason,
      });
      logs.push({
        guardId: 'GUARD_CONVERGENCE_FAILURE',
        severity: 'error',
        itemId: evictedId,
        reason: 'No valid fallback candidate available to resolve guard violation.',
      });
      pushUniqueAdvisories(logs, seenAdvisoryKeys, advisories);
      return {
        slots: revertToDefault(currentSlots, context.defaultSlots),
        logs,
        converged: false,
        rejectedIds: [...rejectedSet],
      };
    }

    logs.push({
      guardId: violation.guardId,
      severity: 'error',
      itemId: evictedId,
      replacementId: replacement.itemId,
      reason: violation.reason,
    });
    if (
      replacement.source === 'universal' &&
      violation.guardId !== 'GUARD_FALLBACK'
    ) {
      logs.push({
        guardId: 'GUARD_FALLBACK',
        severity: 'warn',
        itemId: evictedId,
        replacementId: replacement.itemId,
        reason: `Substituted "${evictedId}" with universal defense fallback "${replacement.itemId}".`,
      });
    }

    const nextSlots = currentSlots.map((slot, index) => {
      if (index !== violation.victimIndex) {
        return slot;
      }
      if (
        violation.victimIndex === 0 &&
        !allowBootless &&
        slot.bootModifier !== undefined
      ) {
        return {
          itemId: replacement.itemId,
          bootModifier: slot.bootModifier ? { ...slot.bootModifier } : null,
        };
      }
      return { itemId: replacement.itemId };
    });

    const nextState = canonicalState(nextSlots);
    if (visitedStates.has(nextState)) {
      logs.push({
        guardId: 'GUARD_CONVERGENCE_FAILURE',
        severity: 'error',
        itemId: replacement.itemId,
        reason: `Cycle detected in guard resolution for state "${nextState}".`,
      });
      pushUniqueAdvisories(logs, seenAdvisoryKeys, advisories);
      return {
        slots: revertToDefault(currentSlots, context.defaultSlots),
        logs,
        converged: false,
        rejectedIds: [...rejectedSet],
      };
    }

    visitedStates.add(nextState);
    currentSlots = nextSlots;
  }

  // Post-check after MAX_ITERATIONS repair steps.
  const finalCheck = evaluateGuards(
    currentSlots,
    bundle,
    hero,
    archetypeDamageClass,
    allowBootless,
    coreSet,
    waiverMap,
    bannedSet,
  );
  pushUniqueAdvisories(logs, seenAdvisoryKeys, finalCheck.advisories);

  if (!finalCheck.violation) {
    return {
      slots: currentSlots,
      logs,
      converged: true,
      rejectedIds: [...rejectedSet],
    };
  }

  const remainingVictimId =
    currentSlots[finalCheck.violation.victimIndex]?.itemId ?? '';
  logs.push({
    guardId: 'GUARD_CONVERGENCE_FAILURE',
    severity: 'error',
    itemId: remainingVictimId,
    reason: `Guard loop did not converge within MAX_ITERATIONS (${MAX_ITERATIONS}).`,
  });

  return {
    slots: revertToDefault(currentSlots, context.defaultSlots),
    logs,
    converged: false,
    rejectedIds: [...rejectedSet],
  };
}
