# Scope of an independent review

## Purpose

A second pair of eyes on the code that can damage an application on SAP, a developer's files or their credentials. The audit of 2026-12-15 (`docs/SECURITY-AUDIT.md`) and its second check were made by one agent. The reviewer needs this repository and Node.js; everything runs against a loopback mock (`npm test`), and no SAP system is needed.

## Areas

| Area                        | Files                                                                                                | Guarantees to test                                                                                                                                                                                                                            |
| --------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SAP write path              | `src/core.ts`, `src/deployment.ts`, `src/sap.ts`, `src/filestore.ts`, `src/session.ts`, `src/cts.ts` | Every change has a confirmation, a real `If-Match` (never `*`), `corrNr` for a transportable package and a readback. A file changed by others is never overwritten without consent. "Verified" is never shown without a complete final check. |
| Import and pull             | `src/importer.ts`, `src/importflow.ts`, `src/pull.ts`, `src/rowcommands.ts`                          | No name from SAP leaves the chosen folder or creates a file that a tool runs. A newer local save is never lost.                                                                                                                               |
| Cookies and sign-in         | `src/cookies.ts`, `src/session.ts`                                                                   | Credentials and cookies go only to the saved origin. One refused password stops the operation.                                                                                                                                                |
| Messages                    | `src/names.ts`, `src/session.ts`, `src/build.ts`, `src/extension.ts`                                 | Text from SAP is shown and logged only as one bounded plain line. No raw answer, password, cookie or token reaches a message, the log or the state.                                                                                           |
| Stored copies               | `src/content.ts`, `src/common.ts`, `src/vault.ts`, `src/mergeflow.ts`                                | Off unless the user turns it on. No source text reaches state, settings or the log. Copies cannot be read without the key, and a damaged or moved copy is refused. A merge writes one local file and never SAP.                               |
| Local snapshots and storage | `src/build.ts`, `src/deployment.ts`                                                                  | What is confirmed is what is uploaded, also when files change meanwhile. No source from SAP is stored without the user's choice.                                                                                                              |

## Excluded behaviours to confirm absent

- Deletion of anything on SAP.
- Release of a transport request or task.
- Telemetry, or requests to any other host than the saved connections.

## Out of scope

SAP's own authorization design, live systems, and the UI5 build tools of the user's project.

## Open owner decisions

Do not take these as settled; `PUBLISHING.md` lists them with their recommendations: principle V (SAP's message as one plain line), principle VI (naming the SAP release), and the cancellable final check (`docs/adr/2026-12-22-a-cancelled-final-check-is-unverified.md`).

## Reporting

Privately, through the route in `SECURITY.md`; never as a public issue, and without details of any SAP system. Accepted findings are added to `docs/SECURITY-AUDIT.md` as further SA items, each with its verdict and test.
