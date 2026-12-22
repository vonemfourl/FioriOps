DECISION: ACCEPT
RISK: medium
SURFACES: code, security
RESCOPED: no

## Summary
- Build `specs/027-ui5-input-fingerprint/spec.md` (review of 0.3.4, finding R10, job 035-E). The defaults of its open decisions apply.

## Differences from the spec
- The folder watchers are in `sourceFolders()` of `src/extension.ts` instead of inside `watchEdits()`, which keeps that function short.
- `AGENTS.md` lists the two modules and the ADR; the spec had left that to the owner, and later jobs have done the same for theirs.
- The fixture of the custom task is in `test/stamp.cjs`, shared by two test files.
