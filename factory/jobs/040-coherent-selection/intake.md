DECISION: ACCEPT
RISK: high
SURFACES: code
RESCOPED: no

## Summary

- Build `specs/040-coherent-selection/spec.md`. D1(a), D2(a).

## Differences from the spec

- The selection of a run comes from its review or its history entry; a button carries none, so there is nothing to alter.
- References to new files are found in every selected text file by name, not only in `define()`, `controllerName` and `fragmentName`.
- `ui5-local.yaml` is not copied: the UI5 CLI does not read it. Every reason in `src/ui5project.ts` for not reusing a build refuses a selection.
- FR-013: a file that others add or change on SAP during the run is reported as in every deployment (spec 030), not a failed check.
- The review binds sizes for selections only: an ordinary run still ignores a change of line ends alone.
- The rows show what was left out under Not selected.
