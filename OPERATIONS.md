# SAP requests and access

This page is for SAP administrators and security teams. It lists every request that FioriOps can send to an SAP system, what starts it and what it changes. A test in the repository compares it with the source code, so a request that is not listed here fails the build.

## In short

- Every request goes to the one HTTPS address of the connection the developer set up, with that developer's SAP user name and password (Basic authentication) and client. FioriOps has no service of its own, and nothing is sent to anyone else.
- Certificates are always checked and redirects are never followed.
- A change needs the developer's confirmation. A file is overwritten only with the version mark (ETag) that was read before, so a change made in between is refused by SAP.
- SAP's own authorization checks apply to every request. FioriOps does not bypass or widen them.

## Requests

`<bsp>` is the name of the BSP application, `<file>` a path inside it.

| Method | Path                                                                                           | Purpose                                                       | Started by                                                                                                 | Effect on SAP                                                               | Access needed                                                         |
| ------ | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| GET    | `/sap/bc/adt/discovery`                                                                        | Which services exist; also returns the token a change needs   | Test SAP Connection, diagnostics, health check, and once before the first change or lookup of an operation | None                                                                        | Sign in to ABAP Development Tools (ADT)                               |
| GET    | `/sap/opu/odata/UI5/ABAP_REPOSITORY_SRV/$metadata`                                             | Whether the UI5 repository service exists; it is not used     | Test SAP Connection, diagnostics                                                                           | None                                                                        | Read the service description                                          |
| GET    | `/sap/bc/adt/repository/informationsystem/search`                                              | Find a package by its prefix; find the package of a BSP       | Choosing a package; preview, deployment, import, health check                                              | None                                                                        | Search the ABAP repository                                            |
| GET    | `/sap/bc/adt/filestore/ui5-bsp/objects/`                                                       | List the BSP applications                                     | Import                                                                                                     | None                                                                        | List UI5 repositories in ADT                                          |
| GET    | `/sap/bc/adt/filestore/ui5-bsp/objects/<bsp>/content` and `…/<bsp>%2F<file>/content`           | List folders and read files                                   | Preview, deployment (before and after the upload), compare, pull, import, restore, health check            | None                                                                        | Display the BSP application                                           |
| POST   | `/sap/bc/adt/filestore/ui5-bsp/objects/%20/content`                                            | Create the BSP application                                    | A confirmed deployment to a new BSP                                                                        | **Creates** the BSP application in the chosen package and transport request | Create BSP applications in that package; change the transport request |
| POST   | `/sap/bc/adt/filestore/ui5-bsp/objects/<bsp>/content`, or a folder of it                       | Create a folder or a file                                     | A confirmed deployment or restore                                                                          | **Creates** the folder or file, recorded in the transport request           | Change the BSP application; change the transport request              |
| PUT    | `/sap/bc/adt/filestore/ui5-bsp/objects/<bsp>%2F<file>/content`                                 | Update a file, with the ETag read before                      | A confirmed deployment or restore                                                                          | **Changes** the file, recorded in the transport request                     | Change the BSP application; change the transport request              |
| POST   | `/sap/bc/adt/filestore/ui5-bsp/appindex/<bsp>`                                                 | Recalculate the SAPUI5 application index of the BSP           | After a deployment that changed files; Recalculate Application Index                                       | **Updates** the index entry of this application                             | Recalculate the application index                                     |
| POST   | `/sap/bc/adt/cts/transportchecks`                                                              | Which transport requests fit the package and who holds a lock | Preview or deployment to a transportable package; Check BSP Transport Lock                                 | None. SAP answers a question; nothing is saved                              | Use the transport check of ADT                                        |
| POST   | `/sap/bc/adt/cts/transports`                                                                   | Create a Workbench request                                    | "Create new transport request" and its confirmation                                                        | **Creates** one modifiable transport request                                | Create transport requests                                             |
| GET    | `/sap/bc/adt/cts/transportrequests`                                                            | List the developer's own transport requests                   | Opening or refreshing the Transports view; Inspect Objects                                                 | None                                                                        | Display own transport requests                                        |
| GET    | `/sap/bc/ui5_ui5/sap/<bsp>/<file>` (`/sap/bc/ui5_ui5/<namespace>/<bsp>/<file>` in a namespace) | Whether the running application serves the deployed files     | Check Application Health                                                                                   | None                                                                        | Open the application                                                  |

The path under `/sap/bc/ui5_ui5/` ends in `/index.html` for a standalone application. **Open Application** hands that address, or the Launchpad's `/sap/bc/ui5_ui5/ui2/ushell/shells/abap/FioriLaunchpad.html`, to the developer's browser; FioriOps sends nothing itself then, and the browser signs in on its own.

FioriOps does not know the authorization objects and values behind each request, because they depend on the release and on your roles. **Confirm the exact authorization with your SAP Basis team.**

## When SAP refuses

| Answer                         | What the developer sees                                                                                   | What FioriOps does next                                                                                  |
| ------------------------------ | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 401                            | "Authentication failed or expired"                                                                        | Sends nothing more in this operation, so that a wrong password counts as few failed sign-ins as possible |
| 403                            | "Missing authorization"                                                                                   | Stops. For a change it asks once for a new token first, if SAP says the token has expired                |
| 404                            | "Unsupported service", or the BSP or file counts as not there                                             | Stops, or offers to create the BSP                                                                       |
| 412 on an update               | The file changed on SAP                                                                                   | Stops before the next file; the change on SAP is kept                                                    |
| A redirect or a sign-in page   | "This system asks for a browser sign-in (SSO)…"                                                           | Stops. Single sign-on is not supported                                                                   |
| No answer, or a cut connection | "Network timeout" or "Check SAP host and connectivity"; a change without an answer is listed as uncertain | Reads the file again before it says what happened. A transport request is never requested a second time  |

## Never done

- Nothing is deleted on SAP: no file, no folder, no BSP application, no transport request.
- No transport request is released, and none is reassigned or changed other than by recording the deployed objects.
- No request goes to another address than the connection's.
- No change is sent outside the paths marked **Creates**, **Changes** or **Updates** above.
- No background request, with one exception: a **Transports** view that was left open reads its list once when VS Code shows it again after a start.
- No telemetry.

## Where to look on SAP

Requests appear under the developer's own SAP user, in the SAP security audit log and the HTTP log of your system as far as you record them. Deployed files are recorded in the transport request of the deployment, which you can check in SE09 or SE10. FioriOps' own record of each deployment (**Show Deployment History**) is on the developer's computer.
