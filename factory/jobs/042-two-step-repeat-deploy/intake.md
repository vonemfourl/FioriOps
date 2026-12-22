DECISION: ACCEPT
RISK: high
SURFACES: code
RESCOPED: no

## Summary

- Build `specs/042-two-step-repeat-deploy/spec.md`. Open decisions: 1(a) the default key, 2(a) ask for the application when no editor decides.

## Differences from the spec

- "Unfinished" is judged for the verified target only. An abandoned run to another system would otherwise switch the short way off for good.
- The review is kept before the question, so Escape leaves a working Deploy button too, not only Compare.
- One notification for a run that ends as a preview: the reason goes before the preview's own text.
- Warnings also stand in the question.
- A change on SAP while the question is open is tested against the HTTPS mock: Simulation holds SAP's state in memory during a run.
