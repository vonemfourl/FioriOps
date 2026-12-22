DECISION: ACCEPT
RISK: high
SURFACES: code, security, ui
RESCOPED: yes

## Summary
- Build `specs/025-retry-consent-per-file/spec.md` (review of 0.3.4, finding R3, job 035-C) on top of 024 and 026.

## Differences from the spec
- `planStage()` was already split by 0.3.6 (`planBaseline()`): the approvals are applied there; only `resolveBundle()` is extracted.
- Keep Local Version (0.3.6) came after the spec. It only moved the baseline, so a blocked retry would have stopped at the same approval again. It now renews the approval of a file that has one (`reapprove()` in `src/rowcommands.ts`).
- An application that moved to another folder on SAP: approvals apply by name to the new folder and block unless SAP holds the approved version there.
