# 18 — Mobile Touch-First Bottom Sheet (`v1.0-web-05`)

* **Type:** AFK
* **Branch:** `feat/18-mobile-bottom-sheet` (merge `--no-ff` into `integration/v1.0-web`)
* **User stories / requirements:** FR-5 (Mobile `<768px` bottom-sheet picker), PRD §5 (Mobile Touch-First Flow), NFR-3 (`390px+`, `>=44×44px` minimum tap targets)

## What to build

Add the `<768px` mobile bottom-sheet hero picker without triggering the OS keyboard automatically on open. Include a top search input, class tabs (`All | Tank | Fighter | Assassin | Mage | MM | Support`) derived deterministically from `HeroEntry.archetypeId` prefix (no `HeroEntry` schema change), a Top-10 Meta/Recent quick-tap strip (`mahoraga_recent_v1` LRU first, backfilled from static `heroes.json` `pickPriority`), and a `48×48px` hero grid with `>=44×44px` minimum tap targets throughout.

## Owned files

- `apps/web/src/search/heroClass.ts`
- `apps/web/src/search/__tests__/heroClass.test.ts`
- `apps/web/src/components/MobileBottomSheet.tsx`
- `apps/web/src/components/__tests__/mobileBottomSheet.test.tsx`
- `apps/web/src/styles/mobile.css`
- `apps/web/src/App.tsx`

## Acceptance criteria

- [ ] Under `<768px`, tapping any hero slot opens the bottom sheet **without** calling focus on the search input (no auto-keyboard trap); tapping the search input focuses it explicitly.
- [ ] Class tabs (`All | Tank | Fighter | Assassin | Mage | MM | Support`) map every `ArchetypeId` deterministically by prefix (`tank_*`, `fighter_*`, `assassin_*`, `mage_*`, `mm_*`, `support_*`) with zero changes to `packages/data/types.ts` or `schemas.ts`.
- [ ] Top-10 Meta/Recent strip orders `mahoraga_recent_v1` LRU IDs first, deduplicated and backfilled up to 10 heroes from `pickPriority` DESC (lexical `id` ASC tie-break), with zero Rone API dependency.
- [ ] Hero grid renders `48×48px` clean-room SVG badge tiles; all interactive controls on mobile carry `>=44×44px` tap targets.
- [ ] `heroClass.test.ts` and `mobileBottomSheet.test.tsx` (`@testing-library/react` + `jsdom`) pass, plus `tsc --noEmit` (all 4 configs), `eslint .`, `vitest run --maxWorkers=2`, Verifier, and Judge.

## Blocked by

- `issues/17-desktop-fast-mode-ui.md`
