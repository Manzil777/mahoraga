# 24 — v1.1 E2E Retention, Share & Assertion Tightening *(Do Not Start Without Ruling #4)*

* **Type:** AFK (requires per-session Ruling #4 approval for unsandboxed Playwright)
* **Branch:** `test/24-v1-1-e2e-retention-and-share` (merge `--no-ff` into `integration/v1.1-web`)
* **User stories / requirements:** FR-6, FR-7, NFR-2, NFR-3, NFR-4, PRD Section 11C

## What to build

Add Playwright E2E coverage for Hero Pool persistence/boost, 1-tap `Win / Loss` banner (`2h` TTL), `#pool=` share/load & overwrite modal, header popover layout/interactions (Hero Pool & Settings), and offline cold-reload non-tainted `1080×1920` PNG export (verifying PNG `IHDR` dimensions and `exportedPng: true` telemetry). Also apply the two deferred Option D E2E assertion tightenings.

## Owned files

- `apps/web/e2e/retention-share.spec.ts` (new)
- `apps/web/e2e/pwa-offline.spec.ts` (assert `failedRequests === []` on the SW update test)
- `apps/web/e2e/mobile-sheet.spec.ts` (add `assertMinTapTargets` on long-query empty state)

## Acceptance criteria

- [ ] `apps/web/e2e/fast-mode.spec.ts` remains unchanged at `<= 26` clean / `<= 32` recovery keystrokes on an empty pool.
- [ ] Desktop & mobile (`390×844`, `44×44px` tap targets, zero horizontal overflow) E2E cover Hero Pool, 2h banner, `#pool=` identical no-modal / conflict modal / malformed banner, and shortcut suppression while modal is open.
- [ ] Header popover (`Hero Pool`, `Settings`) E2E on desktop and `390×844` mobile cover: floating panels do not change header height or shift the workspace down; panels scroll inside their capped height; only one popover is open at a time; outside click closes the popover; `Escape` closes only the popover leaving draft/query intact and returning focus to `<summary>`; `/` closes the popover and focuses `#hero-search-input` (except from editable controls); `1–4`, `L`, `Ctrl+Z`, and `Ctrl+Enter` are blocked while focus is inside a popover; `Hero Pool` and `Settings` remain side-by-side on one row at `390×844` with panels spanning container width (`left: 0; right: 0`), `>=44×44px` tap targets, and zero horizontal overflow (including with `UpdatePill` rendered); `PoolOverwriteModal` opened via `Load pool code` → `Apply` stacks above Hero Pool and suspends popover outside-click/`Escape` handling so closing the modal leaves Hero Pool open and restores focus to `Apply`.
- [ ] **Accepted reachability ruling (2027-01-01):** `MobileBottomSheet` over an open popover is unreachable by real user input (`.mobile-sheet-backdrop` is `position: fixed; inset: 0; z-index: 50` above `.hero-pool-panel` / `.settings-panel` at `z-index: 40`, and outside `pointerdown` closes an open popover first). Instead, `390×844` touch E2E verifies: (a) with a popover open, one tap on an uncovered draft slot closes the popover and opens `MobileBottomSheet`, and closing the sheet returns focus to that slot chip; (b) `PoolOverwriteModal` opened via `Load pool code` → `Apply` stacks above `Hero Pool`, `Escape`/backdrop closes only the modal, `Hero Pool` stays open, and focus returns to `Apply`.
- [ ] Offline cold-reload PNG export produces a non-empty valid PNG (`IHDR` width `1080`, height `1920`, zero taint, `pageErrors === []`, `failedRequests === []`) and records `exportedPng: true` on the single telemetry lock entry.
- [ ] `pwa-offline.spec.ts` asserts `failedRequests === []` in both tests; `mobile-sheet.spec.ts` asserts `assertMinTapTargets` on all 6 states incl. long-query empty state.
- [ ] Runs using `/opt/google/chrome/chrome` under approved Ruling #4 env guard; leaves zero `/tmp/mahoraga/pwa-e2e-*` directories.

## Blocked by

- `issues/23-share-card-9x16-png.md`
- Per-session Ruling #4 approval for unsandboxed Playwright
