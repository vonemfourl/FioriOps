DECISION: ACCEPT
RISK: medium
SURFACES: code
RESCOPED: no

## Summary

- Build `specs/038-live-review-surface/spec.md`. D1 to D3 as recommended.

## Differences from the spec

- `keepLocal` refuses stale rows too.
- FR-010: a run that fails after another target was chosen voids the comparison; a run that plans replaces it anyway.
- `fdm.open` also opens a local change listed without a comparison.
- A side SAP does not have reads "Not on SAP" in the comparison of a preview too.
