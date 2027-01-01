# 24 — v1.1 E2E Retention, Share & Assertion Tightening *(Do Not Start Without Ruling #4)*

* **Type:** AFK (requires per-session Ruling #4 approval for unsandboxed Playwright)
* **Branch:** `test/24-v1-1-e2e-retention-and-share` (merge `--no-ff` into `integration/v1.1-web`)
* **User stories / requirements:** FR-6, FR-7, NFR-2, NFR-3, NFR-4, PRD Section 11C

## What to build

Add Playwright E2E coverage for Hero Pool persistence/boost, 1-tap `Win / Loss` banner (`2h` TTL), `#pool=` share/load & overwrite modal, and offline cold-reload non-tainted `1080×1920` PNG export (verifying PNG `IHDR` dimensions and `exportedPng: true` telemetry). Also apply the two deferred Option D E2E assertion tightenings.

## Owned files

- `apps/web/e2e/retention-share.spec.ts` (new)
- `apps/web/e2e/pwa-offline.spec.ts` (assert `failedRequests === []` on the SW update test)
- `apps/web/e2e/mobile-sheet.spec.ts` (add `assertMinTapTargets` on long-query empty state)

## Acceptance criteria

- [ ] `apps/web/e2e/fast-mode.spec.ts` remains unchanged at `<= 26` clean / `<= 32` recovery keystrokes on an empty pool.
- [ ] Desktop & mobile (`390×844`, `44×44px` tap targets, zero horizontal overflow) E2E cover Hero Pool, 2h banner, `#pool=` identical no-modal / conflict modal / malformed banner, and shortcut suppression while modal is open.
- [ ] Offline cold-reload PNG export produces a non-empty valid PNG (`IHDR` width `1080`, height `1920`, zero taint, `pageErrors === []`, `failedRequests === []`) and records `exportedPng: true` on the single telemetry lock entry.
- [ ] `pwa-offline.spec.ts` asserts `failedRequests === []` in both tests; `mobile-sheet.spec.ts` asserts `assertMinTapTargets` on all 6 states incl. long-query empty state.
- [ ] Runs using `/opt/google/chrome/chrome` under approved Ruling #4 env guard; leaves zero `/tmp/mahoraga/pwa-e2e-*` directories.

## Blocked by

- `issues/23-share-card-9x16-png.md`
- Per-session Ruling #4 approval for unsandboxed Playwright
