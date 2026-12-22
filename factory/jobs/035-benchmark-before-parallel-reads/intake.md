DECISION: ACCEPT
RISK: medium
SURFACES: code
RESCOPED: no

## Summary
- Build `specs/035-benchmark-before-parallel-reads/spec.md`. `READ_LIMIT` stays 1.

## Differences from the spec
- The recorded run is smaller than the full matrix: 1,000 files at 100 ms with five trials takes hours. `TEST-RESULTS.md` names the command that was run.
- A file removed on SAP during the run counts as drift too.
