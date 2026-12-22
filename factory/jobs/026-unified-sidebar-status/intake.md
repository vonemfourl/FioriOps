DECISION: ACCEPT
RISK: medium
SURFACES: code, ui
RESCOPED: yes

## Summary
- Build `specs/026-unified-sidebar-status/spec.md` (review of 0.3.4, finding R9, job 035-D) on top of 024. The spec had no goldfish review.

## Differences from the spec
- FR-003 (choices stored only after a plan): the first choices of an application, and choices whose plan failed with an error, are stored too. Otherwise a timeout while SAP is read would ask for the BSP again, a defect the owner had reported and 0.3.5 fixed. Only a dismissed switch keeps the previous target.
- FR-004 (a pull removes the evidence): since 0.3.6 Pull and Keep Local Version redraw the plan in place from known SAP versions, so they update the evidence, and keep the Continue Deployment row.
- An edit undone after a preview that listed it: the preview's number is void, so the status is "local files changed · preview to compare with SAP", not the old number.
- A resolved run is refused as resolved also when it is not the newest.
- After Use SAP Version as Baseline the plan stays on screen without the Continue Deployment row.
- `resumeRow()` of 024 is replaced by `withOpen()` in `src/status.ts`, the one place that puts the row above others.
