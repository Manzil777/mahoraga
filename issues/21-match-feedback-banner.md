# 21 — Match Feedback 1-Tap Banner & 2h TTL (`v1.1-03b`)

* **Type:** AFK
* **Branch:** `feat/21-match-feedback-banner` (merge `--no-ff` into `integration/v1.1-web`)
* **User stories / requirements:** FR-6, PRD Sections 3, 5, 6, 11C, `issues/decisions.md` (v1.1-web rulings)

## What to build

Add the dismissible 1-tap `Last match (<Hero>): [Win] [Loss] [×]` top banner driven by `lastMatch` (`mahoraga_last_match_v1`, persisted strictly on `[Lock Blueprint]`) with an exact `2h` (`7_200_000 ms`) TTL. Applying `[Win]` / `[Loss]` adjusts the hero's `wlDelta` by `±0.03` (clamped to `[-0.15, +0.15]`), auto-adding unpooled heroes as tier `'comfort'` and preserving existing tiers (including `'muted'`).

## Owned files

- `apps/web/src/components/MatchFeedbackBanner.tsx` (new)
- `apps/web/src/store/__tests__/matchFeedback.test.ts` (new)
- `apps/web/src/store/heroPool.ts` (match outcome helper if needed)
- `apps/web/src/store/useDraftStore.ts`
- `apps/web/src/App.tsx`
- `apps/web/src/styles/desktop.css`
- `apps/web/src/styles/mobile.css`
- `apps/web/src/components/__tests__/desktopFastMode.test.tsx` (narrow `'Win/Loss'` negative assertion only if triggered)

## Acceptance criteria

- [ ] `lastMatch` is written only on `lockBlueprint()`, never on typing or transient draft changes.
- [ ] Banner renders only when `lastMatch` references a valid hero in `bundle.heroes` and `0 <= now() - lastMatch.lockedAtMs < 7_200_000` (future/skewed timestamps and `>= 2h` are hidden/expired).
- [ ] Banner never steals focus (`no autoFocus`) and does not intercept `/`, `1`–`4`, `Backspace`, `Ctrl+Z`, `Ctrl+Enter`, or `L`.
- [ ] Only a `[Win]` or `[Loss]` tap may auto-add an unpooled hero (tier `'comfort'`, `wlDelta = +0.03` or `-0.03`). Existing pooled heroes keep their exact tier (`muted` stays `muted`) and only update `wlDelta` clamped to `[-0.15, +0.15]`.
- [ ] Clicking `[×]` clears `lastMatch` and leaves `mahoraga_hero_pool_v1` completely unchanged (does not auto-add).
- [ ] `apps/web/src/store/__tests__/matchFeedback.test.ts` uses `vi.useFakeTimers()` verifying `119m59s` (`7_199_000ms`) visible vs. `120m01s` (`7_201_000ms`) expired, future-timestamp rejection, `±0.03` clamping, `×` leaving pool unchanged, `muted` staying `muted`, and lock-only persistence.
- [ ] Zero new npm packages, `packages/engine` untouched, zero `zod`/`safeParse`/`CC BY-SA` in `apps/web/dist/`.
- [ ] `typecheck`, `eslint .`, `vitest run --maxWorkers=2`, `@mahoraga/web build`, zero-`zod` dist audit, fresh-context Verifier, and Judge pass before `--no-ff` merge into `integration/v1.1-web`.

## Blocked by

- `issues/20-hero-pool-and-search-boost.md`
