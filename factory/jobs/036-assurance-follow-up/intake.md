DECISION: ACCEPT
RISK: medium
SURFACES: code
RESCOPED: no

## Summary
- Build `specs/036-assurance-follow-up/spec.md`: repeatable host runs, the cancellable final check, the review scope and the interview guide.

## Decisions taken
- D3 (cancellable final check): the recommended option, because the owner asked for every version up to 1.0.0 to be built and reviews each branch. Recorded in an ADR as confirmed by the merge.
- D4 is settled since 2026-12-21; the spec's "labelled experimental" is out of date.

## Differences from the spec
- `deploy()` passes no cancel to the final check unless its caller gives one, so the existing test of that rule stays as it is.
- A timed-out host run ends the repeat: its editor may still be open.
