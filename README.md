# FioriOps

**Build. Sync. Deploy.** Intelligent source-based deployment and transport management for SAP Fiori.

Deploy SAP Fiori and SAPUI5 applications from VS Code to an SAP ABAP system. The application is stored as a BSP application in the SAPUI5 ABAP repository, file by file, through the ADT UI5 filestore: you see which files would be uploaded before anything is written, and an incremental deployment uploads only the files that differ.

This extension is an independent project. It is not affiliated with, sponsored by or endorsed by SAP SE. SAP, SAP Fiori, SAPUI5 and ABAP are trademarks or registered trademarks of SAP SE.

> **Preview release.** Live deployment to local objects (package `$TMP`) was run against one SAP system. Deployment to a transportable package with a transport request is switched on since 0.3.1, but has only been tested against local mocks and in Simulation, never on a real system: try it first on a development system with a package and a request you can throw away. Sign-in is by SAP user name and password only. An earlier build was run against one SAP system (incremental deployment, conflict, interruption and retry on an existing application). Not yet run on a real system with this version: creating a new BSP application through the extension, a whole deployment with text files stored in text mode, and the current sign-in handling. If you deploy with it you are among the first, so use an application you can throw away. See [What has been tested](#what-has-been-tested-and-how) and [Known limits](#known-limits).

**Who this version is for:** developers who deploy to a sandbox or development system and want to see and control each file. Deployment into a transport request is new and not yet proven on a real system, so this version does not yet replace your deployment to quality or production systems.

## See it in action

Four short clips of the main features, recorded in Simulation with a sample project. No SAP system is shown.

### Preview before you deploy

![Choose the target and the app, then check the list of files before anything is written](docs/demo/preview-before-you-deploy.gif)

_Choose the target, the package and the application, then check the list of files. Nothing has been sent yet._

### Deploy and verify

![One confirmation, then every file is written and read back: deployed and verified](docs/demo/deploy-and-verify.gif)

_One confirmation, then each file is written and read back: deployed and verified._

### Deploy only what changed

![After editing one file, the preview lists only the two files that differ](docs/demo/only-what-changed.gif)

_Edit one file after a deployment: the preview lists the 2 files that differ, the other 10 stay untouched._

### Compare with the copy on SAP

![A side-by-side comparison of the local file with its copy on the simulated SAP system](docs/demo/compare-with-sap.gif)

_Open any changed file next to its copy on the system before you deploy it (here the simulated system)._

The clips are cut from two longer walkthroughs; those are in the repository under `docs/demo` as video files.

## Why use it, and when not to

**Use it for** a file-level preview before anything is sent, upload of only the files that differ, a conflict stop when a file changed on SAP since your last deployment, side-by-side comparison with SAP, pulling single files back, a readback of every uploaded file, and a practice target (Simulation) that needs no SAP system.

**Keep your current tooling (for example SAP Fiori tools deployment or a command-line deployer) for** releasing transport requests (the extension never releases one), SSO or certificate sign-in, command-line or pipeline deployment (this is an editor extension only), ZIP upload through the OData repository service, and deleting files on SAP. The extension reads the target named in `ui5-deploy.yaml` only as proposals for its own dialog (see [Features](#features)); it does not read `.nwabaprc`, does not run the deployment that file configures, and does not recalculate the SAPUI5 application index, so the Launchpad may show the previous version of an application for a while.

## Requirements

- Desktop VS Code 1.96 or later, and a trusted workspace. The extension does not run in untrusted workspaces. The editor tests ran in Antigravity IDE (VS Code 1.107 base) on Windows 11, with an earlier build. Microsoft's VS Code build, VS Code 1.96 itself, macOS and Linux have not been tested.
- A UI5 project in the standard layout: `webapp/manifest.json` with `sap.app.id`, `webapp/Component.js`, `ui5.yaml` and `package.json`.
- Node.js on the PATH and `@ui5/cli` installed in the project (`npm install`). The extension runs the project's own UI5 build to generate Component-preload.js. The build, including any custom tasks in `ui5.yaml`, runs with your user rights, so open only projects you trust.
- For live deployment: an SAP ABAP system reachable over HTTPS that offers the ADT UI5 filestore (ABAP development tools services), and an SAP user who may sign in with user name and password and is authorized for ADT and for changing BSP applications. The extension calls the ADT paths under `/sap/bc/adt/` only (discovery, the UI5 filestore `filestore/ui5-bsp`, the repository search and the transport check `cts/transportchecks`), and for diagnostics the metadata of the Gateway service `/UI5/ABAP_REPOSITORY_SRV`. Ask your SAP Basis team for the HTTPS address, the client and the authorizations; the names of the authorization objects are not documented here yet. The lowest SAP release that works is not known. To find out whether a system fits, add a connection and run **Test SAP Connection** and **Run SAP Diagnostics (Read-Only)**; both only read. A system that requires browser sign-in (SSO) does not fit, and a route through an outbound proxy has not been tested.

## Setup

### First run, without an SAP system

1. Install the extension.
2. Open your UI5 project folder, trust the workspace and run `npm install` in it. Open **FioriOps** (this extension's views) in the Activity Bar. The **Applications** view lists every folder that contains `webapp/manifest.json`.
3. Run **FioriOps: Deploy All Files (Full)** from the Command Palette. Choose your application, **Simulation**, the source files, package `$TMP`, a new BSP application, a name such as `ZDEMO` and a description. The confirmation gives the target and the number of files; the files themselves are listed in **Changes to Deploy**. Continuing changes only practice data in the workspace. Nothing is sent to SAP. If the build fails, see [Troubleshooting](TROUBLESHOOTING.md). The steps are described in [Try it in Simulation](USER-GUIDE.md#try-it-in-simulation).

### Against an SAP system

4. Run **FioriOps: Add SAP Connection** and enter:
   - a display name;
   - the HTTPS address of the system, without a path or trailing slash, for example `https://sap.example.com:44300`;
   - the three-digit SAP client;
   - optionally the system ID (SID);
   - your SAP user name;
   - a timeout in milliseconds (default 15000);
   - optionally the path of a CA certificate file (PEM), if your system's certificate is not trusted by default;
   - your password.
5. Run **FioriOps: Test SAP Connection**. It only reads. If it fails, the message names the cause; see [Troubleshooting](TROUBLESHOOTING.md).
6. Run **FioriOps: Preview Deployment** from the Command Palette and choose the application, the connection and source files or build files. (The buttons on the application row reuse the last target, which after step 3 is Simulation.) Enter the name of an existing BSP application, or a new name in your customer namespace (for example starting with Z) with package `$TMP` and a description to create one.
7. Check **Changes to Deploy**, then choose the deploy action offered there and confirm.

Later, **Deploy Changed Files (Incremental)** uploads only the files that differ. The steps are described in [Live SAP deployment](USER-GUIDE.md#live-sap-deployment).

## Features

The **FioriOps** icon in the Activity Bar opens four views: **Applications** (your UI5 projects, with Preview and Deploy buttons), **SAP Connections**, **Changes to Deploy** (the files of the last preview: to upload, conflicts, kept on SAP, unchanged) and **History**.

- **Preview before you deploy.** Preview Deployment builds the application, reads the files on SAP and lists what would be uploaded, what conflicts, what is kept on SAP and what is unchanged. Nothing is written to SAP until you confirm. A preview reads the files and asks SAP's transport check which rules apply to the package (one POST request that changes nothing). Files on SAP are read one after another, so the preview of a large application takes a while.
- **Deploy only what changed.** Deploy Changed Files (Incremental) uploads the files whose content differs, and Component-preload.js last. Deploy All Files (Full) uploads every file. Line-ending differences are ignored, because SAP stores text with CRLF.
- **Conflicts.** After a deployment that ended verified, the extension remembers what it uploaded. A file that differs from yours and changed on SAP since then is a conflict. While there is one, an incremental deployment uploads nothing: pull the SAP version, or deploy Full to overwrite it. Some runs overwrite such files; see [Known limits](#known-limits).
- **Conditional writes with readback.** Every update carries the ETag of the copy that was read in this run, so that SAP can refuse the update when the file changed in the meantime. Every uploaded file is read back and compared. What has been confirmed of the refusal on a real system is under [Known limits](#known-limits).
- **Nothing is deleted on SAP.** Files that exist only on SAP are listed as kept. Transport requests are never released.
- **Text and binary storage.** Text files are created in text mode and images and fonts as binary objects, decided by file extension and a UTF-8 check. Not yet confirmed for a whole deployment on a real system; see [Known limits](#known-limits).
- **Source files or build files.** Upload the files in `webapp/` (except those named under [File policy](USER-GUIDE.md#file-policy)) plus the generated Component-preload.js, or the output of the project's own `ui5 build`. From build files, TypeScript files are never uploaded; from source files, `.ts` files in `webapp/` are uploaded like any other file, so use build files for a TypeScript project. See [the user guide](USER-GUIDE.md#source-files-or-build-files).
- **Compare with SAP.** Open a changed or conflicting file side by side with its copy on SAP (read-only). See [the user guide](USER-GUIDE.md#compare-a-file-with-sap).
- **Pull single files from SAP.** Take the SAP version of a conflicting file, or a file that exists only on SAP, into your project, after a confirmation that lists the local paths. Reads only on SAP. See [the user guide](USER-GUIDE.md#pull-a-file-from-sap).
- **Cancel and continue.** A running deployment can be cancelled between two files; it never aborts a write. Cancelling does not undo files that were already uploaded. Retry Interrupted Deployment uploads only the rest. See [the user guide](USER-GUIDE.md#cancel-a-running-deployment).
- **Open the deployed application.** After a live deployment the message offers the ways to open the application that apply to it: its `index.html` when it has one, and the Fiori Launchpad (also with `sap-ui-debug=true`) when the manifest declares an inbound navigation target or `flpIntent` is set in `fdm.config.json`. See [the user guide](USER-GUIDE.md#open-the-application-after-a-deployment).
- **Import a BSP application from SAP** into a new local folder, with a searchable application list. Read-only on SAP. Some applications are refused; see [Known limits](#known-limits) and [the user guide](USER-GUIDE.md#import-a-bsp-application-from-sap).
- **Share the target in the repository.** `fdm.config.json` can name the BSP application, package, description and client. The deployment dialog proposes these values and lists the matching connections first; every question and every confirmation stays. A file that holds a credential key such as `password` is rejected. See [the user guide](USER-GUIDE.md#shared-deployment-target-fdmconfigjson).
- **Pick up the target from `ui5-deploy.yaml`.** When the project has the file that the SAP Fiori generator writes, the dialog proposes the BSP application, package and description of its `deploy-to-abap` task and lists the connections with its address and client first. Proposals only, ranked below `fdm.config.json` and below a remembered choice; its credentials, destination and exclude patterns are not used, and a file the reader does not fully understand is ignored. Covered by automated tests and one run in Simulation; not tried against a real SAP system. See [the user guide](USER-GUIDE.md#target-detected-from-ui5-deployyaml).
- **Simulation.** A practice target inside the workspace, with simulated packages and transport requests. Nothing is sent to SAP and no connection is needed.
- **Run SAP Diagnostics (Read-Only).** Writes a JSON report about the ADT and Gateway services the system offers, using GET requests only. The report holds no credentials, cookies or file contents, and the host and user name are removed. It does hold the client, the SID, the names of services and entity sets, and for the BSP application file paths with size and SHA-256, which identifies the content of a small or well-known file: read it before you share it.

## What has been tested, and how

| Area                                                                                                | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Live deployment of source files to `$TMP`: incremental, unchanged, conflict, interruption and retry | Run with an earlier build (before text-mode storage, Compare, Pull and Cancel) against one SAP system: one release, one UI release, user name and password. Most runs called the deployment code from a script, not through the dialog; the interruption was a simulated network failure. Through the dialog, one incremental deployment after an import was run in the editor, with the confirmations answered by the test program. Sign-in, cookie and file-name handling changed since then and have not been run against SAP. The files in these runs were stored in binary mode; this version stores text files in text mode. |
| Creating a new BSP application and its folders                                                      | Recorded on that system with single requests, not through the extension's deployment code. Through the dialog: Simulation only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Import from SAP                                                                                     | Run against the same system with the earlier build (read-only).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Deployment of build files, Compare with SAP, Pull, Cancel, launch options, `fdm.config.json` target | Automated tests against local mocks, and Simulation. You would be the first to use these against a real system. A real TypeScript project has not been run. Pull has not been tested on Windows.                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Detection of browser sign-in (SSO) and of a proxy that asks for a sign-in                           | Automated tests against local mocks only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Deployment to transportable packages, creating or choosing a transport request                      | Automated tests against local mocks, and Simulation. Switched on since 0.3.1; you would be the first to use it against a real system.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Reading several files at the same time                                                              | Automated tests against local mocks only. Switched off in this version.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

No other SAP release has been tested, and no compatibility with a specific SAP release or patch level is claimed.

## Commands

The commands in this table are in the Command Palette under **FioriOps**; four more are buttons in the views (below the table).

| Command                                 | What it does                                                                                       |
| --------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Deploy…                                 | Asks for system, source, BSP and package, then how to deploy                                       |
| Preview Deployment                      | Shows what would be uploaded; changes nothing                                                      |
| Deploy All Files (Full)                 | Uploads every file after confirmation, overwriting the copies on SAP, conflicts included           |
| Deploy Changed Files (Incremental)      | Uploads only the files that differ, after confirmation                                             |
| Retry Interrupted Deployment            | Continues an interrupted or cancelled deployment                                                   |
| Use SAP Version as Baseline (No Upload) | Records the state on SAP as the last deployed state when every file matches yours; uploads nothing |
| Import BSP Application from SAP         | Downloads an application into a new folder                                                         |
| Add SAP Connection                      | Stores a new connection                                                                            |
| Manage SAP Connections                  | Edit, re-enter the password, refresh capabilities, delete or select the active connection          |
| Test SAP Connection                     | Read-only check of the connection                                                                  |
| Run SAP Diagnostics (Read-Only)         | Writes a JSON report about the system's services                                                   |
| Show Deployment History as JSON         | Prints the recorded runs to the output                                                             |
| Show FioriOps Log                       | Opens the output channel                                                                           |
| Refresh                                 | Reloads the views                                                                                  |

**Compare with SAP** and **Open Local File** are buttons on the file rows of **Changes to Deploy**. **Pull File from SAP** is a button on the rows under Conflicts and Kept on SAP, and **Pull All Conflicting Files from SAP** on the Conflicts group; they are not in the Command Palette.

## Where your credentials and data are stored

- **Password:** only in VS Code's secret storage. It is never written to `fdm.config.json`, to the workspace or global state, to the history or to the log.
- **Connection details** (display name, address, client, SID, user name, timeout, CA file path): in VS Code's global state on your machine.
- **Deployment history** (up to 100 runs per workspace) and Simulation data: in the VS Code workspace state. The history holds the system address, client, SAP user name, BSP application, package, the local project path, file paths, and the Git branch and commit when available. No password.
- **Log (FioriOps output):** connection name, client, BSP application, package, file names, local folder paths, HTTP statuses and, for a refused request, SAP's message as one line. After **Show Deployment History as JSON** it also holds the history, with the system address and SAP user name. No password, cookie or file content.
- **Diagnostics reports:** in the extension's storage folder on your machine.
- **File content read from SAP for a comparison:** in memory only.
- **Files pulled from SAP:** written to `webapp/` in your project, only after you confirm the paths.
- Connections use HTTPS only. The extension has no setting that turns certificate checking off, never follows a redirect, and sends the password only in requests addressed to the system you configured. With a CA file, that CA is used for the connection instead of the default trust store.
- The extension sends no telemetry and bundles no third-party packages. The build uses the `@ui5/cli` installed in your project.

Read the log, the history and a diagnostics report before you share them. Delete a connection with **Manage SAP Connections** before you uninstall the extension, so that its password is removed.

## Known limits

- **Transport requests are unproven on a real system.** Deployment to a transportable package asks for a modifiable request or creates one after a confirmation, and sends it with every write. This was tested against mocks and in Simulation only. The extension never releases a request, and it does not show whether SAP recorded the objects in it: check the request in SE09 or SE10 after the first deployment.
- **Sign-in.** Only SAP user name and password (Basic authentication over HTTPS). Browser sign-in (SSO, SAML), client certificates and OAuth are not supported. A system that answers with a redirect or a sign-in page is reported as "This system asks for a browser sign-in (SSO). Only user name and password sign-in is supported at the moment."
- **Proxies.** Not tested. Whether the editor's proxy settings route or change these connections, certificate checking included, is not known; use a direct or VPN route to the SAP host. A proxy that asks for a sign-in (HTTP 407) is reported as "The proxy requires authentication."
- **Tested on one SAP system only**, see the table above.
- **When files changed on SAP are overwritten.** Three kinds of run upload over a file that someone else changed on SAP, after the confirmation: Deploy All Files (Full); an incremental deployment to an existing BSP application when the extension has no record for this project folder and application (no deployment ended verified, no import, no Use SAP Version as Baseline); and a retry in the same situation. In the last two the files are compared directly with SAP, nothing is shown as a conflict and every file that differs is uploaded. Compare the files listed for upload first.
- **The refusal of a stale update is confirmed for binary storage only.** On the tested system SAP refused an outdated update of a file stored in binary mode (HTTP 412). For a file stored in text mode, which is how this version stores text files, the one recorded attempt was accepted (HTTP 200). The file's ETag had not changed after the write before it, so the attempt does not show whether SAP protects text-mode files; treat it as unconfirmed. The extension also reads each file again immediately before it writes and stops when it changed.
- **Text-mode storage is confirmed for one test file only.** On the tested system a text file was created in text mode and SAP converted LF to CRLF. Not yet confirmed on a real system: a whole deployment in text mode, updates of text-mode files, and how SE80 shows them. Automated tests against mocks cover the requests.
- **Import and pull refuse some applications.** A BSP application that holds a file local tools would read as configuration or code is not imported at all, and such a file cannot be pulled: a name starting with a dot (an import leaves `.Ui5Repository…` files at the top on SAP and reports them), `node_modules`, `package.json`, `ui5*.yaml`, a second `webapp/manifest.json` or a `*.config.js` module (also `.cjs`, `.mjs`, `.ts`). There is no override. An application deployed with this extension can be affected, because a deployment uploads `*.config.js` modules and nested manifests. A pull takes at most 20 files and 64 MiB at once.
- **Empty files.** A 0-byte file cannot be uploaded. A live deployment that contains one stops at that file, with the files before it already uploaded. Simulation does not show this.
- **No deletion, no rollback, no transport release.** Files removed locally stay on SAP. A cancelled or interrupted deployment leaves the files that were already uploaded; until you continue, the application may run new files with the previous Component-preload.js.
- **Project layout.** Only applications with `webapp/`, Component.js, manifest.json and ui5.yaml.
- **No ZIP upload** and no deployment through the OData repository service.
- **History is local** to the workspace. There is no lock between developers who deploy the same application; a change made on SAP during your run is meant to be caught per file by the ETag check, within the limits above.

## Help and support

- [User guide](USER-GUIDE.md)
- [Troubleshooting](TROUBLESHOOTING.md)
- [Changes](CHANGELOG.md)
- Source and problem reports: https://github.com/vonemfourl/FioriOps. Read a log or diagnostics report before you attach it.
- Report a security problem privately: on the repository's **Security** tab choose **Report a vulnerability**. Do not put details of a security problem into a public issue.

## Licence

MIT. See [LICENSE](LICENSE). SAP, SAP Fiori and SAPUI5 are trademarks of SAP SE; this extension is not an SAP product.
