DECISION: ACCEPT
RISK: high
SURFACES: code
RESCOPED: no

## Summary
- Build `specs/037-sync-classifier/spec.md`.

## Decisions taken
- D1 (a) and D2 as recommended; ADR `remote-changes-outside-the-preload-do-not-block`. D3 is a proposal and is not built.

## Differences from the spec
- `inBundle` of spec 029 decides what is bundled; it knows the source and the exclusions. No second list of extensions.
- A preload changed on SAP makes every remote change block, as before, so that pulling the last one still settles the preload.
- "New on SAP" needs a baseline with `kept` (spec 029). Such a file is recorded by the next deployment (specs 029, 030), then listed under Kept on SAP.
- FR-012: `inventory()` never returns a partial list, so `plan()` has no "unknown" input and no row for it; `classify()` defines the state.
- Remote changes that block keep Keep Local; "all" on a group means the files of that group.
