#!/usr/bin/env bash
# The repo's checks. Exit 0 only when the branch is fit to review.
# Run from the checkout or worktree to be checked.
set -euo pipefail
npm run lint
npm test
npx vsce package --no-dependencies --allow-missing-repository --no-rewrite-relative-links --out "${TMPDIR:-/tmp}/fdm-gate-$$.vsix" >/dev/null
rm -f "${TMPDIR:-/tmp}/fdm-gate-$$.vsix"
# Development material must never ship in the VSIX.
if npx vsce ls --no-dependencies 2>/dev/null | grep -E '^(specs|factory|docs|\.specify|\.claude|src|test)/|^(AGENTS|CLAUDE)\.md$'; then
  echo "development files would ship in the VSIX (listed above)" >&2
  exit 1
fi
echo "checks passed"
