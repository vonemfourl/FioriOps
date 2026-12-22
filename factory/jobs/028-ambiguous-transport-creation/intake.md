DECISION: ACCEPT
RISK: high
SURFACES: code, security
RESCOPED: no

## Summary
- Build `specs/028-ambiguous-transport-creation/spec.md` (review of 0.3.4, finding R4, job 035-F). The defaults of its open decisions apply.

## Differences from the spec
- FR-009 (the patch that closes the transport gate still applies) no longer holds: the lines around the gate changed in 0.3.6. To close the gate, set `TRANSPORT_DEPLOY` to `false` in `src/cts.ts`.
- The mock server's password in `test/live.test.cjs` stays as it is; it is a fixed word for a loopback server.
- For a dropped connection or a timeout, the message ends with the cause ("Cause: Network timeout"), as every `Shown` error with a known cause does.
