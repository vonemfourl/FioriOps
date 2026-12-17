# A BSP that holds a whole project is used through its webapp/ folder

Date: 2026-12-17. Status: accepted (owner bug report).

## Context

The UI5 deployers put an application at the root of its BSP: `manifest.json`, `Component.js`, `controller/…`. Some tools and manual uploads put a whole project there instead: the application in `webapp/`, with `package.json`, `ui5.yaml` and other project files beside it. FioriOps compared `webapp/<path>` with `<BSP>/<path>`, so in such a BSP no file matched: every file was listed as new, an Incremental deployment would have uploaded all of them a second time at the root, Compare with SAP found nothing, and an import wrote `webapp/webapp/…`.

## Decision

`appFolder()` in `src/filestore.ts` decides where the application is: `webapp/` when the BSP holds `webapp/manifest.json` and no `manifest.json` at its root, else the root. In a BSP with both, the root manifest wins, as the deployers wrote it. Inventory, every read, compare, pull, write and readback work inside that folder, with names relative to it, so plans, baselines and the import's handoff are the same as for a BSP of the usual shape. Files beside the folder are never read, compared or written; an import lists them as not imported. The confirmation and the log name the folder. A new BSP is created with the application at its root.

## Consequences

- Deploying into such a BSP changes only `webapp/…`; its project files on SAP stay as they are, and they are not listed under Kept on SAP.
- The rule is decided again by each inventory, from SAP's listing; nothing is stored.
- Covered by tests against the loopback SAP mock only. No live evidence yet (`TEST-RESULTS.md`).
