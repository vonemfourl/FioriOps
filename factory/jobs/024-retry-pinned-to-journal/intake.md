DECISION: ACCEPT
RISK: medium
SURFACES: code, ui
RESCOPED: no

## Summary
- Build `specs/024-retry-pinned-to-journal/spec.md` (review of 0.3.4, finding R2, job 035-B).

## Base
- The spec was measured at `7c287af`; this job starts at `dfa45ba` (0.3.6 and the changes after it). Function sizes there: `run` 105, all others this job edits below 100. Nothing the plan edits had moved in a way that changes it.
- New since the spec: `src/rowcommands.ts:redraw()` shows the plan again after a pull or Keep Local Version. Like a plan restored by a local edit, it shows no Continue Deployment row; spec 026, in the same release, covers both.
- "Absent before 0.3.5" in two code comments reads "up to 0.3.6"; the release is 0.3.7.
