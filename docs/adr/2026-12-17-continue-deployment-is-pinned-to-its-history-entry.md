# Continue Deployment is pinned to its history entry

Date: 2026-12-17. Tested in the test editor with Simulation and against the loopback SAP mock only.

## Decision

- Every **Continue Deployment** action carries the id of the history entry it continues. A retry continues that entry or nothing; its connection, BSP, package, source and transport request come from the entry, not from the choices remembered for the application.
- An entry that a later deployment of the same application and target completed or replaced is refused before any question or SAP request. For a replaced one the message offers **Continue Latest Deployment**.
- The connection is the one recorded in the entry when it still has the run's address and client, else the first saved one with the run's address, client and user. Editing a connection gives it a new id, so the id alone is not enough.
- Every plan of a target with an unfinished run starts with that run's **Continue Deployment** row.

## Why

- The button followed the remembered choices. After cancelling a run to one BSP and then a run to another, the first button continued the second run (review of 0.3.4, finding R2).

## Consequences

- **Retry Interrupted Deployment** from the Command Palette lists the unfinished runs instead of asking for a target.
- If SAP reports another package for the BSP than the entry has, the retry stops before a transport request is chosen.

## Rejected

- **Continue the newest run of the target silently.** The button described another run.
- **Match connections by address and client only.** Two connections with different users would deploy as the wrong user.
