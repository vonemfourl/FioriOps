DECISION: ACCEPT
RISK: high
SURFACES: code
RESCOPED: no

## Summary

- Build `specs/043-opt-in-snapshots/spec.md`. Open decisions: 1 the recommended defaults, 2(a) remote windows off until approved per host, 3(a) Simulation is captured too. ADR `recovery-snapshots-are-kept-only-on-request`.

## Differences from the spec

- The policy "off" reads "Recovery snapshots are off".
- Digests per file stay in the newest 20 history entries and those with stored content: the whole history is written to workspace state twice per uploaded file.
- `src/vault.ts` (spec 039) seals and opens; `seal`/`unseal` are not repeated. The commands are in `src/snapshotflow.ts`, so `src/snapshots.ts` asks the user nothing.
- Compare Versions shows metadata in a dialog, not in a saved document.
- The copies are read where the application is in its BSP (`webapp/`, `WebContent/`).
- A capture can be cancelled.
