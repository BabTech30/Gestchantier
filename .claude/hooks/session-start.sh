#!/bin/bash
# Nouvelle séance dans le nuage : installe les outils du projet une seule fois, puis rappelle où on en est.
set -euo pipefail
[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
cd "${CLAUDE_PROJECT_DIR:-.}"
hashes=node_modules/.session-start.sha256
if ! sha256sum --check --status "$hashes" 2>/dev/null; then
  rm -f "$hashes"
  npm install --no-audit --no-fund --silent >&2
  sha256sum .claude/hooks/session-start.sh package.json package-lock.json > "$hashes" || rm -f "$hashes"
fi
sed -n '/^## En ce moment/,/^## Décidé/p' docs/suivi.md | sed '$d'
