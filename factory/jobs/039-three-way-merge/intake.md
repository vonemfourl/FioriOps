DECISION: ACCEPT
RISK: high
SURFACES: code
RESCOPED: no

## Summary

- Build `specs/039-three-way-merge/spec.md`. D1(a).

## Differences from the spec

- D2: encrypted instead of plain (ADR), in `src/vault.ts` for spec 043 too.
- The merge code is in `src/mergeflow.ts`; recording in `src/common.ts`.
- The scope has no source: only source files are kept.
- Accept can also start above the draft or in the Command Palette: a notification's buttons go with it.
- Editor versions are not compared; unsaved changes and the bytes on disk are.
- The setting is read at each use, so it needs no listener. Turned off, the copies stay until they expire or are deleted, and the command still shows them.
