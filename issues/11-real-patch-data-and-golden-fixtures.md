# 11 — Supply Real Patch `2.2.38` Datasets & 56 Golden Fixtures *(Deferred)*

* **Type:** HITL
* **Branch:** TBD (deferred outside current foundation session)
* **User stories / requirements:** FR-1, PRD Sections 7.2, 10 & 11B (v1.0 data exit gate)

## What to build

Populate all real MLBB patch `2.2.38` datasets enumerated in `docs/DATA_TODO.md` (134 heroes, curated `items_tags.json`, `ITEM_AFFINITY` table, `emblems.json`, `spells.json`, `rules.json` + `archetypeBaselineRules`, `overrides.json`, `patch_meta.json`, and 56 tagged Dev/Holdout golden drafts). Once supplied, enable the `it.todo` real-hero regression, 134-hero fuzz, and golden benchmark tests and make `validate_bundle.ts --phase=v1.0` pass offline.

## Acceptance criteria

- [ ] Every item listed in `docs/DATA_TODO.md` is supplied from verified sources (never invented).
- [ ] `validate_bundle.ts --phase=v1.0` exits `0` offline on a fresh clone.
- [ ] Full 134-hero × 10 seeded drafts (`1,340+` runs) pass with `0` guard errors and `<10ms` P99.
- [ ] Golden Holdout suite meets `>=0.80` max-Jaccard mean (`>=0.55` per-archetype floor, `J(m) > 0` on 100% of fixtures) and `100%` survival-promotion placement accuracy without adding `overrides.json` entries to force passing.

## Blocked by

- `issues/03-data-contracts-and-validator.md`
- `issues/10-engine-api-and-fuzz-suite.md`
