# Mahoraga — Architectural & Execution Decisions

> **Precedence:** This document records the user-approved rulings that govern execution. It **overrides** `issues/prd.md` and `issues/mahoraga_kickoff_prompt.md` wherever they differ. Every worker, verifier, and judge must read this file before working on any slice.
> On system safety, root `AGENTS.md` wins.

* **Date:** 2026-12-25
* **Repo Path (`<REPO>`):** `/home/kangura/Manzil/projects/mahoraga`
* **PRD Path:** `issues/prd.md` (v2.3, frozen baseline; renamed from `issues/mahoraga_prd_v2_3.md` via `mv`)

---

## 1. Slices & Issue Tracking

* Use the 10 v1.0 foundation slices (`issues/01-*.md` through `issues/10-*.md`).
* Slice `#11` (`issues/11-real-patch-data-and-golden-fixtures.md`) is **deferred** (real patch `2.2.38` data and 56 golden drafts are out of scope for this session).
* Keep `#06` (resolver baseline), `#07` (greedy flex picking), and `#08` (rush & late-game swap) **separate**.
* **Human-in-the-loop (HITL) gates:** `#01`, `#02`, and `#11`. All other slices (`#03`–`#10`) are AFK once their blockers merge.
* **Issue tracker:** Local markdown files `issues/01-*.md` to `issues/11-*.md`. Do **not** run `gh issue create`.
* `#09` (`feat/09-threat-rules`) may run in parallel **only after `#03` is merged**, inside a git worktree under `.worktrees/`.

---

## 2. PRD Rulings (14 Approved Gap Fixes + Specifics)

1. **`--phase=v1.0` with no committed seed data yet:** `scripts/validate_bundle.ts --phase=v1.0` must fail loudly (non-zero exit), naming every missing file, invalid Zod path, broken referential ID, invalid `buildsInto` DAG edge, or bad archetype item ID. Schema and pipeline tests run against `synthetic_` fixtures in temp dirs. Gate the `<40 KB` SVG asset check behind asset existence / `--with-assets` until `apps/web` exists.
2. **Missing `ITEM_AFFINITY` values:** Never invent real MLBB affinity values. Inject `itemAffinity` via `DataBundle`. Use synthetic affinity tables in `synthetic_` fixtures only and document `ITEM_AFFINITY` as required user-supplied data in `docs/DATA_TODO.md`. *(Sanity check only, not real data: `100 × 1.24 × 0.72 × 1.05 = 93.744`, `85 × 1.00 × 1.00 × 1.00 = 85.0`, `100 × 0.45 × 1.12 × 1.25 = 63.0`.)*
3. **`EngineInput` & data-injection seam:** Define pure TypeScript `EngineInput` and `DataBundle` (including `itemAffinity`) in `packages/data/types.ts`. Pass `DataBundle` explicitly into every engine entrypoint:
   * `mutateBuild(input: EngineInput, bundle: DataBundle): BuildOutput`
   * `runGuards(slots: GuardSlotInput[], context: GuardContext, bundle: DataBundle): GuardResult`
   * `generateThreatRules(input: EngineInput, build: BuildOutput, bundle: DataBundle): ThreatRulesOutput`
4. **`"tier"` collision:** Keep PRD Sections 7.1–7.2 JSON wire keys (`items_tags.json` `tier: 1 | 2 | 3`, `ItemSlot.tier?: 'T1' | 'T2' | 'T3' | 'T4'`). Use `ItemCraftTier` (`1 | 2 | 3`) and `ThreatTier` (`'T1' | 'T2' | 'T3' | 'T4'`) as TypeScript type aliases.
5. **PRD location & `mise.toml`:** The PRD lives at `issues/prd.md`. `mise.toml` is pinned by the user to `node = "24.24.0"` and `pnpm = "11.29.1"` (do not edit `mise.toml` or run `mise install`).
6. **`threatRules.ts` return types:** Keep `BuildOutput` exact to PRD Section 7.1. Define `ThreatRuleItem`, `TargetPriorityEntry`, `TargetPriorityLabel`, and `ThreatRulesOutput` in `packages/data/types.ts`.
7. **`allowBootlessLateGame` & `lateGameSwap` vs. `BootSlot` / `conceal`:** `runGuards` accepts `GuardSlotInput[]` (`itemId`, optional `bootModifier`) plus `{ allowBootlessLateGame?: boolean; heroId: HeroId; waivers?: HeroWaiver[]; bannedItems?: ItemId[] }`. When `lateGameSwap` replaces Slot-1 boots, the boot and its `conceal` modifier are dropped before checking `SINGLE_ACTIVE_EQUIPMENT`. Speculative swap rejections must **not** leak into `BuildOutput.guardLogs`.
8. **`DAMAGE_CLASS_INTEGRITY`, pure offensive items & eviction priority:**
   * A **pure offensive item** has neither the `defensive` flag nor the `is_boots` flag.
   * Block `sea_halberd` and `glowing_wand` on `universal` archetypes unless waived (tanks use `dominance_ice`).
   * Evict flex items before core items when resolving collisions.
   * Never evict Slot-1 boots if a Slot 2–6 replacement works.
9. **`rules.json` container shape & `overrides.customRules`:** `rules.json` is `{ rules: RuleEntry[], archetypeBaselineRules: Record<ArchetypeId, RuleEntry[]> }`, with baseline rules at `priority: 10`. `overrides.customRules` holds `RuleEntry.id` values and is referentially checked by `validate_bundle.ts`.
10. **`ARCHETYPE_ROLE_BONUS` derivation:** Derive the enemy class bonus deterministically from `enemy.archetypeId` prefix (plus `threatTags` containing `phys_dive_burst` or `dash_lock` for dive fighters), rather than guessing from `lanePositions`.
11. **Step 3 in-loop pruning initialization:** Seed `lifebane`, `uniquePassiveIds`, and active-equipment state from Slot-1 `boot` (including `roam_blessing: 'conceal'`) **and** `core` items before iteration 1 of Step 3, honoring `override?.waivers` mapping to the 5 waivable guards.
12. **Step 6 `rushTrigger` predicate & fallback:**
    * Lethal lane/dive threat predicate: any enemy with `magic_burst`, `phys_dive_burst`, `excess_single_burst`, `crit_mm`, `atk_spd_onhit`, or `dash_lock`; lane match checks `laneOpponentId` or inferred lane opponent.
    * Filter `RUSH_COMPONENTS_BY_CLASS` and `UNIVERSAL_DEFENSE_FALLBACKS` against `bundle.items` so `synthetic_` fixtures do not crash; `validate_bundle.ts --phase=v1.0` verifies real IDs exist.
    * **If no `afterSlot` case matches, `rushTrigger = null`.**
13. **Step 7 `lateGameSwap` candidate ordering:** Deterministic order: (1) highest-scoring unbuilt non-boot candidate from Step 3's scored pool (using Step 3's tie-breaker), (2) `archetype.defaultFlexItems`, (3) `UNIVERSAL_DEFENSE_FALLBACKS`. Emit the first candidate passing `runGuards` with `allowBootlessLateGame: true` and 0 errors, else `null`.
14. **Boots, `spells.json` `swapTrigger`, `t1Flex` & `has_crit_stat`:**
    * **Boots:** Drop the unreachable third `tough_boots` condition (`uniqueHeroesWith(enemies, ['heavy_cc', 'magic_burst']) >= 3`). Boot rule is: `override?.forcedBoots` -> `tough_boots` if `ccCount >= 2 || magicBurstCount >= 2` -> `warrior_boots` if `physThreatCount >= 3 && ccCount < 2` -> `archetype.defaultBoots`.
    * **`swapTrigger.minTagCounts`:** Counts unique enemy heroes per tag (consistent with Step 1). Use partial record semantics if Zod v4 is installed. Tie-break matching swap hints lexically by `spell.id`.
    * **`t1Flex` promotion snapshot:** Uses `effectiveTier === 'T1'` and the candidate's score captured at pick time.
    * **`has_crit_stat` check:** `validate_bundle.ts` flags contradictions between `flags: ['has_crit_stat']` and `goldenStaffInteraction === 'none'`.

### Approved `/tdd` Public Engine Interfaces
* `packages/engine/guards.ts` — `runGuards(slots, context, bundle): GuardResult`
* `packages/engine/archetypes.ts` — `ARCHETYPES`, `FRONTLINE_ARCHETYPES`, `UNIVERSAL_DEFENSE_FALLBACKS`, `RUSH_COMPONENTS_BY_CLASS`
* `packages/engine/threatMatrix.ts` — `THREAT_MATRIX`, `TIER_BASE_WEIGHT`, `resolveCandidateThreat(itemId, context, bundle)`
* `packages/engine/mutateBuild.ts` — `mutateBuild(input, bundle): BuildOutput`
* `packages/engine/threatRules.ts` — `generateThreatRules(input, build, bundle): ThreatRulesOutput`
* `packages/engine/index.ts` — re-exports public engine API only

---

## 3. Workflow

* Follow the global `AGENTS.md` 6-step multi-agent workflow (Orchestrator -> Workers -> Verifier -> Evals+Judge -> Human Review -> Memory Agent).
* Use `/tdd` (vertical red-green-refactor cycles through public interfaces; one test -> one implementation -> repeat). Use `/improve-codebase-architecture` if friction warrants it.
* Define explicit pass/fail evals **before** coding each slice.
* Give workers strictly disjoint file ownership. Max **2 parallel workers**.
* Run a separate fresh-context **verifier** and a separate fresh-context **judge** on every slice. (If subagents are unavailable, run separate passes and explicitly disclose that.)
* Record durable lessons learned **only** in the repo root `AGENTS.md`, left **uncommitted** in the working tree.

---

## 4. Git Conventions

* Never commit directly to `main`.
* One branch per slice, cut from the latest `main`:
  * `chore/01-repo-issues-alignment`
  * `chore/02-monorepo-scaffold`
  * `feat/03-data-contracts-validator`
  * `feat/04-build-guards`
  * `feat/05-archetypes-threat-matrix`
  * `feat/06-resolver-baseline`
  * `feat/07-greedy-flex-picking`
  * `feat/08-rush-lategame-swap`
  * `feat/09-threat-rules`
  * `feat/10-engine-api-fuzz-suite`
* Small Conventional Commits. Stage by explicit file name — never `git add -A`.
* Merge with `git merge --no-ff` **only after** verifier and judge pass **and** typecheck, lint, and tests pass (showing real output). Exception: `chore/01` is docs-only, so it needs only the verifier and judge. *(Superseded on merge target: see **Post-Foundation Rulings (2026-12-27)** #1 below — never merge directly onto `main`.)*
* `#09` parallel worktree setup (only after `#03` is merged): create under `.worktrees/` and install with:
  ```bash
  mise exec -- pnpm install --offline --frozen-lockfile --store-dir /home/kangura/Manzil/projects/mahoraga/.pnpm-store
  ```
* No `git push`, `git reset --hard`, `git rebase`, `git clean`, `git branch -D`, or force flags without explicit user approval.
* Note on `chore/01`: commit `1bfe15c` already moved root `mahoraga_prd_v2_3.md` and `mahoraga_kickoff_prompt.md` into `issues/`. Leave `issues/mahoraga_kickoff_prompt.md` untouched and `mise.toml` untracked (for `chore/02`). Rename `issues/mahoraga_prd_v2_3.md` to `issues/prd.md` with `mv` (not `git mv`) and stage both paths, `issues/decisions.md`, and `issues/01-*.md` to `issues/11-*.md` by name.

---

## 5. Safety, Sandbox & Toolchain Rules

* No `sudo`, `pacman`, `yay`, or global (`-g`) installs.
* Write only inside `/home/kangura/Manzil/projects/mahoraga` and `/tmp` (the one-time `~/agy-sandbox-probe` check already completed).
* Set these environment variables for every command:
  ```bash
  export XDG_STATE_HOME=/tmp/mahoraga/state
  export XDG_CACHE_HOME=/tmp/mahoraga/cache
  export npm_config_cache=/tmp/mahoraga/npm
  export MISE_AUTO_INSTALL=false
  export MISE_TRUSTED_CONFIG_PATHS=/home/kangura/Manzil/projects/mahoraga
  ```
* Run `node`, `pnpm`, and `npm` through `mise exec`. Do not edit `mise.toml` or run `mise install`.
* **Sandbox bypass approvals (explicitly scoped):**
  * **Git writes** (`.git` is read-only inside the sandbox): `BypassSandbox: true` is approved for this and every later slice strictly for local git writes only: `checkout` (never checkout that discards changes), `add <named files>`, `commit`, `merge --no-ff`, and `worktree add`. Run **nothing else** in a bypassed git call. No `push`, `reset --hard`, `rebase`, `clean`, `branch -D`, or force flags.
  * **Toolchain check:** Must run **inside the sandbox, no bypass** (`mise exec -- node -v && mise exec -- pnpm -v`). Expected `v24.24.0` and `11.29.1`. If it does not match, print `HOME`/`XDG_DATA_HOME`/`MISE_DATA_DIR` and `ls -la /home/kangura/.local/share/mise/installs` and stop — do not bypass, run `mise install`, or edit permission settings.
  * **Package registry lookups (`npm view`):** Approved for the 8 planned packages (`zod`, `typescript`, `vitest`, `eslint`, `@eslint/js`, `typescript-eslint`, `tsx`, `@types/node`) using `mise exec -- npm view <pkg> versions time --json`. Try inside the sandbox first; `BypassSandbox: true` is approved only if blocked, and only for those 8 commands.
  * Stop before `chore/02` for user approval of exact versions and release dates (each at least 14 days old for `minimumReleaseAge: 20160`).

---

## 6. Repo Setup Rules (`chore/02`)

* `pnpm-workspace.yaml`: `packages: ['packages/*']` (`apps/*` later), `saveExact: true`, `minimumReleaseAge: 20160` (no exclusions), `storeDir: .pnpm-store`.
* Run `scripts/` from the root using `tsx`.
* Create or extend `.gitignore` **before** the first `pnpm install`, including `.pnpm-store/` and `.worktrees/`.
* Exclude `.pnpm-store/` and `.worktrees/` in ESLint (a global `ignores` block), Vitest (extend `configDefaults.exclude`), and `tsconfig`.
* Commit `mise.toml` in `chore/02`.
* Ask before adding anything to `allowBuilds`.

---

## Post-Foundation Rulings (2026-12-27)

1. **New merge policy (replaces §4 merge-to-main rule):** Never commit or merge directly on `main`. Each slice gets its own branch (`<type>/<slice-num>-<slug>` or `<type>/<slug>`). After Verifier and Judge pass, merge with `--no-ff` into `integration/<track>`; the user pushes that branch and merges into `main` via PR. Single-commit tracks (like `chore/polish-engine-validator`) need no integration branch.
2. **Inferred lane opponent:** In both `mutateBuild.ts` and `threatRules.ts`, explicit `laneOpponentId` (when in `enemyIds`) wins; otherwise prefer `enemy.lanePositions[0] === role`, falling back to `enemy.lanePositions.includes(role)` (on lexically sorted enemies for permutation invariance). `lanePositions` is ordered primary-first (`[primary, ...secondary]`).
3. **Hero alias length:** Curated hero aliases allow **2–5 chars** (resolving the PRD §7.2 `2–4` vs. §5 `minsi`/`lance` mismatch). `HeroEntrySchema` keeps `z.string().min(1)` without imposing a 4-char cap.
4. **Unsandboxed `pnpm install` (2026-12-28):** For approved unsandboxed `pnpm install` commands, run with `env -u MISE_DATA_DIR`, `MISE_AUTO_INSTALL=false`, and a version guard (`[ "$(node -v)" = v24.24.0 ] && [ "$(pnpm -v)" = 11.29.1 ]`). Never run `mise install`. *(Sandboxed commands continue passing `MISE_DATA_DIR=/home/kangura/Manzil/projects/mahoraga/.mise-data` because `~/.local/share/mise/installs` is not mounted inside the sandbox.)*

---

## v1.1-web Rulings (2027-01-01)

1. **Zero-Zod `poolCodecPure` split (Slices 22):** Add zero-dependency `packages/data/poolCodecPure.ts` (exported as `@mahoraga/data/poolCodecPure`) implementing the full PRD §7.2 Base64URL/UTF-8/byte-cap/prototype-pollution/schema/hero-ID security contract with zero `zod` imports. `packages/data/poolCodec.ts` delegates to `poolCodecPure.ts` and retains `PoolPayloadSchema.safeParse` validation for Node/MCP callers, keeping `apps/web/dist/` free of `zod` and `safeParse`. Parity tests must include hostile and malformed inputs.
2. **`#pool=` and `wlDelta` semantics (Slice 22):** Generated `#pool=` share links **omit `wlDelta`** (decoding still accepts valid incoming `wlDelta` values). A missing incoming `wlDelta` must never erase a local `wlDelta`: ignore `wlDelta` when checking whether an incoming `#pool=` differs from the local pool (refining PRD §7.2's overwrite-modal comparison to hero membership and tiers), and on overwrite preserve local `wlDelta` for any retained hero whose incoming entry omits `wlDelta`.
3. **Win/Loss on unpooled hero (Slice 21):** PRD v2.3 is silent on unpooled heroes tapped on the 1-tap `Win / Loss` banner. Only a `[Win]` or `[Loss]` tap auto-adds an unpooled locked hero, with default tier `'comfort'` (`TIER_WEIGHT = 1.00`) and `wlDelta = ±0.03`. Pooled heroes of any tier (`main`, `comfort`, `unfamiliar`, or `muted`) preserve their existing tier (a `muted` hero stays `muted`) and only update `wlDelta` (`±0.03`, clamped `[-0.15, +0.15]`). Clicking `[×]` leaves the pool unchanged.
4. **Canvas 2D PNG badges & explicit font loading (Slice 23, overrides PRD FR-7 literal `"using local inline SVGs"`):** Render `1080×1920` PNG badges with pure Canvas 2D (`Path2D` / primitive calls + `ctx.fillText`) sharing geometry and palette exported from `apps/web/src/graphics/svgBadges.ts` (keeping `svgBadges.ts < 40960` bytes and existing UI SVG output identical). This overrides FR-7's literal `"using local inline SVGs"` wording to eliminate iOS WebKit SVG-image canvas tainting and ensure bundled WOFF2 fonts render inside badge monograms. Before drawing, await `document.fonts.ready` **and** `document.fonts.load()` for every font family and weight drawn on the canvas.
5. **iOS Share Sheet gesture & error handling (Slice 23):** Prepare the PNG chunk, fonts, and `Blob`/`File` before invoking `navigator.share()` (or present a second `"Share"` tap) so the call runs inside a fresh user gesture. Fall back cleanly on `NotAllowedError` (desktop `<a download>` or inline `<img>` data-URL preview for long-press save). Treat `AbortError` (user cancelled) as a quiet no-op without marking `exportedPng: true`.
6. **Deferred E2E assertion tightenings (Slice 24):** Option D omits `apps/web/e2e/*.spec.ts` edits; the `failedRequests === []` assertion on the SW update test (`pwa-offline.spec.ts`) and `assertMinTapTargets` on the long-query empty state (`mobile-sheet.spec.ts`) move into Slice 24.
