# SAP Fiori Deploy Manager

Internal evaluation build 0.2.0 for desktop VS Code. Generate a real UI5 preload, compare exact source bytes, rehearse deployments and probe SAP over HTTPS. **Live SAP deployment** to `$TMP`: file by file through the ADT UI5 filestore, stored like the standard deployers do (text files as text, so SE80 lists them as page fragments and opens them in SAP; images and fonts as binary), with ETag-conditional updates and readback verification. Only files whose content differs are uploaded; line-ending differences (SAP stores text with CRLF) are ignored. **Live deployment to transportable packages is switched off in this build.** The code for it exists (requests from SAP's transport check, `corrNr` on every upload, no release), but it is covered only by unit tests against mocks and read-only SAP probes, so the build refuses it, and refuses to create a transport request, before anything is written. It stays off until the live transport test is recorded in `TEST-RESULTS.md`; there is no setting that turns it on. Deployment to `$TMP` works as before. Preview and baseline adoption stay available for transportable packages; the gate itself is covered by unit tests against mocks only. Existing BSP applications can be **imported** from SAP into a local project (read-only on SAP, with a searchable list like SAP Web IDE). Simulation stores file hashes in VS Code workspace state. There is no ZIP upload path.

## Source files or build files

When you deploy, you choose what is uploaded: the **source files** in `webapp/` plus the generated Component-preload.js (the default, as before), or the **build files** that the project's own `ui5 build` produces, for projects whose source files cannot run in a browser as they are. TypeScript files are never uploaded. The choice is remembered per application, or set once with `"source": "dist"` in `fdm.config.json`. See [the user guide](USER-GUIDE.md#source-files-or-build-files). Deployment of build files is covered by unit tests and Simulation only; it has not yet been run against a live SAP system, and a real TypeScript project has not been run yet.

## Compare with SAP

After a preview, click a changed or conflicting text file in **Changes to Deploy** to see it side by side with the copy on SAP (read-only). Line-ending differences are not shown, binary files are summarised by size and SHA-256, and the confirmation of a Full deployment that would overwrite conflicts offers **Review Conflicts**. SAP content is kept in memory only. See [the user guide](USER-GUIDE.md#compare-a-file-with-sap). The comparison is covered by unit tests against mocks and by Simulation only; it has not yet been run against a live SAP system.

## Cancel a deployment

A running deployment can be **cancelled** from its progress notification. It stops between two files and never aborts a write: the file in progress is uploaded and read back first. Cancelling does not undo files already uploaded; **Continue Deployment** or **Retry Interrupted Deployment** uploads only the rest. See [the user guide](USER-GUIDE.md#cancel-a-running-deployment). Covered by unit tests against mocks and by Simulation only; it has not yet been run against a live SAP system.

## Sign-in and proxies

Only sign-in with an SAP user name and password (Basic authentication over HTTPS) is supported. Browser sign-in (SSO, SAML), client certificates and OAuth are not supported yet. A system that answers with a redirect or a sign-in page is reported as "This system asks for a browser sign-in (SSO). Only user name and password sign-in is supported at the moment."; the redirect is never followed, and the password is never sent to another host. This detection is covered by unit tests against mocks only; it has not yet been run against a live SSO system.

Outbound proxies have not been tested yet. VS Code's proxy settings may or may not apply to this extension's connections to SAP. An HTTP 407 answer is reported as "The proxy requires authentication." (mocks only). Certificate checks are never switched off. See [troubleshooting](TROUBLESHOOTING.md).

## Quick start

Install the VSIX, open a trusted project with a local UI5 CLI and run **Fiori Deploy → Full Source Deployment** from the Command Palette. Select Simulation, $TMP and New BSP. Review the output before confirming. Change one controller, run Incremental Deployment and select the same BSP. Use Run SAP Diagnostics separately on the corporate network. It writes a sanitized, GET-only JSON report, optionally comparing a named BSP byte for byte with a local project.

## Handover

- [Install and build](INSTALLATION-GUIDE.md), [wizard](USER-GUIDE.md), [UX](UX-DESIGN.md), [troubleshooting](TROUBLESHOOTING.md)
- [Requirements](PRD.md), [design](ARCHITECTURE.md), [interfaces](API-SPECIFICATION.md), [decisions](DECISION-LOG.md)
- [SAP evidence matrix](SAP-API-FEASIBILITY.md), [configuration](SAP-CONFIGURATION-GUIDE.md), [live validation](SAP-UAT-GUIDE.md)
- [Security](SECURITY.md), [threat model](THREAT-MODEL.md), [test plan](TEST-PLAN.md), [results](TEST-RESULTS.md), [roadmap](IMPLEMENTATION-PLAN.md), [changes](CHANGELOG.md)

## Boundaries

Only standard webapp layouts with Component.js, manifest.json and ui5.yaml are supported. Build tasks run as the developer. Inspect custom tasks and bundle inclusion before trusting a project. Catalog and transport selection in Simulation use fixtures. Live lookups are candidate reads with limited XML recognition. History is local to a workspace and stores up to 100 runs. No distributed lock, transactional guarantee, rollback, deletion or release. No compatibility claim for a specific Gateway patch.
