DECISION: ACCEPT
RISK: medium
SURFACES: protocol
RESCOPED: yes

## Summary
- Build the bounded parallel reads of `specs/010-fast-inventory/spec.md`: FR-001 to FR-004, FR-010, FR-011, FR-013 and the matching part of FR-012.
- Left out: remembering version tags and asking SAP "not modified" (FR-005 to FR-009). It would give a wrong plan if SAP ever keeps a tag for changed content, so it waits for a check on a real system.

## Scope
- Inventory reads (folder listings and file reads) run in parallel with a limit of 6 in progress, never more, and start only after the session's sign-in exchange has finished.
- Every request that changes SAP stays strictly sequential, the preload last. The readback after an upload stays a full read.
- Import uses the same bounded reads and reports progress correctly when files finish out of order.
- The plan from a parallel inventory equals the plan from a sequential one for the same remote state. Cancelling (job 004) still stops between reads and leaves no request running unobserved.
- Errors: the first failure stops the inventory with the same message as today; no partial inventory is used.
- Not in scope: any stored tag or hash, conditional requests, a setting for the limit.

## Why
Inventory reads every file one after another, which makes Preview slow for apps with a few hundred files. Whether a real system accepts 6 parallel reads on one session without throttling or lock errors is not verified here; the docs say so.
