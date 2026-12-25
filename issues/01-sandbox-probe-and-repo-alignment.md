# 01 — Sandbox Probe & Repository / Issues Alignment

* **Type:** HITL
* **Branch:** `chore/01-repo-issues-alignment`
* **User stories / requirements:** Environment safety gate (`AGENTS.md`), kickoff Step 2

## What to build

Verify sandbox filesystem isolation with the one-time home-directory probe, align the PRD path to `issues/prd.md`, record all approved architectural and workflow rulings in `issues/decisions.md`, and publish the local vertical-slice issue backlog (`issues/01-*.md` through `issues/11-*.md`). Keep `issues/mahoraga_kickoff_prompt.md` untouched and `mise.toml` untracked for slice `02`.

## Acceptance criteria

- [x] Sandbox probe (`touch ~/agy-sandbox-probe`) fails inside the sandbox and user confirms it does not exist on the host.
- [ ] `issues/prd.md` holds the exact contents of the former `issues/mahoraga_prd_v2_3.md` (renamed via `mv`, not `git mv`).
- [ ] `issues/decisions.md` records all rulings from sections 1–6 and explicitly overrides `issues/prd.md` and `issues/mahoraga_kickoff_prompt.md`.
- [ ] Local issue files `issues/01-*.md` through `issues/11-*.md` exist with template sections, HITL/AFK tags, and real dependency references.
- [ ] `issues/mahoraga_kickoff_prompt.md` is untouched and `mise.toml` remains untracked.
- [ ] Committed on `chore/01-repo-issues-alignment` (staged by name) and merged with `git merge --no-ff` only after fresh-context verifier and judge pass.

## Blocked by

None - can start immediately.
