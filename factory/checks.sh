#!/usr/bin/env bash
# The repo's checks. Exit 0 only when the branch is fit to review.
# Run from the checkout or worktree to be checked.
set -euo pipefail
npm run lint
# No function in src/ over 150 lines, arrow functions and methods included.
node factory/lengths.cjs 150
npm test
npx vsce package --no-dependencies --out "${TMPDIR:-/tmp}/fdm-gate-$$.vsix" >/dev/null
rm -f "${TMPDIR:-/tmp}/fdm-gate-$$.vsix"
# Development material must never ship in the VSIX.
if npx vsce ls --no-dependencies 2>/dev/null | grep -vE '^docs/(demo/[A-Za-z0-9._-]+\.gif|(USER-GUIDE|TROUBLESHOOTING|OPERATIONS)\.md)$' | grep -E '^(specs|factory|docs|\.specify|\.claude|src|test)/|^(AGENTS|CLAUDE)\.md$'; then
  echo "development files would ship in the VSIX (listed above)" >&2
  exit 1
fi
echo "checks passed"
