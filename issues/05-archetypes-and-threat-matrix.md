# 05 — 14 Archetypes & 12-Row Threat Matrix Registry

* **Type:** AFK
* **Branch:** `feat/05-archetypes-threat-matrix`
* **User stories / requirements:** FR-1 (engine registries), PRD Sections 8.1–8.2, `issues/decisions.md` rulings #2, #12

## What to build

Encode the 14 concrete Build Archetypes (`ARCHETYPES`, `FRONTLINE_ARCHETYPES`, `UNIVERSAL_DEFENSE_FALLBACKS`, `RUSH_COMPONENTS_BY_CLASS`) and the 12-row `THREAT_MATRIX` (`TIER_BASE_WEIGHT` and `resolveCandidateThreat(itemId, context, bundle)`) from the frozen PRD specification, keeping `itemAffinity` strictly injected via `DataBundle` (never invented). Prove via TDD that every archetype's default build at 0 enemies passes `runGuards` on a `synthetic_` catalog containing the PRD item IDs, and verify trigger gates, `effectiveTier`, and unique-enemy hit-union semantics.

## Acceptance criteria

- [ ] All 14 archetypes match PRD Section 8.1 concrete item IDs, `damageClass`, `corePinPolicy`, `defaultBoots`, and ordered `defaultFlexItems`; frontline set matches the 4 specified archetypes.
- [ ] All 12 threat-matrix rows match PRD Section 8.2 tier mappings (`T1 = 100`, `T2 = 85`, `T3 = 70`, `T4 = 55`) and trigger gates (including `dash_lock`).
- [ ] `resolveCandidateThreat` selects the highest-priority active triggering `ThreatTier` (`T1 > T2 > T3 > T4`) and counts distinct enemy hero IDs at that `effectiveTier` only (zero-hit exclusion).
- [ ] Zero real MLBB `ITEM_AFFINITY` values are hardcoded; `archetypes` fallback lists remain filterable against `bundle.items`.
- [ ] All 14 archetypes pass `runGuards` at 0 enemies on a `synthetic_` catalog; typecheck, lint, tests, verifier, and judge pass before `--no-ff` merge.

## Blocked by

- `issues/04-build-guards.md`
