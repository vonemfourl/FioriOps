# Change log

## Unreleased

- **The preload is uploaded only when it changed.** An Incremental deployment uploads `Component-preload.js` only when SAP's differs from the one just built, or SAP has none. A comment, the same change made on SAP and locally, or a changed `ui5.yaml` that leaves the bundle as it is no longer write it again. When there is nothing to upload, nothing is written and no transport request is used; FioriOps then records the files SAP and your project share as the new baseline. **Full** still uploads every file. Tested with Simulation, SAP service mocks and the engine tests.
- **A teammate's preload is replaced only when your project holds every new module.** If SAP got a module since your last deployment that is not in your project (for example a new controller), Incremental keeps `Component-preload.js` a conflict and lists the module under Conflicts, with Compare and Pull. Images, `-dbg` copies and files your settings keep out of the preload do not count. A module that was already only on SAP at your last deployment does not block either, but deployments made before this update did not record those: if a teammate deploys before your next deployment, pull the listed files, or deploy Full. Tested with SAP service mocks and the real UI5 build.
- **An unclear answer to creating a transport request is no longer reported as "not created".** If SAP answers with something FioriOps cannot read or with a server error, or the connection drops, the run stops before uploading, asks you to check SE09 or SE10, and remembers the attempt. The next deployment of that application to that system and package names the attempt at the request choice; FioriOps never creates a second request by itself. A sign-in page answered to the creation is now reported the same way. Tested with SAP service mocks only.
- **Deploy from a preview builds again when FioriOps cannot check every input.** With build files, the UI5 source folder named in `ui5.yaml` (`resources.configuration.paths.webapp`) is checked like `webapp/` and its edits show in Changes to Deploy; a folder outside the project, behind a link or spelled differently from the disk is refused. Projects with custom build tasks (TypeScript projects included), a second document in `ui5.yaml`, a `ui5.yaml` FioriOps cannot read, a `tsconfig.json` that extends another file or a `ui5-workspace.yaml` build again when Deploy is clicked in a preview, as before 0.3.4, and a changed result is refused; the log names the reason. Source files from another folder are refused with a pointer to build files. Projects with another root `tsconfig*.json` (build files), a `ui5-workspace.yaml` or another source folder upload `Component-preload.js` once on their next Incremental deployment. Tested with the real UI5 CLI and in the test editor with Simulation; the watcher for another source folder is not yet tested in the editor.
- **Continue Deployment keeps to what you confirmed.** For each file you confirmed to overwrite, the history now records SAP's version then and the version to be written, and keeps them for every later Continue Deployment of that run. Continuing uploads such a file only while both are unchanged. If a colleague changed it on SAP again (even back to the version it had before) or you changed it in your project, and SAP does not already hold your version, nothing is uploaded and the message says so. Keep Local Version on such a file confirms it anew. A generated `Component-preload.js` you confirmed to overwrite is never replaced automatically if it changed on SAP again. A deployment cancelled with 0.3.6 or earlier after you confirmed overwrites returns to review for those files, unless SAP already holds your version; this also applies without an earlier deployment record, so run Full once. Tested with SAP service mocks and Simulation only.
- **Applications and Changes to Deploy agree.** Both views show one status per application, target and source: an incomplete deployment first (also after the local edit is undone and after a reload), then whether a comparison with SAP is needed, conflicts, local changes (not checked with SAP), files to deploy, and "up to date" only after a comparison or verified deployment of that exact target in this session. An unfinished deployment to another target is named beside it. Switching to another target and then dismissing a question before its plan leaves the previous target; the choices are kept when the plan fails, for example because SAP did not answer. Use SAP Version as Baseline resolves a cancelled deployment of that target, and History marks it "resolved". Tested in the test editor with Simulation and against the loopback SAP mock only.
- **Continue Deployment continues its own run.** The button of a cancel notification and the Continue Deployment rows are tied to the run they continue. A run that a later deployment completed or replaced, a run of another application or of a folder that is not open, and a run whose connection was removed or now points to another system, client or user are refused before anything is asked or sent. Retry Interrupted Deployment from the Command Palette asks which run when an application has more than one, and asks nothing after the application when it has none. A plan shown for a target with an unfinished deployment keeps that deployment's Continue Deployment row above it. Tested in the test editor with Simulation and against the loopback SAP mock only.
- **SAP Connections comes first** in the FioriOps sidebar, then Applications, Changes to Deploy and History. Views you have already moved keep the place VS Code remembers for them.
- **Compare with SAP on a locally changed file.** The rows under **Changed locally** now have the **Compare with SAP** and **Open File** buttons. The comparison reads only that one file from SAP, from the target and folder of the last deployment, without a preview or a build. Tested against the loopback SAP mock.
- **Transport deployment is no longer labelled experimental.** The owner reports transport deployments run end to end on an SAP development system (`TEST-RESULTS.md`). The transport request question and the confirmation still advise checking the request in SE09 or SE10, as FioriOps never releases it.

## 0.3.6 • 2026-12-18

- **Keep Local Version (Overwrite SAP) and Keep All Local Versions (Overwrite SAP).** Conflicting files can now be resolved in favour of your local changes (per file or for all conflicts, including after editing a conflicting file locally) without pulling SAP's older version first or forcing a Full upload of every unchanged file. Nothing is sent to SAP until you confirm the next deployment.
- **Pull updates Changes to Deploy in place.** Pulling one or more files from SAP reads only those files, keeps all remaining conflicts and rows on screen, and no longer triggers an automatic full preview, UI5 build or full SAP read.
- **SAP folder recorded in the baseline.** When a BSP application moves between the root, `webapp/` and `WebContent/` on SAP, FioriOps detects that the saved baseline came from a different folder and compares directly with SAP instead of reporting false conflicts.

## 0.3.5 • 2026-12-17

- **A BSP that holds the application more than once is refused.** A BSP may have a `manifest.json` in more than one of its root, `webapp/` and `WebContent/`, for example after an earlier version deployed beside the folder. Preview and deployment then stop before a file is read or written, with a message that names the copies. Delete the copies you do not want on SAP and try again; FioriOps never deletes files on SAP. Tested against the loopback SAP mock only.
- **Eclipse projects on SAP.** A BSP that keeps the application in `WebContent/` is now compared, deployed, pulled and imported inside that folder, as `webapp/` already was. Tested against the loopback SAP mock only.
- **Existing or new BSP application.** When no BSP name is known yet, FioriOps first asks whether to deploy into an **Existing BSP application** or create a **New BSP application**. A name that does not exist is refused for Existing, and a name that exists is refused for New, so a mistyped name no longer creates an application. Tested against the loopback SAP mock only.
- **Large uploads no longer time out.** A request now fails only when nothing arrives for the connection's timeout. A large upload also gets 10 more seconds for each 256 KiB it sends before SAP must answer. No request runs longer than 5 minutes, or the connection's timeout if that is longer. Tested against the loopback HTTPS mock only.
- **An interrupted deployment keeps its target.** The BSP, package and transport request are remembered before the first file is written. A deployment that is cancelled, fails or times out no longer asks for them again. Tested in the test editor against the loopback SAP mock.
- **A BSP that holds a whole project is deployed into its `webapp/` folder.** When SAP keeps the application in `<BSP>/webapp/` (with `webapp/manifest.json` and no `manifest.json` at the root, as some tools upload a project), FioriOps now compares, deploys, compares with SAP, pulls and imports inside that folder. Before, no file matched: every file was listed as new, an Incremental deployment would have uploaded all of them again beside the folder, and an import wrote `webapp/webapp/`. Files beside `webapp/` on SAP are left as they are; the confirmation names the folder. Tested against the loopback SAP mock only, not yet on a real system.
- **Start Fresh.** The new command **FioriOps: Start Fresh (Forget Remembered Choices)…** forgets the system, BSP, package and source each application used last, so the next run asks again. Choose **Remembered choices and Simulation** to also forget the simulated BSPs, transport requests and their History entries. Uninstalling the extension does not clear what it remembers in a workspace; this command does. Nothing is sent to SAP; connections, passwords, and the baselines and History of SAP systems stay. Tested in the test editor with Simulation.
- **Simulation no longer sticks to the application.** After a simulated preview or deployment, the Deploy and Preview buttons of the application row ask for the system again (Simulation is marked "used last time") instead of silently staying in Simulation, where only simulated transport requests could be chosen. The Deploy button of a simulated preview now reads **Deploy N files to Simulation**, and a **Preview on SAP** row below it starts a preview on a system. Compare with SAP on a file the simulated BSP does not hold explains that instead of showing an empty comparison. Tested in the test editor with Simulation and against the loopback SAP mock.
- **Pull never replaces a newer local save.** Each file is checked again just before it is written: if it was saved since the confirmation listed it (also with the same length, or with only its line endings changed) or an editor changed it, it is not written and a warning offers **Preview Again**. In Pull All Conflicting Files the files before it keep their pull, the rest stay as they are, and only the pulled files advance the baseline. Tested in the test editor with Simulation and on the engine.

## 0.3.4 • 2026-12-17

- **Local edits after Use SAP Version as Baseline or an import** are compared with that baseline in Changes to Deploy ("changed since the baseline"), also in a newly opened window. Before, they only offered a preview.
- **Changes to Deploy follows your edits.** Saving, creating or deleting a file in `webapp/` updates the view within a second: the files changed since the last deployment are listed, and a preview on screen is marked out of date. Local files only: no build, no request to SAP. Tested in the test editor with Simulation.
- **Error messages are typed.** A message written for the user is thrown as such (`Shown`) instead of being picked out by a list of prefixes, so other text that happens to start like a known message is no longer shown. The set of messages shown is unchanged.
- **Build errors say what failed.** "Sources or tooling changed. Preview again.", "Invalid preload: …" and the messages about linked or unexpected files in the sources or the build output are shown as they are, instead of the generic build message. Any other build failure keeps the generic message; the log adds only its kind (an error code such as `ETIMEDOUT`), never its text.
- **Show Log and History work during an operation.** They no longer report that another operation is running.
- **The CA certificate file is checked once.** It is read when a connection is used, not before every request, and must be a regular PEM file of at most 1 MiB; otherwise the connection reports "Cannot read the CA certificate file." instead of a generic error. Add SAP Connection asks for its full path.
- **No project code in the editor's process.** With `exclude` or `preloadExclude` set, `ui5.yaml` is rewritten by a child Node process with the project's `js-yaml`, like the UI5 build itself (SA-07).
- **Diagnostics redaction ignores letter case and URL encoding.** The host, user and other values the report leaves out are removed in any letter case and also where they appear percent-encoded.
- **Numeric character references from SAP are decoded.** A file name such as `caf&#xE9;.js` in a listing reads as `café.js`. References to NUL, control characters or surrogates stay as written, and a decoded name passes the same checks as any other (`..&#x2F;x` is refused).
- **`ui5-deploy.yaml` may start with `---`.** A leading document marker no longer makes the file unreadable; a second document is still not read.
- **Deleting or editing a connection cleans up after it.** Its remembered packages and transport requests are removed, and so is the active mark when it was the active connection.
- **A hanging git no longer holds a deployment.** Reading the branch and commit for the history entry stops after 5 seconds and records `-`.
- **Deploy from a preview does not build again.** The Deploy button of the preview on screen uses that preview's built files once their sources and build inputs are confirmed unchanged; after a local edit it builds again and is refused as before. SAP is still read and compared before anything is asked.
- **Import and Pull All Conflicting Files leave tool files on SAP instead of stopping.** Files such as `.eslintrc.js`, `model/app.config.js` or a nested `webapp/manifest.json` are listed in the log as not imported or not pulled, and the rest of the application is imported or pulled. `tsconfig.json` and `jsconfig.json` are now treated the same way, and deployments leave them out.
- **A wrong password costs one failed sign-in.** The first request of an operation goes alone; the others wait for its answer and are not sent after a refusal. This matters once parallel reads are switched on (SA-15).
- **Live run recorded.** `TEST-RESULTS.md` records the owner's report of a live run on an SAP development system in which every case of `docs/live-test-prompt.md` passed, without naming the system.
- **Tests: stricter fakes.** The test editor runs each input box's check and calls Cancel listeners; the loopback SAP refuses a request without the right user and password and serves any BSP name, namespaced ones included; the editor test waits for a promised list.

## 0.3.3 • 2026-12-16

- **Deploy exactly what you previewed.** The **Deploy … files** button of a preview now uploads only if nothing changed since the preview: not on SAP, not in your project, not the target, source or build. Otherwise nothing is sent and you are asked to review again. Before, a first deployment to an existing application could overwrite a colleague's change made after the preview.
- **Checks before anything is written.** Empty files and files too large to read back are named before the first upload, and nothing is sent.
- **Transport requests are chosen after the plan.** A preview, a plan with conflicts or a plan with nothing to upload never creates a request. A request created for a deployment that then stops is reported as empty.
- **A more accurate Changes to Deploy.** A file changed only on SAP is listed only under Conflicts. A file deleted on both sides is no longer listed as kept on SAP. An application that already matches SAP uploads nothing, `Component-preload.js` included.
- **Imported applications keep their baseline** when opened in a new window or added to the workspace.
- **Pull keeps file permissions** of the files it replaces.
- **Fewer failed sign-ins.** Once SAP refuses the password, the operation sends nothing more, so a changed or mistyped password counts fewer failed sign-ins towards SAP's lock threshold (Test Connection: one instead of two). Tested with SAP service mocks.
- **Fewer requests to SAP.** A deployment looks up the package once and reuses its planning transport check for the request choice: 2 to 3 fewer requests each time. The checks right before the first upload still ask SAP. Tested with SAP service mocks.
- **Mixed line endings.** A text file that mixes LF and CRLF no longer stops an upload halfway. Your local file is not changed. Updating such a file was tested on an SAP development system (owner report, see `TEST-RESULTS.md`).
- **Interrupted uploads say where and why.** The message names the file and, if known, the cause. Tested with SAP service mocks.
- **Incremental after a teammate's deployment.** Once their changes are in your project, their `Component-preload.js` no longer forces a Full deployment. You are still asked before it is overwritten. Tested on an SAP development system (owner report).
- **Continue Deployment after a cancelled Full.** It goes on with the files you had confirmed to overwrite, and stops if one of them was changed on SAP again. Continuing was tested on an SAP development system (owner report), the stop with SAP service mocks.
- **Continuous integration.** Every push runs the full checks on Ubuntu and Windows with Node 22 and 24.
- **Clear test status.** The listing says again that the clips are recorded in Simulation, that tests use SAP service mocks, that transport deployment is experimental, and what "Verified" covers.

## 0.3.2 • 2026-12-16

- TypeScript applications: if you choose source files, FioriOps now tells you to choose build files instead.
- Rewritten product description, user guide and troubleshooting guide, with a new section on TypeScript applications.

## 0.3.1 • 2026-12-16

- **Transport requests.** Deploy to transportable packages with one of your requests, or create a new request during the deployment.
- **Application index.** After a deployment, FioriOps asks SAP to recalculate the SAPUI5 application index so that the Fiori Launchpad picks up the new version. Set `"appIndex": false` in `fdm.config.json` to switch this off.
- **Guided connection setup.** Eight steps with examples, each checked as you type.
- New demo clips.

## 0.3.0 • 2026-12-15

First public release, under the MIT license.

- **Build files.** Deploy the output of `ui5 build`, for TypeScript applications and projects with custom build tasks.
- **Compare with SAP.** Open a file side by side with its version on SAP.
- **Pull files from SAP** into an existing project.
- **Cancel and continue** a running deployment.
- **Open the application** standalone or in the Fiori Launchpad after a deployment.
- **Shared project settings** in `fdm.config.json`, and suggestions from `ui5-deploy.yaml`.
- **Clearer messages** for single sign-on and proxies.
- **Security.** Stricter checks of file names and content received from SAP.
- New name and icon. If you used an internal build named "SAP Fiori Deploy Manager", uninstall it first.

## 0.2.0 and 0.1.0

Internal versions, not published.
