# 06 — Resolver Baseline: Overrides, Boots, Modifiers, Spell Hint, Core Lock & Under-Fill

* **Type:** AFK
* **Branch:** `feat/06-resolver-baseline`
* **User stories / requirements:** FR-2 (baseline path), NFR-1, PRD Section 8.3 Steps 0–2 & 4–5, `issues/decisions.md` rulings #3, #14

## What to build

Build the first end-to-end tracer bullet of `mutateBuild(input: EngineInput, bundle: DataBundle): BuildOutput` using TDD on `synthetic_` fixtures: Step 0 pre-mutation `overrides` ingestion (`bannedItems`, `forcedBoots`, `forcedBlessing`, `coreOverrides`), Step 1 Slot-1 boot selection using unique-enemy counts (dropping the unreachable third `tough_boots` condition), Jungle/Roam boot modifiers, spell `swapTrigger` hints (strictly skipping `role === 'jungle'`, unique-enemy counts, lexical tie-break), Step 2 core lock and open flex budget `K = 5 - core.length`, Step 4 under-fill fallback from `defaultFlexItems` then filtered `UNIVERSAL_DEFENSE_FALLBACKS`, and Step 5 `runGuards` integration. Leave real-hero regression tests as `it.todo`.

## Acceptance criteria

- [ ] `bannedItems` are pre-seeded into `rejectedIds` before any selection or fallback runs.
- [ ] Boot rule uses `override?.forcedBoots` -> `tough_boots` (`ccCount >= 2 || magicBurstCount >= 2`) -> `warrior_boots` (`physThreatCount >= 3 && ccCount < 2`) -> `archetype.defaultBoots`, with unique-enemy counting (never raw tag sums).
- [ ] Jungle locks `retribution` with archetype-appropriate modifier and never emits a `purify` / `excludeRoles: ['jungle']` swap hint; Roam assigns blessings per `forcedBlessing` or `selfTags`.
- [ ] Always outputs exact 6-slot tuple (`slotIndex` 1..6) with valid `BuildOutput` shape and 0 guard errors on valid `synthetic_` inputs.
- [ ] Real-hero regression tests (Claude/Karrie, Kagura) are stubbed as `it.todo` pending real data.
- [ ] Typecheck, lint, tests, verifier, and judge pass before `--no-ff` merge.

## Blocked by

- `issues/04-build-guards.md`
- `issues/05-archetypes-and-threat-matrix.md`
