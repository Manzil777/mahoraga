#!/usr/bin/env bash
# Run this yourself, not through the agent. No sudo, no global installs.
# Usage: bash mahoraga_setup.sh [folder holding the downloaded files]
set -euo pipefail

SRC="$(realpath "${1:-$HOME/Downloads}")"
DEST="$HOME/projects/mahoraga"

[[ -e "$DEST" ]] && { echo "$DEST already exists, not touching it."; exit 1; }
for f in AGENTS.md mahoraga_kickoff_prompt.md mahoraga_prd_v2_3.md; do
  [[ -f "$SRC/$f" ]] || { echo "Missing $SRC/$f"; exit 1; }
done
for c in git mise; do
  command -v "$c" >/dev/null || { echo "$c not found"; exit 1; }
done

mkdir -p "$DEST/issues"
cp "$SRC/AGENTS.md" "$DEST/AGENTS.md"
cp "$SRC/mahoraga_prd_v2_3.md" "$DEST/issues/prd.md"
cp "$SRC/mahoraga_kickoff_prompt.md" "$DEST/issues/kickoff.md"

cd "$DEST"
git init -q
printf '%s\n' node_modules/ dist/ .venv/ scripts/.drift_cache/ '*.log' \
  playwright-report/ test-results/ > .gitignore

# Project-local versions, written to ./mise.toml (no -g)
mise use --pin node@24 pnpm@11
mise exec -- node -v
mise exec -- pnpm -v

echo "Ready: $DEST"
