# PRD: Mahoraga — Zero-LLM 5v5 MLBB Reactive Build & Threat Engine

* **Target File:** `issues/prd.md`
* **Version:** `2.3` *(Frozen Specification — Ready for v1.0 Implementation)*
* **Target Patch Baseline:** MLBB Patch `2.2.38` (`134` heroes, through Dori)
* **Primary Surface:** Keyboard-First Second-Screen Web App / Responsive PWA (`apps/web`)
* **Secondary Surface:** Local `stdio` MCP Server Adapter (`apps/mcp`, v1.2)

---

## 1. Overview
**Mahoraga** is a **Zero-Client-Hook / Anti-Cheat Safe**, zero-LLM deterministic tactical engine for *Mobile Legends: Bang Bang* (MLBB) that resolves **5v5 item slot contention** and outputs a frozen **Loading-Screen Blueprint** in under `10ms`. Rather than wrapping an LLM API or stopping at 1v1 counter tables, Mahoraga compiles all 5 enemy threats against a hero's build archetype into one valid 6-slot buy order, early Tier-2 component rush trigger, late-game boot swap note, emblem/spell setup, 4–5 build-bound matchup rules, and 1-2-3 target/peel priority.

> **Disclaimer:** Mahoraga is an unofficial community fan tool, not affiliated with or endorsed by Moonton. It performs zero game-client interaction (no overlays, memory hooks, screen reading, or automation).

---

## 2. Problem Statement
* **Thin LLM wrappers lose on speed, cost, and accuracy:** Wrapping an LLM adds latency, API cost, and patch hallucinations without offering a defensible advantage over asking an LLM directly.
* **Existing MLBB companion apps stop at 1v1 counters:** Incumbents already provide hero counter scores and isolated 1-enemy item hints, but none resolve **6-slot contention across 5 simultaneous enemy threats** (e.g., balancing survival, anti-heal, and core DPS without breaking passives).
* **Pairwise hero matrices rot every patch:** Hardcoding `134 x 134` hero matchups breaks whenever Moonton reworks items or migrates passives (e.g., *Athena's Shield* -> *Valkyrie's Shield*, ASPD-slow migrated from *Dominance Ice* to *Chastise Pauldron*, *Defender* migrated to *Guardian Helmet*).
* **30-second draft-timer friction:** Typing hero names into chat under a ranked timer causes typos, breaks state whenever a 10th pick flips the lobby (e.g., *Minsitthar* or *Moskov*), and leaves no scannable loading-screen handoff.

---

## 3. Goals, Non-Goals & Phased Rollout

### Non-Goals
* No LLM API calls at runtime (`$0` runtime API cost).
* No in-game overlays, OCR/screenshot capture, live voice commands, user accounts, cloud backend, or post-match manual forms.

### Phased Delivery & Exit Gates
| Phase | Scope Included | Measurable Exit Gate |
| --- | --- | --- |
| **v1.0 (Core MVP)** | `packages/data` (134 heroes, 14 archetypes, curated `items_tags.json`, `overrides.json`, `rules.json`), `packages/engine` (`mutateBuild`, `guards`, `threatRules`), `apps/web` **Fast Mode**, Keyboard Collision Picker, Mobile Bottom Sheet, Clean-Room Parametric SVG badges, Offline PWA, `--phase=v1.0` offline CI gate. | `0` guard errors across `1,340+` fuzz runs; `<10ms` P99 compute; `>=0.80` Holdout max-Jaccard mean (`>=0.55` per-archetype floor, `J(m) > 0` on 100% of fixtures); offline cold-reload Playwright pass; **5–10 player cohort, >=5 ranked games per player** live playtest (`<6s` median Fast Mode lock, `<10%` undo error rate). |
| **v1.1 (Retention & Share)** | Zero-login `localStorage` Hero Pool (`Main / Comfort / Unfamiliar / Muted`), `wlDelta` autocomplete boost & pool-chip display, 1-tap `Win / Loss` banner (`2h` TTL), Base64URL `#pool=` Pool Code codec, offline `1080x1920` Canvas 2D PNG Share Card, `--phase=v1.1` MIT/hash-only drift CI check. | Pool Code round-trip + `4 KB` byte-cap tests pass; `vi.useFakeTimers()` `2h` TTL pass; non-tainted offline PNG export verified on Desktop + iOS Share Sheet fallback; hash-only drift CI verified. |
| **v1.2 (Full Draft & MCP)** | Full Draft Mode toggle (10 bans, 4 allies), `scorer.ts` mastery-weighted pick/ban & last-pick threat engine, Rone Arena API sync (`counters.json`, `--phase=v1.2`), `apps/mcp` local `stdio` server (`get_tactical_blueprint`, `validate_build_invariants`). | `scorer.ts` positive-domain & `Muted` exclusion tests pass; `apps/mcp` Zod contract & error-union tests pass; `--phase=v1.2` failover, backoff, payload-floor, and Hero #135 CI tests pass. |

### Opt-In Local Playtest Telemetry (v1.0 / v1.1)
Because Mahoraga has zero backend and zero third-party analytics, live playtest metrics are collected via a **Settings -> Local Playtest Telemetry** opt-in toggle (default `false`, local-only JSON export, never transmitted automatically):
* Records per locked Blueprint: `{ dayBucket: 'YYYY-MM-DD' /* UTC, no timestamp */, mode: 'fast' | 'full', lockDurationMs: number, selectionCount: number, undoCount: number, exportedPng: boolean }`.
* Supports exact error rate (`undoCount / selectionCount`), `% of runs with undoCount > 0`, median lock duration, PNG export usage, and Full Draft toggle usage across the **5–10 player cohort (>=5 ranked games per player)**.

---

## 4. Requirements

### Functional Requirements
| ID | Module | Phase | Requirement |
| --- | --- | --- | --- |
| **FR-1** | Archetype & Tag Registry | v1.0 | Map all `134` heroes to `1` of **14 Build Archetypes** and `2–4` of **12 Enemy Threat Tags**, plus a curated `overrides.json` strictly for mechanical kit exceptions (~15–20 heroes: e.g., Fanny, Wanwan, Lesley, Esmeralda, Obsidia). |
| **FR-2** | 6-Slot Contention Resolver | v1.0 | Deterministically resolve MLBB's true **6-slot model** (`[BootSlot, ItemSlot x 5]`): pre-mutation overrides -> Slot-1 Boots + Jungle/Roam modifier -> core lock -> coverage-aware iterative greedy flex picking -> under-fill & survival promotion -> guards -> early Tier-2 `rushTrigger` -> `lateGameSwap`. |
| **FR-3** | Anti-Synergy Invariant Guards | v1.0 | Run **8 hard invariants** inside a bounded monotonic DAG (`MAX_ITERATIONS = 10`) with typed waivers for non-structural rules and deterministic fallback substitution. |
| **FR-4** | Build-Bound Threat Rules | v1.0 | Generate 4–5 terse loading-screen rules bound to actual `BuildOutput.slots` (never advising an unbuilt item), backfilled from `archetypeBaselineRules` whenever `<4` rules match, plus 1-2-3 **Target Priority** (or **Priority CC / Peel Targets** for tanks/supports). |
| **FR-5** | Fast Mode & Mobile Picker | v1.0 | Keyboard-first Fast Mode (`/`, 2-letter alias/fuzzy search, `[1]–[4]` collision picker, auto-advance, `Backspace`/`Ctrl+Z` undo, `L`-key / 1-click lane-opponent tag, `[Lock Blueprint]` via `Ctrl/Cmd+Enter`). Mobile (`<768px`) bottom-sheet picker without auto-keyboard trap. |
| **FR-6** | Hero Pool & 1-Tap W/L | v1.1 | `localStorage` pool (`Main`, `Comfort`, `Unfamiliar`, `Muted`) + `wlDelta` (`+/-0.03`, clamped `[-0.15, +0.15]`). Persist `lastMatch` only on `[Lock Blueprint]`; show 1-tap `Win / Loss` top banner on next load within `2h`. |
| **FR-7** | Pool Code & 9:16 PNG Card | v1.1 | Versioned Base64URL Pool Code (`#pool=...` with overwrite confirmation modal) + direct **Canvas 2D** `1080x1920` PNG renderer using local inline SVGs and bundled fonts (zero CORS taint, iOS Share Sheet / long-press fallback). |
| **FR-8** | Full Draft & `scorer.ts` | v1.2 | Optional Full Draft toggle adding 10 bans, 4 allies, `[0, 100]` positive-domain mastery-weighted pick scoring, and last-pick threat alerts. |
| **FR-9** | Phased Sync & MCP Server | v1.0–v1.2 | Phased `sync_data.ts` / `validate_bundle.ts` (`--phase=v1.0|v1.1|v1.2`) preserving last known-good bundle on failure + local `stdio` `apps/mcp` exposing `get_tactical_blueprint` and `validate_build_invariants`. |

### Non-Functional Requirements
* **NFR-1 (Latency):** `mutateBuild()`, `guards()`, and `threatRules()` execute in `<10ms` P99 client-side.
* **NFR-2 (Offline First & PWA Safety):** Precache app shell, JSON bundles, parametric SVGs (`<40 KB` CI-enforced raw size), and subsetted WOFF2 fonts (`Inter` + `JetBrains Mono`, ~55 KB, explicitly including `→`, `—`, `©`, and Latin-1 accents `U+00C0–00FF`) via Vite PWA with **`registerType: 'prompt'`** (never `skipWaiting()` mid-draft; show a quiet *"Patch v2.2.x ready — [Reload]"* pill during active drafts). Await `document.fonts.ready` before Canvas PNG rendering.
* **NFR-3 (Ergonomics & Storage Safety):** Dark-mode-first layout for side-by-side desktop (`1024px+`) and mobile (`390px+`, `44x44px` minimum tap targets). Wrap all `localStorage` access in `try/catch` (`QuotaExceededError` / Safari private-mode `SecurityError`), degrading gracefully to in-memory state with a non-blocking banner.
* **NFR-4 (Attribution, Licensing & API Compliance):**
  * Display footer credit on web UI and exported PNGs: *"Unofficial fan tool, not affiliated with Moonton. Game data © Moonton. Equipment metadata via MIT community datasets (`p3hndrx/MLBB-API`, `Ceplin03/database-mlbb.Mobile-Legends-Bang-Bang`)."* Add *"Ranked stats from Rone Arena API"* starting v1.2.
  * Clean-room parametric SVG badges ensure zero Moonton copyrighted art is redistributed.
  * **CC BY-SA Isolation:** Never bundle CC BY-SA tooltip prose (e.g., MLBBDex) into `apps/web` or repost raw CC BY-SA text diffs into public GitHub Issues. Keep any hash-polling cache in gitignored `scripts/.drift_cache/` and emit **hash-and-link metadata only** in public CI issues.
  * Sync requests (v1.2) send an identifying app/contact `User-Agent`, space requests at `350ms` (well below `50 req / 10s`), honor `Retry-After`, and cap exponential backoff at 3 retries (`1s -> 2s -> 4s -> 12s`).
* **NFR-5 (Zero Runtime Cost):** Static CDN hosting (Cloudflare Pages / Vercel) with `$0` external runtime API cost.

---

## 5. UX & Interaction Flow

### Fast Mode Desktop Flow (`apps/web` — Under 6 Seconds)
1. *(Conditional v1.1)* Dismissible top banner: `Last match (Kagura): [Win] [Loss] [x]` (auto-expires after `2h`).
2. **Role Strip:** Select `Gold | Mid | Exp | Jungle | Roam` (drives Jungle `retribution` & Roam blessings).
3. **Collision-Proof Keyboard Picker (`/`):**
   * Match ranking: **(1)** Exact curated alias (`minsi`, `mino`, `kag`, `kar`, `yz`, `lance`, `esme`, `wan`) -> **(2)** Context boost (selected Role + Mains + `wlDelta` for Your Hero; unpicked + `pickPriority` for Enemies) -> **(3)** Prefix match -> **(4)** Fuzzy substring.
   * Render top 4 matches inline with **`[1]–[4]`** quick-select keys (resolves 5-way `ka` collisions in 3 keystrokes). `Enter`/`Tab` locks match `#1` and **auto-advances** to the next empty slot; `Backspace` on empty input pops the previous slot; `Esc` clears search; `Ctrl+Z` undoes.
   * **Lane Opponent Badge:** 1-click or `L`-key badge on any enemy chip tags `laneOpponentId`. If untagged, auto-infer the enemy whose primary `lanePositions` matches your Role (labeled *"inferred"*, 1-tap override).
4. **Explicit Lock (`[Lock Blueprint]` / `Ctrl/Cmd+Enter`):** Transitions from Live Draft Input -> Frozen Loading-Screen Blueprint Card and persists `lastMatch` (never persists on transient typing).
5. **Loading-Screen Blueprint Card:**
   * **Header:** Hero monogram badge, Archetype tag, Patch badge (`v2.2.38`), `[Save 9:16 PNG]` (v1.1).
   * **6-Slot Buy Order Strip:** Slots `1–6` in exact buy sequence; mutated flex slots display concise reason badges; at most **1 primary `rushTrigger` pill**; optional **`lateGameSwap` pill** (omitted if no legal swap passes guards).
   * **Setup Strip:** Battle Spell (+ conditional swap hint pill) | Emblem + 3 Talents | Level-1 Skill & Max Order.
   * **Hard Matchup Rules:** 4–5 single-line bullets with bold hero/item keywords.
   * **Priority Strip:** `Target Priority: 1. [Hero] -> 2. [Hero] -> 3. [Hero]` (labeled **`Priority CC / Peel Targets`** for `tank_roam` and `support_enchanter`).
   * **Footer:** Attribution & unofficial fan-tool notice.

### Mobile Touch-First Flow (`<768px`)
* Tapping any slot opens a **bottom sheet** (never auto-focusing the OS keyboard on open): top search input + Role tabs (`All | Tank | Fighter | Assassin | Mage | MM | Support`) + **Top-10 Meta/Recent quick-tap strip** (merging local LRU `mahoraga_recent_v1` first, backfilled from static `heroes.json` `pickPriority` with zero Rone API dependency) + `48x48px` hero grid.

---

## 6. Technical Architecture & Monorepo Layout

```text
mahoraga/
├── .github/workflows/
│   └── sync-patch-data.yml          # Weekly cron + manual dispatch + phased CI gate
├── packages/
│   ├── data/                        # Owns JSON datasets, Zod schemas, pure types, poolCodec
│   │   ├── types.ts                 # Pure TypeScript interfaces (ZERO Zod/runtime imports)
│   │   ├── schemas.ts               # Strict Zod schemas & ItemFlagSchema single source of truth
│   │   ├── poolCodec.ts             # Base64URL codec (v1.1) — lives here, NOT in engine
│   │   ├── patch_meta.json
│   │   ├── heroes.json              # 134 heroes
│   │   ├── items_tags.json          # Curated engine overlay (tier, channel, flags, buildsInto)
│   │   ├── emblems.json
│   │   ├── spells.json
│   │   ├── rules.json               # Declarative build-bound matchup rules + archetype baselines
│   │   ├── overrides.json           # Curated mechanical kit exceptions (~15-20 heroes)
│   │   ├── counters.json            # Directed counter/synergy deltas (populated v1.2)
│   │   └── __tests__/
│   │       └── poolCodec.test.ts    # (v1.1)
│   └── engine/                      # Pure TS, "dependencies": {}, verbatimModuleSyntax: true
│       ├── index.ts                 # Public engine API
│       ├── archetypes.ts            # 14 concrete Build Archetypes
│       ├── threatMatrix.ts          # 12 Threat Tags + pinned item-level ITEM_AFFINITY
│       ├── mutateBuild.ts           # 7-step deterministic 6-slot resolver
│       ├── guards.ts                # 8 anti-synergy & structural invariants (bounded DAG)
│       ├── threatRules.ts           # Build-bound rules + Target/Peel priority
│       ├── scorer.ts                # Mastery-weighted pick/ban scorer (v1.2)
│       └── __tests__/
│           ├── guards.test.ts
│           ├── archetypes.test.ts
│           ├── mutateBuild.test.ts
│           ├── threatRules.test.ts
│           ├── invariants.fuzz.test.ts
│           ├── golden.test.ts
│           ├── overrides.test.ts
│           └── scorer.test.ts       # (v1.2)
├── apps/
│   ├── web/                         # Vite + React + TS PWA (imports @mahoraga/engine + @mahoraga/data)
│   │   ├── public/fonts/            # Subsetted Inter + JetBrains Mono WOFF2 (~55 KB)
│   │   └── src/
│   │       ├── graphics/svgBadges.ts # Parametric SVG renderer (<40 KB total)
│   │       ├── export/renderPng.ts  # Direct Canvas 2D 1080x1920 renderer (v1.1)
│   │       ├── store/useDraftStore.ts
│   │       └── store/__tests__/matchFeedback.test.ts # (v1.1)
│   └── mcp/                         # Local stdio MCP server (v1.2)
│       ├── src/server.ts
│       └── __tests__/mcp.contract.test.ts
├── scripts/
│   ├── .drift_cache/                # Gitignored upstream raw/hash cache (NEVER bundled in web)
│   ├── sync_data.ts                 # Phased upstream sync (--phase=v1.0|v1.1|v1.2)
│   ├── validate_bundle.ts           # Phased CI integrity gate (--phase=v1.0|v1.1|v1.2)
│   └── __tests__/pipeline.test.ts
└── issues/
    └── prd.md
```

* **`packages/engine` Zero-Dependency Enforcement:** `packages/engine/package.json` MUST assert `"dependencies": {}` in CI; `tsconfig.json` enables `"verbatimModuleSyntax": true`; ESLint `no-restricted-imports` bans runtime imports from `zod` or `@mahoraga/data` (only `import type` from `@mahoraga/data/types` is permitted).

---

## 7. Canonical Types & Closed Data Schemas (`packages/data/`)

### 7.1 Pure TypeScript Output Contracts (`packages/data/types.ts`)
```ts
export type HeroId = string;
export type ItemId = string;
export type SpellId = string;
export type Role = 'gold' | 'mid' | 'exp' | 'jungle' | 'roam';
export type DamageClass = 'physical' | 'magic' | 'universal';
export type DefenseChannel = 'physical' | 'magic' | 'universal' | 'none';
export type ThreatTag =
  | 'heavy_heal_shield' | 'dash_lock' | 'magic_burst' | 'magic_dps'
  | 'phys_dive_burst' | 'atk_spd_onhit' | 'crit_mm' | 'high_hp_tank'
  | 'high_armor_stack' | 'heavy_cc' | 'excess_single_burst' | 'poke_siege';

export type ArchetypeId =
  | 'mm_trinity' | 'mm_crit' | 'mm_caster_pen' | 'mm_magic_dps'
  | 'mage_burst' | 'mage_dps_burn'
  | 'assassin_phys_pen' | 'assassin_magic_dive'
  | 'fighter_sustain' | 'fighter_burst' | 'fighter_magic_bruiser'
  | 'tank_roam' | 'tank_jungle' | 'support_enchanter';

export type GuardId =
  | 'EXACT_6_SLOTS' | 'SINGLE_BOOT_SLOT' | 'NO_DUPLICATE_ITEM'
  | 'SINGLE_LIFEBANE_PER_HERO' | 'SINGLE_ACTIVE_EQUIPMENT'
  | 'NO_DUPLICATE_UNIQUE_PASSIVE' | 'DAMAGE_CLASS_INTEGRITY'
  | 'NO_CRIT_WITH_GOLDEN_STAFF';

export type BootModifier =
  | { kind: 'retribution'; id: 'bloody_retribution' | 'ice_retribution' | 'flame_retribution' }
  | { kind: 'roam_blessing'; id: 'favor' | 'conceal' | 'dire_hit' | 'encourage' };

export interface BootSlot {
  slotIndex: 1;                     // 1-based across all contracts (JS array index = slotIndex - 1)
  kind: 'boot';
  itemId: ItemId;
  modifier: BootModifier | null;
  overridden: boolean;
  reason?: string;
}

export interface ItemSlot {
  slotIndex: 2 | 3 | 4 | 5 | 6;
  kind: 'item';
  itemId: ItemId;
  origin: 'core' | 'flex' | 'override' | 'default_flex' | 'fallback';
  tier?: 'T1' | 'T2' | 'T3' | 'T4';
  matchedEnemyIds?: HeroId[];
  reason?: string;
}

export type BuildSlot = BootSlot | ItemSlot;

export interface RushTrigger {
  kind: 'build_path_rush' | 'temp_survival_hold';
  afterSlot: 1 | 2 | 3;
  componentId: ItemId;
  targetSlot?: 3 | 4 | 5 | 6;      // Present iff kind === 'build_path_rush' (always >= afterSlot + 2)
  targetItemId?: ItemId;
  sellAtSlot?: 5;                   // Present iff kind === 'temp_survival_hold'
  reason: string;
}

export interface LateGameSwap {
  replaceSlot: 1;                   // Slot 1 (Boots)
  itemId: ItemId;
  reason: string;
}

export interface EmblemSetup {
  emblemId: string;
  tier1: string;
  tier2: string;
  tier3: string;
}

export interface GuardLog {
  guardId: GuardId | 'HERO_BANNED_ITEM' | 'GUARD_FALLBACK' | 'GUARD_CONVERGENCE_FAILURE';
  severity: 'error' | 'warn' | 'waived';
  itemId: ItemId;
  replacementId?: ItemId;
  reason: string;
}

export interface BuildOutput {
  patch: string;
  slots: [BootSlot, ItemSlot, ItemSlot, ItemSlot, ItemSlot, ItemSlot]; // Exact 6 slots, 1-based slotIndex 1..6 (array index = slotIndex - 1)
  rushTrigger: RushTrigger | null;
  lateGameSwap: LateGameSwap | null;
  spell: SpellId;
  spellSwapHint: { spellId: SpellId; reason: string } | null;
  emblem: EmblemSetup;
  guardLogs: GuardLog[];
}
```

### 7.2 Closed Zod Schemas (`packages/data/schemas.ts`)
* **`ItemFlagSchema` (Single Source of Truth):** `z.enum(['lifebane', 'anti_magic_burst', 'aspd_slow', 'is_active_equipment', 'is_boots', 'defensive', 'has_crit_stat'])`.
* **`heroes.json` (`HeroEntrySchema`):** `id`, `name`, `aliases: string[]` (curated 2–4 char slang), `roles: Role[]`, `lanePositions: Role[]`, `archetypeId: ArchetypeId`, `damageClass: 'physical' | 'magic'`, `threatTags: ThreatTag[]` (2–4), `selfTags: ('dash_dependent' | 'squishy' | 'channeled_ult' | 'aa_reliant' | 'healer_shielder' | 'engage_setter' | 'damage_roamer')[]`, `squishiness: 1..5`, `carryThreat: 1..5`, `frontlinePenalty: 0..3`, `pickPriority: number`, `defaultSpell: SpellId`, `emblemSetup: EmblemSetup`, `level1Skill: string`, `maxOrder: string[]`, `iconSlug: string`.
* **`items_tags.json` (`ItemTagEntrySchema`):** `id`, `name`, `cost: number` (dynamic gold lookup—never hardcode prices like `530g` or `630g`), `tier: 1 | 2 | 3`, `damageClass: DamageClass`, `defenseChannel: DefenseChannel`, `buildsInto: ItemId[]`, `uniquePassiveIds: string[]`, `flags: ItemFlag[]`, `goldenStaffInteraction: 'none' | 'dead_value' | 'converts_to_aspd' | 'ult_passive_only'`, `verifiedTooltipHash: string`.
* **`overrides.json` (`HeroOverrideSchema`):**
  ```ts
  export const HeroOverrideSchema = z.object({
    heroId: z.string(),
    patchVerified: z.string(),
    forcedBoots: z.string().optional(),
    forcedBlessing: z.enum(['bloody_retribution', 'ice_retribution', 'flame_retribution', 'favor', 'conceal', 'dire_hit', 'encourage']).optional(),
    coreOverrides: z.array(z.string()).max(3).optional(),
    bannedItems: z.array(z.string()).optional(),
    waivers: z.array(z.object({
      guardId: z.enum([
        'SINGLE_LIFEBANE_PER_HERO', 'SINGLE_ACTIVE_EQUIPMENT',
        'NO_DUPLICATE_UNIQUE_PASSIVE', 'DAMAGE_CLASS_INTEGRITY',
        'NO_CRIT_WITH_GOLDEN_STAFF'
      ]), // Structural guards (EXACT_6_SLOTS, SINGLE_BOOT_SLOT, NO_DUPLICATE_ITEM) are non-waivable
      reason: z.string(),
      verifiedPatch: z.string(),
    })).optional(),
    customRules: z.array(z.string()).optional(),
  });
  ```
* **`rules.json` (`RuleEntrySchema`):** `{ id, topicKey, precedence: 'hero_override' | 'self_x_enemy' | 'enemy' | 'lane_opponent' | 'baseline', heroId?, heroSelfTag?, enemyTag?, archetypeId?, requiresBuiltItem?, priority: number, templateWhenBuilt: string, templateWhenAbsent?: string }`.
* **`emblems.json` (`EmblemSchema`):** 7 base emblems + Tier 1/2/3 talent IDs and short effects.
* **`spells.json` & `patch_meta.json`:**
  ```ts
  export const SpellEntrySchema = z.object({
    id: z.string(),
    name: z.string(),
    cooldownSec: z.number().int().positive(),
    swapTrigger: z.object({
      minTagCounts: z.record(ThreatTagSchema, z.number().int().positive()),
      minSquishiness: z.number().int().min(1).max(5).optional(),
      excludeRoles: z.array(RoleSchema).optional(), // e.g., ['jungle'] for purify
      reason: z.string(),
    }).optional(),
  });

  export const PatchMetaSchema = z.object({
    patchVersion: z.string(),
    syncedAtUtc: z.string().datetime(),
    phase: z.enum(['v1.0', 'v1.1', 'v1.2']),
    sources: z.array(z.object({
      name: z.string(),
      status: z.enum(['ok', 'fallback', 'skipped']),
      lastVerifiedAtUtc: z.string().datetime().optional(),
    })),
  });
  ```
* **`poolCodec.ts` Security Contract (`packages/data/poolCodec.ts` — v1.1):**
  1. Validate Base64URL charset `/^[A-Za-z0-9_-]+$/` and encoded length `<= 5464` **before** decoding.
  2. Convert Base64URL -> standard Base64 (`replace(/-/g, '+').replace(/_/g, '/')` + `=` padding), decode via `atob()` into `Uint8Array`.
  3. Assert **`bytes.byteLength <= 4096`** **before** calling `new TextDecoder('utf-8', { fatal: true }).decode(bytes)`.
  4. Parse JSON with a reviver rejecting `'__proto__' | 'constructor' | 'prototype'` keys, validate against Zod `PoolPayloadSchema` (`version`, strict `HeroId` keys), and prompt an overwrite confirmation modal whenever `#pool=` differs from an existing non-empty `localStorage` pool.

---

## 8. Core Engine Specification (`packages/engine/`)

### 8.1 14 Build Archetypes (`archetypes.ts`)
Every field is a concrete validated `ItemId` (zero `or` branches or prose placeholders). `C = coreItems.length`; open flex slots `K = 5 - C`.

| Archetype ID | `damageClass` | `coreItems` (Concrete IDs) | `corePinPolicy` | `defaultBoots` | `defaultFlexItems` (Ordered Fallback & Tie-Break) |
| --- | --- | --- | --- | --- | --- |
| `mm_trinity` | `physical` | `['corrosion_scythe', 'demon_hunter_sword', 'golden_staff']` | `pin_all` | `swift_boots` | `['malefic_gun', 'wind_of_nature', 'rose_gold_meteor', 'sea_halberd']` |
| `mm_crit` | `physical` | `['haas_claws', 'berserkers_fury', 'windtalker']` | `pin_all` | `swift_boots` | `['malefic_gun', 'wind_of_nature', 'rose_gold_meteor', 'sea_halberd']` |
| `mm_caster_pen` | `physical` | `['blade_of_the_heptaseas', 'malefic_roar']` | `allow_slot4_survival` | `tough_boots` | `['blade_of_despair', 'wind_of_nature', 'rose_gold_meteor', 'sea_halberd']` |
| `mm_magic_dps` | `magic` | `['feather_of_heaven', 'starlium_scythe']` | `allow_slot4_survival` | `arcane_boots` | `['holy_crystal', 'divine_glaive', 'concentrated_energy', 'winter_crown']` |
| `mage_burst` | `magic` | `['genius_wand', 'lightning_truncheon', 'holy_crystal']` | `allow_slot4_survival` | `arcane_boots` | `['divine_glaive', 'winter_crown', 'glowing_wand', 'blood_wings']` |
| `mage_dps_burn` | `magic` | `['enchanted_talisman', 'glowing_wand']` | `allow_slot4_survival` | `magic_shoes` | `['ice_queen_wand', 'divine_glaive', 'winter_crown', 'blood_wings']` |
| `assassin_phys_pen` | `physical` | `['hunter_strike', 'blade_of_the_heptaseas']` | `allow_slot4_survival` | `tough_boots` | `['malefic_roar', 'blade_of_despair', 'rose_gold_meteor', 'immortality']` |
| `assassin_magic_dive` | `magic` | `['genius_wand', 'holy_crystal']` | `allow_slot4_survival` | `arcane_boots` | `['divine_glaive', 'winter_crown', 'glowing_wand', 'blood_wings']` |
| `fighter_sustain` | `physical` | `['war_axe', 'queens_wings']` | `allow_slot4_survival` | `tough_boots` | `['oracle', 'brute_force_breastplate', 'dominance_ice', 'immortality']` |
| `fighter_burst` | `physical` | `['blade_of_the_heptaseas']` | `allow_slot4_survival` | `tough_boots` | `['hunter_strike', 'malefic_roar', 'rose_gold_meteor', 'brute_force_breastplate', 'immortality']` |
| `fighter_magic_bruiser` | `magic` | `['concentrated_energy', 'starlium_scythe']` | `allow_slot4_survival` | `tough_boots` | `['holy_crystal', 'divine_glaive', 'oracle', 'winter_crown']` |
| `tank_roam` | `universal` | `[]` *(0 locked core; full 5-slot reactive defense)* | `allow_slot4_survival` | `tough_boots` | `['dominance_ice', 'antique_cuirass', 'valkyries_shield', 'guardian_helmet', 'immortality']` |
| `tank_jungle` | `universal` | `['guardian_helmet']` | `allow_slot4_survival` | `tough_boots` | `['dominance_ice', 'antique_cuirass', 'valkyries_shield', 'radiant_armor', 'immortality']` |
| `support_enchanter` | `magic` | `['flask_of_the_oasis']` | `allow_slot4_survival` | `magic_shoes` | `['fleeting_time', 'glowing_wand', 'valkyries_shield', 'immortality', 'winter_crown']` |

*(Frontline archetypes for decay & fallback: `tank_roam`, `tank_jungle`, `fighter_sustain`, `support_enchanter`. Carry archetypes: all remaining 10.)*

### 8.2 12-Row `threatMatrix` & Pinned Item-Level `ITEM_AFFINITY` (`threatMatrix.ts`)
* **Single Affinity Indexing Rule:** Affinity is stored once per item in **`ITEM_AFFINITY: Record<ItemId, Record<ArchetypeId, number>>`** (`0.0` = ineligible, max `1.25`, baking in passive penalties like `rose_gold_meteor`'s halved *Dragon Scale* on non-Fighters while retaining carry offense preservation). Per-rule `affinity` fields are banned so `score(i)` always indexes `ITEM_AFFINITY[i][archetypeId]` unambiguously.
* **Tier Base Weights:** `T1 = 100` (Survival), `T2 = 85` (Anti-Heal), `T3 = 70` (Shred), `T4 = 55` (Tempo / Secondary Defense).

| Threat Tag | Trigger Gate | T1 Survival (`100`) | T2 Anti-Heal (`85`) | T3 Shred (`70`) | T4 Tempo / Def (`55`) |
| --- | --- | --- | --- | --- | --- |
| `heavy_heal_shield` | Always | — | `sea_halberd`, `glowing_wand`, `dominance_ice` | — | — |
| `dash_lock` | `selfTags.includes('dash_dependent') \|\| squishiness >= 4` | `winter_crown` (`universal`), `rose_gold_meteor` (`universal`) | — | — | `immortality` (`universal`) |
| `magic_burst` | Always | `valkyries_shield` (`magic`), `rose_gold_meteor` (`universal`), `winter_crown` (`universal`) | — | — | `oracle` (`magic`) |
| `magic_dps` | Always | `radiant_armor` (`magic`), `rose_gold_meteor` (`universal`) | — | — | `oracle` (`magic`) |
| `phys_dive_burst` | Always | `wind_of_nature` (`physical`), `winter_crown` (`universal`), `antique_cuirass` (`physical`) | — | — | `immortality` (`universal`) |
| `atk_spd_onhit` | Always | `wind_of_nature` (`physical`), `winter_crown` (`universal`) | — | — | `chastise_pauldron` (`physical`), `blade_armor` (`physical`) |
| `crit_mm` | Always | `wind_of_nature` (`physical`), `blade_armor` (`physical`) | — | — | `chastise_pauldron` (`physical`) |
| `high_hp_tank` | Always | — | — | `demon_hunter_sword`, `wishing_lantern`, `glowing_wand` | — |
| `high_armor_stack` | Always | — | — | `malefic_roar`, `malefic_gun`, `divine_glaive` | — |
| `heavy_cc` | Always *(also triggers Slot-1 `tough_boots` at >=2)* | `winter_crown` (`universal`), `brute_force_breastplate` (`universal`) | — | — | `immortality` (`universal`) |
| `excess_single_burst` | Always | `winter_crown` (`universal`), `rose_gold_meteor` (`universal`), `guardian_helmet` (`universal`) | — | — | `immortality` (`universal`) |
| `poke_siege` | Always | — | — | — | `valkyries_shield` (`magic`), `radiant_armor` (`magic`), `guardian_helmet` (`universal`), `oracle` (`magic`) |

*(Parenthetical values show `item.defenseChannel`; T2/T3 offensive items carry `defenseChannel: 'none'`. `rose_gold_meteor` is `'universal'` because Dragon Scale grants Hybrid Defense and Lifeline shields against all damage types.)*

### 8.3 `mutateBuild.ts` — 7-Step Deterministic Resolver

* **Step 0 — Pre-Mutation `overrides.json` Ingestion:**
  * Look up `override = overrides[hero.id]`.
  * Pre-seed `rejectedIds = new Set<ItemId>(override?.bannedItems ?? [])` before any scoring runs.
  * Hold `forcedBoots`, `forcedBlessing`, `coreOverrides`, and `customRules` for Steps 1, 2, and `threatRules.ts`. *(Waivers execute ONLY in Step 5 `guards.ts`.)*
* **Step 1 — Slot-1 Boots, Modifier & Battle Spell:**
  * Compute unique enemy hero counts (never raw tag sums):
    ```ts
    const ccCount = uniqueHeroesWith(enemies, ['heavy_cc']);
    const magicBurstCount = uniqueHeroesWith(enemies, ['magic_burst']);
    const physThreatCount = uniqueHeroesWith(enemies, ['phys_dive_burst', 'atk_spd_onhit', 'crit_mm']);
    ```
  * Boot selection: `override?.forcedBoots` -> else `tough_boots` if `ccCount >= 2 || magicBurstCount >= 2 || uniqueHeroesWith(enemies, ['heavy_cc', 'magic_burst']) >= 3` -> else `warrior_boots` if `physThreatCount >= 3 && ccCount < 2` -> else `archetype.defaultBoots`.
  * Modifier selection:
    * `role === 'jungle'`: lock `spell = 'retribution'`; modifier = `override?.forcedBlessing` ?? (`archetypeId === 'tank_jungle'` ? `'bloody_retribution'` : `archetypeId.startsWith('assassin_') || archetypeId === 'fighter_burst'` ? `'flame_retribution'` : `'ice_retribution'`).
    * `role === 'roam'`: modifier = `override?.forcedBlessing` ?? (`selfTags.includes('healer_shielder')` ? `'favor'` : `selfTags.includes('engage_setter')` ? `'conceal'` : `selfTags.includes('damage_roamer')` ? `'dire_hit'` : `'encourage'`).
    * Other roles: `modifier = null`.
  * Spell swap hint: evaluate `spells.json` `swapTrigger` (e.g., `heavy_cc >= 2 && squishiness >= 4` -> `purify` hint, **strictly skipped when `role === 'jungle'`** via `excludeRoles: ['jungle']`).
* **Step 2 — Core Lock & Flex Budget:**
  * `core = override?.coreOverrides ?? archetype.coreItems`.
  * Compute `K = 5 - core.length`. Initialize `selected = [boot, ...core]` and `used = new Set([boot.itemId, ...core])`.
* **Step 3 — Coverage-Aware Iterative Greedy Pick-and-Rescore (`K` iterations):**
  * Initialize `pickedInTier = { T1: 0, T2: 0, T3: 0, T4: 0 }` and **`const coveredChannels = new Set<'physical' | 'magic'>()`** (**empty**—populated ONLY by picked T1 flex items, NEVER by Slot-1 boots or core items).
  * For each candidate $i \notin (\text{used} \cup \text{rejectedIds})$ with `ITEM_AFFINITY[i][archetypeId] > 0`:
    * Determine **`effectiveTier(i)`** = highest-priority active triggering tier (`T1 > T2 > T3 > T4`) whose tag gate passes.
    * Compute unique-enemy hit count **$h_i$** as the cardinality of the **set union of distinct enemy hero IDs** matching at least one active triggered tag for $i$ **at `effectiveTier(i)` only**.
    * **Zero-hit guard:** Exclude $i$ if $h_i = 0$.
    * Score candidate $i$ against current state $S$:
      $$\text{score}(i, S) = \text{tierBase}(e_i) \times \text{ITEM\_AFFINITY}[i][a] \times \text{vol}(h_i) \times \text{decay}(i, S) \times \text{gsPenalty}(i, S)$$
      * `vol(h) = 1 + 0.12 * Math.min(h - 1, 3)` (`1 -> 1.00`, `2 -> 1.12`, `3 -> 1.24`, `4+ -> 1.36`).
      * `gsPenalty(i, S)`: if `'golden_staff' in S` -> `0` (skip) for `dead_value`; `0.65` for `converts_to_aspd | ult_passive_only`; else `1.00`.
      * `decay(i, S)` (let $n = \text{pickedInTier}[e_i]$ and $c = \text{items}[i].\text{defenseChannel}$):
        * $n = 0$ -> `1.00`.
        * $e_i = \text{'T1'}$ and $n \ge 1$:
          * Frontline archetypes -> $0.75^n$.
          * Carry archetypes, **orthogonal uncovered channel**: `((c === 'physical' || c === 'magic') && !coveredChannels.has(c) && h_i >= 2) || (c === 'universal' && coveredChannels.size < 2 && h_i >= 2)` -> **`0.72`**.
          * Carry archetypes, **redundant survival** (channel already covered, `coveredChannels.size === 2`, or $h_i < 2$) -> **$0.45^n$**.
        * $e_i \in \{\text{'T2'}, \text{'T3'}, \text{'T4'}\}$ and $n \ge 1$ -> $0.60^n$.
  * **Deterministic Tie-Breaker Chain:** `score DESC` -> `h_i DESC` -> `archetype.defaultFlexItems.indexOf(i) ASC` (fallback `Infinity`) -> lexical `itemId ASC`.
  * Pick top candidate `p`, append to `flexPicks`, add `p` to `used`, increment `pickedInTier[effectiveTier(p)]`. If `effectiveTier(p) === 'T1'`, update `coveredChannels` (`'universal'` adds **both** `'physical'` and `'magic'`).
  * **In-loop pruning:** Add to temporary pruned set any remaining candidate that would collide with `S` on `SINGLE_LIFEBANE_PER_HERO`, `SINGLE_ACTIVE_EQUIPMENT` (including `BootSlot.modifier?.id === 'conceal'`), or `uniquePassiveIds` (respecting `override?.waivers`).
* **Step 4 — Under-Fill & Survival Promotion Ordering:**
  * If `flexPicks.length < K` (0–4 enemies mid-draft), backfill from `archetype.defaultFlexItems` (skipping `used ∪ rejectedIds` and guard collisions), then `UNIVERSAL_DEFENSE_FALLBACKS`.
  * **Slot Insertion / Shift Rules** (1-based: Slot 1 = Boots, Slots 2–6 = items; `C = core.length`):
    * Let `t1Flex` be the first picked flex item with **`tier === 'T1'`** and `(h_i >= 2 || score >= 100)`.
    * If `archetype.corePinPolicy === 'pin_all'` or `!t1Flex`: order is `[boot, ...core, ...flexPicks]`.
    * If `archetype.corePinPolicy === 'allow_slot4_survival'` and `t1Flex` exists:
      * **`C = 3`** (e.g., `mage_burst`): `[boot, core[0], core[1], t1Flex, core[2], ...remainingFlex]` (right-shifts `core[2]` to Slot 5).
      * **`C = 2`** (e.g., `mage_dps_burn`, `fighter_sustain`): `[boot, core[0], core[1], t1Flex, ...remainingFlex]` (`t1Flex` naturally lands at Slot 4).
      * **`C = 1`** (e.g., `support_enchanter`, `tank_jungle`): `[boot, core[0], t1Flex, ...remainingFlex]` (`t1Flex` lands at Slot 3).
      * **`C = 0`** (`tank_roam`): `[boot, t1Flex, ...remainingFlex]` (`t1Flex` lands at Slot 2).
* **Step 5 — Terminating Guard DAG (`guards.ts`):**
  * Run all **8 Guards** in a bounded loop (`MAX_ITERATIONS = 10`) maintaining a monotonically growing `rejectedIds` set and a visited canonical build-ID hash set (cycle guard):
    1. `EXACT_6_SLOTS` *(structural, non-waivable)*: `slots.length === 6`.
    2. `SINGLE_BOOT_SLOT` *(structural, non-waivable)*: `items[slots[0].itemId].flags.includes('is_boots')` and no item in Slots `2–6` has `is_boots`.
    3. `NO_DUPLICATE_ITEM` *(structural, non-waivable)*: all 6 `itemId`s distinct.
    4. `SINGLE_LIFEBANE_PER_HERO`: max 1 item with `lifebane`.
    5. `SINGLE_ACTIVE_EQUIPMENT`: max 1 active-skill equipment across **`BootSlot.modifier` (`roam_blessing: 'conceal'`) AND Slots `2–6` (`is_active_equipment`: `winter_crown`, `wind_of_nature`)**, reflecting MLBB forbidding simultaneous active equipment + forced ~30s shared swap cooldown.
    6. `NO_DUPLICATE_UNIQUE_PASSIVE`: no two items share a `uniquePassiveId` (e.g., `malefic_roar` + `malefic_gun`).
    7. `DAMAGE_CLASS_INTEGRITY`: offensive items (`!flags.includes('defensive')`) must match `hero.damageClass` (or `'universal'`); additionally block pure offensive carry items on `archetype.damageClass === 'universal'` unless waived.
    8. `NO_CRIT_WITH_GOLDEN_STAFF`: if `golden_staff` is present, `dead_value` -> `severity: 'error'` (auto-reject); `converts_to_aspd | ult_passive_only` -> `severity: 'warn'` (allow with concise tradeoff `guardLog`).
  * Any non-structural guard violation waived in `override?.waivers` logs `{ severity: 'waived' }` and skips eviction.
  * Evicted items enter `rejectedIds` permanently and substitute from remaining scored candidates -> `archetype.defaultFlexItems` -> **`UNIVERSAL_DEFENSE_FALLBACKS`** (`['immortality', 'guardian_helmet', 'valkyries_shield', 'antique_cuirass', 'radiant_armor', 'oracle']`). On cycle or pass 10 failure, log `GUARD_CONVERGENCE_FAILURE` and revert to the archetype's CI-verified default build.
* **Step 6 — Early Tier-2 Component `rushTrigger` (Max 1 Primary Pill):**
  * Eligible Tier-2 rush components are filtered by **`archetype.damageClass`**:
    * `'physical'`: `['magic_blade', 'silence_robe', 'steel_legplates', 'dreadnaught_armor']`
    * `'magic'`: `['silence_robe', 'steel_legplates', 'dreadnaught_armor']`
    * `'universal'`: `['silence_robe', 'steel_legplates', 'dreadnaught_armor']` *(never `magic_blade`, protecting physical tanks like Tigreal/Akai/Fredrinn)*
  * **Determine `afterSlot: 1 | 2 | 3`:**
    * `C = 0` (`tank_roam`): suppress rush (promoted T1 survival already builds at Slot 2 immediately after Boots).
    * `C = 1` facing a direct lethal lane opponent: `afterSlot = 1` (buy component after Boots, before Slot 2).
    * `C = 2` (or `C = 3` facing a direct lane opponent): `afterSlot = 2`.
    * `C = 3` facing a non-lane assassin/diver threat: `afterSlot = 3`.
  * **Suppression & Classification (Strict `slot >= afterSlot + 2` Rule):**
    * If the component's completed item (or any T1 item on the same `defenseChannel`) is already placed at **`slot <= afterSlot + 1`**, suppress the rush (Slot `afterSlot + 1` is already your next normal buy).
    * If `component.buildsInto` matches a built item at **`slot s >= afterSlot + 2`** ($s \in [\text{afterSlot} + 2, 6]$): emit `kind: 'build_path_rush'` (*"Buy `<component>` (`${items[id].cost}g`) after Slot `<afterSlot>` -> finishes into Slot `$s` `<target>`"*).
    * Otherwise (lethal lane/dive threat with no matching upgrade in `(afterSlot + 2)..6`): emit `kind: 'temp_survival_hold'` (*"Temp `<component>` (`${items[id].cost}g`) after Slot `<afterSlot>` — hold until Slot 5, then sell"*).
  * **Tie-Breaker (Top 1 Pill):** `kind === 'build_path_rush'` > `'temp_survival_hold'` -> `matchesLaneOpponent` DESC -> parent item score DESC -> `component.cost` ASC -> `componentId` ASC.
* **Step 7 — `lateGameSwap`:**
  * Select highest-ranked unbuilt late-game candidate (e.g., `immortality`, `blood_wings`, `blade_of_despair`, or 3rd-ranked threat counter).
  * Assert `!items[candidate].flags.includes('is_boots')` and run the hypothetical post-swap 6-slot build (Slots `2–6` + `candidate`, with `allowBootlessLateGame: true`) through `guards.ts`.
  * Emit the first candidate that passes with zero errors; if all fail, return `lateGameSwap = null` (omit pill).

### 8.4 `threatRules.ts` & Target / Peel Priority
* **Signature:** `generateThreatRules(input, build: BuildOutput)` — rules with `requiresBuiltItem` render `templateWhenBuilt` iff that item is present in `build.slots`, else `templateWhenAbsent`.
* **Selection & Backfill:** Match rules by precedence (`hero_override` > `self_x_enemy` > `enemy` > `lane_opponent`) -> deduplicate by `topicKey` -> sort `(priority DESC, matchedEnemyCount DESC, id ASC)` -> **`while (rules.length < 4)`** backfill deduplicated defaults from `archetypeBaselineRules[archetypeId]` (priority `10`) -> slice top `5`.
* **1-2-3 Target / Peel Priority Formula:**
  $$\text{targetScore}(e) = (e.\text{squishiness} \times 20) + (e.\text{carryThreat} \times 15) - (e.\text{frontlinePenalty} \times 25) + \text{ARCHETYPE\_ROLE\_BONUS}(a, e)$$
  * **Carry / Dive Archetypes** (header: `Target Priority`): enemy primary role `gold (mm): +20`, `mid (mage): +20`, `jungle (assassin): +10`, `roam (support): +5`, `exp (fighter): 0`, `tank: -15`.
  * **Peel Archetypes (`tank_roam`, `support_enchanter`)** (header: `Priority CC / Peel Targets`): enemy `assassin: +20`, `fighter` with `phys_dive_burst`/`dash_lock`: `+15`, `mm: +5`, `mage: +5`, `support: 0`, `tank: -15`.
  * Sort descending (`squishiness DESC`, `heroId ASC` tie-break), take top 3.

### 8.5 `scorer.ts` (v1.2 — Full Draft Pick/Ban Engine)
```ts
// 1. Pre-exclude Muted before scoring (never encode Muted as 0.0x multiplier)
if (entry.tier === 'muted') return null;

// 2. Positive-domain [0, 100] normalization
const counterScore = clamp(50 + 5 * meanCounterLiftVsEnemies, 0, 100);
const synergyScore = allyIds.length ? clamp(50 + 5 * meanSynergyLiftWithAllies, 0, 100) : 50;
const compBalance  = allyIds.length ? computeCompBalance(candidate, allyIds) : 50;
const baseDraft    = 0.55 * counterScore + 0.25 * synergyScore + 0.20 * compBalance;

// 3. Separate Tier Weight from bounded W/L delta (+/-0.03 per match, max +/-5 net games)
const TIER_WEIGHT = { main: 1.25, comfort: 1.00, unfamiliar: 0.75 } as const;
const clampedDelta = clamp(entry.wlDelta, -0.15, 0.15);
const finalScore = baseDraft * (TIER_WEIGHT[entry.tier] + clampedDelta);
```

---

## 9. MCP Server Adapter (`apps/mcp` — v1.2)
* **Transport:** Local **`stdio`-only** (Streamable HTTP explicitly deferred to v2).
* **Atomic Tools:**
  1. `get_tactical_blueprint({ heroId, role, enemyIds, allyIds?, laneOpponentId? })` -> returns one unified, consistent snapshot (`patch`, `slots`, `rushTrigger`, `lateGameSwap`, `spell`, `spellSwapHint`, `emblem`, `level1Skill`, `maxOrder`, `rules`, `targetPriority`, `guardLogs`).
  2. `validate_build_invariants({ heroId, itemIds, bootModifier?, allowBootlessLateGame? })` -> runs `guards.ts`:
     * Requires `items[itemIds[0]].flags.includes('is_boots')` and no boots in `itemIds[1..5]` (unless `allowBootlessLateGame: true`).
     * **Honors `overrides.json` `waivers`** for `heroId`.
     * Flags any item in `overrides[heroId].bannedItems` with `{ guardId: 'HERO_BANNED_ITEM', severity: 'warn' }` (heuristic preference, not a hard mechanical error).
* **Typed `McpError` Union:**
  ```ts
  type McpError =
    | { code: 'UNKNOWN_HERO_ID'; input: string; suggestions: string[] }
    | { code: 'UNKNOWN_ITEM_ID'; input: string }
    | { code: 'DUPLICATE_HERO_IN_DRAFT'; heroId: string }
    | { code: 'INVALID_SLOT_COUNT'; received: number }
    | { code: 'INVALID_ROLE'; input: string }
    | { code: 'TOO_MANY_ENEMIES'; received: number; max: 5 }
    | { code: 'INVALID_LANE_OPPONENT'; laneOpponentId: string; reason: 'UNKNOWN_HERO_ID' | 'NOT_IN_ENEMY_IDS' };
  ```

---

## 10. Phased Patch-Sync & CI Validation Gate (`scripts/`)

| Flag | `sync_data.ts` Upstream Sources | `validate_bundle.ts` Gate Behavior |
| --- | --- | --- |
| **`--phase=v1.0`** | **None (no-op).** Uses committed `packages/data/*.json` seed files only. | **100% offline on a fresh clone.** Validates Zod schemas, referential IDs, `buildsInto` DAG (`target.tier > source.tier`, rush components `tier === 2`), archetype self-validation, and `<40 KB` SVG asset check. Skips `scripts/.drift_cache/` unless `--with-drift` is explicitly passed. |
| **`--phase=v1.1`** | Populates gitignored `scripts/.drift_cache/` (`items_raw.json`, `heroes_raw.json`) from pinned MIT repos (`p3hndrx/MLBB-API`, `Ceplin03/database-mlbb.Mobile-Legends-Bang-Bang`) + optional hash-only polling of `mlbbdex.com` (SHA-256 digests only). *Caveat: Patch 2.2.38 freshness of both MIT repos is unverified; fall back to hash-only alerts if stale.* | Runs all v1.0 checks + compares normalized `raw.tooltipHash` vs. `items_tags.json` `verifiedTooltipHash` + symmetric reverse checks (`upstreamHeroes \ curatedHeroes` and `upstreamItems \ curatedItemTags`). |
| **`--phase=v1.2`** | Adds Rone Arena API (`arena.rone.dev/api` **primary** -> `arena.fastapicloud.dev/api` **failover**) for `counters.json` with `350ms` spacing + `Retry-After` backoff. | Runs all v1.1 checks + HTTP 200 payload floors (`heroes >= max(130, prev - 2)` [warn on `-1/-2`, hard fail below `-2`], `tier3Items >= 45`, `counterCoverage >= 95%`, win rates in `[30, 75]`) + `unmappedHeroes.length === 0`. |

* **Tooltip Normalization (anti-noise):** `normalizeTooltip(raw)` strips HTML/Markdown -> NFKC normalize -> lowercase -> strip punctuation except `% + - /` -> collapse whitespace -> `.trim()` -> SHA-256.
* **CC BY-SA-Safe Public Drift Issues:** On tooltip hash drift or missing/new IDs, CI preserves the last known-good CDN bundle and opens a GitHub Issue containing **only** `{ itemId / heroId, oldTooltipHash, newTooltipHash, upstreamUrl, filesToReview }`—never raw CC BY-SA tooltip prose.

---

## 11. Testing & Validation

### A. Engine & Data Unit + Property Tests (Vitest — v1.0 Gate)
* **`packages/engine/__tests__/guards.test.ts`:** All 8 guards trigger, substitute monotonically, and log `guardLogs`; `SINGLE_ACTIVE_EQUIPMENT` blocks `conceal` + `winter_crown` / `wind_of_nature`; structural guards reject waivers; cyclic substitutions terminate safely.
* **`packages/engine/__tests__/archetypes.test.ts`:** All **14 archetypes** + `defaultFlexItems` at 0 enemies pass every guard with concrete `ItemId`s.
* **`packages/engine/__tests__/mutateBuild.test.ts`:**
  * Slot contention, `coveredChannels` empty init (never mutated by Slot-1 boots), `rose_gold_meteor` `'universal'` orthogonal vs. redundant decay, `effectiveTier(i)` hit-union semantics, `C in {0, 1, 2, 3}` survival promotion, `afterSlot: 1 | 2 | 3` + `slot >= afterSlot + 2` rush suppression, Jungle/Roam modifiers, and `lateGameSwap` guard filtering.
  * **Base Regression Fixtures:**
    * **Claude** (or **Karrie**, pure unmodified `mm_trinity`) vs. `Aamon, Chang'e, Miya, Dyrroth, Novaria` -> `Tough Boots`, Trinity core, `Wind of Nature`, `Rose Gold Meteor` (3 magic threats -> `93.74 > 85.0`), zero `Windtalker`.
    * **Kagura** (`mage_burst`) vs. `Melissa, Zilong, Mathilda, Selena, Minsitthar` -> `Winter Crown` promoted to Slot 4 (`core[2]` right-shifted to Slot 5), `Glowing Wand` (`85.0`) beats redundant 2nd T1 survival (`63.0`).
* **`packages/engine/__tests__/overrides.test.ts`:** Verify `Obsidia` (and mechanical exceptions like Fanny/Wanwan/Esmeralda) pre-mutation overrides, `bannedItems`, and guard `waivers`.
* **`packages/engine/__tests__/threatRules.test.ts`:** Build-bound rendering (never references unbuilt `winter_crown`), `while (rules.length < 4)` baseline backfill, `topicKey` dedup, and Carry vs. Peel target priority.
* **`packages/engine/__tests__/invariants.fuzz.test.ts`:**
  * **5!-Permutation Invariance:** All `120` permutations of `enemyIds` produce bit-for-bit identical outputs.
  * **Full-Roster × Role Fuzzing:** Seeded PRNG across all `134` heroes x `10` random `0–5` enemy drafts varying `role` across `lanePositions` plus forced `'jungle'` and `'roam'` edge cases (`1,340+` runs) asserting `slots.length === 6 && slots.every(s => s != null && validItemIds.has(s.itemId))`, `0` guard errors, `0` Jungle+Purify leaks, `0` unmapped IDs, convergence within `MAX_ITERATIONS`, and `<10ms` P99.

### B. Golden Benchmark Suite (`packages/engine/__tests__/golden.test.ts` — v1.0 Gate)
* **56 Tagged High-Mythic Immortal / MPL Drafts** (`14` archetypes × `2` Dev/Regression + `2` Frozen Holdout; `patchVerified`, source ref, **`acceptableFlexSets.length <= 2`** per fixture).
* **Assertions:** (1) `0` guard errors, (2) `<10ms` P99, (3) **unordered max-Jaccard flex-slot agreement** `>=0.80` across Holdout (`>=0.55` floor per archetype with `J(m) > 0` on 100% of fixtures), and (4) `100%` **survival-promotion placement accuracy**. *(Holdout failures never justify adding `overrides.json` entries.)*

### C. Phased Pipeline, Surface & E2E Tests
* **`scripts/__tests__/pipeline.test.ts` (v1.0–v1.2):** Offline `--phase=v1.0` fresh-clone pass; renamed ID + normalized `tooltipHash` drift + Hero #135 / New-Item detection; Rone primary 500 failover, 429 `Retry-After` backoff, and HTTP 200 payload floor rejection.
* **`packages/data/__tests__/poolCodec.test.ts` (v1.1):** Base64URL normalization, prototype-pollution key rejection, and hard `4096`-byte pre-decode cap.
* **`apps/web/src/store/__tests__/matchFeedback.test.ts` (v1.1):** `vi.useFakeTimers()` exact `2h` TTL (`119m59s` visible vs. `120m01s` expired) and `wlDelta` clamping.
* **`packages/engine/__tests__/scorer.test.ts` & `apps/mcp/__tests__/mcp.contract.test.ts` (v1.2):** Positive-domain normalization, `Muted` exclusion, stdio Zod contracts, `validate_build_invariants` waiver/`bannedItems` warn parity, and all `McpError` codes.
* **Playwright E2E (`apps/web`):** Desktop (`1280x800`) clean 6-hero lock **`<=26` keystrokes**, and `ka` -> `[1]–[4]` collision + wrong pick + `Backspace`/`Ctrl+Z` recovery **`<=32` keystrokes**; Mobile (`390x844`) bottom-sheet + `44x44px` targets; Offline SW cold reload + `registerType: 'prompt'` patch-bump update pill (+ non-tainted `1080x1920` PNG in v1.1).

---

## 12. Edge Cases & Explicit Tradeoffs
| Scenario / Tradeoff | Resolution |
| --- | --- |
| **5 enemies trigger 4+ counters for 2 flex slots** | Coverage-aware greedy loop picks top 2 orthogonal/priority counters; 3rd threat surfaces via guard-validated `lateGameSwap` (or omitted if illegal). |
| **Ally roamer buys Dominance Ice vs. ranged healer** | Because Dominance Ice's Lifebane aura is short-range (`5` units, `1s`), carry anti-heal (`sea_halberd` / `glowing_wand`) is retained by default when `allyIds` is empty or enemy runs ranged sustain. |
| **Zero-LLM deterministic rules vs. free-form chat** | Sacrifices open-ended Q&A in exchange for `$0` runtime cost, `<10ms` offline latency, zero hallucinations, and concise inline `guardLogs` explaining every swap/rejection. |
| **Monetization & Rone Arena commercial terms** | Launches free/non-commercial; v1.0/v1.1 carry zero Rone Arena dependency. Commercial monetization in v1.2+ requires Rone Arena commercial permission (`arena.rone.dev/permissions`). |