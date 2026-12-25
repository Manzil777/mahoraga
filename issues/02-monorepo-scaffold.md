# 02 — Monorepo Scaffold with Enforced Zero-Dependency Engine Seam

* **Type:** HITL *(requires user approval of exact looked-up package versions/release dates and network install)*
* **Branch:** `chore/02-monorepo-scaffold`
* **User stories / requirements:** FR-9 foundation, PRD Section 6 zero-dependency enforcement

## What to build

Scaffold the `pnpm` workspace containing `packages/data`, `packages/engine`, and root-run `scripts/` with TypeScript (`strict: true`, `verbatimModuleSyntax: true`), ESLint flat config enforcing the runtime import ban inside `packages/engine`, and Vitest (`maxWorkers: 2`, `vitest run` only). Configure `.gitignore`, `pnpm-workspace.yaml` (`saveExact: true`, `minimumReleaseAge: 20160`, `storeDir: .pnpm-store`), and ignore `.pnpm-store/` and `.worktrees/` across ESLint, Vitest, and TypeScript. Commit `mise.toml` without modifying it.

## Acceptance criteria

- [ ] Exact versions and release dates (each >= 14 days old) for all planned packages are looked up via `npm view` and approved by the user before installing; nothing is added to `allowBuilds` without approval.
- [ ] `.gitignore` includes `.pnpm-store/` and `.worktrees/` before the first `pnpm install`.
- [ ] `packages/engine/package.json` declares `"dependencies": {}`.
- [ ] ESLint rejects runtime imports from `zod` or `@mahoraga/data` inside `packages/engine/**` while allowing `import type` from `@mahoraga/data/types`.
- [ ] `.pnpm-store/` and `.worktrees/` are excluded in ESLint global ignores, Vitest (`configDefaults.exclude`), and `tsconfig`.
- [ ] `typecheck`, `lint`, and a smoke `vitest run` pass through `mise exec`, with real output shown; merged via `--no-ff` after verifier and judge pass.

## Blocked by

- `issues/01-sandbox-probe-and-repo-alignment.md`
