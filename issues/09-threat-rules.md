# 09 — Build-Bound Threat Rules & 1–2–3 Target / Peel Priority

* **Type:** AFK *(may run in parallel with `#04`–`#08` only after `#03` is merged, in a `.worktrees/` worktree)*
* **Branch:** `feat/09-threat-rules`
* **User stories / requirements:** FR-4, PRD Section 8.4, `issues/decisions.md` rulings #3, #6, #9, #10

## What to build

Implement the deep `generateThreatRules(input: EngineInput, build: BuildOutput, bundle: DataBundle): ThreatRulesOutput` module via TDD on `synthetic_` fixtures. Select up to 5 deduplicated rules bound strictly to actual `build.slots` (never advising an unbuilt item), backfilled to at least 4 rules from `archetypeBaselineRules[archetypeId]`, and compute the 1–2–3 Target Priority (or Priority CC / Peel Targets for `tank_roam` and `support_enchanter`) deriving enemy class bonuses deterministically from `enemy.archetypeId` prefix and dive `threatTags`.

## Acceptance criteria

- [ ] Rules match by precedence (`hero_override > self_x_enemy > enemy > lane_opponent`), honoring `overrides[heroId].customRules` (`RuleEntry.id` references).
- [ ] Rules with `requiresBuiltItem` emit `templateWhenBuilt` iff that item is present in `build.slots`, else `templateWhenAbsent` (omitted when absent and no `templateWhenAbsent` exists).
- [ ] Deduplicates by `topicKey`, sorts `(priority DESC, matchedEnemyCount DESC, id ASC)`, backfills while `rules.length < 4` from `archetypeBaselineRules[archetypeId]` (`priority: 10`), and caps output at 5 rules.
- [ ] Target priority formula uses `squishiness × 20 + carryThreat × 15 - frontlinePenalty × 25 + ARCHETYPE_ROLE_BONUS`, deriving class bonus from `enemy.archetypeId` prefix (plus `phys_dive_burst`/`dash_lock` for dive fighters), sorts `(score DESC, squishiness DESC, heroId ASC)`, takes top 3, and switches header label to `Priority CC / Peel Targets` for `tank_roam` and `support_enchanter`.
- [ ] If run in a `.worktrees/` worktree, installs via `mise exec -- pnpm install --offline --frozen-lockfile --store-dir /home/kangura/Manzil/projects/mahoraga/.pnpm-store`.
- [ ] Typecheck, lint, tests, verifier, and judge pass before `--no-ff` merge.

## Blocked by

- `issues/03-data-contracts-and-validator.md`
