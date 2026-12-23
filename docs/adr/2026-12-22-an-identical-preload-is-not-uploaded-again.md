# An identical preload is not uploaded again

Date: 2026-12-22. Tested with Simulation and SAP service mocks only.

## Decision

- Incremental, and a retry, upload `Component-preload.js` only when SAP's digest of it differs from the one just built, or SAP has none. A changed build fingerprint, a local edit or a file missing locally no longer upload it by themselves.
- The preload is still built for every preview and deployment, and Full still uploads every file.
- An Incremental run with nothing to upload writes nothing on SAP and uses no transport request. If the stored baseline differs from what SAP and the project now share, files kept on SAP included, it moves to that, with a line in the log. A preview records nothing.

This supersedes the planner rule "a recorded build change still regenerates the preload" (`docs/TEST-RESULTS.md`, 0.3.3). When a preload changed on SAP is a conflict is unchanged: `2026-12-16-generated-preload-confirmed-overwrites-and-mixed-line-ends.md` and `2026-12-17-preload-replacement-needs-every-bundle-input.md`.

## Why

- Each such upload was a real change on SAP without a new content: a write, an entry in a transport request and an application index run (review of 0.3.4, finding R6).

## Rejected

- **Skip only in the reported cases.** The content is the only reliable evidence, and it is already compared for every other file.
- **Leave the baseline as it is.** Changes to Deploy would list the same files as changed for ever, while the preview says "Up to date".
- **Ask before the baseline moves.** The user asked to deploy, and SAP was read in this run.
