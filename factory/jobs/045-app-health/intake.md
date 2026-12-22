DECISION: ACCEPT
RISK: medium
SURFACES: code
RESCOPED: no

## Summary

- Build `specs/045-app-health/spec.md`; the recommended defaults of all three open decisions. ADR `the-health-check-says-only-what-it-saw`.

## Differences from the spec

- The option is called "Last verified state from this workspace": a baseline can also come from an import or from Use SAP Version as Baseline, and the report says which.
- `servedFinding` stops after the first refused read, so that a refused sign-in is not repeated.
- An application in `webapp/` or `WebContent/` of its BSP is looked up there.
- `fdm.inspectRequest` is not linked yet (spec 046).
