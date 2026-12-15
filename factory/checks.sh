#!/usr/bin/env bash
# The repo's checks. Exit 0 only when the branch is fit to review.
# Run from the checkout or worktree to be checked.
set -euo pipefail
npm run lint
npm test
npx vsce package --no-dependencies --allow-missing-repository --no-rewrite-relative-links --out "${TMPDIR:-/tmp}/fdm-gate-$$.vsix" >/dev/null
rm -f "${TMPDIR:-/tmp}/fdm-gate-$$.vsix"
echo "checks passed"
