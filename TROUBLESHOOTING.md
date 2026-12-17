# Troubleshooting

Run **FioriOps: Show FioriOps Log** to see the details of the last run.

## Setup

| Message or symptom                                                            | What to do                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Commands are missing                                                          | Use VS Code on the desktop and trust the workspace.                                                                                                                                                                                                                                                                     |
| The application is not listed                                                 | Open a folder that contains `webapp/manifest.json`, then select **Refresh**. To deploy, the project also needs `ui5.yaml` and `package.json`.                                                                                                                                                                           |
| UI5 CLI not found in the project                                              | Run `npm install`. `@ui5/cli` must be in the `devDependencies`.                                                                                                                                                                                                                                                         |
| Every file is listed as new and many files are kept on SAP, named `webapp/…`  | The BSP holds a whole project. From this version FioriOps works inside its `webapp/` folder; preview again. The summary names the folder.                                                                                                                                                                               |
| Every file is listed as new, or only simulated transport requests are offered | The preview or deployment ran in Simulation, which holds only what was deployed to the simulation. Select **Preview on SAP**, or the eye icon on the application row, and choose your system. To forget every remembered choice, run **Start Fresh (Forget Remembered Choices)…**; reinstalling the extension does not. |
| This is a TypeScript application                                              | Run **Deploy…** from the title of the **Applications** view and choose **Build files (output of ui5 build)**. See [TypeScript applications](USER-GUIDE.md#typescript-applications).                                                                                                                                     |
| Preload build or source validation failed                                     | Run `npx ui5 build` in the project and correct what it reports. Check that Node.js is on the PATH.                                                                                                                                                                                                                      |
| Preload exclusion not applied                                                 | Check the pattern in `preloadExclude`, and that `ui5.yaml` has `specVersion` 2.3 or later.                                                                                                                                                                                                                              |

## Connection and sign-in

| Message or symptom                           | What to do                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP 401                                     | Check the user, password and client. Use **Manage SAP Connections** to enter the password again.                                                                                                                                                                                                                     |
| HTTP 403 or a missing service                | Ask your Basis team to check your ADT authorizations and the ADT services.                                                                                                                                                                                                                                           |
| This system asks for a browser sign-in (SSO) | FioriOps signs in with user name and password. Ask your Basis team whether this is allowed for ADT, and check the address and client.                                                                                                                                                                                |
| The proxy requires authentication            | Proxies are not supported. Ask your network team for direct or VPN access to the SAP system.                                                                                                                                                                                                                         |
| Certificate error                            | Ask your Basis team for the CA certificate (PEM) and enter its path in the connection.                                                                                                                                                                                                                               |
| Timeout                                      | Check the VPN and the address, or increase the timeout in the connection. The timeout counts time in which nothing arrives. A large upload also gets more time for SAP to answer.                                                                                                                                    |
| … holds the application more than once       | The BSP has a `manifest.json` in more than one of its root, `webapp/` and `WebContent/`. Usually an earlier deployment wrote beside the folder. Decide which copy is the application and delete the others on SAP, for example in SE80. Check the transport request that recorded those files before you release it. |

## Packages and transport requests

| Message or symptom                                                                    | What to do                                                                                                                             |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Transport request required for package …                                              | Choose a request, enter a number, or choose **Create new transport request…**.                                                         |
| Transport request … cannot record changes in package …                                | The request is released, belongs to someone else, or does not fit the package. Choose one from the list.                               |
| BSP … is locked in transport request …                                                | The application is recorded in another open request. Use that request, or ask its owner to release it.                                 |
| BSP … belongs to package …                                                            | The application exists in another package. Choose that package.                                                                        |
| Package … was not found on SAP                                                        | Check the name in SE80, or choose **Search packages on SAP…**.                                                                         |
| Transportable deployment is switched off in this build                                | You have version 0.3.0 or earlier. Update the extension.                                                                               |
| Transport request … was created for this deployment, but no file was uploaded into it | The deployment stopped after the request was created. Deploy again into the same request, or delete the empty request in SE09 or SE10. |

## Deployment

| Message or symptom                                   | What to do                                                                                                                                                                                |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Conflict                                             | The file was changed on SAP. Compare it, then pull the SAP version or deploy Full to overwrite it.                                                                                        |
| Remote changed. Preview again.                       | Someone changed the application after your preview. Run the preview again.                                                                                                                |
| The deployment plan changed. Review the files again. | Something changed between the preview and **Deploy … files**: a file on SAP or in your project, the target, the source or the build. Nothing was sent. Select **Preview Again**.          |
| Some files cannot be uploaded                        | The named files are empty or larger than 16 MiB as stored on SAP. Add content to an empty file or remove it; leave large files out with `exclude` in `fdm.config.json`. Nothing was sent. |
| Upload interrupted                                   | The message names the file where the run stopped and, if known, the cause. Run **Retry Interrupted Deployment** with the same target.                                                     |
| Cancelled: … files were uploaded                     | The uploaded files stay on SAP. Choose **Continue Deployment** to upload the rest.                                                                                                        |
| Cancel does not stop at once                         | The current file is finished and checked first.                                                                                                                                           |
| HTTP 412, or the file could not be locked            | Someone else is editing the file. Run the preview again later.                                                                                                                            |
| Empty files are not supported                        | Add content to the file, or exclude it in `fdm.config.json`.                                                                                                                              |
| … files left out by name                             | This is not an error. Project files, certificates and `.env` files are never uploaded. The log names them.                                                                                |
| The Launchpad shows the old version                  | Ask your administrator to run the report `/UI5/APP_INDEX_CALCULATE`, then clear the browser cache.                                                                                        |
| Files appear under MIME objects in SE80              | They were created with version 0.2.0. Delete the application in SE80 and deploy Full to store them as page fragments.                                                                     |

## Import and pull

| Message or symptom                            | What to do                                                                                                                                                                     |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unsafe remote file name                       | The application contains a file that is [not imported or pulled](USER-GUIDE.md#files-that-are-not-imported-or-pulled). Rename or remove it on SAP.                             |
| There is no Pull button                       | Pull is offered under **Conflicts** and **Kept on SAP**, after a preview of source files.                                                                                      |
| Too many files, or too large, to pull at once | Pull at most 20 files and 64 MiB at a time.                                                                                                                                    |
| Save or revert your changes first             | The file has unsaved changes in the editor, or was edited while the pull confirmation was open.                                                                                |
| Local files changed since the confirmation    | The file was saved, created or deleted while the pull confirmation was open. It was not overwritten. Click **Preview Again** and pull again if you still want the SAP version. |
| Local name differs only in case               | Rename the local file to the spelling used on SAP.                                                                                                                             |
| Linked local path                             | Replace the symbolic link or junction with a normal file or folder.                                                                                                            |
| Could not write …                             | The file is open in another program, read-only, or the disk is full. Correct this and pull again.                                                                              |

## Project settings

| Message or symptom                                | What to do                                                                                    |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Invalid … or unknown keys in fdm.config.json      | Compare the file with the [list of settings](USER-GUIDE.md#project-settings-fdmconfigjson).   |
| Credentials must not be placed in fdm.config.json | Remove the key. If the file was committed, change the password.                               |
| fdm.config.json now names another …               | The file was changed. Choose the target again.                                                |
| fdm.config.json names …, not this target          | You are deploying to another target than the file names. Cancel if this is not what you want. |
| No saved connection matches                       | Add a connection for that system and client with **Add SAP Connection**.                      |
| ui5-deploy.yaml ignored                           | The run continues without suggestions from this file. The log gives the reason.               |

## Still stuck?

Open an [issue on GitHub](https://github.com/vonemfourl/FioriOps/issues) and describe what you did and the message you saw. Remove system addresses, user names and other private details first.
