# 19 — Playwright E2E Suite: Fast Mode, Mobile & Offline PWA (`v1.0-web-06`)

* **Type:** HITL
* **Branch:** `test/19-playwright-e2e-suite` (merge `--no-ff` into `integration/v1.0-web`)
* **User stories / requirements:** PRD §11.C (Playwright E2E), FR-5, NFR-2 (offline cold reload + `registerType: 'prompt'` update pill), NFR-3 (`>=44×44px` + storage fallback)

## What to build

Add Playwright E2E tests running Chromium against the production `apps/web` build served via `vite preview` on `localhost` only (never `--host`). Cover desktop keystroke budgets (`1280×800`), mobile bottom-sheet ergonomics (`390×844`), `localStorage` failure fallback banner, offline service-worker cold reload, and simulated SW patch-bump update pill without mid-draft reload.

> **Synthetic-fixture caveat:** E2E tests on synthetic fixtures verify picker mechanics, keystroke math on a synthetic 5-way `ka` collision, mobile ergonomics, storage fallback, and offline/SW behavior. Real 134-hero alias collision rates, live playtest cohort gates (`5–10` players, `>=5` ranked games, `<6s` median lock, `<10%` undo error rate), and production CDN headers remain gated on Track C real Patch `2.2.38` data and hosting.

## Owned files

- `apps/web/playwright.config.ts`
- `apps/web/e2e/fast-mode.spec.ts`
- `apps/web/e2e/mobile-sheet.spec.ts`
- `apps/web/e2e/pwa-offline.spec.ts`

## Acceptance criteria

- [ ] Chromium only, `PLAYWRIGHT_BROWSERS_PATH=0` (per `AGENTS.md`, or approved repo-local path added to `.gitignore` and `eslint.config.mjs`), never `--with-deps`. If Chromium fails to launch on Arch (Omarchy) due to missing shared libraries, report the missing `.so` libraries and stop—never run `pacman`.
- [ ] `1280×800` desktop E2E verifies clean 6-hero lock in `<=26` keystrokes and synthetic `ka` -> `[1]–[4]` collision + wrong pick + `Backspace`/`Ctrl+Z` recovery in `<=32` keystrokes, asserting the Blueprint Card renders with NFR-4 attribution and synthetic-data banner.
- [ ] `390×844` mobile E2E verifies bottom sheet opens with search input unfocused (no auto-keyboard trap), class tabs / Top-10 strip / `48×48px` grid work, and interactive targets measure `>=44×44px` via bounding boxes.
- [ ] Storage-error E2E injects throwing `localStorage` (`SecurityError` / `QuotaExceededError`) and verifies the non-blocking fallback banner renders and drafting still completes.
- [ ] Offline SW cold-reload E2E loads built app online, waits for SW activation, toggles context offline, reloads cold, and verifies full render + deterministic build computation with zero failed network requests.
- [ ] Update-pill E2E simulates a waiting SW update during an active draft, verifies the quiet update pill appears without reloading or wiping draft state mid-draft, and confirms clicking `[Reload]` activates the update.
- [ ] `tsc --noEmit` (all 4 configs), `eslint .`, `vitest run --maxWorkers=2`, Playwright E2E suite, Verifier, and Judge pass.

## Blocked by

- `issues/18-mobile-bottom-sheet.md`
- Separate user approval for Playwright Chromium browser download (never `--with-deps`) and confirmation of `PLAYWRIGHT_BROWSERS_PATH`.
