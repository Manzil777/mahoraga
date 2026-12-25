# 08 — Early Tier-2 `rushTrigger` & Guard-Validated `lateGameSwap`

* **Type:** AFK
* **Branch:** `feat/08-rush-lategame-swap`
* **User stories / requirements:** FR-2 (rush & late-game swap), PRD Section 8.3 Steps 6–7, `issues/decisions.md` rulings #7, #12, #13

## What to build

Extend `mutateBuild(input, bundle)` incrementally via TDD on `synthetic_` fixtures to emit at most one primary early Tier-2 `rushTrigger` pill and a guard-validated bootless `lateGameSwap` pill. Enforce damage-class filtering for rush components (`universal` never gets `magic_blade`), the formal lethal lane/dive threat predicate, `slot >= afterSlot + 2` suppression, returning `null` when no `afterSlot` case matches, and deterministic `lateGameSwap` candidate selection without leaking speculative guard errors into `BuildOutput.guardLogs`.

## Acceptance criteria

- [ ] Eligible rush components filter by `archetype.damageClass` (`physical` includes `magic_blade`; `magic` and `universal` exclude `magic_blade`) and by presence in `bundle.items`.
- [ ] `afterSlot` handles `C = 0` suppression, `C = 1` lethal lane opponent (`afterSlot = 1`), `C = 2` or `C = 3` lane opponent (`afterSlot = 2`), and `C = 3` non-lane diver (`afterSlot = 3`); returns `rushTrigger = null` if no `afterSlot` case matches.
- [ ] Suppresses rush when the completed item or same-channel `T1` item is placed at `slot <= afterSlot + 1`; classifies `build_path_rush` (`slot >= afterSlot + 2`) vs `temp_survival_hold` (`sellAtSlot: 5`) using dynamic `items[id].cost`.
- [ ] Tie-breaker emits top 1 pill: `build_path_rush > temp_survival_hold -> matchesLaneOpponent DESC -> parentScore DESC -> cost ASC -> componentId ASC`.
- [ ] `lateGameSwap` evaluates candidates deterministically (Step 3 scored pool -> `defaultFlexItems` -> `UNIVERSAL_DEFENSE_FALLBACKS`), drops Slot-1 boot and `conceal` before calling `runGuards` with `allowBootlessLateGame: true`, emits the first 0-error non-boot candidate (or `null`), and never leaks speculative errors into `BuildOutput.guardLogs`.
- [ ] Typecheck, lint, tests, verifier, and judge pass before `--no-ff` merge.

## Blocked by

- `issues/07-greedy-flex-picking.md`
