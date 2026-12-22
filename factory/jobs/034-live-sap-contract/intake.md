DECISION: ACCEPT
RISK: low
SURFACES: code, docs
RESCOPED: no

## Summary
- Build the repository side of `specs/034-live-sap-contract/spec.md`: checklist, result template, prompt, diagnostics fields and the scan of the public documents. The run itself is the owner's.

## Differences from the spec
- The closed-gate patch no longer applies since 0.3.6: the contingency names the constant instead.
- "Wrong package" is a case of its own, LQ-T14. The two later test scenarios keep LQ-T12 and LQ-T13.
- The scan allows Simulation's request numbers.
- Milestone 0.4.0 stays open until the owner's run (FR-012).
