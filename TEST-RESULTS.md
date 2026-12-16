# Verification report • 0.2.0

Windows 11 Pro, Node 24.22.1, npm 11.19.1, TypeScript 5.9.3, UI5 CLI 4.1.0. Editor host: Antigravity IDE (VS Code 1.107.0 base, Electron 39.2.3) through CODE_BIN. No VS Code download.

## Local gates

| Command                                              | Observed                                                                                                                                                                                                                                                                           |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm ci --ignore-scripts                              | Clean install, deprecation warnings only                                                                                                                                                                                                                                           |
| npm run lint                                         | Prettier and strict tsc passed                                                                                                                                                                                                                                                     |
| npm test                                             | 35 passed, 0 failed (including import, catalogue parsing and unsafe-name tests). Includes real UI5 builds, the loopback HTTPS filestore mock, the write guard and the in-memory SAP adapter model                                                                                  |
| npm run host (Antigravity)                           | Two consecutive runs: exit 0, all 17 commands exercised in simulation, including the offline diagnostics report. One earlier run failed once, when a profile delete did not persist after a slow host start; it was not reproduced in 3 further runs and the root cause is unknown |
| npm audit, npm audit --omit=dev                      | 0 vulnerabilities                                                                                                                                                                                                                                                                  |
| npm run package; antigravity-ide --install-extension | fiori-deploy-manager-0.2.0.vsix installed, listed as internal-tools.fiori-deploy-manager@0.2.0. The VSIX contains no .env, samples or evidence                                                                                                                                     |

## Real SAP systems

This repository holds no record of a run on a real SAP system, and no such run is claimed. Everything that talks to SAP (preview, deployment to `$TMP` and to transportable packages, compare, pull, import, transport requests and the application index) is covered by `node:test` against local HTTPS mocks, and by Simulation where Simulation offers it. Try it on a development system first.

## Limits of this evidence

- The editor test answers the confirmation dialogs itself, because the editor refuses modal dialogs under test automation.
- While an interrupted run is pending, the BSP can hold new sources with the previous preload until the retry completes.
- No penetration test, and no SAP security sign-off.
