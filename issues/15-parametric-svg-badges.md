# 15 — Clean-Room Parametric SVG Badges (`v1.0-web-02`)

* **Type:** AFK
* **Branch:** `feat/15-parametric-svg-badges` (merge `--no-ff` into `integration/v1.0-web`)
* **User stories / requirements:** FR-9 (asset validation gate), NFR-2 (`<40 KB` raw SVG size), NFR-4 (zero Moonton copyrighted art)

## What to build

Create `apps/web/src/graphics/svgBadges.ts` to render deterministic, clean-room parametric SVG monogram badges for heroes, roles/classes, and archetypes without embedding or redistributing Moonton artwork or external URLs. Verify raw file size stays strictly under `40 * 1024` bytes (`40 KB`) and passes `validate_bundle.ts`'s `--with-assets` check against a valid temp-dir synthetic bundle while the 8 real JSON files remain absent.

## Owned files

- `apps/web/src/graphics/svgBadges.ts`
- `apps/web/src/graphics/__tests__/svgBadges.test.ts`
- `scripts/__tests__/pipeline.test.ts` (optional temp-dir `--with-assets` assertion only if not already covered cleanly)

## Acceptance criteria

- [ ] `apps/web/src/graphics/svgBadges.ts` raw file size is strictly `< 40960` bytes (`40 * 1024`).
- [ ] Output is deterministic for the same hero/slug/archetype input, valid SVG markup, and contains zero `<image>` tags, zero external `href`/`src` URLs, and zero Moonton copyrighted art.
- [ ] Vitest test calls `validateBundle(tempSyntheticDataDir, { phase: 'v1.0', withAssets: true, svgAssetPath: resolve('apps/web/src/graphics/svgBadges.ts'), ... })` and asserts `ok: true` and `errors: []`.
- [ ] Running `mise exec -- pnpm exec tsx scripts/validate_bundle.ts --phase=v1.0 --with-assets` against the repo exits `1` with **only** the 8 missing JSON file errors, `0` `assets:` errors, and no `skipped:` notice for `svgBadges.ts`.
- [ ] `tsc --noEmit` (all 4 configs), `eslint .`, `vitest run --maxWorkers=2`, Verifier, and Judge pass.

## Blocked by

- `issues/14-web-scaffold-fonts-pwa.md`
