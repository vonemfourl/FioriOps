# A cancelled final check is "Unverified"

Date: 2026-12-22. Status: accepted as the recommended default. The owner asked for all versions up to 1.0.0 to be built and will review each branch; merging `0.4.0` confirms this decision.

## Context

The last step of a deployment reads the whole application again. On a large application this takes long, and it could not be cancelled. Spec 022 (3.1b) and spec 036 (D3) recommend a cancel whose result is never "Verified".

## Decision

- The final check offers Cancel. It stops between two reads.
- The result is **Unverified**, a result of its own: "Cancelled" means that files are still to be uploaded. Every file was read back after its own upload.
- The baseline does not move. Continue Deployment compares again; when SAP holds every file, and after the usual question, the same History entry becomes Verified. Nothing is uploaded.
- A cancel pressed during the last upload still ends in a full check, as before.

## Consequences

- To undo the decision, leave out the cancel function that `uploadAndCheck()` in `src/deployment.ts` passes to `deploy()`.
