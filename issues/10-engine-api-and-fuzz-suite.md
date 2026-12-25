# 10 — Engine Public API, Overrides Contract, Permutation/Fuzz Suite & Golden Stubs

* **Type:** AFK
* **Branch:** `feat/10-engine-api-fuzz-suite`
* **User stories / requirements:** PRD Sections 11A–B foundation, NFR-1

## What to build

Wire `packages/engine/index.ts` to export only the approved public engine seam, add `overrides.test.ts` on `synthetic_` overrides (with `it.todo` for Obsidia/Fanny/Wanwan/Esmeralda), build `invariants.fuzz.test.ts` verifying 5! = 120 enemy-order permutation invariance and seeded synthetic roster × role fuzzing, and create `golden.test.ts` with `it.todo` stubs awaiting real drafts. Keep real 134-hero fuzz and real-hero assertions as `it.todo` until slice `#11` supplies real data.

## Acceptance criteria

- [ ] `packages/engine/index.ts` re-exports only the public engine API; `packages/engine/package.json` still has `"dependencies": {}`.
- [ ] `overrides.test.ts` verifies synthetic `forcedBoots`, `forcedBlessing`, `coreOverrides`, `bannedItems`, `waivers`, and `customRules`, plus `it.todo` for real mechanical exceptions.
- [ ] `invariants.fuzz.test.ts` proves bit-for-bit identical output across all `120` permutations of 5 enemies, and across seeded synthetic drafts asserts 6 valid distinct slots, `0` guard errors, `0` Jungle+Purify leaks, convergence within `MAX_ITERATIONS`, and `<10ms` P99 compute.
- [ ] `golden.test.ts` exists with `it.todo` placeholders for the 56 Dev/Holdout benchmark drafts (no invented Holdout fixtures).
- [ ] Typecheck, lint, tests, fresh-context verifier, and judge pass before `--no-ff` merge; final summary lists everything still blocked on real patch data (`#11`).

## Blocked by

- `issues/08-rush-lategame-swap.md`
- `issues/09-threat-rules.md`
