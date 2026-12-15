# SAP Fiori Deploy Manager

Internal evaluation build 0.2.0 for desktop VS Code. Generate a real UI5 preload, compare exact source bytes, rehearse deployments and probe SAP over HTTPS. **Live SAP deployment** to `$TMP` or to a transportable package with a transport request: file by file through the ADT UI5 filestore, stored like the standard deployers do (text files as text, so SE80 lists them as page fragments and opens them in SAP; images and fonts as binary), with ETag-conditional updates and readback verification. Only files whose content differs are uploaded; line-ending differences (SAP stores text with CRLF) are ignored. For a transportable package the extension lists your modifiable requests from SAP's transport check (or takes a number you type, or creates a new request after you confirm) and sends it with every upload. It never releases transports. Transport-bound deployment is covered by unit tests and read-only SAP probes; check it with Preview on your system first. Existing BSP applications can be **imported** from SAP into a local project (read-only on SAP, with a searchable list like SAP Web IDE). Simulation stores file hashes in VS Code workspace state. There is no ZIP upload path.

## Quick start

Install the VSIX, open a trusted project with a local UI5 CLI and run **Fiori Deploy → Full Source Deployment** from the Command Palette. Select Simulation, $TMP and New BSP. Review the output before confirming. Change one controller, run Incremental Deployment and select the same BSP. Use Run SAP Diagnostics separately on the corporate network. It writes a sanitized, GET-only JSON report, optionally comparing a named BSP byte for byte with a local project.

## Handover

- [Install and build](INSTALLATION-GUIDE.md), [wizard](USER-GUIDE.md), [UX](UX-DESIGN.md), [troubleshooting](TROUBLESHOOTING.md)
- [Requirements](PRD.md), [design](ARCHITECTURE.md), [interfaces](API-SPECIFICATION.md), [decisions](DECISION-LOG.md)
- [SAP evidence matrix](SAP-API-FEASIBILITY.md), [configuration](SAP-CONFIGURATION-GUIDE.md), [live validation](SAP-UAT-GUIDE.md)
- [Security](SECURITY.md), [threat model](THREAT-MODEL.md), [test plan](TEST-PLAN.md), [results](TEST-RESULTS.md), [roadmap](IMPLEMENTATION-PLAN.md), [changes](CHANGELOG.md)

## Boundaries

Only standard webapp layouts with Component.js, manifest.json and ui5.yaml are supported. Build tasks run as the developer. Inspect custom tasks and bundle inclusion before trusting a project. Catalog and transport selection in Simulation use fixtures. Live lookups are candidate reads with limited XML recognition. History is local to a workspace and stores up to 100 runs. No distributed lock, transactional guarantee, rollback, deletion or release. No compatibility claim for a specific Gateway patch.
