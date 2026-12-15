# Install

1. Verify the supplied SHA-256 checksums. Use a managed desktop VS Code 1.96+ and an approved Node version compatible with your project's UI5 CLI. Evidence uses Node 24 and VS Code 1.106.3 on Linux.
2. Choose Extensions → … → Install from VSIX and select fiori-deploy-manager-0.2.0.vsix, or run `code --install-extension ./fiori-deploy-manager-0.2.0.vsix` (Antigravity IDE: `antigravity-ide --install-extension …`). This evaluation build is unsigned. Follow internal policy.
3. Open a reviewed, trusted local workspace. Install project dependencies from its lockfile. Check Node on PATH and local @ui5/cli resolution. Open Fiori Deploy in the Activity Bar.
4. Start with Simulation. No network account is required for the fixture projects once tooling is installed. Delete profiles in Manage SAP Connections before uninstalling. Removing a VSIX alone may leave state.

## Rebuild from source

Use Node 24, npm 11, OpenSSL, Git and a graphical session for host tests. Extract the source ZIP and run from its root.

```sh
npm ci --ignore-scripts
npm run lint
npm test
npm run host
npm audit
npm audit --omit=dev
npm run package
```

`npm run host` requires CODE_BIN to point at an installed VS Code-compatible desktop executable, for example `%LOCALAPPDATA%\Programs\Antigravity IDE\Antigravity IDE.exe`. It never downloads an editor. On headless Linux supply Xvfb. Tests require local loopback sockets. Packaging uses vsce with no dependencies, retains relative documentation links and produces a versioned VSIX. Use extracted guides if the editor cannot resolve those links. ZIP timestamps can differ between rebuilds.
