DECISION: ACCEPT
RISK: medium
SURFACES: code
RESCOPED: no

## Summary

- Build `specs/046-transport-inspector-read-only/spec.md`; the recommended defaults of its open decisions. ADR `the-transports-view-reads-and-never-changes`.

## Differences from the spec

- A task without a valid number makes the listing incomplete: its objects could be the ones looked for.
- Requests in the released or customizing part of an answer are used as evidence but not listed.
- When the active connection changes, the old list is hidden and one row offers Refresh.
- Inspect reads the list again if something was deployed since it was read.
- A field over 256 characters rejects the list (User Story 1), it is not cut.
