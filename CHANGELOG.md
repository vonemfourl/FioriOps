# Changes

## 0.3.0 • unreleased

- **Parallel reads from SAP, built but switched off.** Preview, the checks before and after a deployment and Import can read up to 6 files or folder listings from SAP at the same time. In this build they still read one after another, as before: parallel reads stay switched off until a run against a real SAP system is recorded.
  - Nothing changes for users in this build. There is no setting; the switch is a constant in the code (`READ_LIMIT` in `src/filestore.ts`), and `PUBLISHING.md` describes the run that has to be recorded before it is changed.
  - When switched on: the first request of a run is sent alone, so the sign-in is complete before anything runs in parallel; the preview result is the same as with one read at a time; the first failed read stops the run with the same message as before, and Cancel stops before the next read.
  - Everything that changes SAP stays as it is either way: folders and files are written one at a time, each upload is read back in full before the next starts, and Component-preload.js goes last. The diagnostic report always reads one request at a time.
  - Covered by tests against a local mock only. Parallel reads on one session have not been run against a real SAP system; whether a system slows them down or rejects them is not known.
- **Pull files from SAP into an existing project.** After a preview, the SAP version of single files can be taken into `webapp/`.
  - **Pull File from SAP** is on the rows under Conflicts and Kept on SAP; **Pull All Conflicting Files from SAP** is on the Conflicts group. Neither is in the Command Palette.
  - The file is read from SAP at that moment (GET only; nothing on SAP is changed). A confirmation lists the exact local paths, split into "will be overwritten" and "will be created"; without it nothing is written and no state changes. If SAP changed again since the preview, the confirmation says so.
  - Rejected before anything is written: names that leave `webapp/`, control characters, trailing dots or spaces, Windows device names, names that differ from a local name only in case, and any target whose file or existing parent folder (up to and including the project folder) is a symbolic link or Windows directory junction. A file with unsaved changes in the editor is not overwritten.
  - Files are replaced as a whole (temporary file in the same folder, then rename); a failed write leaves the previous content and no temporary file.
  - Text files are written exactly as SAP returns them, so they have CRLF line endings. Nothing is converted.
  - With a baseline, only the entries of the pulled files are updated; without one, none is created. Changes to Deploy is then cleared and previewed again, so the pulled file is no longer a conflict and the other local changes are listed as before.
  - Several files: all paths are checked and all files read before the first write. If a write fails later, the pull stops, the files already written stay and the message gives the count.
  - Not offered for a preview of build files, for Component-preload.js, or for a conflicting file that SAP no longer has.
  - The whole-application import now also rejects names with the control characters U+007F to U+009F and device names followed by spaces (`NUL .txt`, `CONIN$`).
  - Covered by unit tests against mocks and real temporary folders, and by Simulation. Not yet run against a live SAP system or on Windows.
- **Launch options after a deployment.** The single **Open in Browser** button is replaced by the ways to open the application that apply to it.
  - **Open Standalone (index.html)** is offered only when the deployed files include `index.html`. Before, the link was always shown and ended in a 404 page for an application without one.
  - **Open in Fiori Launchpad** is offered when the manifest declares an inbound under `sap.app.crossNavigation.inbounds` or the new `fdm.config.json` key `flpIntent` (`"SemanticObject-action"`) is set. `flpIntent` wins; otherwise the first inbound is used. An inbound that is not made of letters, digits and underscores is skipped.
  - **Open in FLP (Debug Sources)** opens the same target with `sap-ui-debug=true`.
  - Every option opens the system and client of the deployment. When none applies the message has no button. Simulation offers no link, as before.
  - An invalid `flpIntent` stops the run with "Invalid flpIntent in fdm.config.json. Use SemanticObject-action."
  - No request is sent to SAP for this, and the SAPUI5 application index is not recalculated. The Launchpad address follows the standard pattern; it has not been opened against a real system from this extension. Covered by unit tests only.
- **Prepared for a public listing.** Nothing is published yet; the publisher, the licence, the display name and where to publish are still open.
  - New README for first-time users: what the extension does, requirements, setup, where the password is stored, and the known limits. It states that the extension is not affiliated with or endorsed by SAP SE.
  - The description now says what the extension does: live deployment, limited to local objects (`$TMP`) in this version. Added a category, the keywords sap, fiori, ui5, abap, bsp, deploy and adt, a PNG listing icon, and the repository, home page and issue links.
  - The package now contains only the compiled code, README, change log, licence, the icons, the user guide and the troubleshooting guide. Internal documents are no longer shipped.
  - Removed the four hidden commands "Select SAP Package (Simulation)", "Select BSP Application (Simulation)", "Create Transport (Simulation)" and "Select Transport (Simulation)". They no longer appear in Keyboard Shortcuts, and the message "Live transport creation is disabled." is gone with them. A keybinding set for one of them no longer does anything. The **Simulation** deployment target, with its simulated packages and transport requests, is unchanged.
  - `vsce package` and `vsce publish` now build first (`vscode:prepublish`), and `npm run package` no longer needs the flags that tolerated a missing repository and relative links.
  - User guide: the first two sections use the current command names. Troubleshooting: two rows about packages that described 0.2.0 behaviour were corrected or removed.
  - This change log no longer names the test application of the reference system.
  - Corrections to the 0.2.0 entry, which claimed more than the verification record holds: creating a transport request was not "verified on the reference system" (transport creation, selection and CTS recording were tested against mocks only), and of the text-mode storage only a probe file, its CRLF conversion and the fixed mode are recorded, not the SE80 display or updates. README and user guide now say the same.
- **Clear messages for unsupported sign-in and proxy authentication.**
  - A system that answers with a redirect, or with an HTML sign-in page where SAP data is expected, is now reported as "This system asks for a browser sign-in (SSO). Only user name and password sign-in is supported at the moment." instead of "Unexpected HTTP 302" or "Unexpected document". A redirect is reported on every request. A sign-in page is reported wherever data is read from SAP (Test SAP Connection, Preview, import, and the reads before and after each write of a deployment); the answer to a write is judged by its status as before. A deployed HTML file such as index.html is still read as a file.
  - HTTP 407 is reported as "The proxy requires authentication."
  - A redirect is never followed, its address is not stored, logged or shown, and no cookie or token is kept from a redirect, from a 407 or from a sign-in page answered to a read. The password is only ever sent to the configured SAP origin.
  - The first step of Add SAP Connection states that sign-in is by user name and password only; SSO and client certificates are not supported yet. README and troubleshooting guide say the same. Outbound proxies are not tested yet.
  - Covered by unit tests against mocks only. Not yet run against a live SSO system or a real proxy.
- **Cancel a running deployment.** The progress notifications of a deployment now have a **Cancel** button.
  - During the upload the run stops between two files. A write in progress is never aborted: that file is uploaded and read back first, so no file is left in an unknown state. Building and reading from SAP, which happen before anything is written, stop at once. The final verification has no Cancel.
  - Cancelling does not undo files that were already uploaded. An information message says so, with the count and the application, for example "Cancelled. 4 of 12 files were uploaded to ZMY_APP and stay there: cancelling does not undo uploads. The app may still run the previous Component-preload.js until you finish the deployment." It offers **Continue Deployment** and **Show Changes**.
  - The run is recorded as **Cancelled**, shown as such in Deployment History and on the application row, separately from failed and interrupted runs. The baseline is not updated. A transport request is not changed or released.
  - **Retry Interrupted Deployment** (and Continue Deployment) uploads only the remaining files after a new confirmation, for an existing and for a newly created BSP. Changed: a retry without a baseline now compares directly with the files on SAP: every file that differs is uploaded and overwritten after the confirmation, including one changed on SAP by someone else, instead of blocking as a conflict (`docs/adr/2026-12-15-retry-without-a-baseline-compares-directly-with-sap.md`). Before, a retry of a Full deployment to an existing BSP without a baseline reported the files that were not uploaded yet as conflicts; this also applies to interrupted runs.
  - Simulation: each simulated upload now takes a moment (at most 0.8 s per file, about 10 s per run) so that progress and Cancel can be tried. Live deployments are not paced.
  - Covered by unit tests against mocks and by Simulation. Not yet run against a live SAP system.
- **Compare with SAP.** After a preview, a file in **Changes to Deploy** can be compared side by side with its copy on SAP.
  - A click on a text file marked changed or differs from SAP, under Conflicts or under Kept on SAP opens the comparison; the SAP side is read-only. Every file row has **Compare with SAP** and **Open Local File** buttons, so the local file still opens directly. New, unchanged and binary rows keep opening the file on a click.
  - Line-ending differences (LF/CRLF) are not shown. A file that exists on one side only is shown next to an empty document. Binary files are never opened as text; they get a size and SHA-256 summary. The generated Component-preload.js, and every file in build-files mode, is compared from the staged build content.
  - The SAP copy is read again for each comparison. If it no longer matches the preview: "SAP changed again since this preview. Run Preview again." An expired sign-in or a failed read shows the usual error, never an empty SAP side.
  - The confirmation of a Full deployment that would overwrite conflicts has **Review Conflicts**: it cancels before anything is sent and shows Changes to Deploy.
  - SAP content is kept in memory only (at most 16 MiB), never in workspace state, history or the log. It is discarded on a new preview and when the connection is deleted, edited or re-authenticated.
  - Simulation: the simulated BSP now keeps the content it received in the workspace state (capped), so comparisons work there too. A BSP simulated before this version has to be deployed again in Simulation first.
  - Covered by unit tests against a loopback HTTPS mock and by Simulation. Not yet run against a live SAP system.
- **Deploy build files.** A deployment can now upload the output of the project's own `ui5 build` (minified files, `-dbg.js` copies, Component-preload.js) instead of the source files in `webapp/`. This is for projects whose source files cannot run in a browser as they are, such as projects with custom build tasks or TypeScript.
  - The deployment dialog asks **Source files (webapp/)** or **Build files (output of ui5 build)** after the system. The answer is remembered per application and reused by the row buttons and by **Deploy N files**. The confirmation, the output log and the history name the source.
  - New `fdm.config.json` keys: `source` (`"webapp"` or `"dist"`; when set, the dialog does not ask), `includeDebugSources` (default `true`) and `includeSourceMaps` (default `false`). Unknown keys and invalid values are still rejected.
  - Without a choice and without the setting, source files are deployed exactly as before.
  - The build output goes through the same rules as source files: links and unsafe paths stop the run; dot files and key, certificate and `.env` files are never uploaded; `exclude` patterns apply. `test`, `localService`, `node_modules`, `dist` and `coverage` are left out at the top level of the build output only, so bundled dependencies in deeper folders are deployed. TypeScript files left in the output are never uploaded; the summary and the log say how many were left out. The run stops if manifest.json, Component.js or Component-preload.js is missing. `tsconfig.json` is part of the build fingerprint in this mode, and all inputs are checked again after the build.
  - Switching the source for a BSP always shows a preview first. Files that exist only on SAP are kept, never deleted.
  - Covered by unit tests with a real offline UI5 build and by Simulation. Not yet run against a live SAP system. A real TypeScript project has not been run: no TypeScript sample is included, and the handling of `.ts` files is tested with a project whose standard build leaves them in the output.
- **Release gate for transportable packages.** Live deployment to a transportable package is switched off in this build, because transport creation, selection and CTS recording have only been tested against mocks. The engine refuses the target once SAP's transport check reports a non-local package, and refuses to create a transport request, in both cases before anything is written. The message says so. `$TMP` deployment is unchanged, and Preview and baseline adoption still work for transportable packages. There is no setting; only a build made for the live transport test bypasses the gate (`SAP-UAT-GUIDE.md`, section D). The gate is removed in the release that records the live test. Covered by unit tests against mocks only; nothing was run against SAP for this change.

## 0.2.0 • internal evaluation

This entry and the one below describe internal evaluation builds. They are kept as written, except for the corrections marked "Corrected in 0.3.0", and they name internal documents that are not part of the package.

- Run SAP Diagnostics writes a sanitized JSON report (GET only). It covers ADT discovery collections, ABAP_REPOSITORY_SRV entity sets, and optionally a recursive filestore listing of a named BSP with SHA-256 per file and a byte-fidelity comparison against a local project. Test SAP Connection keeps the quick probe.
- Raw-byte session reads (16 MiB cap) that tell 404 absence apart from failure. Read-only filestore inventory client.
- Host tests cover all 17 commands and run against an installed VS Code-compatible editor through CODE_BIN. The runner never downloads an editor. Verified on Antigravity IDE (VS Code 1.107.0 base) on Windows 11.
- Windows: the link-rejection test uses a directory junction, because file symlinks need elevation.
- Filestore write primitives (create application, folder, file; conditional update with a mandatory real ETag). All uploads are byte-exact (`isBinary=true`). SapSession.write refuses every method except POST/PUT, every path outside the UI5 filestore objects, and malformed If-Match values. There is no delete.
- **Stored like the standard deployers**:
  - Text files are created in text mode, so SE80 lists them and their folders as page fragments and opens them in SAP. Binary files are created as MIME objects; the rule is the same content rule as ui5-nwabap-deployer.
  - Updates keep the mode SAP fixed at creation, read from the ETag. Changing it fails with EU 275.
  - Comparisons and readback verification ignore LF/CRLF, because SAP stores text with CRLF. (Corrected in 0.3.0: this used to end "All of this was verified on the reference system." The verification record holds one probe file created in text mode, its LF to CRLF conversion and that the mode is fixed at creation. The SE80 display, updates that keep the mode, the EU 275 failure and a deployment with text-mode files are not in the record; they are covered by unit tests against mocks.)
- **Eclipse-like first deployment**: with no earlier deployment from this workspace, Incremental compares directly with the files on SAP and uploads only the ones that differ.
- **Transportable packages** (Corrected in 0.3.0: transport creation, selection and CTS recording were covered by unit tests against mocks only; the verification record says they were not exercised on the reference system. Live deployment to transportable packages is switched off in 0.3.0.):
  - Live deployment to any package with a transport request. An existing BSP keeps its package (read from SAP). A new BSP can go into `$TMP`, a package used before, a typed package or one found with Search packages on SAP.
  - Transport requests come from SAP's transport check (`/sap/bc/adt/cts/transportchecks`, read-only). You can pick one of your modifiable requests or type a number. A BSP already locked in a request must use that request.
  - The request is sent as `corrNr` on every upload. **Create new transport request…** creates one after confirmation (`/sap/bc/adt/cts/transports`, as in SAP's own tooling). Every rule is checked before the first write. Transports are never released.
  - Preview needs no request.
- **Clearer UI**:
  - Every state shows its next step, and Preview ends with a "Deploy N files" button that reuses the same system, package and BSP.
  - Application rows show their status and carry inline Preview and Deploy buttons.
  - "Changes to Deploy" groups files into Upload, Conflicts, Kept on SAP and Unchanged; clicking a file opens it.
  - View buttons have icons, and empty views explain what to do.
  - The mode picker explains each option. Messages are in plain words, and simulation-only commands are hidden from the palette.
- **Package guard**: before a live deployment, the BSP's real package is read from the ADT repository quick search (GET). An existing application is refused before any write when the chosen package is not its real package; the message names the package to choose. (Corrected in 0.3.0: this entry used to say that applications outside `$TMP` are refused and that transportable packages are not supported, which contradicted "Transportable packages" above.)
- **Import BSP Application from SAP**: searchable application list from the ADT filestore root (name and description; OData Repositories queries return 501 on the target), read-only download into a new folder, Windows-safe names, generated ui5.yaml and package.json, and the imported state seeded as the deployment baseline. Verified live: imported a disposable test BSP (14 files), then Preview and an Incremental deployment of one edited view sent 2 files (view and preload), Verified.
- The application list GET has its own 120 s limit, because the feed is about 1.3 MB and takes about 23 s on the target.
- Clear message when @ui5/cli is missing from a project. The target picker no longer labels SAP systems "read only".
- **Live SAP deployment to $TMP** through the deployment wizard. FilestoreRepository uses the existing planner, journal and verification engine. The RepositoryAdapter is now async and reads back per file.
- **fdm.config.json** `exclude` and `preloadExclude` (preload-only exclusion through a temporary ui5.yaml copy, verified after the build).
- Live acceptance on a disposable test BSP: reconcile (0 writes), add one module (2), two controllers and one view (4), unchanged (0), preload-only exclusion (1), remote drift blocked (0), interruption recovered with a retry of only the remaining files. See evidence/v0.2/sap-incremental.json.
- Application roots are sorted. Unordered roots could select a different application between runs.
- First approved SAP writes: a disposable BSP in $TMP, deployed file by file with byte-identical readback. Conditional PUT and stale-ETag rejection were verified. See SAP-API-FEASIBILITY.
- SAP-API-FEASIBILITY records the per-file filestore and CTS candidates from SAP and community sources. Writes remain disabled.

## 0.1.0 • internal evaluation

First source snapshot and UI5 preload pipeline. Added 17 commands, four views, secure profile handling, read-only diagnostics, simulated package/BSP/Workbench selection, incremental planning, journal and regression fixtures. SAP modifications remain disabled.
