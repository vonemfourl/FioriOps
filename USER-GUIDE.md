# Using FioriOps

## Try it in Simulation

Simulation is a practice target inside the workspace. Nothing is sent to SAP and no connection is needed; the simulated BSP is kept in the VS Code workspace state.

Open a trusted folder with a UI5 application (`webapp/manifest.json`, `Component.js`, `ui5.yaml` and a `package.json` whose `@ui5/cli` is installed). In the Command Palette run **FioriOps: Deploy All Files (Full)** and choose the application, **Simulation**, **Source files (webapp/)**, the package `$TMP`, **New BSP**, a name such as ZDEMO and a description. The name must start with Z and have 2–15 uppercase letters, digits or underscores. The confirmation gives the target, the number of files and the byte total; the files themselves are listed in **Changes to Deploy** and in the FioriOps output. Continue creates only local simulation state. A preview of a new BSP does not create it.

To rehearse a transport, choose the package ZFIORI instead and pick **Create simulated request**. The simulator supplies Developer as owner and task assignee with SIM-QA as target, and asks for a separate confirmation. Existing simulated requests can be searched; the one used last appears first. Simulated packages and requests are fixtures and say nothing about a real system.

## Later runs

Use **Preview Deployment** and the same BSP. Change a file and run **Deploy Changed Files (Incremental)**. Component-preload.js is sent last. A file that no longer exists locally stays in the target and keeps appearing under Kept on SAP. If neither a source file nor the generated preload changed, nothing is written. **Deploy All Files (Full)** sends every file again. Inspect conflicts before approving an overwrite.

The **Changes to Deploy** view shows the last plan. The **History** view lists the runs; **Show Deployment History as JSON** prints IDs, timestamps, target, request, Git data when available, planned paths, and completed, failed and uncertain operations. **Retry Interrupted Deployment** from the Command Palette asks for the same application and target again and builds a fresh plan. **Use SAP Version as Baseline (No Upload)** adopts the files that match as the baseline after a confirmation, without uploading; inspect mismatches before considering a Full deployment.

## Live SAP deployment

Add an SAP connection. Sign-in is by SAP user name and password only; SSO and client certificates are not supported yet. Then click **Preview** (eye icon) on the application row, or run Deploy, and choose the connection.

1. **BSP name.** Enter an existing BSP, or a new Z name to create one. A new BSP also asks for a description.
2. **Package.** An existing BSP keeps its package, which is read from SAP. For a new BSP, pick `$TMP` (local, never transported) or a package you used before. You can also choose **Enter package name…** (e.g. ZDEMO) or **Search packages on SAP…**.
3. **Transport request.** A transportable package needs a request. Switched on since 0.3.1 and tested against mocks and in Simulation only, not on a real system: after the first deployment check in SE09 or SE10 that the objects are in the request. The list shows your modifiable requests, from SAP's transport check, and **Enter transport request number…** accepts a typed one.
   - If the BSP is already in an open request, that request is used automatically.
   - **Create new transport request…** asks for a description (max 60 characters) and a confirmation, then creates a workbench request with a task for you in that package, and uses it. The extension never releases transports; release them in SE09.
4. **Preview.** Preview needs no transport. Its **Deploy N files** button reuses the same system, BSP and package, and only asks for the request. The confirmation shows the package and the request before anything is sent.

- **Storage like the standard deployers.** Text files (`.js`, `.xml`, `.json`, `.html`, `.css`, `.properties`, …) are created in text mode, with the intention that SE80 lists them, with their folders, as page fragments and opens them in SAP. Images, fonts and other binaries are created as MIME objects. How SE80 shows them has not been recorded. SAP keeps text with CRLF line endings, and comparisons ignore that difference.
- **Files created as binary by earlier versions** stay binary. SAP fixes a file's mode when it is created, and updates keep it. To have such an application stored as page fragments, delete the BSP in SE80, then deploy Full.
- **First deployment to an existing BSP** (for example one deployed with Eclipse): **Incremental** compares your files directly with the files on SAP and uploads only the ones that differ, like Eclipse's Submit. The confirmation says so. Later runs also detect files changed on SAP by someone else since your last deployment.
- Each run reads the complete remote inventory, one file after another. Reading up to 6 files at the same time is built and covered by tests against a mock, but switched off in this build until a run against a real system is recorded. It uploads only files whose SHA-256 differs, one at a time, and sends Component-preload.js last.
- Every update carries the ETag of the digest-checked read, so that SAP can refuse it when the file changed in the meantime. Whether SAP refuses it for files stored in text mode is not confirmed; see Known limits in the README.
- Remote files that no longer exist locally are listed as retained and are never deleted.
- An interrupted run records completed and failed paths in Deployment History. Rerun Incremental (or Retry) to send only what is still missing. Without a deployment record for the BSP, that is every file that differs from SAP; see [Cancel a running deployment](#cancel-a-running-deployment).

## Application index

The Fiori Launchpad reads what it knows about an application from the SAPUI5 application index. Until SAP recalculates that index, the Launchpad can go on showing the previous version.

After a live deployment that ended verified, FioriOps asks SAP to recalculate the index for the deployed application, once:

- It does so only when SAP offers it for that application. The confirmation before the deployment says so.
- The request goes to the index of the deployed application only. It changes no file and no transport request.
- The **FioriOps** output says whether SAP accepted the request, does not offer it, or refused it. Whatever the answer, the deployment stays Verified.
- If it was refused or is not offered and the Launchpad still shows the old version, ask someone with the authorization to run the report `/UI5/APP_INDEX_CALCULATE`.
- Switch it off for a project with `"appIndex": false` in `fdm.config.json`.

Simulation sends no such request. This was tested against local mocks only, not on a real system.

## Open the application after a deployment

After a live deployment that ended verified, the message "Deployed and verified …" offers the ways to open the application that apply to it. Each one opens your browser on the system and client the deployment used.

- **Open Standalone (index.html)**: only when the deployed files include `index.html` at the top level. Opens `<system>/sap/bc/ui5_ui5/sap/<bsp>/index.html?sap-client=<client>`. For a BSP in a namespace (`/NAMESPACE/APP`) the address is `<system>/sap/bc/ui5_ui5/<namespace>/<app>/index.html?sap-client=<client>`, without `sap/`; this form has not been opened on a real system. An application without `index.html`, the usual case for Launchpad applications, no longer gets a link that ends in a 404 page.
- **Open in Fiori Launchpad**: only when a Launchpad target is known. That is `flpIntent` from `fdm.config.json` when it is set, otherwise the first inbound under `sap.app.crossNavigation.inbounds` in the deployed manifest.json (its `semanticObject` and `action`). Opens `<system>/sap/bc/ui5_ui5/ui2/ushell/shells/abap/FioriLaunchpad.html?sap-client=<client>#<SemanticObject>-<action>`.
- **Open in FLP (Debug Sources)**: offered together with the Launchpad option. The same address with the UI5 debug parameter `sap-ui-debug=true` added before the `#`.

When neither applies, the message has no button. Simulation offers no link, as before.

Good to know:

- "Deployed files" means all files staged for the BSP, from source files or build files, not only the ones uploaded in this run. In build-files mode the manifest is the one the build wrote.
- An inbound whose `semanticObject` or `action` contains anything but letters, digits and underscores is skipped, and the next one is used. If the keys of `inbounds` look like numbers (`"1"`, `"20"`), those are taken first, whatever their place in the file. Set `flpIntent` to choose the target yourself.
- The extension only builds the address and hands it to the browser. It sends nothing to SAP for this, and it does not check that the Launchpad is active on the system, that the target is assigned to your user, or that the Launchpad already shows the new version. SAP may serve cached application metadata until the SAPUI5 application index is recalculated, see [Application index](#application-index).
- The Launchpad address follows the standard pattern of the ABAP Launchpad. It has not been opened against a real system from this extension; the choice of options and the addresses are covered by unit tests only.

## Cancel a running deployment

The build, read and upload notifications of a deployment have a **Cancel** button. The final verification has none.

- **While building or reading from SAP** (before the confirmation): the run stops at once. Nothing has been uploaded and nothing is recorded.
- **While files are uploaded**: the deployment stops between two files. A file that is being written when you press Cancel is finished and read back first, so no file is left half written or in an unknown state. The notification can therefore stay for the length of one upload.
- **While the result is verified**: there is no Cancel, because every file is already on SAP.

**Cancelling does not undo anything.** Files uploaded before the cancel stay on SAP; nothing is deleted or reverted, and a transport request that recorded them is not changed or released. The message says how far the run got, for example: "Cancelled. 4 of 12 files were uploaded to ZMY_APP and stay there: cancelling does not undo uploads. The app may still run the previous Component-preload.js until you finish the deployment." Component-preload.js is always uploaded last, so after a cancel SAP has a mix of new files and the old preload (or, for a new BSP, no preload yet).

To finish, choose **Continue Deployment** in the message or in **Changes to Deploy**, or run **Retry Interrupted Deployment** on the application later, also after closing the window. It reads SAP again, asks for confirmation and uploads only the files that are still missing; files that were already uploaded are skipped and are not reported as conflicts. Deploying again (Incremental) does the same.

If there is no deployment record for the BSP yet (no deployment from this workspace has ended verified, for example a cancelled first deployment), continuing compares your files directly with SAP and uploads every file that differs. This includes a file someone else changed on SAP in the meantime. Such files are overwritten after the confirmation and are not shown as conflicts; the confirmation says "Compared directly with the files on SAP (continuing the last deployment). Files that differ are overwritten." Before you confirm, the rows under **Upload** in Changes to Deploy can be compared with SAP. With a deployment record, files changed on SAP by someone else are still reported as conflicts and block the run. **Show Changes** lists which files were uploaded and which were not.

The run is listed as **Cancelled** in Deployment History and on the application row, separately from failed and interrupted runs. Your deployment baseline is not changed until a deployment ends verified. One limit: if the cancelled run was a Full deployment that overwrote files changed on SAP by someone else, the remaining ones are still reported as conflicts when you continue; choose Full again to overwrite them.

In Simulation each simulated upload takes a moment (at most 0.8 seconds per file, about ten seconds for a whole run), so that the progress and Cancel can be tried. A live deployment is never slowed down.

Cancelling is covered by unit tests against mocks and by Simulation (cancel during the upload of a new BSP, then Continue Deployment). It has not yet been run against a live SAP system.

## Compare a file with SAP

After a preview, **Changes to Deploy** lists the files in the groups Conflicts, Upload, Kept on SAP and Unchanged. You can compare a file with its copy on SAP before you decide to overwrite it.

- **Click** a text file marked _changed_ or _differs from SAP_, a file under **Conflicts**, or a file under **Kept on SAP**. A side-by-side comparison opens: SAP on the left (read-only), your file on the right. The tab title names the application, the BSP and the file.
- On every file row, the **Compare with SAP** button (or the same entry in the context menu) opens the comparison. Use it for new files, for unchanged files and for the generated Component-preload.js, which is compared with the preload on SAP.
- The **Open Local File** button on the row opens your file directly, as a click did before. Rows of new and unchanged files, and of binary files, still open the file on a click.
- A file that exists on one side only (new in your project, or kept on SAP) is shown next to an empty document.
- Differences that are only LF or CRLF line endings are not shown. SAP stores text with CRLF.
- Binary files such as images and fonts are never opened as text. **Compare with SAP** shows the size and SHA-256 of both sides instead.
- In build-files mode there is no file under `webapp/` for a row, so the right side shows the staged build file, read-only.

The SAP copy is read again each time you open a comparison. Nothing is changed on SAP.

- If the file on SAP no longer matches what the preview recorded, no comparison opens and you see "SAP changed again since this preview. Run Preview again."
- If the sign-in has expired or the file cannot be read, you see the usual error. An empty SAP side always means that SAP has no such file.
- A file larger than the 16 MiB read limit cannot be compared ("Response too large").
- A new preview replaces the earlier comparison content. A comparison tab left open from an earlier preview keeps its old text until you close it; reopen it from the list.
- The SAP content is kept in memory only, never in the workspace state, the history or the log. It is discarded when you run a new preview, when the window closes, and when the connection is deleted, edited or re-authenticated; comparisons of that connection are closed then.

When a Full deployment would overwrite files that changed on SAP, the confirmation has a **Review Conflicts** button. It cancels the deployment before anything is sent and shows **Changes to Deploy**, where each conflicting file can be compared.

In Simulation the comparison works the same way. The simulated BSP keeps the content it received in the workspace state (up to about 3 MB per BSP; this is your own project content, not SAP source). A BSP simulated with an earlier version has no stored content: deploy it again in Simulation first.

Comparing with a live SAP system is covered by unit tests against a local HTTPS mock only. It has not yet been run against a live SAP system.

## Pull a file from SAP

When a file was changed directly on SAP, or exists only there, you can take the SAP version into your project without importing the whole application.

- **Pull File from SAP** is a button (and a context menu entry) on the file rows under **Conflicts** and **Kept on SAP**.
- **Pull All Conflicting Files from SAP** is a button on the **Conflicts** group. It pulls every conflicting file that can be pulled, after one confirmation; at most 20 files at once (see below).

What happens:

1. The file is read from SAP at that moment. Nothing on SAP is changed; a pull only reads.
2. A confirmation lists the exact local paths, split into files that **will be overwritten** and files that **will be created**. Every path is shown, and the same list is written to the **FioriOps** output. At most 20 files are pulled together, so that the confirmation can show them all; more are refused before anything is read ("Too many files to pull at once"), and you pull them one by one. Without **Continue** nothing is written and nothing is stored.
3. Each file is replaced as a whole: the content is written to a temporary file in the same folder and then renamed over the target. If a write fails, the file keeps its previous content. Missing folders are created.
4. If a deployment baseline exists for this BSP, the entry of each pulled file is set to the SAP version. No other entry changes, and no baseline is created when there is none. A pulled file that is never deployed (see below) gets no entry.
5. **Changes to Deploy** is cleared and a new preview runs with your last choices, so the list shows the state after the pull. If that preview fails or you dismiss one of its prompts, the view shows "Pulled N files … run Preview to see the current state" instead of the old list.

What to expect afterwards:

- A pulled file is no longer a conflict and is not uploaded. Your other local changes are untouched and still listed under **Upload**.
- Component-preload.js is usually listed for upload after a pull, because it is built from your files, which now include the pulled change. It can also remain a conflict when the preload on SAP was changed too; a Full deployment overwrites it.
- **Line endings.** The file is written exactly as SAP returns it, byte for byte. A pulled file has the line endings SAP stores. SAP keeps files that it stores in text mode with CRLF, so such a file has CRLF even when the rest of your project uses LF; a file that SAP stores in binary mode (for example one created by version 0.2.0) comes back with the line endings it was uploaded with. Git may then show every line as changed; convert the line endings in the editor if you want. The comparison and the deployment ignore LF/CRLF differences, so this never causes an upload or a conflict.
- A file that is excluded in `fdm.config.json`, or that is never deployed (for example a `-dbg.js` copy), can be pulled, but stays under **Kept on SAP**, because it is still not part of what is deployed.

When a pull is not offered or is refused:

- **Build files.** When the preview was made from build files, the local counterparts are generated output, so no pull is offered. Preview with source files to pull.
- **Component-preload.js** is generated and cannot be pulled. A conflicting file that SAP no longer has cannot be pulled either. Pull All Conflicting Files skips both and says how many stay.
- Only rows of the current preview can be pulled. After a deployment or a pull, run Preview again first.
- If SAP changed again between the preview and the pull, the confirmation says so and names the files. The current SAP version is what gets written.
- If SAP no longer has the file ("No longer on SAP"), if the sign-in has expired or the read fails, nothing is written.
- A file with unsaved changes in the editor is not overwritten ("Save or revert your changes first").
- Unsafe names are rejected before anything is written: names that would leave `webapp/`, that contain control characters or characters Windows does not allow, that end in a dot or a space, Windows device names (CON, NUL, AUX, COM1 and similar), and names that differ from an existing local name only in upper and lower case.
- **Configuration and code for local tools is never pulled.** Refused: a name with a segment that starts with a dot (`.git`, `.npmrc`, `.vscode`, `.eslintrc.js`), a `node_modules` segment, `package.json`, `ui5*.yaml`, a `manifest.json` directly in a folder named `webapp` (a second application), or a tool configuration module (`*.config.js`, also `.cjs`, `.mjs`, `.ts`, `.cts`, `.mts`, for example `eslint.config.js`), in any letter case. Editors, Git, npm, linters and this extension read such files as configuration or run them, so a file of that kind must not arrive from a server. Names are compared in a folded form (Unicode compatibility form, then letter case), so a look-alike such as `node_moduleſ` with a long s counts as `node_modules`. These rows have no **Pull File from SAP** button, and **Pull All Conflicting Files** is refused as a whole when one of the conflicts has such a name ("Unsafe remote file names: 2 of 7 …"); the message gives the count and up to three names. Names with invisible or direction-changing characters (Unicode format characters) are refused too, already when the preview reads the list of files. A deployment uploads `*.config.js` modules and a `manifest.json` in a folder named `webapp` (see "Source files or build files"), so an application of your own can hold such a file on SAP; its row still cannot be pulled.
- **Size.** One pull holds at most 64 MiB of file content in memory; more is refused ("Too large to pull at once") and nothing is written.
- The pull never writes through a symbolic link or a Windows directory junction. If the file, `webapp/`, the project folder or any existing folder between them is one, the file is refused ("Linked local path").
- **Several files.** Every path is checked and every file is read before the first write. If one is rejected, nothing is written and the message names it. If a write fails after others succeeded, the pull stops there: the files already written stay, the message says how many were pulled ("Pulled 2 of 5 files. …"), and the baseline is updated for those only.

In Simulation the pull works the same way and reads the content the simulated BSP kept.

Pulling is covered by unit tests against a local HTTPS mock and real temporary folders (including symbolic links), and by Simulation. It has not yet been run against a live SAP system. The junction check uses the same test as for symbolic links; the junction case itself runs on Windows only and has not been run there.

## Source files or build files

A deployment uploads one of two file sets:

- **Source files (webapp/)**: the files in `webapp/` as they are, plus the Component-preload.js that the UI5 build generates. This is what the extension has always deployed, and it stays the default.
- **Build files (output of ui5 build)**: what the project's own `ui5 build` produces: minified `.js` files, their readable `-dbg.js` copies, the manifest as the build writes it, and Component-preload.js. It is meant for projects whose source files cannot run in a browser as they are, such as projects with custom build tasks or TypeScript. TypeScript files are never uploaded. A real TypeScript project has not been run with this version yet. The build runs into a temporary folder; your `dist/` folder is not read or written.

How the choice is made:

1. Run **Deploy…** (cloud-upload button in the title of the **Applications** view, or the Command Palette) or **Preview Deployment** from the Command Palette. After the system, the question **What should be deployed from <application>?** offers the two choices.
2. The answer is saved with the system, BSP and package for that application. The **Preview** and **Deploy** buttons on the application row, and **Deploy N files** after a preview, reuse it without asking. The row tooltip shows it. To change it, run **Deploy…** from the view title again.
3. If `fdm.config.json` sets `source`, that value is used and the question is not asked.

The chosen source is named in the first row of **Changes to Deploy**, in the preview notice, in the confirmation, in the output log and in the deployment history.

**Switching the source for a BSP.** When a BSP was last deployed from the other source, the next deployment is shown as a preview first, even if you clicked Deploy. The preview lists every file whose content differs and would be uploaded. Files that exist on SAP only because of the earlier source (for example `-dbg.js` copies after switching back to source files) are listed under **Kept on SAP**; they are never deleted. Confirm with **Deploy N files**.

Such kept `-dbg.js` copies are no longer updated, also after setting `includeDebugSources` to `false`. `sap-ui-debug=true` would then load outdated code. Delete them in SE80 if that matters.

If `source` in `fdm.config.json` is changed while a deployment dialog is open, the run stops with "Deployment source changed in fdm.config.json. Preview again."

Rules in build-files mode:

- The same safety rules as for source files apply to the build output: links and unsafe paths stop the run, and dot files and files ending in `.pem`, `.key`, `.p12`, `.pfx` or `.env` (also `.env.*`) are never uploaded.
- A folder or file named `test`, `localService`, `dist` or `coverage` at the top level of the build output is not deployed. Deeper down these names are deployed, so a bundled dependency such as `thirdparty/<package>/dist/x.js` reaches SAP. (For source files the names are skipped at every level, as before.)
- **Left out by name, and reported.** `node_modules` at every level, `package.json`, `ui5*.yaml` and key, certificate and `.env` files are never uploaded, from either source, in any letter case. No application needs them on SAP. The run continues. The preview summary and the confirmation give the count ("3 files left out by name, never uploaded …") and the **FioriOps** output names each one ("left out by name"). New in 0.3.0: `package.json` and `ui5*.yaml` are left out, and `node_modules` in a build output at every level (before: at the top level only).
- **Application files with names of tool files are deployed.** A module such as `model/app.config.js` (with its `-dbg` copy in build-files mode) and a `manifest.json` in a folder named `webapp` below the application's own, for example `x/webapp/manifest.json`, are uploaded like every other file. The other direction is stricter: **Import BSP Application from SAP** refuses an application that holds such a file as a whole, and such a file cannot be pulled (see "Pull a file from SAP" and "Import a BSP application from SAP"). If the application must stay importable, rename the file.
- Everything else the build writes is deployed. In build-files mode the `exclude` and `preloadExclude` patterns are matched against the build output.
- TypeScript files left in the build output (`.ts`, `.d.ts`, `.tsx`, `.mts`, `.cts`) are never uploaded. The run continues, and the preview summary, the confirmation and the output log say how many were left out. A default `ui5-tooling-transpile` project keeps its `.ts` files next to the compiled `.js` files; they are left out in the same way.
- The run stops before anything is planned if the build output has no manifest.json, Component.js or Component-preload.js.
- `-dbg.js` copies are deployed, so `sap-ui-debug=true` shows readable code. Source maps (`.map`) are not deployed. Both can be changed in `fdm.config.json`.
- `webapp/`, `tsconfig.json`, `ui5.yaml`, `package.json`, the lockfiles and `fdm.config.json` are checked again after the build and before the upload. If one of them changed, the run stops and asks you to preview again.
- A click on a file row in **Changes to Deploy** does not open a local file, because build files exist only in the temporary build output. Changed and conflicting files open a comparison of the staged build file with SAP; see [Compare a file with SAP](#compare-a-file-with-sap).
- The extension does not install or configure TypeScript or other build tooling. `ui5 build` must work in the project.

Deployment of build files is covered by unit tests with a real offline UI5 build and by Simulation. It has not yet been run against a live SAP system.

## Import a BSP application from SAP

This works like "Import > Application from SAPUI5 ABAP Repository" in SAP Web IDE.

1. Click the cloud-download button on the **Applications** view, or run **FioriOps: Import BSP Application from SAP**.
2. Choose the SAP connection.
3. Search the application list by BSP name or description.
   - The list is loaded once per connection (a system with thousands of applications can take a while) and cached for 10 minutes.
   - Use **Reload application list** to refresh it, or **Enter a BSP name…** to type a name directly.
4. Choose a parent folder. The application is written to a new subfolder named after the BSP. Then confirm.

What the import does:

- It is read-only on SAP (GET requests only).
- Files are written byte for byte to `<folder>/webapp/`.
- Existing local files are never overwritten, and a non-empty target folder is refused.
- Names that are unsafe on Windows (CON, NUL, trailing dots, control characters and similar) or that differ only by case are rejected before anything is written.
- **Configuration and code for local tools is never imported.** If the BSP holds a name with a segment that starts with a dot (`.git`, `.npmrc`, `.vscode`, `.eslintrc.js`), a `node_modules` segment, `package.json`, `ui5*.yaml`, a `manifest.json` directly in a folder named `webapp` (a second application), or a tool configuration module (`*.config.js`, also `.cjs`, `.mjs`, `.ts`, `.cts`, `.mts`, for example `eslint.config.js`), in any letter case, the whole import is refused before a folder is created ("Unsafe remote file names: 3 of 40 …", with the count and up to three names). Such files would be read as configuration or run by the editor, Git, npm, linters or this extension as soon as the folder is opened. Names are compared in a folded form (Unicode compatibility form, then letter case), so a look-alike such as `node_moduleſ` with a long s counts as `node_modules`. Build output (`-dbg.js`, `.map`, Component-preload.js) and the folders `test/` and `localService/` are imported as before. There is no switch to import such an application anyway; remove the files on SAP, or copy the application with another tool. This also applies to an application that this extension deployed: a deployment uploads `*.config.js` modules and a nested `webapp/manifest.json`, because they can be part of the application, and a later import of that application is refused because of them.
- **Settings files of SAP's repository tooling are left on SAP.** `.Ui5RepositoryIgnore`, `.Ui5RepositoryTextFiles`, `.Ui5RepositoryBinaryFiles`, `.Ui5RepositoryUploadParameters` and other `.Ui5Repository…` files at the top of the BSP do not stop the import. They are not written; the **FioriOps** output names them ("Not imported • …"). Afterwards they are listed under **Kept on SAP** and a deployment does not touch them. That a BSP holds such files is taken from SAP's documentation.
- Names with invisible or direction-changing characters (Unicode format characters such as U+202E or U+200B, other characters that are not displayed, control characters) are refused, and so are names with a segment in the shape of a Windows short name (`~` followed by digits at the end or before a dot, as in `GIT~1` or `ESLINT~1.JS`), because Windows can read such a name as another file.
- **Cancel** in the progress notification stops the import before the next read and removes what was written (the new folder, or `webapp/` when the folder existed and was empty).
- If manifest.json has `sap.app.id`, `ui5.yaml` and `package.json` are generated with `@ui5/cli` as a devDependency. **Run `npm install` in the new folder before the first deployment.**
- The imported state is recorded as the deployment baseline. The first **Incremental** deployment then sends only the files you changed, plus Component-preload.js. No Reconcile or Full deployment is needed.
- If the BSP contains build output (`-dbg.js` files), the import reports it. In that case the JS files on SAP are probably minified, and the original sources are not stored on SAP.

## Excluding files: fdm.config.json

Place `fdm.config.json` next to `ui5.yaml`:

```json
{ "exclude": ["test/", "**/*.md"], "preloadExclude": ["libs/", "model/big.js"] }
```

- `exclude`: never deployed and never bundled into Component-preload.js.
- `preloadExclude`: deployed as individual files, but left out of Component-preload.js.
- `source`: `"webapp"` (source files) or `"dist"` (build files, see "Source files or build files"). When it is set, the deployment dialog does not ask. When it is absent, the dialog asks, and source files are used if no choice was ever made.
- `includeDebugSources`: `true` or `false`, default `true`. Build files only: set `false` to leave out the `-dbg.js` copies.
- `includeSourceMaps`: `true` or `false`, default `false`. Build files only: set `true` to deploy `.map` files.
- `appIndex`: `true` or `false`, default `true`. Set `false` so that SAP is not asked to recalculate the application index after a deployment, see [Application index](#application-index).
- `flpIntent`: the Fiori Launchpad target as `SemanticObject-action`, for example `"SalesOrder-display"`. Used by **Open in Fiori Launchpad** after a deployment in place of the first inbound in manifest.json, and enough to offer that option when the manifest declares none. Each part may hold letters, digits and underscores only (semantic object up to 30 characters, action up to 60). Any other value stops the run with "Invalid flpIntent in fdm.config.json. Use SemanticObject-action." See [Open the application after a deployment](#open-the-application-after-a-deployment).

```json
{ "source": "dist", "includeDebugSources": true, "includeSourceMaps": false }
```

Any other key, or another value for these keys, stops the run with a message naming the setting, before the build and before any request to SAP. The two `include…` settings have no effect when source files are deployed.

Patterns are relative to `webapp/` (in build-files mode: to the build output, which has the same layout):

- `*` matches within one folder level, `**` spans any number of folders, and `?` matches one character.
- A trailing `/` means the whole folder. A pattern without `/` matches at any depth.

Preload exclusions are passed to the UI5 build as `builder.componentPreload.excludes`, through a temporary copy of `ui5.yaml`. Your file is never modified, and specVersion 2.3 or later is required. After the build, the preload is checked; if an excluded module is still bundled, the build fails. Changing the file changes the build fingerprint, so the next run re-uploads Component-preload.js.

## Shared deployment target: fdm.config.json

The same file can name the target of the application, so that everyone who clones the repository is offered the same BSP application and package instead of typing them:

```json
{
  "bsp": "ZFIORI_TRAVEL",
  "package": "ZFIORI_PKG",
  "description": "Travel Expense Approval",
  "client": "100",
  "language": "EN",
  "exclude": ["test/", "**/*.md"]
}
```

All keys are optional. A file without them behaves as before.

- `bsp`: the BSP application name. Up to 15 letters, digits and underscores, optionally after a `/NAMESPACE/` prefix. Proposed as the BSP name.
- `package`: the ABAP package, for example `"ZFIORI_PKG"` or `"$TMP"`. Proposed for a new BSP. An existing BSP keeps the package it has on SAP, whatever the file says.
- `description`: 1 to 60 characters on one line, without control or direction characters and without other characters that are not displayed (zero-width space, word joiner, line and paragraph separators, tag characters and similar). Allowed of these are only the two joiners used in Persian text and in emoji (U+200C, U+200D), the soft hyphen and the variation selectors U+FE00 to U+FE0F; a flag written with tag characters (England, Scotland, Wales) or an ideographic variation selector is refused. Proposed as the description when the BSP is created.
- `client`: three digits in quotes, for example `"100"`. Saved connections with this client are listed first.
- `language`: a two-letter language key such as `"EN"`. It is checked and accepted, but nothing uses it yet: the sign-in and the requests to SAP do not send a language.

`bsp`, `package` and `language` may be written in lower case; they are used in upper case, like a typed name. The values are checked with the rules that apply to typed values. An invalid one stops the run before the build and before any request to SAP, with a message that names the key, for example "Invalid client in fdm.config.json. Use three digits in quotes, for example "100"."

**Never put credentials in this file.** It is meant to be committed. A file that has one of the keys `password`, `passphrase`, `secret`, `token`, `user`, `username`, `auth` or `credentials` (in any upper or lower case) is rejected as a whole with "Credentials must not be placed in fdm.config.json; use Add SAP Connection (SecretStorage)". The value of such a key is not read, shown or logged. The user name and the password belong to the connection (**Add SAP Connection**), which stays on your machine.

### What the file changes in the deployment dialog

The values are proposals. They fill in or put first what the dialog asks; they never answer a question for you.

- **Deploy to which system?** With `"client": "200"`, connections whose client is 200 are listed first and marked "client 200 from fdm.config.json". If no saved connection has that client, the list is as before and the box says "fdm.config.json expects client 200; no saved connection has it". The file never creates or changes a connection, and it has no key for the system ID.
- **BSP application name** (live): the box holds the name from the file, with "Proposed by fdm.config.json". Press Enter to accept it or type another name.
- **Package for the new BSP** (live): the package from the file is the first entry, marked "from fdm.config.json".
- **Description for the new BSP**: the box holds the description from the file.
- **Simulation**: the package from the file is the first entry of the package list (it is added to the simulated packages when it is not ZFIORI or $TMP). A simulated BSP with the name from the file is the first entry of the BSP list; if there is none yet, choose **New BSP**, and the name box holds the name from the file. A Simulation BSP name has to start with Z.

Everything that protects SAP stays as it is: the confirmation before a deployment, the check that an existing BSP belongs to the package, the transport request question, the refusal of transportable packages in this build, and the preview that is forced after the deployment source changed. No value in the file skips any of them.

### Which value is used

From strongest to weakest:

1. What you type or pick in the dialog now.
2. The choice remembered for this application: the row buttons and **Deploy N files** after a preview reuse the last system, BSP, package and description, and the BSP name box holds the name used last on that system.
3. The values in `fdm.config.json`.
4. The defaults of the extension (an empty box, the lists in their usual order).

A remembered choice wins over the file only as long as the file still says what it said when you made that choice. When `bsp`, `package`, `description` or `client` in the file was changed afterwards (for example by a colleague) and now differs from your remembered choice, the remembered choice is not reused silently: the next run from a row button or from **Deploy N files** shows "fdm.config.json now names another bsp than the one used last (ZOLD · $TMP). Choose the target again." and asks again from the system list on, once. On a live system the BSP name box then holds the file's name and says "fdm.config.json now names ZNEW; last used here: ZOLD". Whatever you answer is remembered, and the question is not repeated until the file changes again.

**Continue Deployment** and **Retry Interrupted Deployment** from a row are the exception: they continue the unfinished run, so they keep the target of that run even when the file was changed in the meantime, without asking for a target and without that message. The confirmation then has the line described below. The next run from another row button asks as described above.

If you deliberately keep a target other than the one in the file, every summary and confirmation says so in a line such as "fdm.config.json names bsp ZFIORI_TRAVEL, package ZFIORI_PKG, not this target." The same line appears when an existing BSP is in another package than the file names. The target that is deployed to is always the one shown in the confirmation.

Changing any value in the file changes the build fingerprint, like every change to this file, so the next run uploads Component-preload.js again.

The rules behind the proposals are unit-tested, and the dialog was tried in Simulation. The connection list and the live prompts rest on the unit-tested rules only; they have not been run against a live SAP system.

## Target detected from ui5-deploy.yaml

A project created with the SAP Fiori generator usually holds a `ui5-deploy.yaml` next to `ui5.yaml`, with a `deploy-to-abap` task that names the target. When a preview or a deployment starts, the extension reads that file and proposes its values, so that you do not type them again. Nothing has to be set up, and the file is never changed.

```yaml
builder:
  customTasks:
    - name: deploy-to-abap
      afterTask: generateCachebusterInfo
      configuration:
        target:
          url: https://sap.example.com:44300
          client: "200"
        app:
          name: ZTRAVEL_APP
          description: Travel approvals
          package: ZFIORI
          transport: DEVK900123
```

### What is read

Six values of the first `deploy-to-abap` task under `builder.customTasks`, and nothing else:

- `configuration.app.name`: proposed as the BSP application name. The box says "Proposed by ui5-deploy.yaml".
- `configuration.app.package`: the first entry of the package list for a new BSP, marked "from ui5-deploy.yaml".
- `configuration.app.description`: proposed as the description of a new BSP.
- `configuration.target.url` and `configuration.target.client`: saved connections with exactly this address and this client are listed first under **Deploy to which system?**, marked "address and client 200 from ui5-deploy.yaml"; then the other connections of that client. If no saved connection matches, the list is as before and the box says "ui5-deploy.yaml names sap.example.com:44300 client 200; no saved connection matches it". No connection is created or changed: add one with **Add SAP Connection**.
- `configuration.app.transport`: used only where the dialog already asks for a transport request. A request with this number in the list SAP offers is marked "from ui5-deploy.yaml" and listed after the one used last time, and the box behind **Enter transport request number…** holds the number. It never answers the question, and it does not switch on deployment to transportable packages, which is switched off in this version.

The same proposals appear in Simulation for the package, the BSP name and the description.

Each value is checked with the rules for a typed value: the address must be an HTTPS origin without a path or trailing slash, written as a connection has it (`https://host` or `https://host:port`), with a host of letters, digits, dots and hyphens only; the client three digits; name, package, description and transport request as the dialog accepts them. Name, package and transport request are used in upper case. A value that starts with `env:` (a reference to an environment variable) fails for every key. A value that fails is left out, the others are still proposed, and the FioriOps output names the key, not the content: "ui5-deploy.yaml: invalid configuration.target.client ignored". Write the client in quotes (`"200"`): an unquoted client with a leading zero, such as `001`, is left out, because YAML readers do not agree on what it means.

### What is not read or used

- `credentials`, `username`, `password` (also `env:` references) and `destination`: the reader throws these values away while it reads the file. They are not kept, stored, logged or shown. Sign-in data belongs to the connection.
- `exclude`, and every other setting of the task or the file. Exclusions are set in `fdm.config.json`.
- `.nwabaprc` and the deployer section of `package.json`.
- With several `deploy-to-abap` tasks the first is used, and the output says so.

The file is read by a small reader inside the extension, not by the project's tooling, and nothing from the project is run for it. It understands the YAML the generator writes: nested keys, lists, plain and quoted values on one line, comments, and simple lists in brackets such as `[a, b]`. A file that uses anything else anywhere (anchors and aliases, tags, block text with `|` or `>`, `{ … }`, values over several lines, tab characters, several documents, a key twice) is ignored as a whole, with one line in the output such as "ui5-deploy.yaml ignored: not understood (line 12). Only plain block YAML without anchors, tags or tabs is read." Nothing is guessed from such a file. The same applies to a file larger than 64 KiB, a file that is a link, and a file without a `deploy-to-abap` task. In each case the run continues as if the file were not there.

### Which value is used

`ui5-deploy.yaml` is the weakest source. In the list under [Which value is used](#which-value-is-used) it stands between 3 and 4: below what you type, below the choice remembered for the application, and below `fdm.config.json`, which wins for every value it names (`bsp` over `app.name`, `package`, `description`, `client` over `target.client`).

- A remembered choice is never replaced by it. The row buttons and **Deploy N files** keep using the remembered target without asking, also after `ui5-deploy.yaml` was changed; unlike a changed `fdm.config.json`, a changed `ui5-deploy.yaml` does not make the dialog ask again. Its values appear where the dialog asks and nothing is remembered: on the first run for an application, or for a question you have not answered on that system before.
- **Continue Deployment** and **Retry Interrupted Deployment** keep the target of the unfinished run.
- No question, confirmation or check is skipped because of the file. The target that is deployed to is the one shown in the confirmation.
- The summary line "fdm.config.json names …, not this target" is about `fdm.config.json` only; a target that differs from `ui5-deploy.yaml` is not reported.

The reader and the rules behind the proposals are unit-tested with a file as the generator writes it. It was tried once, in Simulation in a browser-hosted editor (code-server): the package list, the BSP list, the BSP name and the description showed the file's values, and every prompt was still asked. It was not tried in a desktop editor or against a real SAP system. Not exercised there: the connection list ordered by the file's address and client, the transport prompt, a remembered choice and a retry; only the rules behind them are unit-tested. No file written by a real generator run is recorded in the tests.

## File policy

This section describes source files. For build files see "Source files or build files".

Collect regular webapp files recursively, excluding dot names, node_modules, dist, coverage, test, localService, debug JS, maps and an existing Component-preload.js. Also left out, and reported: key, certificate and environment files (`.pem`, `.key`, `.p12`, `.pfx`, `.env`) and, new in 0.3.0, `package.json` and `ui5*.yaml`. The preview summary and the confirmation give the count of these files and the **FioriOps** output names them ("left out by name"). `*.config.js` modules and a `manifest.json` in a folder named `webapp` are deployed, although an import or a pull refuses them; see "Source files or build files". The Applications view does not list a `webapp/manifest.json` that lies inside another application's `webapp/`. Linked entries are rejected. Add your own exclusions with fdm.config.json (see above). UI5 bundle contents follow the project configuration independently. Review the actual build configuration for files that should never enter the bundle. Do not place secrets under webapp.
