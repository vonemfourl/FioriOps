# FioriOps user guide

- [Installing FioriOps](#installing-fioriops)
- [Try it in Simulation](#try-it-in-simulation)
- [Deploy to SAP](#deploy-to-sap)
- [Check application health](#check-application-health)
- [Transports view](#transports-view)
- [Source files or build files](#source-files-or-build-files)
- [TypeScript applications](#typescript-applications)
- [Cancel and continue a deployment](#cancel-and-continue-a-deployment)
- [Recover from a failed or wrong deployment](#recover-from-a-failed-or-wrong-deployment)
- [Open the deployed application](#open-the-deployed-application)
- [Compare a file with SAP](#compare-a-file-with-sap)
- [Pull files from SAP](#pull-files-from-sap)
- [Merge a file changed here and on SAP](#merge-a-file-changed-here-and-on-sap)
- [Import an application from SAP](#import-an-application-from-sap)
- [Project settings: fdm.config.json](#project-settings-fdmconfigjson)
- [Settings from ui5-deploy.yaml](#settings-from-ui5-deployyaml)
- [Files that are never deployed](#files-that-are-never-deployed)

## Installing FioriOps

Install **FioriOps** from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=keivi.fioriops). VS Code asks once whether you trust the publisher, **Kei Vi**. It asks this for every publisher you install from for the first time.

- Check that the extension ID is `keivi.fioriops`. An extension with another ID is not this one.
- A badge beside a publisher's name means that the Marketplace has checked the publisher's web domain. Kei Vi has no badge yet. A badge says who publishes, not that the code is safe.
- FioriOps is open source under the MIT licence ([LICENSE](../LICENSE)). You can read the code before you trust it.
- Questions and problems: [issues on GitHub](https://github.com/vonemfourl/FioriOps/issues). Security problems: **Report a vulnerability** on the [Security tab](https://github.com/vonemfourl/FioriOps/security).

## Try it in Simulation

**The demo.** Run **FioriOps: Try the Interactive Demo**, or use the button in the empty **Applications** view. FioriOps copies a small application into its own folder and opens it in a new window with `TUTORIAL.md`. If VS Code asks, trust the folder. The demo always deploys to Simulation and never uses your SAP connections. It ships ready-made bundles for the tutorial's edits only; a preview says so if you change something else. **Demo: Reset the Sample** starts again. Each start makes a new numbered folder; old ones can be deleted.

**Your own application.**

Simulation is a practice system inside your workspace. It needs no connection and sends nothing to SAP.

1. Open a trusted project folder with a UI5 application and run `npm install`.
2. Run **FioriOps: Deploy…** from the Command Palette. It asks for every choice, also when another target is remembered.
3. Choose your application, **Simulation**, **Source files (webapp/)** and the package `$TMP`.
4. Choose **New BSP** and enter a name such as `ZDEMO` and a description. The name starts with Z and has 2 to 15 uppercase letters, digits or underscores.
5. Choose **Full**, check the summary and confirm.

To practise with a transport request, choose the package `ZFIORI` and then **Create simulated request**. Simulated packages and requests exist only in your workspace.

A simulated BSP holds only what you deployed to the simulation, so a preview there lists every file as new and compares nothing with SAP. Its button reads **Deploy N files to Simulation**, and the row **Preview on SAP** below it starts a preview on a system. After a simulation, the Deploy and Preview buttons of the application row ask for the system again: **Simulation** is marked "used last time", and choosing a system asks for its BSP. **Compare with SAP** on a file the simulated BSP does not hold says so and offers **Preview on SAP**.

To start over, run **FioriOps: Start Fresh (Forget Remembered Choices)…**. **Remembered choices** forgets the system, BSP, package and source each application used last; **Remembered choices and Simulation** also forgets the simulated BSPs, transport requests and their History entries. Uninstalling the extension keeps what it remembers in a workspace, so use this command instead. Nothing is sent to SAP, and connections, passwords and the deployment records of SAP systems stay.

## Deploy to SAP

Add a connection with **Add SAP Connection** and check it with **Test SAP Connection**. If your system's certificate is issued by your company, give the full path of a PEM file as the CA certificate: its certificates replace the default ones for this connection, so the file must hold the root and every intermediate certificate your server's chain needs. The file must be a regular file of at most 1 MiB; otherwise the connection reports "Cannot read the CA certificate file." Then run **Preview Deployment**, or select the eye icon on the application row.

### Choose the target

FioriOps remembers the target of each application. **Preview Deployment** and **Deploy All Files (Full)** use it without asking when one application is open; the confirmation always names it. To choose another system or BSP, run **Deploy…**.

1. **System.** Select the connection.
2. **BSP application.** Choose **Existing BSP application** and enter its name, or **New BSP application** to create one; a new application also needs a description. An existing name is refused for New and an unknown name for Existing. If the BSP keeps the application in a `webapp/` or `WebContent/` folder (a whole project, or an Eclipse project), FioriOps deploys into that folder, and the confirmation names it. A BSP that holds the application more than once, in more than one of its root, `webapp/` and `WebContent/`, is refused until you delete the extra copies on SAP.
3. **Package.** An existing application keeps its package. For a new one, choose `$TMP` for local development, a package you used before, **Enter package name…** or **Search packages on SAP…**.
4. **Transport request.** Needed when you deploy to a transportable package. FioriOps asks for it only after the preview of the plan, when files are to be uploaded: a preview, a plan with conflicts or a plan with nothing to upload never creates a request. Choose one of your modifiable requests, enter a number, or choose **Create new transport request…**. If the application is already recorded in an open request, FioriOps uses that request. While SAP holds the application in a request, a repeated deployment asks nothing. If you took it out of the request, you are asked once; choose the same request again and FioriOps remembers that. The request last used for another application is marked in the list, never chosen for you. Continue Deployment stays in the request of the run it continues. The confirmation names the request.

**If Continue Deployment stops because the transport changed**, check the original request and the current lock in SE09 or SE10. A retry cannot switch requests. If the original request is available again, continue the interrupted run. Otherwise reconcile the objects already recorded with the transport owner before starting a new deployment. Verify that the sources and generated preload will travel together.

FioriOps checks the saved connection before creating a request and before each SAP write. If another window edits or deletes that connection, further writes stop. Inspect History and any request already created before previewing again. Changing the default connection alone does not redirect a confirmed run.

Check transport requests in SE09 or SE10 before releasing them; FioriOps never releases a transport request.

If SAP does not confirm a new request (an unreadable answer, a server error, a lost connection), nothing is uploaded. Look in SE09 or SE10 for the request, then deploy again: the request choice names the earlier attempt, and you pick the request if it was created.

FioriOps never releases a transport request. After the first deployment, check in SE09 or SE10 that the request contains your objects, and release it there when you are ready.

### Review the changes

Each application in **Applications** shows one status, the first of these that applies:

- **Deployment incomplete · 1 of 3 files uploaded**: a deployment was cancelled or interrupted. Continue it, or preview again.
- **local files changed · preview to build and compare**, **local files unreadable**, **click to preview** or **connection removed**: preview to know more. After VS Code is reloaded every application needs a new preview.
- **2 conflicts to review**: files changed on SAP since your last deployment.
- **1 local file changed · not checked with SAP**: edited here since the last deployment.
- **3 files to deploy**: what the last preview found.
- **up to date**: compared or deployed in this session, with no local change since.

**Changes to Deploy** groups the files of the last preview:

The line under the view's title names the target, and the one above the rows says when SAP was read: "Compared with SAP at 14:32", and "local edits since" after you change a file. **Refresh Changes** compares the same application again. Rows belong to their comparison: a row of an earlier one, or of a connection or `fdm.config.json` that changed since, reads and writes nothing and says so.

| Group          | Meaning                                                                                                                                                                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Upload         | New or different files that will be uploaded                                                                                                                                                                                                                             |
| Conflicts      | Files changed or removed both here and on SAP since your last deployment. They are not uploaded unless you deploy Full                                                                                                                                                   |
| Remote changes | Files only SAP changed, for example by a teammate. Compare or pull them. A file that goes into `Component-preload.js` has to be pulled first (or overwritten with Full); any other, an image or a stylesheet, stays as it is on SAP and does not hold up your deployment |
| Kept on SAP    | Files that exist only on SAP. They are never deleted                                                                                                                                                                                                                     |
| Unchanged      | Files that are the same on both sides now, including files you changed that SAP already has                                                                                                                                                                              |
| Cannot deploy  | Empty files, files too large for FioriOps to read back, or an application that would hold more than 5,000 files and folders or 512 MiB on SAP after the deployment, files kept there included. Nothing is uploaded until this is fixed                                   |

**The status bar shows what is running.** It names the operation and its step from the moment you start it; click it for the log. FioriOps runs one operation at a time: a second one tells you what it waits for. **Show FioriOps Log** and the deployment history work at any time.

**Changes to Deploy follows your edits.** When you save, create or delete a file in `webapp/` (for build files also in the source folder named in `ui5.yaml`), the view updates within a second, without asking SAP:

- After a deployment from this workspace, **Local changes** lists every file changed, new or deleted since that deployment. **Compare with SAP** on such a row shows the file beside its version on SAP; it reads only that file.
- After a preview, the first row says the preview is out of date and offers **Preview** again; its files are listed again for your edits, each once, and conflicts keep **Pull from SAP** and **Keep Local Version**. SAP is not read again until you click **Preview**, so there is no **Deploy** button until then. Undo your edits and the preview, with its **Deploy** button, comes back.
- After a cancelled or interrupted deployment, **Continue Deployment** stays first; it continues with your current files.
- For build files (`dist`), the preview's rows stay, under a first row that says local files changed since the preview.
- Before the first deployment from this workspace, the row only says that local files changed: run a preview to compare with SAP.

**Readiness** summarizes the current preview as **Ready to deploy**, **Review required**, **Deployment blocked** or **Nothing to upload**. Expand it to see evidence and next steps. A pass applies only to the check shown. Warnings and missing evidence deserve review. A failed mandatory check stops deployment.

- **Request and lock** shows the lock SAP reported, flags another owner or explains when you will choose a request. Local packages such as `$TMP` skip this row.
- **Write access** shows the most recent verified write or refusal in History for this project, connection, system, client, user, BSP and package. Past success cannot guarantee current access. SAP checks authorization at write time. Preview sends no test write.
- **Recovery** appears for existing files that would be overwritten. Click it to enable encrypted copies or change retention. Preview estimates space from available file sizes. Deployment checks storage and captures the previous files before uploading. New files have no earlier version to restore.
- **Retained files** and **Application index** describe separate decisions. A requested refresh still needs confirmation from SAP after deployment.

Deployment rechecks the plan after transport selection. The confirmation highlights unresolved issues.

Deleted files are listed but never deleted on SAP. `Component-preload.js` is rebuilt by the preview. Only a preview checks SAP, so changes made there by others show up at the next preview.

Select **Deploy … files** in the message or in **Changes to Deploy** to deploy exactly what the preview listed. If anything changed since the preview (a file on SAP, a local file, the target, the source or the build), FioriOps uploads nothing and says "The deployment plan changed. Review the files again." Nothing is uploaded until you confirm the summary.

### Deploy selected files

To deploy one finished change while another is still in progress, preview, choose **Preview Selected Files…** on the **Upload** group and tick the files. FioriOps builds a temporary copy of the project in which the other changed files have the content of the last deployment, rebuilds `Component-preload.js` from it and shows the plan: your files, the preload, and under **Not selected** what stays behind. Your project is not touched. After the deployment the other changes are still listed as local changes.

The content of the last deployment comes from the committed version in Git or from a stored common version (see [Merge a file changed here and on SAP](#merge-a-file-changed-here-and-on-sap)), and only when it is exactly what was deployed. The selection is refused, and nothing is sent, when

- that content of a changed file is not found: commit after each deployment, or deploy all changes;
- SAP changed a file that belongs in the preload since your last deployment;
- a selected file names a new file that is not selected;
- the project deploys build files, uses TypeScript, custom build tasks or a source folder other than `webapp/`, or has no deployment record here.

Test the result: FioriOps cannot see that a selected file relies on a change inside another file you left out. A deleted file cannot be selected. **Continue Deployment** after a cancel or an error builds the same selection.

### Full or incremental

- **Deploy Changed Files (Incremental)** uploads the files that differ. If there are conflicts, it uploads nothing. Pull the SAP version, or deploy Full to overwrite it.
- **Deploy All Files (Full)** uploads every file and overwrites the versions on SAP, conflicts included. **Review Conflicts** in the confirmation stops the deployment and shows the files. "No common baseline" means that nothing was deployed or imported from this workspace yet: FioriOps cannot tell a teammate's change from yours. Compare before you overwrite.

**The first incremental deployment to an existing application** has no earlier deployment to compare with. It uploads every file that differs from SAP, including files a colleague changed. Review the list before you confirm. Started from the preview's **Deploy … files** button, it uploads only if SAP still holds what the preview showed.

An application imported with **Import BSP Application from SAP** keeps the state of the import as its baseline, also when you open it in a new window or add it to the workspace: your first edit there is compared with it, without signing in. If two connections have the same address and client, the baseline is used once you have chosen one of them for the folder.

If your files already match SAP, **Use SAP Version as Baseline (No Upload)** records that state as your last deployment without uploading anything.

### Deploy again with one question

After a verified deployment, change your files and press **Ctrl+Alt+Shift+D** (macOS **Cmd+Alt+Shift+D**), or run **Deploy Changed Files (Incremental)** from the Command Palette. FioriOps builds, compares with SAP and asks one question with the system, the files, their size and the transport request:

- **Deploy** uploads and verifies the files.
- **Compare** or Escape sends nothing. The plan stays in **Changes to Deploy** with its **Deploy** button.

You are asked more only when something changed:

- another target in `fdm.config.json`, an edited or deleted connection, or no verified deployment yet: the usual questions;
- a transport request that SAP no longer offers: only the request;
- a conflict or a change of `manifest.json` against SAP, or other settings in `fdm.config.json`: nothing is uploaded; the run ends as a preview that says what to review;
- an unfinished deployment: continue it, or preview;
- several applications in the workspace: the one of the file in the active editor is used, otherwise you choose it.

The key can be changed in VS Code's Keyboard Shortcuts.

### What happens during a deployment

1. FioriOps builds `Component-preload.js` with your project's UI5 tooling.
2. It reads each file again immediately before writing, and stops if the file was changed on SAP.
3. It uploads the files one at a time and reads each one back. Reads from SAP go one at a time too in this release: reading several files at once is built, but has not been confirmed on an SAP system. `Component-preload.js`, when it changed, is always last.
4. It checks the complete application and marks the deployment **Verified**. Verified means every uploaded file was read back from SAP and matched yours. It does not check the contents of the transport request, the application index or that the application starts. If a file outside the deployment changed on SAP meanwhile (a colleague deployed, for example), the result stays Verified and the message names it: run a preview to review it. You can cancel this last check: the files are on SAP then, but the deployment is **Unverified**, not Verified. **Continue Deployment** runs the check again and uploads nothing.
5. It asks SAP to recalculate the [application index](#application-index).

Text files are stored on SAP as page fragments, and images, fonts and other binary files as MIME objects. Differences in line endings are ignored. SAP does not accept a text file that mixes LF and CRLF line endings, so FioriOps sends such a file with CRLF throughout. Your local file stays as it is.

### Application index

The Fiori Launchpad reads application details from the SAPUI5 application index. Until the index is recalculated, the Launchpad can show the previous version.

After a verified deployment, FioriOps asks SAP to recalculate the index for that application, if the system offers it. The **FioriOps** output shows the answer. It does not affect the result of the deployment.

If the Launchpad still shows the previous version, ask your administrator to run the report `/UI5/APP_INDEX_CALCULATE`. To switch this step off, set `"appIndex": false` in [fdm.config.json](#project-settings-fdmconfigjson).

### History

The **History** view lists every deployment with its result and its transport request; **Applications** names the last one. **Show History as JSON** prints the details, including the target, the transport request, the Git commit and the files.

Right-click a run for more:

- **Export Deployment Report** saves the run as Markdown or JSON, after a preview. System, client, user, project folder, BSP, package, transport request and branch are replaced; file names and digests stay.
- **Compare Versions** shows a file before and after the run. It needs recovery snapshots of this run and of the next one that changed the file; otherwise it shows the digests.

### Recovery snapshots

FioriOps can keep SAP's version of each file before it overwrites it. This is off until you run **Configure Recovery Snapshots** and choose the space (256 MiB by default) and the time (30 days by default).

With snapshots on, each deployment first reads the files it will overwrite and stores them, encrypted, on this computer. If that fails, nothing is uploaded. **Readiness** and the confirmation say how many files are copied.

- They are SAP's previous files, not a backup of your project. Keep your project in Git.
- The oldest copies go first when the space is used up. **Delete all stored copies now** in the same command removes them all.
- In a remote window (SSH, container, WSL) the copies are on the remote host, so FioriOps asks for your consent again.

### Restore a previous version

> Tested with SAP service mocks and Simulation only, not yet on a live SAP system. Try it on a development system first.

Right-click a run in **History** that has stored copies and choose **Restore Previous Version**. FioriOps compares SAP with that run and asks before it writes:

- A file that is still as that run left it gets its earlier version back. `Component-preload.js` goes last.
- If one file changed on SAP after that run, nothing is restored, and the file is named. Did a later deployment of yours change it? Restore that one first.
- Files that the run created stay on SAP. Decide about them in SE80.
- **Show Differences** compares SAP's version now with the one to restore. Nothing is written.

It is a new deployment with its own transport request question, readback and History row. Your project is not changed: its newer files show up as local changes again at the next preview or edit. A restore that was stopped is continued with **Restore Previous Version**, not with **Continue Deployment**.

## Check application health

"I deployed, but I still see the old version." Right-click the application and choose **Check Application Health (Read-Only)**. The whole check was tested with SAP service mocks only. FioriOps only reads, and writes a report with five answers:

1. **Repository content**: does SAP hold the files of the last verified state? Missing and different files are listed. Choose **SAP only** to list what is there without comparing.
2. **Served content**: does SAP's web address of the application return the same `manifest.json` and `Component-preload.js`? A difference points to a cache or a routing problem. (Tested with SAP service mocks only.)
3. **Application index**: what SAP answered when FioriOps last asked for the recalculation. Whether the index is up to date cannot be seen from here.
4. **Runtime compatibility**: the SAPUI5 version the application needs. The version of the system is not read. (Tested with SAP service mocks only.)
5. **Transport recording**: the request to check in SE09 or SE10.

**Unknown** means that it could not be seen from here; the report then names what to check next. The report hides the address of the system and your user name.

## Transports view

The **Transports** view lists your modifiable requests on the active connection, with their tasks and UI5 applications. It is read from SAP when you first open it, and again with **Refresh**. FioriOps never releases, reassigns or deletes a request.

> The list uses a SAP service that was not tested on a live system yet. If your system does not offer it, the view says so. Then use SE09 or SE10.

**FioriOps deployments** shows which request each deployment used, from History. **Inspect Objects** on a request asks SAP's list about each application:

| Result                        | Meaning                                                                                   |
| ----------------------------- | ----------------------------------------------------------------------------------------- |
| confirmed                     | The request or one of its tasks lists the application (`R3TR WAPA`)                       |
| missing from complete listing | The request was read completely and does not list it                                      |
| partial evidence              | Only parts were listed or read. Check in SE09 or SE10                                     |
| unknown                       | The request is not in your list, for example released, or SAP did not answer. Check there |

**Check BSP Transport Lock** shows the package of a BSP application and the request that locks it. Nothing on SAP is changed.

## Source files or build files

| Choice                                | What is deployed                                                                                               | Use it for                                                   |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **Source files (webapp/)**            | The files in `webapp/` and the generated `Component-preload.js`                                                | JavaScript applications                                      |
| **Build files (output of ui5 build)** | The result of your project's `ui5 build`: minified files, readable `-dbg.js` copies and `Component-preload.js` | TypeScript applications and projects with custom build tasks |

FioriOps remembers your choice for each application. To change it, run **Deploy…** from the title of the **Applications** view. To set it for the whole team, add `"source": "webapp"` or `"source": "dist"` to `fdm.config.json`.

For build files:

- FioriOps builds into a temporary folder. It does not read or change your `dist/` folder.
- FioriOps reads the source folder from `resources.configuration.paths.webapp` in `ui5.yaml` (default `webapp/`). It must be a folder inside the project, spelled as on disk, without links.
- A second preview of unchanged files uses the build of the first; SAP is read again each time.
- Deploy from a preview normally uses the preview's build. It builds again, and stops if the result differs from the preview, if the project has custom build tasks, a second document in `ui5.yaml`, a `tsconfig.json` that extends another file, or a `ui5-workspace.yaml`. The log says why. While the confirmation is open, do not change files that only a custom build task reads: FioriOps cannot see that change. Preview again if you did.
- `-dbg.js` copies are deployed and source maps are not. You can change both in `fdm.config.json`.
- When you switch an application from one choice to the other, FioriOps shows a preview first. Files left over from the earlier choice stay on SAP. Delete them in SE80 if you no longer need them.

## TypeScript applications

Browsers cannot run TypeScript directly, so choose **Build files (output of ui5 build)**. FioriOps runs your project's own build and uploads the resulting JavaScript. Your `.ts` files are never uploaded.

**Set up the project**

1. Install the UI5 command line and a TypeScript build task, for example `npm install --save-dev @ui5/cli ui5-tooling-transpile typescript`. The project also needs a `tsconfig.json`.
2. Add the task to `ui5.yaml`:

   ```yaml
   builder:
     customTasks:
       - name: ui5-tooling-transpile-task
         afterTask: replaceVersion
   ```

3. Check that `npx ui5 build` works in the project.
4. Set the choice for everyone in `fdm.config.json`:

   ```json
   { "source": "dist" }
   ```

**Deploy changes**

When you edit a `.ts` file, the next incremental deployment uploads the JavaScript file built from it, its `-dbg` copy and, when the bundle changed, `Component-preload.js`. New modules are added in the same way. A module you remove stays on SAP and is listed under **Kept on SAP**.

A syntax error stops the deployment before anything is uploaded. The build does not normally report type errors, so run `npx tsc --noEmit` before you deploy.

## Cancel and continue a deployment

Select **Cancel** in the progress notification.

- **Before the upload starts**, the run stops and nothing has been written.
- **During the upload**, the current file is finished and checked, and then the run stops.

Files that were already uploaded stay on SAP. Because `Component-preload.js` is uploaded last, the application can keep running the previous version until you finish.

To finish, choose **Continue Deployment** or run the command of the same name. FioriOps reads SAP again, asks you to confirm, and uploads the remaining files. If you had confirmed to overwrite files that changed on SAP, it continues with them only while SAP still holds the version you saw and your file is still the one you confirmed. If either changed (even back to the version it had before) and SAP does not already hold your file, nothing is uploaded: choose **Keep Local Version (Overwrite SAP)** on the file and continue, or run **Full** to confirm again.

Each **Continue Deployment** button continues the run it belongs to. If a later deployment of the same application and target finished or replaced that run, the button says so and sends nothing. **Continue Deployment** asks which run to continue when there is more than one. While a deployment is unfinished, a preview or deployment plan of its target starts with its **Continue Deployment** row. **Use SAP Version as Baseline** also ends it, when SAP holds the same files as your project.

If no deployment to this application has finished before, continuing overwrites every file that differs on SAP. Review the files under **Upload** first. Files you confirmed to overwrite are checked as above.

## Recover from a failed or wrong deployment

First look at the result under **History**. It decides what to do.

| Result                                 | What it means                                           | What to do                                                                                                  |
| -------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Cancelled or Interrupted               | Some files are on SAP, the others are not               | **Continue Deployment**. It uploads only what is missing, and stops if a colleague changed a file meanwhile |
| A file is listed as uncertain          | SAP gave no answer, so the file may or may not be there | **Continue Deployment**. It reads the file from SAP first                                                   |
| Unverified                             | Everything was sent, but the final check did not finish | **Continue Deployment**. It checks again and uploads only what differs                                      |
| Verified, but the application is wrong | Your files are on SAP as they were on your computer     | Restore the version before (below), or fix the project and deploy again                                     |

Until a cancelled or interrupted deployment is finished, the application on SAP can hold new files with the old `Component-preload.js`. Finish it before others test.

**Go back to the version before.** This works only if recovery snapshots were on during that deployment (**Configure Recovery Snapshots**). Run **Restore Previous Version** and choose the run. The restore is a new deployment with its own preview and confirmation. Its limits:

- It deletes nothing. Files that the deployment created stay on SAP and are listed.
- A file that a colleague changed since then blocks the restore. Their change is kept.
- Without a snapshot, take the old files from Git, and deploy them.

**What only you can do on SAP.** Remove a file that should not be there in SE80. Check the objects of a transport request in SE09 or SE10, and release it there when the application is right. If a new request was created and not used, delete it there.

**What FioriOps never does:** delete anything on SAP, release a transport request, overwrite a colleague's change without asking you, or repeat an unclear change without checking first.

**Practise it.** The interactive demo has a conflict to resolve. In Simulation you can also cancel a deployment, continue it and restore the version before, without any risk.

## Open the deployed application

After a verified deployment, the message offers the options that apply to your application:

- **Open Standalone (index.html)**, if the application has an `index.html` at the top level.
- **Open in Fiori Launchpad**, if `manifest.json` declares an inbound navigation target or `flpIntent` is set in `fdm.config.json`.
- **Open in FLP (Debug Sources)**, the same with `sap-ui-debug=true`.

The Launchpad must be active on your system, and the application must be assigned to your user.

## Compare a file with SAP

After a preview, select a changed file in **Changes to Deploy**, or use **Compare with SAP** on any row. The SAP version opens on the left and is read-only. Your file is on the right.

- For images, fonts and other binary files, the size and checksum are shown instead.
- For build files, the right side shows the built file, also read-only.
- If the file was changed on SAP after the preview, you are asked to run the preview again.
- Files larger than 16 MiB cannot be compared.

**Open Local File** opens your file directly.

## Pull files from SAP

Use this when a file was changed on SAP, or exists only there, and you want that version in your project.

- **Pull File from SAP** is on the rows under **Conflicts**, **Remote changes** and **Kept on SAP**. It reads only that file from SAP and updates **Changes to Deploy** in place without rebuilding `Component-preload.js` or re-reading the whole application. To pull several files, select them with Ctrl or Shift and choose it once: one confirmation lists them all, at most 20.
- **Pull All Conflicting Files from SAP** is on the **Conflicts** and **Remote changes** groups, each for its own files.
- **Keep Local Version (Overwrite SAP)** asks first and is on each conflicting source file row (also after editing the file locally). It records SAP's current version as the baseline for that file so your local version can be uploaded on the next deployment.
- **Merge with SAP…** is on a conflicting text file whose common version is stored; see below.
- **Regenerate and Replace Preload on SAP…** is on `Component-preload.js` when it is the only file that differs on SAP. It builds the file again, reads SAP again and, after a confirmation that names the system, client, application, package and request, writes that one file. It writes nothing, and says why, if SAP changed since the preview, if SAP has a module your project does not have or excludes, if an earlier deployment is unfinished, or if your build uses custom tasks or build files. Tested with mocks and Simulation only, not yet on an SAP system.
- **Keep All Local Versions (Overwrite SAP)** is on the **Conflicts** group, to resolve all source conflicts in favour of your local files without pulling from SAP first.

A confirmation lists every local file that will be overwritten or created. Nothing changes on SAP. Afterwards the view is updated without a new preview; click **Preview Again** to build and compare again. `Component-preload.js` is listed for upload then when the one built from your updated files differs from SAP's. If it was also changed on SAP, pulling the last conflicting file resolves that too, and an Incremental deployment replaces it. That holds only when your project has every module SAP received since your last deployment: a module that is only on SAP is listed under Conflicts too, because SAP's preload may contain it. Pull it, or get it through Git for build files. If it is the only file changed on SAP, it stays a conflict; see **Regenerate and Replace Preload on SAP…** above.

Good to know:

- You can pull at most 20 files and 64 MiB at once.
- Pull works with previews of source files, not of build files.
- Save your open changes first. A file with unsaved changes is not overwritten.
- A file saved or edited while the confirmation is open is not overwritten either. FioriOps checks each file once more just before writing it; the files pulled before it stay pulled, the others are left as they are. Click **Preview Again** to compare again.
- SAP stores text files with CRLF line endings, so Git may show every line of a pulled file as changed. FioriOps ignores this difference.
- FioriOps does not write through symbolic links or directory junctions.

## Merge a file changed here and on SAP

Merging needs the file as it was when your project and SAP last agreed. FioriOps keeps such copies only when you turn on the setting **FioriOps: Keep Common Versions** (`fdm.keepCommonVersions`). From then on each verified deployment, pull, import and **Use SAP Version as Baseline** stores the text files involved; the first merge is possible after the next one of these.

1. Preview, then choose **Merge with SAP…** on a file listed as "changed here and on SAP".
2. FioriOps opens your change, the change on SAP and a draft that holds both. Places where the two changes meet are marked with `<<<<<<< Local`, `||||||| Base`, `=======` and `>>>>>>> SAP`; choose the text to keep and delete the marker lines.
3. Save the draft and choose **Accept Merge Result**, on the message, above the draft's editor or in the Command Palette. **Discard Merge Draft** deletes it.

Accept writes the draft into your project and lists the file as a local change. Nothing is sent to SAP until you deploy. If your file or SAP changed since the merge started, nothing is written, the draft is kept and **Merge Again** starts over with the current versions. Always read the draft: a merge without markers can still be wrong as a program.

Without a stored copy, **Compare with SAP** shows the two versions side by side. Not merged: `Component-preload.js` (build it again), binary files, files over 1 MiB, build files; files with 4,000 lines or more get a draft without an automatic merge.

The copies are in the extension's folder on this computer, encrypted, with the key in the editor's secret storage. They are deleted after 90 days, the oldest first above 100 MiB, or at once with **Manage Stored Common Versions…**, which also shows the folder. In remote windows nothing is stored. Merge drafts are plain files until you accept or discard them; forgotten ones are deleted after 7 days.

## Import an application from SAP

1. Run **FioriOps: Import BSP Application from SAP** and choose a connection.
2. Search the list by name or description, or choose **Enter a BSP name…**. The list is kept for 10 minutes. **Reload application list** refreshes it.
3. Choose a parent folder and confirm. FioriOps creates a folder named after the application.
4. Run `npm install` in the new folder before your first deployment.

Importing only reads from SAP. Existing local files are never overwritten. If `manifest.json` has an application ID, FioriOps also creates `ui5.yaml` and `package.json`. The imported version is your starting point, so the next incremental deployment uploads only what you change.

Some tools upload a whole project into a BSP: the application in `<BSP>/webapp/`, with project files such as `package.json` beside it. FioriOps recognises this by `webapp/manifest.json` without a `manifest.json` at the BSP's root, and then imports, compares and deploys inside that `webapp/` folder: your local `webapp/` matches it file by file. Files beside it stay on SAP untouched; the import lists them as not imported, and the deployment summary names the folder.

If the application on SAP contains `-dbg.js` files, it was deployed from a build. The original sources are then usually not on SAP.

### Files that are not imported or pulled

Some files can run code or change settings on your computer when a folder is opened. FioriOps does not take them from a server:

- names that start with a dot, such as `.git` or `.vscode`
- `node_modules`, `package.json` and `ui5*.yaml`
- `tsconfig.json` and `jsconfig.json`
- tool configuration such as `eslint.config.js` and other `*.config.js` files
- a second `manifest.json` in a folder named `webapp`

An import leaves such files on SAP and lists them in the log under **Not imported**; the rest of the application is imported. **Pull All Conflicting Files from SAP** leaves them out in the same way and lists them under **Not pulled**; compare them with **Compare with SAP** instead. Settings files of SAP's own repository tools (`.Ui5Repository…`) also stay on SAP.

Names that are not valid on Windows, differ only in upper and lower case, or contain invisible characters stop the import, which names up to three of them. Remove or rename the files on SAP, or export the application with another tool.

A deployment does upload `*.config.js` modules, because they can be part of an application; a later import leaves them on SAP. It does not upload `tsconfig.json` or `jsconfig.json`.

## Project settings: fdm.config.json

Place the optional file `fdm.config.json` next to `ui5.yaml` and commit it, so that your team shares the same target and rules.

```json
{
  "bsp": "ZFIORI_TRAVEL",
  "package": "ZFIORI_PKG",
  "description": "Travel Expense Approval",
  "client": "100",
  "source": "webapp",
  "exclude": ["docs/", "**/*.md"]
}
```

| Setting               | Values                                                                    | Purpose                                                           |
| --------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `bsp`                 | Up to 15 letters, digits or underscores, optionally after a `/NAMESPACE/` | Suggested BSP application                                         |
| `package`             | ABAP package or `$TMP`                                                    | Suggested package for a new application                           |
| `description`         | 1 to 60 characters                                                        | Suggested description for a new application                       |
| `client`              | Three digits in quotes                                                    | Lists connections with this client first                          |
| `language`            | Two letters                                                               | Reserved for later use                                            |
| `source`              | `"webapp"` or `"dist"`                                                    | Deploys source files or build files without asking                |
| `exclude`             | List of patterns                                                          | Files that are not deployed and not bundled                       |
| `preloadExclude`      | List of patterns                                                          | Files that are deployed but not bundled in `Component-preload.js` |
| `includeDebugSources` | `true` (default) or `false`                                               | Build files: deploy the `-dbg.js` copies                          |
| `includeSourceMaps`   | `true` or `false` (default)                                               | Build files: deploy the source maps                               |
| `appIndex`            | `true` (default) or `false`                                               | Asks SAP to recalculate the application index                     |
| `flpIntent`           | `SemanticObject-action`                                                   | Launchpad target for **Open in Fiori Launchpad**                  |

**Patterns** are relative to `webapp/`. `*` matches within a folder, `**` matches any number of folders, `?` matches one character, and a trailing `/` means a whole folder. `preloadExclude` needs `specVersion` 2.3 or later in `ui5.yaml`.

**The target values are suggestions.** You still confirm every deployment, and an existing application keeps its package on SAP. If the file names a new target after you deployed to another one, FioriOps asks you to choose again.

**Never put credentials in this file.** A file with a key such as `password`, `token` or `user` is rejected. Sign-in details belong to the connection.

## Settings from ui5-deploy.yaml

Projects created with SAP Fiori tools often contain a `ui5-deploy.yaml`. FioriOps reads the `deploy-to-abap` task in it and suggests the address, client, BSP name, package, description and transport request.

- The values are suggestions. FioriOps never changes the file.
- Credentials, destinations and exclude patterns in the file are ignored.
- Write the client in quotes, for example `"200"`.
- If the file uses YAML features that FioriOps does not read, such as anchors or multi-line text, it is skipped and the **FioriOps** output says so.

When several sources name a value, FioriOps uses the first of these:

1. what you enter in the dialog
2. your last choice for the application
3. `fdm.config.json`
4. `ui5-deploy.yaml`

## Files that are never deployed

- names that start with a dot
- `node_modules`, `package.json` and `ui5*.yaml`
- keys, certificates and environment files: `.pem`, `.key`, `.p12`, `.pfx` and `.env`
- folders named `test`, `localService`, `dist` and `coverage`. For build files, only at the top level
- TypeScript files, when you deploy build files
- source maps, unless you switch them on for build files

Use `exclude` in `fdm.config.json` to leave out more. Symbolic links inside `webapp/` stop the deployment. Do not keep secrets in `webapp/`.
