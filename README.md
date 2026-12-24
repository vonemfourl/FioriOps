# FioriOps

**Build. Sync. Deploy.** Deploy SAP Fiori and SAPUI5 applications to your SAP ABAP system without leaving VS Code.

Preview local and SAP changes side by side. Resolve conflicts, deploy selected files with their regenerated preload and verify each upload by reading it back from SAP.

[Watch the two-minute demo](https://raw.githubusercontent.com/vonemfourl/FioriOps/09764fffc4ee529f5e96c475719ec46954ec408a/docs/demo/maya/Maya.mp4) · [Watch the full video manual (11:33)](https://raw.githubusercontent.com/vonemfourl/FioriOps/09764fffc4ee529f5e96c475719ec46954ec408a/docs/demo/manual/FioriOps.mp4) · [Browse chapters and all 41 commands](https://github.com/vonemfourl/FioriOps/tree/09764fffc4ee529f5e96c475719ec46954ec408a/docs/demo/manual)

**Try it without SAP credentials.** Press F1 and run **FioriOps: Try the Interactive Demo**. Deploy the sample in Simulation, introduce a teammate’s edit and resolve the conflict.

> **Note:** Deployments have no automatic rollback — start on a development system and verify transport requests in SE09 or SE10.

**Why FioriOps**

- **See changes first.** Preview every file before anything is written to SAP.
- **Deploy faster.** Upload only what changed instead of the whole application.
- **Protect your team's work.** Get a warning when a file was changed on SAP since your last deployment.
- **Work with transports.** Choose one of your transport requests or create a new one while you deploy.
- **Use JavaScript or TypeScript.** Deploy your source files, or the output of your project's own UI5 build.

## Features

**Deploy**

- **Full or incremental deployment.** Upload every file, or only the files that differ from SAP.
- **Transport requests.** Select one of your modifiable requests, enter a number, or create a new request. FioriOps never releases a request.
- **Source or build files.** Deploy `webapp/` as it is, or the result of `ui5 build`. Use build files for [TypeScript applications](docs/USER-GUIDE.md#typescript-applications).
- **Cancel and continue.** Stop a running deployment and upload the remaining files later.
- **Application index.** After a deployment, FioriOps asks SAP to recalculate the SAPUI5 application index so that the Fiori Launchpad picks up the new version.
- **Open the application.** Start the deployed application standalone or in the Fiori Launchpad, with debug sources if you need them.

**Compare and synchronize**

- **Side-by-side comparison** of any text file with its version on SAP.
- **Conflict detection** for files that were changed on SAP since your last deployment.
- **Pull files from SAP** into your project, one at a time, several selected ones, or all conflicting files together.
- **Import an application** from SAP into a new local project, with a searchable list.

**Set up and track**

- **Several SAP systems.** Save connections and switch between them. Passwords are kept in VS Code's secret storage.
- **Shared settings.** Store the BSP name, package and client in `fdm.config.json`, or let FioriOps read them from `ui5-deploy.yaml`.
- **Deployment history** with result, target, files and Git commit.
- **Simulation.** Try the complete workflow on your machine, without an SAP system.
- **System diagnostics.** Create a read-only report of the services your SAP system offers.

## See it in action

The six silent clips below use desktop VS Code and a local SAP test server. In the narrated manual, skip to **06:14** for recovery snapshots, **08:14** for competing edits or **09:54** for selected files and single-file pull.

### Add and test an SAP connection

![Add and test an SAP connection](https://raw.githubusercontent.com/vonemfourl/FioriOps/main/docs/demo/add-sap-connection.gif)

### Choose the source, target and package in Preview

![Choose the source, target and package in Preview](https://raw.githubusercontent.com/vonemfourl/FioriOps/main/docs/demo/preview-before-you-deploy.gif)

### Confirm a deployment and verify the files

![Confirm a deployment and verify the files](https://raw.githubusercontent.com/vonemfourl/FioriOps/main/docs/demo/deploy-and-verify.gif)

### Deploy an edit and its regenerated preload

![Deploy an edit and its regenerated preload](https://raw.githubusercontent.com/vonemfourl/FioriOps/main/docs/demo/only-what-changed.gif)

### Compare the SAP and local versions side by side

![Compare the SAP and local versions side by side](https://raw.githubusercontent.com/vonemfourl/FioriOps/main/docs/demo/compare-with-sap.gif)

### Create a request and check the BSP lock

![Create a request and check the BSP lock](https://raw.githubusercontent.com/vonemfourl/FioriOps/main/docs/demo/deploy-into-a-transport-request.gif)

## Requirements

**On your computer**

- VS Code 1.96 or later on the desktop, with the project folder trusted.
- Node.js on the PATH, and `@ui5/cli` installed in your project.
- A UI5 project with `webapp/manifest.json`, `webapp/Component.js` (or `Component.ts`), `ui5.yaml` and `package.json`.

**On the SAP side**

- An SAP ABAP system with the ABAP development tools (ADT) services active, reachable over HTTPS directly or through VPN.
- An SAP user with a password who may use ADT and change BSP applications. Single sign-on and client certificates are not supported.

Your SAP Basis team can give you the address, the client and the authorizations. To check whether a system offers what FioriOps needs, run **Test SAP Connection**, then **Run SAP Diagnostics (Read-Only)**.

## Get started

**Try the demo**

Run **FioriOps: Try the Interactive Demo**. A small application and a tutorial open in a new window: deploy it, change a line, and resolve a conflict with a teammate. It needs no SAP system, no UI5 tooling and no network.

**Try your own application without an SAP system**

1. Open your UI5 project and run `npm install`.
2. Open **FioriOps** in the Activity Bar. Your application is listed under **Applications**.
3. Run **FioriOps: Deploy…** from the Command Palette, choose **Simulation** as the system and **Full** as the mode.

**Deploy to SAP**

1. Run **FioriOps: Add SAP Connection** and follow the eight steps.
2. Run **FioriOps: Test SAP Connection**.
3. Run **FioriOps: Preview Deployment** and choose the connection, and source files or build files. If you deployed the application to Simulation or another system before, run **FioriOps: Deploy…** and choose **Preview** as the mode.
4. Enter an existing BSP application, or a new name with a package and a description.
5. Review the files under **Changes to Deploy**, then select the **Deploy … files** button in the message.
6. For a transportable package, choose or create a transport request. Check the summary and confirm.

After your next change, run **FioriOps: Deploy Changed Files (Incremental)** or press Ctrl+Alt+Shift+D (macOS Cmd+Alt+Shift+D). While the target is unchanged, it asks only for the final confirmation.

Start on a development system. After your first deployment with a transport request, check the request in SE09 or SE10. For more detail, see [Deploy to SAP](docs/USER-GUIDE.md#deploy-to-sap).

## Commands

Run these from the Command Palette under **FioriOps**.

| Command                                  | What it does                                                                                       |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Deploy…                                  | Asks for system, source, BSP and package, then how to deploy                                       |
| Preview Deployment                       | Shows what would be uploaded; changes nothing                                                      |
| Deploy All Files (Full)                  | Uploads every file after confirmation, overwriting the copies on SAP, conflicts included           |
| Deploy Changed Files (Incremental)       | Uploads only the files that differ, after confirmation                                             |
| Continue Deployment                      | Continues an interrupted or cancelled deployment                                                   |
| Use SAP Version as Baseline (No Upload)  | Records the state on SAP as the last deployed state when every file matches yours; uploads nothing |
| Import BSP Application from SAP          | Downloads an application into a new folder                                                         |
| Add SAP Connection                       | Stores a new connection                                                                            |
| Manage SAP Connections                   | Edit, re-enter the password, refresh capabilities, delete or select the active connection          |
| Test SAP Connection                      | Read-only check of the connection                                                                  |
| Run SAP Diagnostics (Read-Only)          | Writes a JSON report about the system's services                                                   |
| Check Application Health (Read-Only)     | Reports whether SAP holds and serves what you deployed                                             |
| Try the Interactive Demo                 | Opens a small demo application with a tutorial, in Simulation                                      |
| Demo: Simulate a Teammate's Change       | In the demo: changes a file in the simulated system                                                |
| Demo: Reset the Sample                   | In the demo: restores its files and forgets its runs                                               |
| Refresh Transport Requests               | Lists your modifiable requests in the Transports view                                              |
| Inspect Objects                          | Checks whether SAP's list shows the deployed application in the request                            |
| Copy Request Number                      | Copies the number of a request                                                                     |
| View Deployment History                  | Lists the runs that used a request                                                                 |
| Check BSP Transport Lock                 | Shows the package of a BSP and the request that locks it                                           |
| Start Fresh (Forget Remembered Choices)… | Forgets the target each application used last and, if chosen, the Simulation's data                |
| Show Deployment History as JSON          | Prints the recorded runs to the output                                                             |
| Export Deployment Report                 | Saves a report of one run without system, user, project or transport names                         |
| Restore Previous Version                 | Writes the versions from before one run back to SAP, as a new deployment                           |
| Compare Versions                         | Shows a file before and after one run, when both versions are stored                               |
| Configure Recovery Snapshots             | Turns encrypted copies of the SAP files a deployment overwrites on or off, or deletes them         |
| Show FioriOps Log                        | Opens the output channel                                                                           |
| Refresh                                  | Reloads the views                                                                                  |

In the **Changes to Deploy** view, **Refresh Changes** previews the same application again, and the file rows also offer **Compare with SAP**, **Open Local File**, **Pull File from SAP** and **Keep Local Version (Overwrite SAP)**. The Conflicts and Remote changes groups offer **Pull All Conflicting Files from SAP** and **Keep All Local Versions (Overwrite SAP)**. When `Component-preload.js` is the only file that differs on SAP, its row offers **Regenerate and Replace Preload on SAP…**, which writes that file only. **Preview Selected Files…** on the Upload group deploys some of the changes: the preload is rebuilt without the others. With the setting **Keep Common Versions** on, a file changed here and on SAP also offers **Merge with SAP…**: **Accept Merge Result** or **Discard Merge Draft** ends it, and **Manage Stored Common Versions…** shows and deletes what is stored.

## Security and privacy

- Passwords are kept only in VS Code's secret storage, never in project files, logs or the history.
- Connections use HTTPS, and certificates are always checked. You can add your own CA certificate.
- FioriOps connects only to the SAP systems you set up. It collects no telemetry.
- Connection details, the history and diagnostics reports stay on your computer. They can contain system addresses and user names, so review them before you share them.
- Copies of SAP files are kept only if you turn on **Configure Recovery Snapshots**: encrypted, on this computer, for a limited time.
- Every request to SAP is listed in [SAP requests and access](docs/OPERATIONS.md), for your SAP administrators.
- The UI5 build runs your project's own tooling with your user rights. Open only projects you trust.

## Known limits

- **Sign-in:** SAP user name and password only. Outbound proxies are not supported.
- **Full deployments overwrite.** Deploy All Files (Full) replaces every file, including files changed on SAP. The first incremental deployment to an existing application replaces every file that differs. Review the preview before you confirm.
- **Nothing is deleted on SAP.** Files you remove locally stay on SAP and are listed under **Kept on SAP**. There is no automatic rollback.
- **Transports:** FioriOps does not release requests. Release them in SE09 or SE10, and check there that the request holds your objects.
- **"Verified"** means every uploaded file was read back from SAP and matched your file. It does not check the contents of the transport request, the application index or that the application starts.
- **Import and pull** skip files that local tools would run or read as configuration, such as `package.json` and `*.config.js`: they stay on SAP and the log lists them. Pulling one such file from its row is refused. See [the user guide](docs/USER-GUIDE.md#files-that-are-not-imported-or-pulled).
- **Size:** empty files cannot be uploaded, and a file larger than 16 MiB as stored on SAP cannot be read back. After a deployment the whole application, files and folders kept on SAP included, must stay within 5,000 files and folders and 512 MiB as stored on SAP. FioriOps checks this before the first upload and names what it cannot deploy.
- **Tested with SAP service mocks only, not yet on a live SAP system:** creating a transport request, **Restore Previous Version** with recovery snapshots, the **Transports** view, **Check Application Health**, **Preview Selected Files…**, merging with SAP, the Readiness checks, and the one-question repeat of **Deploy Changed Files**. Opening the deployed application has no live report of its own. Try them on a development system first. [The evidence for every feature](https://github.com/vonemfourl/FioriOps/blob/main/TEST-RESULTS.md) is public.
- **Command-line pipelines** and ZIP upload through the OData repository service are not supported.

## Help

- [User guide](docs/USER-GUIDE.md)
- [All documents](https://github.com/vonemfourl/FioriOps/blob/main/docs/README.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Change log](CHANGELOG.md)
- [Report a problem](https://github.com/vonemfourl/FioriOps/issues). Leave out passwords, system addresses and user names.
- Report security problems through **Report a vulnerability** on the [Security tab](https://github.com/vonemfourl/FioriOps/security), not in a public issue.

## License

[MIT](LICENSE)

FioriOps is an independent project. It is not affiliated with, sponsored by or endorsed by SAP SE. SAP, SAP Fiori, SAPUI5 and ABAP are trademarks or registered trademarks of SAP SE.
