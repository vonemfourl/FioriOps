DECISION: ACCEPT
RISK: high
SURFACES: code
RESCOPED: no

## Summary

- Build `specs/041-preflight-evidence/spec.md`. Open decisions: 1(a) no extra read of the manifest on SAP, 2(a) no remembered 403.

## Differences from the spec

- A request created during the run counts as proven: SAP has just answered with it. The spec's rules would have called it "entered by hand".
- A conflict that Full will overwrite is a Warning, not a Pass: the spec left the case open.
- In a preview the Readiness row stands above the first file group and below the row with what to do next.
- `evidenceOf()` was not needed: `readiness()` in `src/deployment.ts` builds the evidence.
