DECISION: ACCEPT
RISK: high
SURFACES: code
RESCOPED: no

## Summary
- Build `specs/029-preload-replacement-guard/spec.md` (review of 0.3.4, finding R5, job 035-G). The defaults of its open decisions apply.

## Differences from the spec
- Keep Local Version (0.3.6) came after the spec. On a module the project does not have, it would have marked the module as settled and let the preload be replaced without it. It is not offered there, and Keep All Local Versions skips it.
- The check of the closed-gate patch no longer applies (see job 028).
