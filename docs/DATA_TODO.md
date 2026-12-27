# DATA_TODO — Required Real Patch `2.2.38` Datasets & Fixtures

> **Authority & Zero-Invention Rule:** Schema, pipeline, and engine foundation slices run strictly against `synthetic_` fixtures. **Agents must never invent** hero stats, item costs, `ITEM_AFFINITY` weights, emblem/talent IDs, spell cooldowns, patch sync dates, override entries, or golden drafts. Every item below must be supplied by the user from verified MLBB Patch `2.2.38` sources (see [issues/11-real-patch-data-and-golden-fixtures.md](../issues/11-real-patch-data-and-golden-fixtures.md)).
>
> **Spec Precedence:** [issues/decisions.md](../issues/decisions.md) overrides [issues/prd.md](../issues/prd.md) wherever they differ.

## Offline Validation Gate (`--phase=v1.0`)

Once the files below are populated, run the offline validator from the repo root via `tsx` (100% offline; skips `scripts/.drift_cache/` unless `--with-drift` is passed, and skips the `<40 KB` SVG asset check while `apps/web` is absent unless `--with-assets` is passed):

```bash
mise exec -- pnpm exec tsx scripts/validate_bundle.ts --phase=v1.0
```

Expected before Slice `#11` is completed: non-zero exit naming every missing file, invalid Zod path, broken referential ID, invalid `buildsInto` DAG edge, `has_crit_stat` / `goldenStaffInteraction` contradiction, or bad archetype item ID.

## Summary Checklist

- [ ] 1. `packages/data/patch_meta.json` — patch baseline & sync metadata (`phase: 'v1.0'`)
- [ ] 2. `packages/data/heroes.json` — all 134 heroes (through Dori)
- [ ] 3. `packages/data/items_tags.json` — 50 referenced curated items + full MLBB catalog
- [ ] 4. `packages/data/item_affinity.json` (`ITEM_AFFINITY`) — item × archetype weights in `[0, 1.25]`
- [ ] 5. `packages/data/emblems.json` — 7 base emblems + Tier 1/2/3 talents
- [ ] 6. `packages/data/spells.json` — all battle spells + optional `swapTrigger`
- [ ] 7. `packages/data/rules.json` — `{ rules, archetypeBaselineRules }` for all 14 archetypes
- [ ] 8. `packages/data/overrides.json` — ~15–20 mechanical kit exceptions
- [ ] 9. Golden benchmark fixtures — 56 tagged High-Mythic Immortal / MPL drafts (28 Dev + 28 Frozen Holdout)
- [ ] 10. Real-hero regression fixtures — unblock `it.todo` engine & fuzz tests
- [ ] 11. Deferred artifacts verified as out of scope for v1.0 data gate (`counters.json`, `svgBadges.ts`, CC BY-SA isolation)

---

## 1. `packages/data/patch_meta.json`

Validated against `PatchMetaSchema` (PRD Section 7.2).

| Field | Type / Constraint | Notes |
| --- | --- | --- |
| `patchVersion` | `string` | Patch identifier (target baseline: `'2.2.38'`, 134 heroes through Dori). |
| `syncedAtUtc` | ISO 8601 UTC datetime (`z.iso.datetime()`) | Actual UTC verification/sync timestamp; do not fabricate. |
| `phase` | `'v1.0' \| 'v1.1' \| 'v1.2'` | Must be `'v1.0'` for the v1.0 seed bundle. |
| `sources` | `Array<{ name: string; status: 'ok' \| 'fallback' \| 'skipped'; lastVerifiedAtUtc?: string }>` | `lastVerifiedAtUtc` (when present) must be a valid ISO 8601 UTC datetime. |

---

## 2. `packages/data/heroes.json`

Must contain all **134 heroes** for MLBB Patch `2.2.38` (through **Dori**), with unique `id` values. Validated against `HeroEntrySchema` (PRD Section 7.2).

| Field | Type / Constraint | Notes |
| --- | --- | --- |
| `id` | `HeroId` (`string`, unique) | Canonical lowercase hero identifier referenced across overrides, rules, and fixtures. |
| `name` | `string` | Official hero display name. |
| `aliases` | `string[]` | Curated **2–5 char** slang for the collision-proof picker (approved policy per [issues/decisions.md](../issues/decisions.md), matching PRD Section 5 examples `yz`, `minsi`, and `lance`, superseding PRD Section 7.2's 2–4 char note). `HeroEntrySchema` uses `z.string().min(1)` and does not enforce a 4-char cap. |
| `roles` | `Role[]` | Subset of `'gold' \| 'mid' \| 'exp' \| 'jungle' \| 'roam'`. |
| `lanePositions` | `Role[]` | Ordered primary-first (`[primary, ...secondary]`). Drives inferred lane-opponent selection in Fast Mode and fuzzing: prefers `lanePositions[0] === role`, falling back to `lanePositions.includes(role)` (lexically smallest matching enemy ID). |
| `archetypeId` | `ArchetypeId` | Exactly 1 of the 14 closed archetypes: `mm_trinity`, `mm_crit`, `mm_caster_pen`, `mm_magic_dps`, `mage_burst`, `mage_dps_burn`, `assassin_phys_pen`, `assassin_magic_dive`, `fighter_sustain`, `fighter_burst`, `fighter_magic_bruiser`, `tank_roam`, `tank_jungle`, `support_enchanter`. |
| `damageClass` | `'physical' \| 'magic'` | Note: hero entries are strictly `'physical' \| 'magic'` (never `'universal'`; `'universal'` applies only to items and frontline tank archetypes). |
| `threatTags` | `ThreatTag[]` (**2 to 4** entries) | Closed 12-tag enum: `heavy_heal_shield`, `dash_lock`, `magic_burst`, `magic_dps`, `phys_dive_burst`, `atk_spd_onhit`, `crit_mm`, `high_hp_tank`, `high_armor_stack`, `heavy_cc`, `excess_single_burst`, `poke_siege`. |
| `selfTags` | `HeroSelfTag[]` | Closed 7-tag enum: `'dash_dependent' \| 'squishy' \| 'channeled_ult' \| 'aa_reliant' \| 'healer_shielder' \| 'engage_setter' \| 'damage_roamer'`. |
| `squishiness` | integer `1..5` | Drives `dash_lock` gate (`>= 4`), `purify` swap hint, and target priority (`× 20`). |
| `carryThreat` | integer `1..5` | Drives target priority (`× 15`). |
| `frontlinePenalty` | integer `0..3` | Drives target priority (`× -25`). |
| `pickPriority` | `number` | Drives autocomplete context boost and mobile Top-10 Meta/Recent strip backfill (zero Rone API dependency in v1.0). |
| `defaultSpell` | `SpellId` | Referentially checked: must exist in `packages/data/spells.json`. |
| `emblemSetup` | `{ emblemId, tier1, tier2, tier3 }` | Referentially checked: base emblem and all 3 talent IDs must exist in `packages/data/emblems.json`. |
| `level1Skill` | `string` | Starting skill indicator for the Loading-Screen Blueprint. |
| `maxOrder` | `string[]` | Skill maxing sequence for the Loading-Screen Blueprint. |
| `iconSlug` | `string` | Identifier for clean-room parametric SVG badge lookup (no Moonton artwork). |

---

## 3. `packages/data/items_tags.json`

Must include **every curated item referenced by the engine** (50 distinct IDs listed below from PRD Sections 8.1–8.3), **every item referenced by `overrides.json` and `rules.json`**, plus the **full MLBB item catalog** (required for complete `buildsInto` DAG integrity and v1.1 symmetric reverse checks `upstreamItems \ curatedItemTags`). Validated against `ItemTagEntrySchema` (PRD Section 7.2).

### `ItemTagEntry` Fields

| Field | Type / Constraint | Notes |
| --- | --- | --- |
| `id` | `ItemId` (`string`, unique) | Canonical item identifier. |
| `name` | `string` | Display name. |
| `cost` | integer `>= 0` | Dynamic gold cost from verified Patch `2.2.38` data — **never hardcode prices** in engine/copy logic. |
| `tier` | `1 \| 2 \| 3` (`ItemCraftTier`) | **Not the same as `ThreatTier`!** `ItemTagEntry.tier` (`1 \| 2 \| 3`) is the item crafting tier (`ItemCraftTier`). `ItemSlot.tier` (`'T1' \| 'T2' \| 'T3' \| 'T4'`) is the threat-matrix tier (`ThreatTier`). Keep JSON wire key `tier` per `issues/decisions.md` ruling #4. |
| `damageClass` | `'physical' \| 'magic' \| 'universal'` | Used by `DAMAGE_CLASS_INTEGRITY`. |
| `defenseChannel` | `'physical' \| 'magic' \| 'universal' \| 'none'` | T2/T3 offensive items use `'none'`. PRD Section 8.2 specifies `rose_gold_meteor` as `'universal'` (Hybrid Defense + Lifeline shield against all damage types). |
| `buildsInto` | `ItemId[]` | DAG edges must reference existing item IDs with strictly **`target.tier > source.tier`** (no cycles, no equal/lower tier edges). All rush components must have `tier === 2`. |
| `uniquePassiveIds` | `string[]` | Shared IDs enforced by `NO_DUPLICATE_UNIQUE_PASSIVE` (e.g., `malefic_roar` and `malefic_gun`). |
| `flags` | `ItemFlag[]` | Closed `ItemFlagSchema` single source of truth: `'lifebane' \| 'anti_magic_burst' \| 'aspd_slow' \| 'is_active_equipment' \| 'is_boots' \| 'defensive' \| 'has_crit_stat'`. |
| `goldenStaffInteraction` | `'none' \| 'dead_value' \| 'converts_to_aspd' \| 'ult_passive_only'` | **Consistency check (`issues/decisions.md` ruling #14):** `validate_bundle.ts` flags any contradiction between `flags` containing `'has_crit_stat'` and `goldenStaffInteraction === 'none'`. |
| `verifiedTooltipHash` | `string` | SHA-256 hex digest of normalized upstream tooltip text (`normalizeTooltip(raw)`). Hash metadata only — **never store CC BY-SA tooltip prose**. |

### Mandatory Item IDs Referenced by Engine Specs (Verify All Stats for Patch `2.2.38`)

- **Boots (5):** `arcane_boots`, `magic_shoes`, `swift_boots`, `tough_boots`, `warrior_boots`
- **Tier-2 Rush Components (`tier === 2`, 4):** `dreadnaught_armor`, `magic_blade`, `silence_robe`, `steel_legplates`
- **Archetype Core / Default Flex / Threat Matrix / Fallback Items (41):**
  - `antique_cuirass`, `berserkers_fury`, `blade_armor`, `blade_of_despair`, `blade_of_the_heptaseas`, `blood_wings`, `brute_force_breastplate`, `chastise_pauldron`, `concentrated_energy`, `corrosion_scythe`, `demon_hunter_sword`, `divine_glaive`, `dominance_ice`, `enchanted_talisman`, `feather_of_heaven`, `flask_of_the_oasis`, `fleeting_time`, `genius_wand`, `glowing_wand`, `golden_staff`, `guardian_helmet`, `haas_claws`, `holy_crystal`, `hunter_strike`, `ice_queen_wand`, `immortality`, `lightning_truncheon`, `malefic_gun`, `malefic_roar`, `oracle`, `queens_wings`, `radiant_armor`, `rose_gold_meteor`, `sea_halberd`, `starlium_scythe`, `valkyries_shield`, `war_axe`, `wind_of_nature`, `windtalker`, `winter_crown`, `wishing_lantern`
- **Plus:** any extra items referenced by `overrides.json` or `rules.json`, and the remaining MLBB catalog items (Tier 1/2/3).

### Critical Item Classification Rules to Verify

- **Pure offensive item definition (`issues/decisions.md` ruling #8):** An item is pure offensive iff it has **neither** `'defensive'` **nor** `'is_boots'` in `flags`.
- **`sea_halberd` / `glowing_wand` vs. `dominance_ice`:** On `universal` archetypes (`tank_roam`, `tank_jungle`), `DAMAGE_CLASS_INTEGRITY` blocks `sea_halberd` and `glowing_wand` unless explicitly waived — tanks use `dominance_ice` for `'lifebane'` anti-heal. (`support_enchanter` has `damageClass: 'magic'`, not `'universal'`.)
- **`magic_blade` rush component exclusion on `universal` (and `magic`) archetypes:** `RUSH_COMPONENTS_BY_CLASS` permits `['magic_blade', 'silence_robe', 'steel_legplates', 'dreadnaught_armor']` only for `'physical'` archetypes, and strictly `['silence_robe', 'steel_legplates', 'dreadnaught_armor']` for `'magic'` and `'universal'` archetypes (never `magic_blade`, protecting physical tanks such as Tigreal, Akai, and Fredrinn).
- **Active equipment conflict:** Ensure `'is_active_equipment'` is accurately flagged (e.g., `winter_crown`, `wind_of_nature`) so `SINGLE_ACTIVE_EQUIPMENT` catches collisions with Slot-1 roam blessing `'conceal'`.
- **Golden Staff & crit:** Every item with `'has_crit_stat'` must specify its real `goldenStaffInteraction` (`'dead_value'`, `'converts_to_aspd'`, or `'ult_passive_only'`), never `'none'`.

---

## 4. `packages/data/item_affinity.json` (`ITEM_AFFINITY`)

Injected into every engine entrypoint via `DataBundle.itemAffinity` (`issues/decisions.md` rulings #2 and #3).

- **Shape:** `Record<ItemId, Record<ArchetypeId, number>>`
- **Domain:** Every weight must be in **`[0, 1.25]`** (`0.0` = ineligible for that archetype; max `1.25`).
- **Single-index rule:** Affinity lives solely in this table — per-rule `affinity` fields are banned. Every candidate `ItemId` must exist in `items_tags.json`, and archetype keys must match the 14 `ArchetypeId` values.
- **Missing from PRD v2.3:** No real MLBB affinity values exist in the PRD. Do **not** invent real values or commit synthetic weights as production data. Passive penalties (such as `rose_gold_meteor`'s halved *Dragon Scale* on non-Fighters while retaining carry offense preservation) must be derived from real Patch `2.2.38` analysis.

> **Sanity-check math only, not real values** (quoted from `issues/decisions.md` ruling #2 to verify scoring arithmetic once real weights exist):
> - `100 × 1.24 × 0.72 × 1.05 = 93.744`
> - `85 × 1.00 × 1.00 × 1.00 = 85.0`
> - `100 × 0.45 × 1.12 × 1.25 = 63.0`

---

## 5. `packages/data/emblems.json`

Validated against `EmblemSchema` (PRD Section 7.2).

- Must define all **7 base emblems**.
- For each emblem/talent pool, provide canonical IDs and short factual effect descriptions for:
  - Base emblem ID and name
  - Tier 1 talent IDs and short effects
  - Tier 2 talent IDs and short effects
  - Tier 3 talent IDs and short effects
- All `emblemSetup` references (`emblemId`, `tier1`, `tier2`, `tier3`) in `packages/data/heroes.json` must resolve here.
- Do not copy CC BY-SA tooltip prose.

---

## 6. `packages/data/spells.json`

Validated against `SpellEntrySchema` (PRD Section 7.2 & `issues/decisions.md` ruling #14).

- Include **all battle spells** for Patch `2.2.38` (must include `'retribution'` and any spell referenced by `heroes.json` `defaultSpell`).

| Field | Type / Constraint | Notes |
| --- | --- | --- |
| `id` | `SpellId` (`string`, unique) | Canonical battle spell identifier. |
| `name` | `string` | Display name. |
| `cooldownSec` | positive integer | Verified Patch `2.2.38` cooldown in seconds. |
| `swapTrigger` *(optional)* | object | Omit if the spell has no automatic swap hint. |
| `swapTrigger.minTagCounts` | partial `Record<ThreatTag, positive integer>` | Zod v4 `z.partialRecord` semantics: only specify required tags. Thresholds count **unique enemy heroes** per tag (never raw tag sums). |
| `swapTrigger.minSquishiness` *(optional)* | integer `1..5` | Minimum hero `squishiness` required for the hint. |
| `swapTrigger.excludeRoles` *(optional)* | `Role[]` | Roles where the swap hint is suppressed (e.g., `['jungle']` for `purify`, because Jungle locks `retribution`). |
| `swapTrigger.reason` | `string` | Short loading-screen explanation string. |

- **Tie-breaker:** When multiple spells satisfy `swapTrigger`, the engine tie-breaks lexically by `spell.id`.

---

## 7. `packages/data/rules.json`

Container shape per `issues/decisions.md` ruling #9 (overrides flat-array interpretation):

```ts
{
  rules: RuleEntry[];
  archetypeBaselineRules: Record<ArchetypeId, RuleEntry[]>;
}
```

### `RuleEntry` Fields (PRD Section 7.2)

| Field | Type / Constraint | Notes |
| --- | --- | --- |
| `id` | `string` (unique) | Referenced by `overrides.json` `customRules`; referentially checked by `validate_bundle.ts`. |
| `topicKey` | `string` | Deduplication key used before sorting and backfill so duplicate advice is never rendered. |
| `precedence` | `'hero_override' \| 'self_x_enemy' \| 'enemy' \| 'lane_opponent' \| 'baseline'` | Selection precedence order. |
| `heroId` *(optional)* | `HeroId` | Must exist in `heroes.json` when set. |
| `heroSelfTag` *(optional)* | `HeroSelfTag` | One of the 7 hero `selfTags` values. |
| `enemyTag` *(optional)* | `ThreatTag` | One of the 12 enemy `threatTags` values. |
| `archetypeId` *(optional)* | `ArchetypeId` | One of the 14 archetypes. |
| `requiresBuiltItem` *(optional)* | `ItemId` | Must exist in `items_tags.json` when set. Controls build-bound rendering. |
| `priority` | `number` | All entries in `archetypeBaselineRules` **must use `priority: 10`**. |
| `templateWhenBuilt` | `string` | Rendered when `requiresBuiltItem` is present in `build.slots` (or when `requiresBuiltItem` is unset). |
| `templateWhenAbsent` *(optional)* | `string` | Rendered when `requiresBuiltItem` is NOT in `build.slots` — prevents advising an unbuilt item (e.g., never references unbuilt `winter_crown`). |

- **Baseline coverage:** All **14 archetypes** must be present as keys in `archetypeBaselineRules`, with enough unique `topicKey` entries per archetype to satisfy `while (rules.length < 4)` backfill and output 4–5 rules.

---

## 8. `packages/data/overrides.json`

Curated mechanical kit exceptions strictly for **~15–20 heroes** (PRD examples: **Fanny**, **Wanwan**, **Lesley**, **Esmeralda**, **Obsidia**). Do **not** add entries to force golden Holdout tests to pass. Validated against `HeroOverrideSchema` (PRD Section 7.2 & `issues/decisions.md` ruling #9).

| Field | Type / Constraint | Notes |
| --- | --- | --- |
| `heroId` | `HeroId` | Must exist in `heroes.json`. |
| `patchVerified` | `string` | Patch where the mechanical exception was verified (e.g., `'2.2.38'`). |
| `forcedBoots` *(optional)* | `ItemId` | Must exist in `items_tags.json` and carry `'is_boots'`. |
| `forcedBlessing` *(optional)* | `'bloody_retribution' \| 'ice_retribution' \| 'flame_retribution' \| 'favor' \| 'conceal' \| 'dire_hit' \| 'encourage'` | Overrides default Jungle/Roam boot modifier. |
| `coreOverrides` *(optional)* | `ItemId[]` (**max 3**) | All IDs must exist in `items_tags.json`. |
| `bannedItems` *(optional)* | `ItemId[]` | All IDs must exist in `items_tags.json`. Pre-seeded into `rejectedIds` in Step 0; emitted as `HERO_BANNED_ITEM` warn by MCP `validate_build_invariants` (v1.2). |
| `waivers` *(optional)* | `Array<{ guardId, reason, verifiedPatch }>` | **`guardId` restricted to the 5 non-structural guards only:** `SINGLE_LIFEBANE_PER_HERO`, `SINGLE_ACTIVE_EQUIPMENT`, `NO_DUPLICATE_UNIQUE_PASSIVE`, `DAMAGE_CLASS_INTEGRITY`, `NO_CRIT_WITH_GOLDEN_STAFF`. Structural guards (`EXACT_6_SLOTS`, `SINGLE_BOOT_SLOT`, `NO_DUPLICATE_ITEM`) are **non-waivable**. |
| `customRules` *(optional)* | `string[]` | Contains **`RuleEntry.id` references** (not raw rule prose). Referentially checked by `validate_bundle.ts` against `rules.json`. |

---

## 9. Golden Benchmark Fixtures (56 Drafts)

Required for `packages/engine/__tests__/golden.test.ts` (PRD Section 11B; deferred to Slice `#11`).

- **Count & split:** **56 tagged High-Mythic Immortal / MPL drafts** — `14` archetypes × (`2` Dev/Regression + `2` Frozen Holdout) = `28` Dev + `28` Holdout.
- **Required fields per fixture:**
  - Split tag (`dev` / `regression` vs. frozen `holdout`)
  - Hero, role, enemy composition (5 enemies), optional `laneOpponentId`
  - Target `archetypeId` (all 14 archetypes covered with 2 Dev + 2 Holdout each)
  - `patchVerified` (must match Patch `2.2.38`)
  - Source reference (High-Mythic Immortal match or MPL draft reference)
  - `acceptableFlexSets` with **`acceptableFlexSets.length <= 2`** per fixture
  - Expected survival-promotion placement (drives the `100%` survival-promotion placement accuracy assertion)
- **Exit gate targets:**
  - `0` guard errors and `<10ms` P99 compute
  - Unordered max-Jaccard flex-slot agreement `>= 0.80` across Holdout (`>= 0.55` per-archetype floor, `J(m) > 0` on 100% of fixtures)
  - `100%` survival-promotion placement accuracy
- **Integrity rule:** **Agents must never write or edit Holdout fixtures.** Holdout failures never justify adding `overrides.json` entries or loosening thresholds.

---

## 10. Real-Hero Regression Fixtures (Unblocks `it.todo` Tests)

Real Patch `2.2.38` data and verified fixtures unblock the `it.todo` test cases in `packages/engine/__tests__/` (PRD Section 11A):

- **Claude or Karrie (`mm_trinity`, pure unmodified):** vs. `Aamon, Chang'e, Miya, Dyrroth, Novaria`
  - PRD Section 11A expectation to verify against real Patch `2.2.38` tags/affinity: `tough_boots`, Trinity core, `wind_of_nature`, `rose_gold_meteor` (sanity-check score comparison `93.74 > 85.0`, not real affinity values), zero `windtalker`.
- **Kagura (`mage_burst`):** vs. `Melissa, Zilong, Mathilda, Selena, Minsitthar`
  - PRD Section 11A expectation to verify against real Patch `2.2.38` tags/affinity: `winter_crown` promoted to Slot 4 (`core[2]` right-shifted to Slot 5), `glowing_wand` beats redundant second T1 survival (sanity-check score comparison `85.0 > 63.0`, not real affinity values).
- **Mechanical override regression cases (`overrides.test.ts`):** **Obsidia**, **Fanny**, **Wanwan**, and **Esmeralda** — verifying pre-mutation `coreOverrides`, `forcedBoots`/`forcedBlessing`, `bannedItems`, and non-structural guard `waivers`.
- **Full-roster fuzzing (`invariants.fuzz.test.ts`):** All `134` heroes × `10` seeded `0–5` enemy drafts varying `role` across `lanePositions` plus forced `'jungle'` and `'roam'` edge cases (`1,340+` runs; `0` guard errors, `0` Jungle+Purify leaks, `0` unmapped IDs, convergence within `MAX_ITERATIONS = 10`, `<10ms` P99).

---

## 11. Deferred Files, Asset Gate & CC BY-SA Isolation

- **`packages/data/counters.json` (deferred to v1.2):** Directed counter/synergy deltas populated by `sync_data.ts --phase=v1.2` via Rone Arena API (`arena.rone.dev/api` primary -> `arena.fastapicloud.dev/api` failover). Not required for v1.0/v1.1. *(Licensing note: v1.0/v1.1 carry zero Rone Arena dependency; commercial monetization in v1.2+ requires Rone Arena permission via `arena.rone.dev/permissions`.)*
- **`apps/web/src/graphics/svgBadges.ts` (deferred to v1.0 UI phase):** Clean-room parametric SVG badges (`<40 KB` total raw size CI check). Per `issues/decisions.md` ruling #1, `validate_bundle.ts --phase=v1.0` skips this check cleanly until `apps/web` exists unless `--with-assets` is passed. Never redistribute Moonton copyrighted art.
- **`scripts/.drift_cache/` (v1.1):** Gitignored upstream raw/hash cache populated by `sync_data.ts --phase=v1.1` from MIT repos (`p3hndrx/MLBB-API`, `Ceplin03/database-mlbb.Mobile-Legends-Bang-Bang`) plus optional hash-only polling of `mlbbdex.com`. *(PRD Section 10 notes Patch `2.2.38` freshness of both MIT repos is unverified; verify freshness or fall back to hash-only alerts.)*
- **CC BY-SA Isolation Rule (PRD NFR-4 & Section 10):**
  - Never bundle CC BY-SA tooltip prose (e.g., MLBBDex) into `apps/web` or committed `packages/data/*.json` files.
  - Never repost raw CC BY-SA text diffs into public GitHub Issues.
  - Compute `verifiedTooltipHash` via `normalizeTooltip(raw)` (strip HTML/Markdown -> NFKC normalize -> lowercase -> strip punctuation except `% + - /` -> collapse whitespace -> trim -> SHA-256) and emit **hash-and-link metadata only** (`{ itemId / heroId, oldTooltipHash, newTooltipHash, upstreamUrl, filesToReview }`) in public CI drift issues.
  - Retain required attribution in web UI and exported PNGs: unofficial fan tool disclaimer, Moonton game data copyright notice, MIT community dataset credits (plus Rone Arena credit starting v1.2).
