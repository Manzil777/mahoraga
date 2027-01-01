# 23 — Offline 9:16 PNG Share Card (`v1.1-04`)

* **Type:** AFK
* **Branch:** `feat/23-share-card-9x16-png` (merge `--no-ff` into `integration/v1.1-web`)
* **User stories / requirements:** FR-7, NFR-2, NFR-4, PRD Sections 3, 5, 6, 11C, `issues/decisions.md` (v1.1-web rulings)

## What to build

Implement an offline `1080×1920` Canvas 2D PNG Share Card exporter (`apps/web/src/export/renderPng.ts`, optionally lazy-loaded) with `[Save 9:16 PNG]` on locked Blueprint cards, sharing badge geometry and palette from `apps/web/src/graphics/svgBadges.ts` via pure Canvas 2D (`Path2D` / primitives + `ctx.fillText`, keeping UI SVG output unchanged and `svgBadges.ts < 40960` bytes). Await both `document.fonts.ready` and `document.fonts.load()` for every canvas family/weight before drawing. Handle iOS Share Sheet fresh-gesture rules, `NotAllowedError` fallback, quiet `AbortError` no-op, and in-place `exportedPng` telemetry updates.

## Owned files

- `apps/web/src/graphics/svgBadges.ts` (export shared geometry & palette specs while keeping SVG output identical; `< 40960` bytes)
- `apps/web/src/export/renderPng.ts` (new)
- `apps/web/src/export/__tests__/renderPng.test.ts` (new, with explicit Canvas 2D & `Path2D` stubs)
- `apps/web/src/store/telemetry.ts` (`markLatestLockExportedPng`)
- `apps/web/src/store/useDraftStore.ts` (`markExportedPng`)
- `apps/web/src/components/BlueprintCard.tsx`
- `apps/web/src/styles/desktop.css`
- `apps/web/src/styles/mobile.css`
- `apps/web/src/components/__tests__/desktopFastMode.test.tsx` (narrow `'Save 9:16 PNG'` negative assertion)

## Acceptance criteria

- [ ] `svgBadges.ts` exports reusable badge geometry/palette data (`HERO`, `ROLE`, `DAMAGE_CLASS`, `ARCHETYPE`), remains `< 40960` bytes, and produces byte-for-byte identical SVG strings so existing UI badge tests pass unchanged.
- [ ] `renderPng.ts` renders pure Canvas 2D at exact `1080×1920` using `Path2D` / primitive calls + `ctx.fillText` (zero SVG `Image` drawImage, zero external URLs, zero CORS taint) and includes verbatim NFR-4 footer credit (plus synthetic watermark when `isSyntheticBundle` is true).
- [ ] Before drawing any text, awaits `document.fonts.ready` AND `document.fonts.load()` for every font family and weight used on the canvas; unit test explicitly verifies all `document.fonts.load()` promises settle before the first `fillText` call.
- [ ] iOS Share Sheet safety: prepares chunk, fonts, and PNG `Blob`/`File` beforehand (offering a second `"Share"` tap when Share Sheet is supported so `navigator.share()` runs on a fresh user gesture). Handles `NotAllowedError` with desktop download / inline `<img>` data-URL long-press fallback. Treats `AbortError` as a quiet no-op and does **not** mark `exportedPng`.
- [ ] Completed desktop download or resolved `navigator.share()` flips `exportedPng: true` in-place on the active locked telemetry entry without emitting a duplicate lock record.
- [ ] `apps/web/src/export/__tests__/renderPng.test.ts` explicitly stubs Canvas 2D context and `Path2D` in jsdom and tests dimensions, font-load ordering, verbatim NFR-4 footer, deterministic layout (0–5 enemies), desktop download, Share Sheet fresh-gesture flow, `NotAllowedError` fallback, `AbortError` no-op, and `exportedPng` in-place update.
- [ ] Report exact `sw.js` precache URL list after build; zero new npm packages, `packages/engine` untouched, zero `zod`/`safeParse`/`CC BY-SA` in `apps/web/dist/`.
- [ ] `typecheck`, `eslint .`, `vitest run --maxWorkers=2`, `@mahoraga/web build`, zero-`zod` dist audit, fresh-context Verifier, and Judge pass before `--no-ff` merge into `integration/v1.1-web`.

## Blocked by

- `issues/22-pool-code-share-modal.md` (sequential shell/CSS edits)
