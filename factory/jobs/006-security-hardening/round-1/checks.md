GATE: FAIL

## Summary
- factory/checks.sh exit code 0 on c470f85
- ℹ tests 177 ℹ pass 176 ℹ fail 0 
- protected file changed: .specify/memory/constitution.md

Full output: checks.log

## Orchestrator note on the FAIL
`factory/checks.sh` itself passed (177 tests, 176 pass, 1 skipped as before). The gate reports FAIL only because `.specify/memory/constitution.md` is a protected path. The brief for this job allowed one minimal change to it for FR-009: one sentence in principle V (SAP's message may be shown or logged only as one bounded line of plain text), version 1.0.1, with an ADR. The reviewers and the approver are asked to judge that amendment; the owner is told in the run summary.
