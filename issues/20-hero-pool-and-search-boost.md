# 20 — Hero Pool & Autocomplete Boost (`v1.1-03a`)

* **Type:** AFK
* **Branch:** `feat/20-hero-pool-and-search-boost` (merge `--no-ff` into `integration/v1.1-web`)
* **User stories / requirements:** FR-6, NFR-3, PRD Sections 3, 5, 6

## What to build

Add zero-login `localStorage` Hero Pool management (`mahoraga_hero_pool_v1`) supporting tiers `Main / Comfort / Unfamiliar / Muted` and bounded `wlDelta` (`±0.03` steps, clamped to `[-0.15, +0.15]`), pool tier chips on desktop picker match rows and draft slot chips, and `getBoostHook` wiring into `apps/web/src/search/heroSearch.ts` (without changing `heroSearch.ts` ranking semantics for empty pools or enemy slots).

## Owned files

- `apps/web/src/store/storage.ts`
- `apps/web/src/store/heroPool.ts` (new)
- `apps/web/src/store/__tests__/heroPool.test.ts` (new)
- `apps/web/src/store/useDraftStore.ts`
- `apps/web/src/components/HeroPoolPanel.tsx` (new)
- `apps/web/src/components/HeroPicker.tsx`
- `apps/web/src/App.tsx`
- `apps/web/src/styles/desktop.css`
- `apps/web/src/styles/mobile.css`

## Acceptance criteria

- [ ] Persists Hero Pool at `mahoraga_hero_pool_v1` through `createSafeStorage` (`try/catch`, degrading to in-memory with `.storage-banner` on `QuotaExceededError` / `SecurityError`).
- [ ] Rejects invalid JSON, non-object roots, forbidden prototype keys (`__proto__`, `constructor`, `prototype`), unknown hero IDs (using `Object.hasOwn`), invalid tiers, and non-finite `wlDelta`; clamps finite `wlDelta` to `[-0.15, +0.15]`.
- [ ] UI allows setting/clearing `Main / Comfort / Unfamiliar / Muted` per hero inside a compact collapsible/accessible Hero Pool panel (`44×44px` tap targets on mobile) and renders a concise pool tier chip on `HeroPicker` match rows and filled slots.
- [ ] `HeroPicker` wires `getBoostHook` strictly from `heroPool` (`isMain: entry.tier === 'main'`, `wlDelta: entry.wlDelta`). Empty pool produces bit-for-bit identical `rankHeroes` ordering; `enemy` slots ignore pool boosts.
- [ ] Zero new npm packages, `packages/engine` untouched, zero `zod`/`safeParse`/`CC BY-SA` in `apps/web/dist/`.
- [ ] `typecheck`, `eslint .`, `vitest run --maxWorkers=2`, `@mahoraga/web build`, zero-`zod` dist audit, fresh-context Verifier, and Judge pass before `--no-ff` merge into `integration/v1.1-web`.

## Blocked by

- `chore/hygiene-pass`
