DECISION: ACCEPT
RISK: low
SURFACES: docs
RESCOPED: yes

## Summary
- Build the part of `specs/033-live-evidence-wording/spec.md` (review of 0.3.4, finding R8, job 036-D) that is still open.

## Why it is rescoped
- The spec was written on 2026-12-17 and keeps "experimental" and "pending" in README, user guide and listing. On 2026-12-21 the owner reported transport deployments end to end and had that label removed (ADR of 2026-12-16, amendment). The later decision wins: README, user guide, listing and AGENTS.md are not changed.
- Left: `SAP-UAT-GUIDE.md`, `PUBLISHING.md` and `MARKETPLACE-CHECKLIST.md` still said that nothing ran on a real system. They now point to `TEST-RESULTS.md`, and a test keeps the old sentences out.
- Dropped: the changes to the closed-gate patch, which no longer applies.
- No document names a supported SAP release, a system or a request.
