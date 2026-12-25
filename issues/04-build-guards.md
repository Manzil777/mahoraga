# 04 — Anti-Synergy Build Invariant Guards (Bounded DAG & Waivers)

* **Type:** AFK
* **Branch:** `feat/04-build-guards`
* **User stories / requirements:** FR-3, PRD Section 8.3 Step 5, `issues/decisions.md` rulings #7, #8

## What to build

Implement the deep `runGuards(slots, context, bundle): GuardResult` module enforcing all 8 anti-synergy and structural invariants inside a bounded monotonic DAG (`MAX_ITERATIONS = 10`) with cycle detection, typed waivers, and deterministic fallback substitution. Cover both normal 6-slot `[BootSlot, ItemSlot × 5]` validation and bootless late-game swap validation (`allowBootlessLateGame: true`). Verify every behavior via vertical TDD cycles on `synthetic_` fixtures.

## Acceptance criteria

- [ ] Structural guards (`EXACT_6_SLOTS`, `SINGLE_BOOT_SLOT`, `NO_DUPLICATE_ITEM`) are non-waivable.
- [ ] Non-structural guards (`SINGLE_LIFEBANE_PER_HERO`, `SINGLE_ACTIVE_EQUIPMENT`, `NO_DUPLICATE_UNIQUE_PASSIVE`, `DAMAGE_CLASS_INTEGRITY`, `NO_CRIT_WITH_GOLDEN_STAFF`) honor typed `waivers` and log `severity: 'waived'`.
- [ ] `SINGLE_ACTIVE_EQUIPMENT` counts Slot-1 `roam_blessing: 'conceal'` alongside active items; when `allowBootlessLateGame` drops the Slot-1 boot, its `conceal` modifier is dropped before checking.
- [ ] Pure offensive items are those with neither `defensive` nor `is_boots`; `sea_halberd` and `glowing_wand` are blocked on `universal` archetypes unless waived.
- [ ] Eviction prefers flex items before core items and never evicts Slot-1 boots if a Slot 2–6 replacement works; `golden_staff` flags `dead_value` as error and `converts_to_aspd` / `ult_passive_only` as warn.
- [ ] Monotonic `rejectedIds` and visited-state cycle detection terminate within `MAX_ITERATIONS = 10`, logging `GUARD_CONVERGENCE_FAILURE` and reverting to the archetype default build on failure.
- [ ] `packages/engine` keeps `"dependencies": {}` and zero banned runtime imports; typecheck, lint, tests, verifier, and judge pass before `--no-ff` merge.

## Blocked by

- `issues/03-data-contracts-and-validator.md`
