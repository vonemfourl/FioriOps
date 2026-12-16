# Change log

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
