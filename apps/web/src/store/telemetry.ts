import type { SafeStorage } from './storage.ts';

export const TELEMETRY_ENABLED_KEY = 'mahoraga_telemetry_enabled_v1';
export const TELEMETRY_ENTRIES_KEY = 'mahoraga_telemetry_entries_v1';

export type TelemetryMode = 'fast' | 'full';

export interface TelemetryEntry {
  dayBucket: string;
  mode: TelemetryMode;
  lockDurationMs: number;
  selectionCount: number;
  undoCount: number;
  exportedPng: boolean;
}

export interface RecordTelemetryLockInput {
  nowMs: number;
  mode?: TelemetryMode;
  lockDurationMs: number;
  selectionCount: number;
  undoCount: number;
  exportedPng?: boolean;
}

export interface TelemetrySummary {
  totalLocks: number;
  totalSelections: number;
  totalUndos: number;
  undoErrorRate: number;
  runsWithUndoRatio: number;
  medianLockDurationMs: number;
}

const UTC_DAY_BUCKET_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidUtcDayBucket(value: unknown): value is string {
  if (typeof value !== 'string' || !UTC_DAY_BUCKET_RE.test(value)) {
    return false;
  }
  const parsed = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(parsed)) {
    return false;
  }
  return new Date(parsed).toISOString().slice(0, 10) === value;
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function toSafeRoundedInt(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

function toSafeTruncInt(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

function getOwn(obj: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(obj, key) ? obj[key] : undefined;
}

function sanitizeEntry(raw: unknown): TelemetryEntry | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }
  const record = raw as Record<string, unknown>;
  const dayBucket = getOwn(record, 'dayBucket');
  const mode = getOwn(record, 'mode');
  const lockDurationMs = getOwn(record, 'lockDurationMs');
  const selectionCount = getOwn(record, 'selectionCount');
  const undoCount = getOwn(record, 'undoCount');
  const exportedPng = getOwn(record, 'exportedPng');

  if (
    !isValidUtcDayBucket(dayBucket) ||
    (mode !== 'fast' && mode !== 'full') ||
    !isNonNegativeFinite(lockDurationMs) ||
    !isNonNegativeFinite(selectionCount) ||
    !isNonNegativeFinite(undoCount) ||
    typeof exportedPng !== 'boolean'
  ) {
    return null;
  }

  return {
    dayBucket,
    mode,
    lockDurationMs,
    selectionCount,
    undoCount,
    exportedPng,
  };
}

export function toUtcDayBucket(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function readTelemetryEnabled(storage: SafeStorage): boolean {
  return storage.getItem(TELEMETRY_ENABLED_KEY) === 'true';
}

export function writeTelemetryEnabled(
  storage: SafeStorage,
  enabled: boolean,
): void {
  storage.setItem(TELEMETRY_ENABLED_KEY, enabled ? 'true' : 'false');
}

export function readTelemetryEntries(storage: SafeStorage): TelemetryEntry[] {
  const raw = storage.getItem(TELEMETRY_ENTRIES_KEY);
  if (raw === null) {
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) {
    return [];
  }

  const entries: TelemetryEntry[] = [];
  for (const item of parsed) {
    const clean = sanitizeEntry(item);
    if (clean !== null) {
      entries.push(clean);
    }
  }
  return entries;
}

export function recordTelemetryLock(
  storage: SafeStorage,
  input: RecordTelemetryLockInput,
): TelemetryEntry[] {
  const current = readTelemetryEntries(storage);
  if (!readTelemetryEnabled(storage)) {
    return current;
  }

  const entry: TelemetryEntry = {
    dayBucket: toUtcDayBucket(input.nowMs),
    mode: input.mode ?? 'fast',
    lockDurationMs: toSafeRoundedInt(input.lockDurationMs),
    selectionCount: toSafeTruncInt(input.selectionCount),
    undoCount: toSafeTruncInt(input.undoCount),
    exportedPng: input.exportedPng ?? false,
  };

  const next = [...current, entry];
  storage.setItem(TELEMETRY_ENTRIES_KEY, JSON.stringify(next));
  return next;
}

export function markLatestTelemetryLockExportedPng(
  storage: SafeStorage,
): TelemetryEntry[] {
  const current = readTelemetryEntries(storage);
  if (!readTelemetryEnabled(storage) || current.length === 0) {
    return current;
  }

  const lastIndex = current.length - 1;
  const latest = current[lastIndex];
  if (!latest || latest.exportedPng) {
    return current;
  }

  const next = [
    ...current.slice(0, lastIndex),
    { ...latest, exportedPng: true },
  ];
  storage.setItem(TELEMETRY_ENTRIES_KEY, JSON.stringify(next));
  return next;
}

export function computeTelemetryUndoRate(
  entries: readonly TelemetryEntry[],
): number {
  let totalSelections = 0;
  let totalUndos = 0;
  for (const entry of entries) {
    totalSelections += entry.selectionCount;
    totalUndos += entry.undoCount;
  }
  return totalSelections === 0 ? 0 : totalUndos / totalSelections;
}

export function computeTelemetrySummary(
  entries: readonly TelemetryEntry[],
): TelemetrySummary {
  const totalLocks = entries.length;
  let totalSelections = 0;
  let totalUndos = 0;
  let runsWithUndo = 0;

  for (const entry of entries) {
    totalSelections += entry.selectionCount;
    totalUndos += entry.undoCount;
    if (entry.undoCount > 0) {
      runsWithUndo += 1;
    }
  }

  const sortedDurations = entries
    .map((entry) => entry.lockDurationMs)
    .sort((a, b) => a - b);

  let medianLockDurationMs = 0;
  if (sortedDurations.length > 0) {
    const mid = Math.floor(sortedDurations.length / 2);
    if (sortedDurations.length % 2 === 1) {
      medianLockDurationMs = sortedDurations[mid] ?? 0;
    } else {
      const lower = sortedDurations[mid - 1] ?? 0;
      const upper = sortedDurations[mid] ?? 0;
      medianLockDurationMs = (lower + upper) / 2;
    }
  }

  return {
    totalLocks,
    totalSelections,
    totalUndos,
    undoErrorRate: totalSelections === 0 ? 0 : totalUndos / totalSelections,
    runsWithUndoRatio: totalLocks === 0 ? 0 : runsWithUndo / totalLocks,
    medianLockDurationMs,
  };
}

export function exportTelemetryJson(entries: readonly TelemetryEntry[]): string {
  return JSON.stringify(
    {
      version: 1,
      summary: computeTelemetrySummary(entries),
      entries,
    },
    null,
    2,
  );
}
