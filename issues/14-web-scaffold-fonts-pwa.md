# 14 — `apps/web` Scaffold, Synthetic `DataBundle` Loader & Subsetted Fonts (`v1.0-web-01`)

* **Type:** HITL
* **Branch:** `chore/14-web-scaffold-fonts-pwa` (merge `--no-ff` into `integration/v1.0-web`)
* **User stories / requirements:** FR-9 (offline-first build), NFR-2 (PWA `registerType: 'prompt'` + subsetted WOFF2 fonts), NFR-5 (`$0` static build), PRD §§3, 6

## What to build

Scaffold `apps/web` as a Vite + React + TypeScript PWA workspace package (`@mahoraga/web`) wired to `@mahoraga/engine` and `@mahoraga/data` (types-only, zero runtime `zod` in the web bundle until v1.1 `#pool=`), with `vite-plugin-pwa` configured as `registerType: 'prompt'` (never `skipWaiting()` mid-draft). Add a synthetic `DataBundle` fixture under `apps/web/src/data/fixtures/synthetic_web_bundle.ts` behind a clean `loadDataBundle.ts` seam so Track C can swap in real Patch `2.2.38` JSON later without touching UI components. Generate subsetted `Inter` + `JetBrains Mono` WOFF2 fonts (`~55 KB`) from official OFL-1.1 releases using `fonttools` + `brotli` in `./.venv`, keeping license files alongside the fonts.

## Owned files

- `pnpm-workspace.yaml` (add `apps/*`; keep `saveExact: true`, `minimumReleaseAge: 20160`, `storeDir: .pnpm-store`, `allowBuilds: { esbuild: false }`)
- `eslint.config.mjs` (change `dist/**` to `**/dist/**`; add `eslint-plugin-react-hooks` scoped to `apps/web/**/*.{ts,tsx}`)
- `package.json` (root `typecheck` also checks `apps/web/tsconfig.json`, or adds `typecheck:web`)
- `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/vite.config.ts`, `apps/web/index.html`
- `apps/web/public/fonts/*.woff2` + OFL-1.1 license files
- `apps/web/src/main.tsx`, `apps/web/src/App.tsx`, `apps/web/src/index.css`
- `apps/web/src/data/loadDataBundle.ts`, `apps/web/src/data/fixtures/synthetic_web_bundle.ts`
- `.venv/` (local, gitignored — not committed)

## Acceptance criteria

- [ ] Approved dependency names and exact `>=14`-day-old versions are installed via unsandboxed `pnpm install` using `env -u MISE_DATA_DIR`, `MISE_AUTO_INSTALL=false`, and `[ "$(node -v)" = v24.24.0 ] && [ "$(pnpm -v)" = 11.29.1 ]` (never `mise install`). `eslint-plugin-react-refresh` is excluded; `allowBuilds` remains `{ esbuild: false }` unless separately approved.
- [ ] `tsconfig.base.json` and `packages/engine/tsconfig.json` remain strictly `lib: ["ES2023"]`; `packages/data/tsconfig.json` remains `lib: ["ES2023", "DOM"]`, `types: []`; `apps/web/tsconfig.json` owns `["ES2023", "DOM", "DOM.Iterable"]` and `jsx: "react-jsx"`.
- [ ] `packages/engine` keeps `"dependencies": {}` and its exact 10 public exports; `apps/web` uses `import type` only from `@mahoraga/data/types` and ships zero runtime `zod` in `apps/web/dist/`.
- [ ] `vite-plugin-pwa` uses `registerType: 'prompt'` with no unconditional `skipWaiting: true` and precaches app shell, data/assets, and subsetted WOFF2 fonts.
- [ ] Official `Inter` (`rsms/inter`, OFL-1.1) and `JetBrains Mono` (`JetBrains/JetBrainsMono`, OFL-1.1) releases are subsetted offline via `./.venv` `fonttools` + `brotli` to `~55 KB` total, explicitly covering ASCII `U+0020–007E`, `→` (`U+2192`), `—` (`U+2014`), `©` (`U+00A9`), and `U+00C0–00FF`, with OFL-1.1 license files included.
- [ ] Synthetic fixture uses `patch: 'synthetic-0.0.0'`, clearly synthetic hero IDs/names/aliases (including 5 synthetic `ka*` heroes for collision testing), dummy `'0'.repeat(64)` tooltip hashes, and zero files under `packages/data/*.json`; `App.tsx` displays a visible non-dismissible `"SYNTHETIC FIXTURE DATA — NOT PATCH 2.2.38"` banner whenever `bundle.patch.startsWith('synthetic-')`.
- [ ] `tsc --noEmit` (all 4 configs), `eslint .`, `vitest run --maxWorkers=2`, and `pnpm --filter @mahoraga/web build` exit `0` offline on `localhost` with zero network calls.

## Blocked by

- User approval of exact package versions, font/tool downloads, and unsandboxed install commands.
