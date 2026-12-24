Read AGENTS.md and issues/prd.md completely before doing anything.

GOAL FOR THIS SESSION
The foundation of Mahoraga v1.0: monorepo, data contracts and engine.
Out of scope: UI, PWA, Playwright, and everything in v1.1 and v1.2.

STEP 1 (now, plan mode, no edits)
Give me:
a) a file-by-file plan for steps 2 to 5
b) every command that will need the network or must leave the sandbox
c) the dependencies you intend to add, and why
d) gaps and contradictions in the PRD, each with a proposed fix. Start with these:
   - --phase=v1.0 expects committed JSON seed data, but none exists
   - ITEM_AFFINITY has no values, yet fixtures expect 93.74, 85.0 and 63.0
   - there is no EngineInput type, and no stated way for the zero-dependency engine to receive data (suggestion: mutateBuild(input, bundle))
   - "tier" means item tier 1-3 in items_tags and threat tier T1-T4 elsewhere
Then stop and wait for my approval.

AFTER APPROVAL
Step 2, sandbox check: run `touch ~/agy-sandbox-probe` inside the sandbox, then stop. I will check from my own terminal. Continue only when I say the file is not there.

Step 3, scaffold: pnpm workspace with packages/data, packages/engine and scripts/; tsconfig with verbatimModuleSyntax; ESLint import ban; Vitest. Before installing, show each package with its exact version and release date, looked up rather than recalled.

Step 4, contracts: types.ts, schemas.ts, validate_bundle.ts --phase=v1.0 (it must fail loudly and name what is missing), and docs/DATA_TODO.md listing every data file and field I have to supply.

Step 5, engine: guards.ts, then mutateBuild.ts, then threatRules.ts, tests first. Use made-up fixtures in __tests__/fixtures, file names starting with synthetic_. Real-hero regression tests and golden tests stay it.todo until I supply data.

AFTER EACH STEP
Run typecheck, lint and tests (once they exist), show the real output, commit locally, and stop.

DONE MEANS
Typecheck and lint clean, engine tests pass on synthetic data, packages/engine has "dependencies": {}, git status is clean, and you list what is still blocked on real data.
