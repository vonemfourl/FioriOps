# Fiori Deploy Manager

Deploy SAP Fiori and SAPUI5 applications from VS Code to an SAP ABAP system. The application is stored as a BSP application in the SAPUI5 ABAP repository, file by file, through the ADT UI5 filestore: you see which files would be uploaded before anything is sent, and only the files that differ are uploaded.

This extension is an independent project. It is not affiliated with, sponsored by or endorsed by SAP SE. SAP, SAP Fiori, SAPUI5 and ABAP are trademarks or registered trademarks of SAP SE.

> **Limits of this version.** Live deployment works only for local objects (package `$TMP`). Deployment to a transportable package is switched off, and no setting turns it on. Sign-in is by SAP user name and password only. See [Known limits](#known-limits).

## Features

- **Preview before you deploy.** Preview Deployment builds the application, reads the files on SAP and lists what would be uploaded, what conflicts, what is kept on SAP and what is unchanged. Nothing is sent to SAP until you confirm. Files on SAP are read one after another; reading up to 6 at the same time is built and covered by tests against a mock, but switched off until it has been run against a real system.
- **Deploy only what changed.** Deploy Changed Files (Incremental) uploads the files whose content differs, and Component-preload.js last. Deploy All Files (Full) uploads every file. Line-ending differences are ignored, because SAP stores text with CRLF.
- **Careful writes.** Every update carries the ETag of the copy that was read, so a file changed on SAP in the meantime is refused by SAP instead of being overwritten. Every uploaded file is read back and compared.
- **Nothing is deleted on SAP.** Files that exist only on SAP are listed as kept. Transport requests are never released.
- **Stored like the standard deployers.** Text files are created in text mode and images and fonts as binary objects, by the same content rule as ui5-nwabap-deployer. The intention is that SE80 lists text files as page fragments and opens them. Recorded on the reference system: creating a probe file in text mode, the LF to CRLF conversion, and that SAP fixes the mode when the file is created. How SE80 shows the files, and updates of text-mode files by this extension, are not in the verification record.
- **Source files or build files.** Upload the files in `webapp/` plus the generated Component-preload.js, or the output of the project's own `ui5 build`. TypeScript files are never uploaded. See [the user guide](USER-GUIDE.md#source-files-or-build-files).
- **Compare with SAP.** Open a changed or conflicting file side by side with its copy on SAP (read-only). See [the user guide](USER-GUIDE.md#compare-a-file-with-sap).
- **Pull single files from SAP.** Take the SAP version of a conflicting file, or a file that exists only on SAP, into your project, after a confirmation that lists the local paths. Reads only on SAP. See [the user guide](USER-GUIDE.md#pull-a-file-from-sap).
- **Cancel and continue.** A running deployment can be cancelled between two files; it never aborts a write. Cancelling does not undo files that were already uploaded. Retry Interrupted Deployment uploads only the rest. See [the user guide](USER-GUIDE.md#cancel-a-running-deployment).
- **Open the deployed application.** After a live deployment the message offers the ways to open the application that apply to it: its `index.html` when it has one, and the Fiori Launchpad (also with `sap-ui-debug=true`) when the manifest declares an inbound navigation target or `flpIntent` is set in `fdm.config.json`. The Launchpad address follows the standard pattern and has not been opened against a real system from this extension. See [the user guide](USER-GUIDE.md#open-the-application-after-a-deployment).
- **Import a BSP application from SAP** into a new local folder, with a searchable application list. Read-only on SAP. See [the user guide](USER-GUIDE.md#import-a-bsp-application-from-sap).
- **Share the target in the repository.** `fdm.config.json` can name the BSP application, package, description and client. The deployment dialog proposes these values and lists the matching connections first; every question and every confirmation stays. A file that holds a credential key such as `password` is rejected. The rules are unit-tested and the dialog was tried in Simulation; not yet run against a live system. See [the user guide](USER-GUIDE.md#shared-deployment-target-fdmconfigjson).
- **Simulation.** A practice target inside the workspace, with simulated packages and transport requests. Nothing is sent to SAP and no connection is needed.
- **Run SAP Diagnostics (Read-Only).** Writes a JSON report about the ADT and Gateway services the system offers, using GET requests only. The report holds no credentials, cookies or file contents, and the host and user name are removed. It does hold the client, the SID, the names of services and entity sets, and for the BSP every file path with its size and SHA-256, which identifies the content of a small or well-known file: read it before you share it.

There are no screenshots in this version yet.

## What has been tested, and how

| Area                                                                                                        | Evidence                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Live deployment of source files to `$TMP`: create, incremental, unchanged, conflict, interruption and retry | Run against one SAP system: one release, one UI release, Basic authentication. The runs used the extension's engine directly; the deployment dialog itself was exercised in Simulation and, for one incremental deployment after an import, in the editor. The record does not say whether these runs stored text files in text mode or in binary mode; the first recorded uploads of 0.2.0 were all binary. |
| Import from SAP                                                                                             | Run against the same system (read-only).                                                                                                                                                                                                                                                                                                                                                                             |
| Deployment of build files, Compare with SAP, Cancel                                                         | Unit tests against local mocks, and Simulation. Not yet run against a live SAP system. A real TypeScript project has not been run.                                                                                                                                                                                                                                                                                   |
| Pull File from SAP, Pull All Conflicting Files from SAP                                                     | Unit tests against local mocks and real temporary folders, and Simulation. Not yet run against a live SAP system, and not on Windows (the directory junction case runs there only).                                                                                                                                                                                                                                  |
| Detection of browser sign-in (SSO) and of a proxy that asks for a sign-in                                   | Unit tests against local mocks only.                                                                                                                                                                                                                                                                                                                                                                                 |
| Launch options after a deployment (index.html, Fiori Launchpad, debug sources)                              | Unit tests only. The extension builds an address and opens the browser; the Launchpad address follows the standard pattern and has not been opened against a real system.                                                                                                                                                                                                                                            |
| Deployment to transportable packages, creating a transport request                                          | Unit tests against local mocks only. Switched off in this version.                                                                                                                                                                                                                                                                                                                                                   |

No other SAP release has been tested, and no compatibility with a specific SAP release or patch level is claimed.

## Requirements

- Desktop VS Code 1.96 or later, and a trusted workspace. The extension does not run in untrusted workspaces. The editor tests ran in a VS Code 1.107-based editor; VS Code 1.96 itself has not been tested.
- A UI5 project in the standard layout: `webapp/manifest.json` with `sap.app.id`, `webapp/Component.js`, `ui5.yaml` and `package.json`.
- Node.js on the PATH and `@ui5/cli` installed in the project (`npm install`). The extension runs the project's own UI5 build to generate Component-preload.js. The build, including any custom tasks in `ui5.yaml`, runs with your user rights, so open only projects you trust.
- For live deployment: an SAP ABAP system reachable over HTTPS that offers the ADT UI5 filestore (ABAP development tools services), and an SAP user who may sign in with user name and password and is authorized for ADT and for changing BSP applications. Ask your SAP Basis team for the HTTPS address, the client and the authorizations.

## Setup

1. Install the extension.
2. Open your UI5 project folder and trust the workspace. Open **Fiori Deploy** in the Activity Bar. The **Applications** view lists every folder that contains `webapp/manifest.json`.
3. To try it without an SAP system, run **Fiori Deploy: Deploy All Files (Full)** from the Command Palette and choose **Simulation**. See [Try it in Simulation](USER-GUIDE.md#try-it-in-simulation).
4. Run **Fiori Deploy: Add SAP Connection** and enter:
   - a display name;
   - the HTTPS address of the system, without a path or trailing slash, for example `https://sap.example.com:44300`;
   - the three-digit SAP client;
   - optionally the system ID (SID);
   - your SAP user name;
   - a timeout in milliseconds (default 15000);
   - optionally the path of a CA certificate file (PEM), if your system's certificate is not trusted by default;
   - your password.
5. Run **Fiori Deploy: Test SAP Connection**. It only reads.
6. Click **Preview** (eye icon) on the application row and choose the connection. Enter the name of an existing BSP application, or a new name in your customer namespace (for example starting with Z) to create one in `$TMP`.
7. Check **Changes to Deploy**, then choose **Deploy N files** and confirm.

Later, **Deploy Changed Files (Incremental)** uploads only what changed since the last deployment. The steps are described in [Live SAP deployment](USER-GUIDE.md#live-sap-deployment).

## Commands

All commands are in the Command Palette under **Fiori Deploy**.

| Command                                 | What it does                                                                          |
| --------------------------------------- | ------------------------------------------------------------------------------------- |
| Deploy…                                 | Asks for system, source, BSP and package, then how to deploy                          |
| Preview Deployment                      | Shows what would be uploaded; changes nothing                                         |
| Deploy All Files (Full)                 | Uploads every file after confirmation                                                 |
| Deploy Changed Files (Incremental)      | Uploads only the files that differ, after confirmation                                |
| Retry Interrupted Deployment            | Continues an interrupted or cancelled deployment                                      |
| Use SAP Version as Baseline (No Upload) | Records the files on SAP that match your files as the starting point; uploads nothing |
| Import BSP Application from SAP         | Downloads an application into a new folder                                            |
| Add SAP Connection                      | Stores a new connection                                                               |
| Manage SAP Connections                  | Edit, re-enter the password, delete or select the active connection                   |
| Test SAP Connection                     | Read-only check of the connection                                                     |
| Run SAP Diagnostics (Read-Only)         | Writes a JSON report about the system's services                                      |
| Show Deployment History as JSON         | Prints the recorded runs to the output                                                |
| Show Fiori Deploy Log                   | Opens the output channel                                                              |
| Refresh                                 | Reloads the views                                                                     |

**Compare with SAP** and **Open Local File** are buttons on the file rows of **Changes to Deploy**. **Pull File from SAP** is a button on the rows under Conflicts and Kept on SAP, and **Pull All Conflicting Files from SAP** on the Conflicts group; they are not in the Command Palette.

## Where your credentials and data are stored

- **Password:** only in VS Code's secret storage (the operating system's credential store). It is never written to `fdm.config.json`, to the workspace or global state, to the history or to the log.
- **Connection details** (display name, address, client, SID, user name, timeout, CA file path): in VS Code's global state on your machine.
- **Deployment history** (up to 100 runs per workspace) and Simulation data: in the VS Code workspace state. The history holds file paths, the target, and the Git branch and commit when available.
- **File content read from SAP for a comparison:** in memory only.
- **Files pulled from SAP:** written to `webapp/` in your project, only after you confirm the paths.
- Connections use HTTPS only. Certificates are always checked, redirects are never followed, and the password is sent only to the address you configured.
- The extension sends no telemetry and has no runtime dependencies.

Delete a connection with **Manage SAP Connections** before you uninstall the extension, so that its password is removed.

## Known limits

- **Only `$TMP`.** Live deployment to a transportable package, and creating a transport request, are refused before anything is written. The code for it exists but has only been tested against mocks; it stays off until it has been tested on a real system. Preview and Use SAP Version as Baseline still work for transportable packages.
- **Sign-in.** Only SAP user name and password (Basic authentication over HTTPS). Browser sign-in (SSO, SAML), client certificates and OAuth are not supported. A system that answers with a redirect or a sign-in page is reported as "This system asks for a browser sign-in (SSO). Only user name and password sign-in is supported at the moment."
- **Proxies.** Outbound proxies have not been tested. VS Code's proxy settings may or may not apply to this extension's connections. A proxy that asks for a sign-in (HTTP 407) is reported as "The proxy requires authentication."
- **Tested on one SAP system only**, see the table above.
- **Text-mode storage is not fully evidenced.** Whether a live deployment with text files stored in text mode ends verified, how SE80 displays them, and that an update keeps a file's mode are not in the verification record: the requests and the mode handling are covered by unit tests against mocks; the SE80 display has not been recorded. The recorded live evidence is one probe file.
- **No deletion, no rollback, no transport release.** Files removed locally stay on SAP. A cancelled or interrupted deployment leaves the files that were already uploaded; until you continue, the application may run new files with the previous Component-preload.js.
- **Project layout.** Only applications with `webapp/`, Component.js, manifest.json and ui5.yaml.
- **No ZIP upload** and no deployment through the OData repository service.
- **History is local** to the workspace. There is no lock between developers who deploy the same application; a concurrent change is caught per file by the ETag check.

## Help

- [User guide](USER-GUIDE.md)
- [Troubleshooting](TROUBLESHOOTING.md)
- [Changes](CHANGELOG.md)

## Licence

See [LICENSE](LICENSE).
