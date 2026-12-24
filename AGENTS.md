# Mahoraga: agent rules

Zero-LLM, deterministic MLBB 5v5 build engine. Spec: `issues/prd.md` (v2.3, frozen).
On system safety, this file wins. On product behaviour, the PRD wins.

## Machine
Omarchy (Arch), i5-8250U, 8 GB RAM. The system is off limits. This project needs zero system packages.

## Never
- `sudo`, `pkexec`, `pacman`, `yay`, `paru`, `omarchy`, `omarchy-*`, `systemctl`, `docker`, `ufw`, `curl | sh`
- Global installs: `npm -g`, `pnpm add -g`, `mise use -g/--global`, `corepack enable`, `pipx`, pip outside `./.venv`, `--break-system-packages`
- Writing outside this folder, including `~/.bashrc`, `~/.config`, `~/.local/share/omarchy`, `/usr`, `/etc`, `~/miniconda3`
- `git push`, force operations, deleting files you did not create

If a step seems to need any of these, stop and explain. Do not work around a blocked command.
Before leaving the sandbox, show the exact command and why.

## Toolchain
- Run tools as `mise exec -- pnpm ...`. Versions are pinned in `mise.toml`; ask before changing them.
- `pnpm-workspace.yaml`: `saveExact: true`, `minimumReleaseAge: 20160` (14 days), no exclusions.
- List new packages and the reason before installing. Ask before adding anything to `allowBuilds`.
- Vitest: max 2 workers, `vitest run` only. Dev server on localhost only, never `--host`.
- Playwright (later): `PLAYWRIGHT_BROWSERS_PATH=0`, Chromium only, never `--with-deps`.
- Python (font subsetting, later): `/usr/bin/python -m venv .venv`, then `.venv/bin/pip`.

## Data integrity
- Never invent hero, item, emblem, spell, affinity or patch data, or golden drafts. If it is missing, ask.
- Never write or edit Holdout fixtures. Never add `overrides.json` entries or loosen thresholds to pass a test.
- Item `tier` (1-3) and threat tier (T1-T4) are different things.

## Reporting
Show real command output. State what failed or was skipped.
