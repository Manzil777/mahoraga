import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DataBundle,
  HeroId,
  HeroPoolTier,
  Role,
} from '@mahoraga/data/types';
import {
  adjustPoolWlDelta,
  readHeroPool,
  sanitizeHeroPool,
  setPoolTier,
  WL_DELTA_STEP,
  writeHeroPool,
  type HeroPoolMap,
} from './heroPool.ts';
import {
  createSafeStorage,
  LAST_MATCH_KEY,
  pushRecentHero,
  readRecentHeroes,
  type SafeStorage,
  type StorageBacking,
} from './storage.ts';
import {
  exportTelemetryJson,
  markLatestTelemetryLockExportedPng,
  readTelemetryEnabled,
  readTelemetryEntries,
  recordTelemetryLock,
  writeTelemetryEnabled,
  type TelemetryEntry,
} from './telemetry.ts';

export type DraftSlot =
  | { kind: 'hero' }
  | { kind: 'enemy'; index: 0 | 1 | 2 | 3 | 4 };

export type DraftPhase = 'draft' | 'locked';
export type LaneOpponentSource = 'explicit' | 'inferred' | null;

export type EnemySlots = readonly [
  HeroId | null,
  HeroId | null,
  HeroId | null,
  HeroId | null,
  HeroId | null,
];

export type MatchOutcome = 'win' | 'loss';

export const MATCH_FEEDBACK_TTL_MS = 2 * 60 * 60 * 1000;

export interface LastMatchRecord {
  heroId: HeroId;
  role: Role;
  lockedAtMs: number;
}

export interface UseDraftStoreOptions {
  bundle: DataBundle;
  initialRole?: Role;
  storage?: StorageBacking;
  now?: () => number;
}

export interface SelectHeroOptions {
  autoAdvance?: boolean;
}

interface DraftSnapshot {
  role: Role;
  heroId: HeroId | null;
  enemies: EnemySlots;
  explicitLaneOpponentId: HeroId | null;
  activeSlot: DraftSlot;
}

interface StoreState {
  phase: DraftPhase;
  hasRecordedLock: boolean;
  draft: DraftSnapshot;
  undoStack: readonly DraftSnapshot[];
  selectionCount: number;
  undoCount: number;
  recentHeroIds: HeroId[];
  lastMatch: LastMatchRecord | null;
  pendingFeedback: LastMatchRecord | null;
  heroPool: HeroPoolMap;
  storageFallback: boolean;
  telemetryEnabled: boolean;
  telemetryEntries: TelemetryEntry[];
}

export interface DraftStore {
  phase: DraftPhase;
  role: Role;
  heroId: HeroId | null;
  enemies: EnemySlots;
  enemyIds: HeroId[];
  explicitLaneOpponentId: HeroId | null;
  laneOpponentId: HeroId | null;
  laneOpponentSource: LaneOpponentSource;
  activeSlot: DraftSlot;
  canUndo: boolean;
  selectionCount: number;
  undoCount: number;
  recentHeroIds: HeroId[];
  lastMatch: LastMatchRecord | null;
  pendingFeedback: LastMatchRecord | null;
  heroPool: HeroPoolMap;
  storageFallback: boolean;
  telemetryEnabled: boolean;
  telemetryEntries: TelemetryEntry[];
  setRole: (role: Role) => void;
  setActiveSlot: (slot: DraftSlot) => void;
  selectHeroForActiveSlot: (
    heroId: HeroId,
    options?: SelectHeroOptions,
  ) => boolean;
  clearSlot: (slot: DraftSlot) => void;
  popPreviousSlot: () => boolean;
  undo: () => boolean;
  toggleLaneOpponent: (enemyHeroId: HeroId) => void;
  lockBlueprint: () => boolean;
  unlockDraft: () => void;
  resetDraft: () => void;
  setHeroPoolTier: (heroId: HeroId, tier: HeroPoolTier | null) => void;
  replaceHeroPool: (nextPool: HeroPoolMap) => void;
  adjustHeroPoolWlDelta: (heroId: HeroId, delta: number) => void;
  recordMatchFeedback: (outcome: MatchOutcome) => boolean;
  dismissMatchFeedback: () => void;
  setTelemetryEnabled: (enabled: boolean) => void;
  markExportedPng: () => boolean;
  exportTelemetry: () => string;
}

const VALID_ROLES: ReadonlySet<string> = new Set<Role>([
  'gold',
  'mid',
  'exp',
  'jungle',
  'roam',
]);

const FORBIDDEN_IDS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

const EMPTY_ENEMIES: EnemySlots = [null, null, null, null, null];

const ALL_SLOTS: readonly DraftSlot[] = [
  { kind: 'hero' },
  { kind: 'enemy', index: 0 },
  { kind: 'enemy', index: 1 },
  { kind: 'enemy', index: 2 },
  { kind: 'enemy', index: 3 },
  { kind: 'enemy', index: 4 },
];

const HERO_SLOT: DraftSlot = { kind: 'hero' };

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isRole(value: unknown): value is Role {
  return typeof value === 'string' && VALID_ROLES.has(value);
}

export function isMatchFeedbackActive(
  lastMatch: LastMatchRecord | null,
  nowMs: number,
  heroes: DataBundle['heroes'],
): lastMatch is LastMatchRecord {
  if (
    lastMatch === null ||
    typeof lastMatch.heroId !== 'string' ||
    FORBIDDEN_IDS.has(lastMatch.heroId) ||
    !Object.hasOwn(heroes, lastMatch.heroId) ||
    !Number.isFinite(nowMs) ||
    typeof lastMatch.lockedAtMs !== 'number' ||
    !Number.isFinite(lastMatch.lockedAtMs) ||
    lastMatch.lockedAtMs < 0
  ) {
    return false;
  }
  const ageMs = nowMs - lastMatch.lockedAtMs;
  return ageMs >= 0 && ageMs < MATCH_FEEDBACK_TTL_MS;
}

function readLastMatch(storage: SafeStorage): LastMatchRecord | null {
  const raw = storage.getItem(LAST_MATCH_KEY);
  if (raw === null) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  const heroId = Object.hasOwn(record, 'heroId') ? record['heroId'] : undefined;
  const role = Object.hasOwn(record, 'role') ? record['role'] : undefined;
  const lockedAtMs = Object.hasOwn(record, 'lockedAtMs')
    ? record['lockedAtMs']
    : undefined;

  const trimmedHeroId =
    typeof heroId === 'string' ? heroId.trim() : '';

  if (
    trimmedHeroId.length === 0 ||
    FORBIDDEN_IDS.has(trimmedHeroId) ||
    !isRole(role) ||
    typeof lockedAtMs !== 'number' ||
    !Number.isFinite(lockedAtMs) ||
    lockedAtMs < 0
  ) {
    return null;
  }

  return { heroId: trimmedHeroId, role, lockedAtMs };
}

function deriveEnemyIds(enemies: EnemySlots): HeroId[] {
  const ids: HeroId[] = [];
  for (const enemyId of enemies) {
    if (enemyId !== null) {
      ids.push(enemyId);
    }
  }
  return ids;
}

function slotPosition(slot: DraftSlot): number {
  return slot.kind === 'hero' ? 0 : slot.index + 1;
}

function getSlotHero(draft: DraftSnapshot, slot: DraftSlot): HeroId | null {
  return slot.kind === 'hero' ? draft.heroId : draft.enemies[slot.index];
}

function withEnemySlot(
  enemies: EnemySlots,
  index: 0 | 1 | 2 | 3 | 4,
  value: HeroId | null,
): EnemySlots {
  const next: [
    HeroId | null,
    HeroId | null,
    HeroId | null,
    HeroId | null,
    HeroId | null,
  ] = [...enemies];
  next[index] = value;
  return next;
}

function findNextEmptySlot(
  draft: DraftSnapshot,
  afterSlot: DraftSlot,
): DraftSlot {
  const start = slotPosition(afterSlot);
  for (let offset = 1; offset < ALL_SLOTS.length; offset += 1) {
    const candidate = ALL_SLOTS[(start + offset) % ALL_SLOTS.length];
    if (candidate && getSlotHero(draft, candidate) === null) {
      return candidate;
    }
  }
  return afterSlot;
}

function findPreviousFilledSlot(
  draft: DraftSnapshot,
  activeSlot: DraftSlot,
): DraftSlot | null {
  const pos = slotPosition(activeSlot);
  for (let i = pos - 1; i >= 0; i -= 1) {
    const candidate = ALL_SLOTS[i];
    if (candidate && getSlotHero(draft, candidate) !== null) {
      return candidate;
    }
  }
  for (let i = ALL_SLOTS.length - 1; i >= 0; i -= 1) {
    const candidate = ALL_SLOTS[i];
    if (candidate && getSlotHero(draft, candidate) !== null) {
      return candidate;
    }
  }
  return null;
}

function clearDraftSlot(
  draft: DraftSnapshot,
  slot: DraftSlot,
  existing: HeroId | null,
): DraftSnapshot {
  if (slot.kind === 'hero') {
    return {
      ...draft,
      heroId: null,
      activeSlot: slot,
    };
  }
  return {
    ...draft,
    enemies: withEnemySlot(draft.enemies, slot.index, null),
    explicitLaneOpponentId:
      existing === draft.explicitLaneOpponentId
        ? null
        : draft.explicitLaneOpponentId,
    activeSlot: slot,
  };
}

function createEmptyDraft(role: Role): DraftSnapshot {
  return {
    role,
    heroId: null,
    enemies: EMPTY_ENEMIES,
    explicitLaneOpponentId: null,
    activeSlot: HERO_SLOT,
  };
}

export function resolveLaneOpponent(
  role: Role,
  enemyIds: readonly HeroId[],
  explicitLaneOpponentId: HeroId | null,
  bundle: DataBundle,
): { laneOpponentId: HeroId | null; source: LaneOpponentSource } {
  if (
    explicitLaneOpponentId !== null &&
    enemyIds.includes(explicitLaneOpponentId) &&
    Object.hasOwn(bundle.heroes, explicitLaneOpponentId)
  ) {
    return { laneOpponentId: explicitLaneOpponentId, source: 'explicit' };
  }

  const sortedUnique = [...new Set(enemyIds)]
    .filter((id) => Object.hasOwn(bundle.heroes, id))
    .sort(compareIds);

  for (const id of sortedUnique) {
    const hero = bundle.heroes[id];
    if (hero && hero.lanePositions[0] === role) {
      return { laneOpponentId: id, source: 'inferred' };
    }
  }

  for (const id of sortedUnique) {
    const hero = bundle.heroes[id];
    if (hero && hero.lanePositions.includes(role)) {
      return { laneOpponentId: id, source: 'inferred' };
    }
  }

  return { laneOpponentId: null, source: null };
}

function defaultNow(): number {
  return Date.now();
}

export function useDraftStore(options: UseDraftStoreOptions): DraftStore {
  const { bundle, initialRole = 'gold', storage: storageBacking } = options;
  const now = options.now ?? defaultNow;

  const validHeroIds = useMemo(
    () => new Set<HeroId>(Object.keys(bundle.heroes)),
    [bundle.heroes],
  );

  const [initial] = useState<{ storage: SafeStorage; state: StoreState }>(
    () => {
      const storage = createSafeStorage(storageBacking);
      const initialValidHeroIds = new Set<HeroId>(Object.keys(bundle.heroes));
      const recentHeroIds = readRecentHeroes(storage);
      const lastMatch = readLastMatch(storage);
      const pendingFeedback = isMatchFeedbackActive(
        lastMatch,
        now(),
        bundle.heroes,
      )
        ? lastMatch
        : null;
      const heroPool = readHeroPool(storage, initialValidHeroIds);
      const telemetryEnabled = readTelemetryEnabled(storage);
      const telemetryEntries = readTelemetryEntries(storage);
      return {
        storage,
        state: {
          phase: 'draft',
          hasRecordedLock: false,
          draft: createEmptyDraft(initialRole),
          undoStack: [],
          selectionCount: 0,
          undoCount: 0,
          recentHeroIds,
          lastMatch,
          pendingFeedback,
          heroPool,
          storageFallback: storage.isFallback(),
          telemetryEnabled,
          telemetryEntries,
        },
      };
    },
  );

  const storage = initial.storage;
  const [state, setState] = useState<StoreState>(initial.state);
  const stateRef = useRef<StoreState>(initial.state);
  const draftStartedAtRef = useRef<number | null>(null);
  const nowRef = useRef<() => number>(now);

  useEffect(() => {
    nowRef.current = now;
  }, [now]);

  useEffect(() => {
    if (draftStartedAtRef.current === null) {
      draftStartedAtRef.current = now();
    }
  }, [now]);

  const commit = useCallback((next: StoreState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const pendingLockedAtMs = state.pendingFeedback?.lockedAtMs ?? null;
  useEffect(() => {
    if (pendingLockedAtMs === null) {
      return;
    }
    const remainingMs = Math.max(
      0,
      MATCH_FEEDBACK_TTL_MS - (nowRef.current() - pendingLockedAtMs),
    );
    const timer = setTimeout(() => {
      const current = stateRef.current;
      if (
        current.pendingFeedback !== null &&
        !isMatchFeedbackActive(
          current.pendingFeedback,
          nowRef.current(),
          bundle.heroes,
        )
      ) {
        commit({
          ...current,
          pendingFeedback: null,
        });
      }
    }, remainingMs);
    return () => {
      clearTimeout(timer);
    };
  }, [bundle.heroes, commit, pendingLockedAtMs]);

  const setRole = useCallback(
    (role: Role) => {
      const current = stateRef.current;
      if (current.phase === 'locked' || current.draft.role === role) {
        return;
      }
      commit({
        ...current,
        draft: { ...current.draft, role },
        undoStack: [...current.undoStack, current.draft],
      });
    },
    [commit],
  );

  const setActiveSlot = useCallback(
    (slot: DraftSlot) => {
      const current = stateRef.current;
      if (
        current.draft.activeSlot.kind === slot.kind &&
        (current.draft.activeSlot.kind === 'hero' ||
          (slot.kind === 'enemy' &&
            current.draft.activeSlot.index === slot.index))
      ) {
        return;
      }
      commit({
        ...current,
        draft: { ...current.draft, activeSlot: slot },
      });
    },
    [commit],
  );

  const selectHeroForActiveSlot = useCallback(
    (heroId: HeroId, selectOptions?: SelectHeroOptions): boolean => {
      const current = stateRef.current;
      if (current.phase === 'locked' || !Object.hasOwn(bundle.heroes, heroId)) {
        return false;
      }

      const { activeSlot } = current.draft;
      const shouldAutoAdvance = selectOptions?.autoAdvance !== false;
      const existingInSlot = getSlotHero(current.draft, activeSlot);

      if (existingInSlot === heroId) {
        if (shouldAutoAdvance) {
          const nextActiveSlot = findNextEmptySlot(current.draft, activeSlot);
          commit({
            ...current,
            draft: { ...current.draft, activeSlot: nextActiveSlot },
          });
        }
        return true;
      }

      let nextDraft: DraftSnapshot;
      if (activeSlot.kind === 'hero') {
        if (current.draft.enemies.includes(heroId)) {
          return false;
        }
        nextDraft = {
          ...current.draft,
          heroId,
        };
      } else {
        if (current.draft.heroId === heroId) {
          return false;
        }
        const duplicateInOtherEnemy = current.draft.enemies.some(
          (id, idx) => idx !== activeSlot.index && id === heroId,
        );
        if (duplicateInOtherEnemy) {
          return false;
        }
        const replacedEnemyId = current.draft.enemies[activeSlot.index];
        const nextExplicit =
          replacedEnemyId !== null &&
          replacedEnemyId === current.draft.explicitLaneOpponentId
            ? null
            : current.draft.explicitLaneOpponentId;
        nextDraft = {
          ...current.draft,
          enemies: withEnemySlot(current.draft.enemies, activeSlot.index, heroId),
          explicitLaneOpponentId: nextExplicit,
        };
      }

      const nextActiveSlot = shouldAutoAdvance
        ? findNextEmptySlot(nextDraft, activeSlot)
        : activeSlot;
      nextDraft = { ...nextDraft, activeSlot: nextActiveSlot };

      const recentHeroIds = pushRecentHero(storage, heroId);
      commit({
        ...current,
        draft: nextDraft,
        undoStack: [...current.undoStack, current.draft],
        selectionCount: current.selectionCount + 1,
        recentHeroIds,
        storageFallback: storage.isFallback(),
      });
      return true;
    },
    [bundle, commit, storage],
  );

  const clearSlot = useCallback(
    (slot: DraftSlot) => {
      const current = stateRef.current;
      if (current.phase === 'locked') {
        return;
      }

      const existing = getSlotHero(current.draft, slot);
      if (existing === null) {
        commit({
          ...current,
          draft: { ...current.draft, activeSlot: slot },
        });
        return;
      }

      commit({
        ...current,
        draft: clearDraftSlot(current.draft, slot, existing),
        undoStack: [...current.undoStack, current.draft],
      });
    },
    [commit],
  );

  const popPreviousSlot = useCallback((): boolean => {
    const current = stateRef.current;
    if (current.phase === 'locked') {
      return false;
    }

    const target = findPreviousFilledSlot(current.draft, current.draft.activeSlot);
    if (target === null) {
      return false;
    }

    const existing = getSlotHero(current.draft, target);
    commit({
      ...current,
      draft: clearDraftSlot(current.draft, target, existing),
      undoStack: [...current.undoStack, current.draft],
      undoCount: current.undoCount + 1,
    });
    return true;
  }, [commit]);

  const undo = useCallback((): boolean => {
    const current = stateRef.current;
    if (current.phase === 'locked' || current.undoStack.length === 0) {
      return false;
    }

    const prior = current.undoStack[current.undoStack.length - 1];
    if (!prior) {
      return false;
    }

    commit({
      ...current,
      draft: prior,
      undoStack: current.undoStack.slice(0, -1),
      undoCount: current.undoCount + 1,
    });
    return true;
  }, [commit]);

  const toggleLaneOpponent = useCallback(
    (enemyHeroId: HeroId) => {
      const current = stateRef.current;
      if (
        current.phase === 'locked' ||
        !current.draft.enemies.includes(enemyHeroId)
      ) {
        return;
      }

      const nextExplicit =
        current.draft.explicitLaneOpponentId === enemyHeroId
          ? null
          : enemyHeroId;

      commit({
        ...current,
        draft: { ...current.draft, explicitLaneOpponentId: nextExplicit },
        undoStack: [...current.undoStack, current.draft],
      });
    },
    [commit],
  );

  const lockBlueprint = useCallback((): boolean => {
    const current = stateRef.current;
    if (current.phase !== 'draft' || current.draft.heroId === null) {
      return false;
    }

    const nowMs = now();
    const startedAt = draftStartedAtRef.current ?? nowMs;
    const lockDurationMs = Math.max(0, Math.round(nowMs - startedAt));
    const nextLastMatch: LastMatchRecord = {
      heroId: current.draft.heroId,
      role: current.draft.role,
      lockedAtMs: nowMs,
    };

    storage.setItem(LAST_MATCH_KEY, JSON.stringify(nextLastMatch));
    const nextTelemetryEntries = current.hasRecordedLock
      ? current.telemetryEntries
      : recordTelemetryLock(storage, {
          nowMs,
          mode: 'fast',
          lockDurationMs,
          selectionCount: current.selectionCount,
          undoCount: current.undoCount,
          exportedPng: false,
        });

    commit({
      ...current,
      phase: 'locked',
      hasRecordedLock: true,
      lastMatch: nextLastMatch,
      pendingFeedback: null,
      telemetryEntries: nextTelemetryEntries,
      storageFallback: storage.isFallback(),
    });
    return true;
  }, [commit, now, storage]);

  const unlockDraft = useCallback(() => {
    const current = stateRef.current;
    if (current.phase !== 'locked') {
      return;
    }
    commit({
      ...current,
      phase: 'draft',
    });
  }, [commit]);

  const resetDraft = useCallback(() => {
    const current = stateRef.current;
    draftStartedAtRef.current = now();
    commit({
      ...current,
      phase: 'draft',
      hasRecordedLock: false,
      draft: createEmptyDraft(initialRole),
      undoStack: [],
      selectionCount: 0,
      undoCount: 0,
    });
  }, [commit, initialRole, now]);

  const setHeroPoolTier = useCallback(
    (heroId: HeroId, tier: HeroPoolTier | null) => {
      const current = stateRef.current;
      const nextPool = setPoolTier(current.heroPool, heroId, tier, validHeroIds);
      if (nextPool === current.heroPool) {
        return;
      }
      writeHeroPool(storage, nextPool);
      commit({
        ...current,
        heroPool: nextPool,
        storageFallback: storage.isFallback(),
      });
    },
    [commit, storage, validHeroIds],
  );

  const replaceHeroPool = useCallback(
    (nextPool: HeroPoolMap) => {
      const sanitized = sanitizeHeroPool(
        { version: 1, entries: nextPool },
        validHeroIds,
      );
      const current = stateRef.current;
      writeHeroPool(storage, sanitized);
      commit({
        ...current,
        heroPool: sanitized,
        storageFallback: storage.isFallback(),
      });
    },
    [commit, storage, validHeroIds],
  );

  const adjustHeroPoolWlDelta = useCallback(
    (heroId: HeroId, delta: number) => {
      const current = stateRef.current;
      const nextPool = adjustPoolWlDelta(
        current.heroPool,
        heroId,
        delta,
        validHeroIds,
      );
      if (nextPool === current.heroPool) {
        return;
      }
      writeHeroPool(storage, nextPool);
      commit({
        ...current,
        heroPool: nextPool,
        storageFallback: storage.isFallback(),
      });
    },
    [commit, storage, validHeroIds],
  );

  const recordMatchFeedback = useCallback(
    (outcome: MatchOutcome): boolean => {
      const current = stateRef.current;
      const pending = current.pendingFeedback;
      if (
        pending === null ||
        !isMatchFeedbackActive(pending, now(), bundle.heroes)
      ) {
        if (pending !== null) {
          commit({
            ...current,
            pendingFeedback: null,
          });
        }
        return false;
      }

      const delta = outcome === 'win' ? WL_DELTA_STEP : -WL_DELTA_STEP;
      const nextPool = adjustPoolWlDelta(
        current.heroPool,
        pending.heroId,
        delta,
        validHeroIds,
      );
      if (nextPool !== current.heroPool) {
        writeHeroPool(storage, nextPool);
      }
      storage.removeItem(LAST_MATCH_KEY);
      commit({
        ...current,
        heroPool: nextPool,
        lastMatch: null,
        pendingFeedback: null,
        storageFallback: storage.isFallback(),
      });
      return true;
    },
    [bundle.heroes, commit, now, storage, validHeroIds],
  );

  const dismissMatchFeedback = useCallback(() => {
    const current = stateRef.current;
    if (current.pendingFeedback === null && current.lastMatch === null) {
      return;
    }
    storage.removeItem(LAST_MATCH_KEY);
    commit({
      ...current,
      lastMatch: null,
      pendingFeedback: null,
      storageFallback: storage.isFallback(),
    });
  }, [commit, storage]);

  const setTelemetryEnabled = useCallback(
    (enabled: boolean) => {
      const current = stateRef.current;
      writeTelemetryEnabled(storage, enabled);
      commit({
        ...current,
        telemetryEnabled: enabled,
        storageFallback: storage.isFallback(),
      });
    },
    [commit, storage],
  );

  const markExportedPng = useCallback((): boolean => {
    const current = stateRef.current;
    if (
      current.phase !== 'locked' ||
      !current.hasRecordedLock ||
      !current.telemetryEnabled
    ) {
      return false;
    }

    const latestBefore = current.telemetryEntries[current.telemetryEntries.length - 1];
    const nextTelemetryEntries = markLatestTelemetryLockExportedPng(storage);
    const latestAfter = nextTelemetryEntries[nextTelemetryEntries.length - 1];
    const changed =
      latestBefore !== undefined &&
      latestAfter !== undefined &&
      !latestBefore.exportedPng &&
      latestAfter.exportedPng;

    commit({
      ...current,
      telemetryEntries: nextTelemetryEntries,
      storageFallback: storage.isFallback(),
    });
    return changed;
  }, [commit, storage]);

  const exportTelemetry = useCallback((): string => {
    return exportTelemetryJson(stateRef.current.telemetryEntries);
  }, []);

  const enemyIds = useMemo(
    () => deriveEnemyIds(state.draft.enemies),
    [state.draft.enemies],
  );

  const laneOpponent = useMemo(
    () =>
      resolveLaneOpponent(
        state.draft.role,
        enemyIds,
        state.draft.explicitLaneOpponentId,
        bundle,
      ),
    [state.draft.role, enemyIds, state.draft.explicitLaneOpponentId, bundle],
  );

  return {
    phase: state.phase,
    role: state.draft.role,
    heroId: state.draft.heroId,
    enemies: state.draft.enemies,
    enemyIds,
    explicitLaneOpponentId: state.draft.explicitLaneOpponentId,
    laneOpponentId: laneOpponent.laneOpponentId,
    laneOpponentSource: laneOpponent.source,
    activeSlot: state.draft.activeSlot,
    canUndo: state.undoStack.length > 0,
    selectionCount: state.selectionCount,
    undoCount: state.undoCount,
    recentHeroIds: state.recentHeroIds,
    lastMatch: state.lastMatch,
    pendingFeedback: state.pendingFeedback,
    heroPool: state.heroPool,
    storageFallback: state.storageFallback,
    telemetryEnabled: state.telemetryEnabled,
    telemetryEntries: state.telemetryEntries,
    setRole,
    setActiveSlot,
    selectHeroForActiveSlot,
    clearSlot,
    popPreviousSlot,
    undo,
    toggleLaneOpponent,
    lockBlueprint,
    unlockDraft,
    resetDraft,
    setHeroPoolTier,
    replaceHeroPool,
    adjustHeroPoolWlDelta,
    recordMatchFeedback,
    dismissMatchFeedback,
    setTelemetryEnabled,
    markExportedPng,
    exportTelemetry,
  };
}
