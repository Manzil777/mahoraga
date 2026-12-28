# 17 — Desktop Fast Mode UI & Blueprint Card (`v1.0-web-04`)

* **Type:** AFK
* **Branch:** `feat/17-desktop-fast-mode-ui` (merge `--no-ff` into `integration/v1.0-web`)
* **User stories / requirements:** FR-5, PRD §3 (Settings telemetry toggle + JSON export), PRD §5 (Fast Mode Desktop Flow), NFR-1, NFR-2 (update pill), NFR-3 (dark mode `1024px+`, storage banner), NFR-4 (attribution footer)

## What to build

Build the dark-mode-first Desktop Fast Mode UI (`1024px+`) and pure hero search/ranking module (`heroSearch.ts`). Users pick their Role, navigate slots via `/`, resolve hero collisions via `[1]–[4]`, confirm `#1` and auto-advance with `Enter`/`Tab`, clear search with `Esc`, undo with `Backspace`/`Ctrl+Z`, tag lane opponent via `L` or 1-click (showing `"inferred"` when auto-derived), and lock with `Ctrl/Cmd+Enter` into the frozen Loading-Screen Blueprint Card. Wire synchronous `mutateBuild` + `generateThreatRules` (reading `build.guardLogs` directly without double-running `runGuards`), Settings -> Local Playtest Telemetry toggle + JSON export, storage-fallback banner, synthetic-data banner, quiet `registerType: 'prompt'` update pill, and verbatim NFR-4 attribution footer.

Out of scope in v1.0 (defer cleanly): v1.1 `Win/Loss` top banner, `#pool=` UI, `Save 9:16 PNG`, v1.2 Full Draft toggle, and Rone Arena attribution.

## Owned files

- `apps/web/src/search/heroSearch.ts`
- `apps/web/src/search/__tests__/heroSearch.test.ts`
- `apps/web/src/components/RoleStrip.tsx`
- `apps/web/src/components/HeroPicker.tsx`
- `apps/web/src/components/BlueprintCard.tsx`
- `apps/web/src/components/TelemetrySettings.tsx`
- `apps/web/src/components/UpdatePill.tsx`
- `apps/web/src/components/Footer.tsx`
- `apps/web/src/components/__tests__/desktopFastMode.test.tsx`
- `apps/web/src/App.tsx`
- `apps/web/src/styles/desktop.css`

## Acceptance criteria

- [ ] Search ranks matches strictly as: (1) exact curated alias -> (2) context boost (Role + unpicked + `pickPriority`, with optional hook param for future v1.1 Mains/`wlDelta`) -> (3) prefix match -> (4) fuzzy substring; renders top 4 inline matches with `[1]–[4]` quick-select keys (resolving 5-way synthetic `ka` collisions cleanly).
- [ ] Keyboard bindings work end-to-end: `/` focuses picker, `[1]–[4]` selects inline match, `Enter`/`Tab` selects `#1` and auto-advances to next empty slot, `Esc` clears search, `Backspace` (on empty input) / `Ctrl+Z` undoes, `L` or 1-click tags `laneOpponentId` (labeled `"inferred"` when auto-derived), and `Ctrl/Cmd+Enter` or `[Lock Blueprint]` freezes the card.
- [ ] Blueprint Card renders: header (SVG monogram badge, archetype tag, patch badge), exact 6-slot buy order strip (flex reason badges, at most 1 primary `rushTrigger` pill, optional `lateGameSwap` omitted when `null`), setup strip (battle spell + conditional swap hint | emblem + 3 talents | level-1 skill & max order), 4–5 single-line matchup rules with bold hero/item keywords, and priority strip (`Target Priority` vs `Priority CC / Peel Targets` for `tank_roam`/`support_enchanter`).
- [ ] Displays non-blocking storage-fallback banner when `localStorage` throws, non-dismissible synthetic-data banner when `bundle.patch.startsWith('synthetic-')`, Settings -> Local Playtest Telemetry opt-in toggle (default off) + local JSON export button, quiet *"Patch v2.2.x ready — [Reload]"* update pill wired to `vite-plugin-pwa`'s prompt callback (no auto-reload mid-draft), and verbatim NFR-4 footer credit (without Rone Arena).
- [ ] Unit tests (`heroSearch.test.ts`) and `@testing-library/react` + `jsdom` tests (`desktopFastMode.test.tsx`) pass, plus `tsc --noEmit` (all 4 configs), `eslint .`, `vitest run --maxWorkers=2`, Verifier, and Judge.

## Blocked by

- `issues/15-parametric-svg-badges.md`
- `issues/16-draft-store-storage-telemetry.md`
