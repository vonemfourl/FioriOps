# Install

1. You need a desktop VS Code 1.96 or later, or a compatible editor, and a Node.js version that your project's UI5 CLI supports.
2. Install **FioriOps** (`keivi.fioriops`) from the Extensions view. For a VSIX file choose Extensions → … → **Install from VSIX…**, or run `code --install-extension ./fioriops-1.0.0.vsix` (Antigravity IDE: `antigravity-ide --install-extension …`), then reload the window. The version is shown on the extension's page.
3. Open a trusted local workspace and install the project's dependencies from its lockfile. Node must be on the PATH, and `@ui5/cli` installed in the project. Open FioriOps in the Activity Bar.
4. **Try the Interactive Demo** and Simulation need no SAP system. Connections stay when the extension is updated. Delete them in **Manage SAP Connections** before you uninstall it: removing the extension alone may leave its state on the computer.

## Rebuild from source

Use Node 22 or 24, OpenSSL and Git, and a graphical session for the editor tests. Clone the repository and run from its root.

```sh
npm ci --ignore-scripts
npm run lint
npm test
npm run host
npm audit
npm audit --omit=dev
npm run package
```

`npm run host` requires CODE_BIN to point at an installed VS Code-compatible desktop executable, for example `%LOCALAPPDATA%\Programs\Antigravity IDE\Antigravity IDE.exe`. It never downloads an editor. On headless Linux supply Xvfb. Tests require local loopback sockets. Packaging uses vsce with no dependencies, builds first, rewrites the README's relative links to the repository named in `package.json` and produces a versioned VSIX. ZIP timestamps can differ between rebuilds.
