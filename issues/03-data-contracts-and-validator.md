# 03 — Pure Data Contracts, Closed Schemas, `DATA_TODO.md` & Offline `--phase=v1.0` Validator

* **Type:** AFK
* **Branch:** `feat/03-data-contracts-validator`
* **User stories / requirements:** FR-9 (`--phase=v1.0`), PRD Sections 7.1–7.2 & 10, `issues/decisions.md` rulings #1–#4, #6, #9, #14

## What to build

Deliver the complete data seam shared by the engine and validation pipeline: zero-runtime-import TypeScript contracts (`EngineInput`, `DataBundle` including `itemAffinity`, `BuildOutput`, `ThreatRulesOutput`, `ItemCraftTier`, `ThreatTier`, `RulesBundle`), strict closed Zod schemas with `ItemFlagSchema` as the single source of truth, `docs/DATA_TODO.md` enumerating every real dataset file and field required from the user, and the offline `--phase=v1.0` bundle validator CLI run from root via `tsx`. Prove end-to-end behavior with TDD tests using `synthetic_` fixtures.

## Acceptance criteria

- [ ] Pure TS contracts contain zero runtime imports and preserve PRD Sections 7.1–7.2 JSON wire keys for `tier`, while aliasing `ItemCraftTier` (`1 | 2 | 3`) and `ThreatTier` (`'T1' | 'T2' | 'T3' | 'T4'`).
- [ ] `RulesBundleSchema` wraps `{ rules, archetypeBaselineRules }` with baseline `priority: 10`; `HeroOverrideSchema.customRules` holds `RuleEntry.id` strings.
- [ ] `validate_bundle.ts --phase=v1.0` fails loudly (non-zero exit) naming every missing file, invalid Zod path, broken referential ID (including `overrides.customRules`), invalid `buildsInto` DAG (`target.tier <= source.tier` or rush component `tier !== 2`), contradiction between `has_crit_stat` and `goldenStaffInteraction === 'none'`, and invalid archetype item ID; skips `<40 KB` SVG check cleanly when `apps/web` is absent unless `--with-assets` is passed.
- [ ] `docs/DATA_TODO.md` lists every required real file, field, constraint, and golden draft fixture without inventing MLBB data.
- [ ] TDD schema and pipeline tests pass on `synthetic_` temp bundles (valid passes; malformed/missing fails with clear diagnostics).
- [ ] Typecheck, lint, tests, fresh-context verifier, and judge pass before `--no-ff` merge.

## Blocked by

- `issues/02-monorepo-scaffold.md`
