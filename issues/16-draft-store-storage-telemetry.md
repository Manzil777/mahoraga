# 16 — Draft Store, Storage Fallback, LRU & Opt-In Telemetry (`v1.0-web-03`)

* **Type:** AFK
* **Branch:** `feat/16-draft-store-storage-telemetry` (merge `--no-ff` into `integration/v1.0-web`)
* **User stories / requirements:** FR-5, PRD §3 (Opt-In Local Playtest Telemetry), PRD §5 (`mahoraga_recent_v1`, undo, explicit lock), NFR-3 (`localStorage` `try/catch` fallback)

## What to build

Implement `useDraftStore.ts` plus small storage and telemetry modules to manage active Fast Mode draft state (selected role, your hero, up to 5 enemies, explicit or inferred `laneOpponentId`, active slot focus, undo stack, explicit lock transition to Blueprint Card), `mahoraga_recent_v1` LRU persistence, `try/catch`-guarded `localStorage` access with graceful in-memory fallback and non-blocking banner state, and opt-in local playtest telemetry (default `false`, never transmitted automatically, local-only JSON export).

## Owned files

- `apps/web/src/store/storage.ts`
- `apps/web/src/store/telemetry.ts`
- `apps/web/src/store/useDraftStore.ts`
- `apps/web/src/store/__tests__/draftStore.test.ts`

## Acceptance criteria

- [ ] Every `localStorage` read/write is wrapped in `try/catch` (`QuotaExceededError` and `SecurityError`); on failure, state degrades cleanly to in-memory storage and sets a non-blocking `storageFallback` banner flag without throwing.
- [ ] Undo stack supports `Backspace` (pop previous slot on empty input) and `Ctrl+Z` undo, restoring prior draft state accurately and incrementing `undoCount`.
- [ ] Explicit lock (`lockBlueprint`) transitions Live Draft -> Frozen Blueprint Card and records `lastMatch` / telemetry only on explicit lock, never on transient typing or selection.
- [ ] `mahoraga_recent_v1` maintains a deduplicated, bounded LRU list of recently selected hero IDs.
- [ ] Local Playtest Telemetry defaults to `false`, stores per-lock entries strictly as `{ dayBucket: 'YYYY-MM-DD', mode: 'fast', lockDurationMs, selectionCount, undoCount, exportedPng: false }` (UTC date only, no timestamp), never sends network requests, supports exact `undoCount / selectionCount` calculation, and provides a local-only JSON export serializer.
- [ ] Unit tests (injectable storage + `@testing-library/react` / `jsdom` hook tests) pass, plus `tsc --noEmit` (all 4 configs), `eslint .`, `vitest run --maxWorkers=2`, Verifier, and Judge.

## Blocked by

- `issues/14-web-scaffold-fonts-pwa.md`
