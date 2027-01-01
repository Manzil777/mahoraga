# 22 — Pool Code `#pool=` Share/Load & Overwrite Modal (`v1.1-03c`)

* **Type:** AFK
* **Branch:** `feat/22-pool-code-share-modal` (merge `--no-ff` into `integration/v1.1-web`)
* **User stories / requirements:** FR-7, PRD Sections 3, 6, 7.2, 11C, `issues/decisions.md` (v1.1-web rulings)

## What to build

Extract zero-dependency `packages/data/poolCodecPure.ts` (`@mahoraga/data/poolCodecPure`) and refactor `packages/data/poolCodec.ts` to delegate to it while retaining `PoolPayloadSchema` validation. Build `#pool=` Base64URL share/load controls and an accessible overwrite confirmation modal in `apps/web` reusing the shared `useModalFocusTrap` hook.

## Owned files

- `packages/data/poolCodecPure.ts` (new)
- `packages/data/poolCodec.ts`
- `packages/data/package.json` (add `./poolCodecPure` export)
- `packages/data/__tests__/poolCodec.test.ts` (parity tests incl. hostile & malformed inputs)
- `apps/web/src/store/poolHash.ts` (new)
- `apps/web/src/components/PoolShareControls.tsx` (new)
- `apps/web/src/components/PoolOverwriteModal.tsx` (new)
- `apps/web/src/components/__tests__/poolShare.test.tsx` (new)
- `apps/web/src/store/heroPool.ts` (merge/diff helpers)
- `apps/web/src/store/useDraftStore.ts`
- `apps/web/src/App.tsx`
- `apps/web/src/styles/desktop.css`
- `apps/web/src/styles/mobile.css`
- `apps/web/src/components/__tests__/desktopFastMode.test.tsx` (narrow `'#pool='` negative assertion)

## Acceptance criteria

- [ ] `packages/data/poolCodecPure.ts` has zero `zod` imports and enforces the full PRD §7.2 security contract (`^[A-Za-z0-9_-]+$`, `length <= 5464`, `length % 4 !== 1`, `bytes.byteLength <= 4096` pre-UTF-8, fatal UTF-8, forbidden prototype keys at any depth, closed v1 schema, required `validHeroIds`).
- [ ] `packages/data/poolCodec.ts` wraps `poolCodecPure.ts` and retains `PoolPayloadSchema.safeParse`; `poolCodec.test.ts` verifies exact parity across valid, boundary, hostile, and malformed inputs.
- [ ] Generated `#pool=` links **omit `wlDelta`** while decoding still accepts valid incoming `wlDelta` values.
- [ ] Pool equality ignores `wlDelta` (compares hero membership & tiers only). On overwrite, a missing incoming `wlDelta` never erases a local `wlDelta` for any retained hero.
- [ ] Test explicitly verifies generating a `#pool=` link from a pool with `wlDelta` values and opening it on the same pool produces **no modal** and **no data change**.
- [ ] Differing incoming `#pool=` on a non-empty local pool opens `PoolOverwriteModal` (`role="dialog" aria-modal="true"`, shared `useModalFocusTrap`, blocks global `/`, `L`, `Ctrl+Z`, `Ctrl+Enter`, closes on `Escape`/Cancel, cleans hash via `history.replaceState`). Empty local pool applies cleanly without modal.
- [ ] Malformed `#pool=` leaves local pool intact, cleans/ignores the hash without opening the overwrite modal, and displays a non-blocking error banner naming the `PoolDecodeErrorCode`.
- [ ] Zero new npm packages, `packages/engine` untouched, `apps/web/dist/` has zero `zod`, `safeParse`, or `CC BY-SA`.
- [ ] `typecheck`, `eslint .`, `vitest run --maxWorkers=2`, `@mahoraga/web build`, zero-`zod` dist audit, fresh-context Verifier, and Judge pass before `--no-ff` merge into `integration/v1.1-web`.

## Blocked by

- `chore/hygiene-pass` (`useModalFocusTrap`)
- `issues/20-hero-pool-and-search-boost.md`
