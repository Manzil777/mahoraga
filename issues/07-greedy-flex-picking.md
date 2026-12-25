# 07 — Coverage-Aware Greedy Flex Picking & Survival Promotion

* **Type:** AFK
* **Branch:** `feat/07-greedy-flex-picking`
* **User stories / requirements:** FR-2 (slot contention resolution), PRD Section 8.3 Steps 3–4, `issues/decisions.md` rulings #2, #11, #14

## What to build

Extend `mutateBuild(input, bundle)` incrementally via TDD on `synthetic_` fixtures to implement Step 3 coverage-aware iterative greedy picking (`K` iterations) and Step 4 survival promotion placement for `C ∈ {0, 1, 2, 3}`. Compute candidate scores using `tierBase(effectiveTier) × itemAffinity[i][a] × vol(h_i) × decay(i, S) × gsPenalty(i, S)`, keep `coveredChannels` empty initially (never mutated by boots or core items), seed in-loop pruning from Slot-1 `boot` (including `conceal`) and `core` items while respecting typed waivers, and apply the deterministic tie-breaker chain.

## Acceptance criteria

- [ ] `coveredChannels` starts empty, updates only from picked `T1` flex items, and marks both `'physical'` and `'magic'` for `'universal'` `T1` flex items.
- [ ] Carry `T1` decay applies `0.72` for uncovered orthogonal channel with `h_i >= 2` (or `'universal'` when `coveredChannels.size < 2 && h_i >= 2`) and `0.45^n` for redundant survival; frontline `T1` applies `0.75^n`; `T2`–`T4` apply `0.60^n`.
- [ ] `vol(h)` and `gsPenalty` match PRD Section 8.3 formulas; zero-hit candidates and `dead_value` under `golden_staff` are skipped.
- [ ] In-loop pruning seeds `lifebane`, `uniquePassiveIds`, and active-equipment state from Slot-1 `boot` (`conceal`) and `core` items before iteration 1, respecting `override?.waivers`.
- [ ] Tie-breaker strictly orders `score DESC -> h_i DESC -> defaultFlexItems index ASC -> itemId ASC`.
- [ ] Survival promotion uses pick-time `effectiveTier === 'T1'` and `(h_i >= 2 || score >= 100)`, respects `pin_all` vs `allow_slot4_survival`, and places `t1Flex` correctly for `C = 0, 1, 2, 3` (right-shifting `core[2]` when `C = 3`).
- [ ] Synthetic tests verify score math and contention resolution; typecheck, lint, tests, verifier, and judge pass before `--no-ff` merge.

## Blocked by

- `issues/06-resolver-baseline.md`
