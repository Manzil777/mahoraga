# 13 — Drift Detection Core & Fixture-Tested `--phase=v1.1` Gate (`v1.1-02`)

* **Type:** AFK
* **Branch:** `feat/13-v1-1-drift-core` (merge `--no-ff` into `integration/v1.1-core`)
* **User stories / requirements:** FR-9 (v1.1), NFR-4 (CC BY-SA isolation), PRD Sections 3, 6, 10 & 11C

## What to build

Implement the offline, fixture-tested v1.1 drift pipeline in `scripts/sync_data.ts` and extend `scripts/validate_bundle.ts` to support `--phase=v1.1`, with full test coverage in `scripts/__tests__/pipeline.test.ts`. No live network calls, no new packages, and no `.github/workflows/` live CI file yet (deferred to `v1.1-05`). Strictly enforce CC BY-SA isolation: keep raw/hash caches in gitignored `scripts/.drift_cache/` and emit only IDs, SHA-256 tooltip hashes, upstream URLs, and `filesToReview` in drift reports — never raw tooltip prose.

## Acceptance criteria

- [ ] `scripts/sync_data.ts` exports `normalizeTooltip(raw)`, `hashTooltip(raw)`, and `syncV11DriftCache(options)` (using injectable loader or local fixture files — zero network calls in code or tests).
- [ ] `normalizeTooltip(raw)` strips HTML/Markdown, applies NFKC normalization, lowercases, strips punctuation except `% + - /`, collapses whitespace, and trims; `hashTooltip(raw)` returns lowercase SHA-256 hex via `node:crypto`.
- [ ] `syncV11DriftCache` treats `--phase=v1.0` as a no-op, writes `items_raw.json` and `heroes_raw.json` (hash-and-link metadata only, never storing raw tooltip prose) into the configured cache dir for `--phase=v1.1`, and preserves the previous last known-good cache files when the loader fails or returns invalid data.
- [ ] `scripts/validate_bundle.ts` keeps `--phase=v1.0` behavior unchanged and adds `--phase=v1.1` (plus optional `driftCacheDir` / `--drift-cache-dir`), running all v1.0 checks, comparing `raw.tooltipHash` vs `items_tags.json` `verifiedTooltipHash`, and running symmetric reverse checks (`upstreamHeroes \ curatedHeroes`, `curatedHeroes \ upstreamHeroes`, `upstreamItems \ curatedItemTags`, `curatedItemTags \ upstreamItems`).
- [ ] Exposes structured `driftIssues` (IDs, old/new SHA-256 hashes, `upstreamUrl`, `filesToReview`) and `formatDriftIssueMarkdown(issues)`; fails loudly (`ok: false`, non-zero CLI exit) on missing/invalid cache, tooltip hash drift, or ID mismatches, while ignoring formatting-only tooltip differences that normalize to the same hash.
- [ ] CC BY-SA isolation test confirms a sentinel prose string inside an upstream fixture's `rawTooltip` never appears anywhere in the cache files, `validateBundle` result, `formatDriftIssueMarkdown` output, or CLI stdout/stderr.
- [ ] Zero new packages, zero network calls, zero `apps/web` or `v1.1-03`/`04`/`05` work, and `tsc` × 2, `eslint .`, `vitest run --maxWorkers=2`, fresh-context Verifier, and Judge pass before `--no-ff` merge into `integration/v1.1-core`.

## Blocked by

- Track A (`chore/polish-engine-validator`, merged into `main`)
