# Verification report

One section per version, newest first. Everything that talks to SAP is covered by `node:test` against local HTTPS mocks and by Simulation; see "Real SAP systems" for live evidence.

## Real SAP systems

This repository holds no record of a run on a real SAP system, and no such run is claimed. Everything that talks to SAP (preview, deployment to `$TMP` and to transportable packages, compare, pull, import, transport requests and the application index) is covered by `node:test` against local HTTPS mocks, and by Simulation where Simulation offers it. Try it on a development system first.

## Limits of this evidence

- The editor test answers the confirmation dialogs itself, because the editor refuses modal dialogs under test automation.
- While an interrupted run is pending, the BSP can hold new sources with the previous preload until the retry completes.
- No penetration test, and no SAP security sign-off.

## 0.3.3 candidate (spec 020) • 2026-12-16

Linux 6.18 (cloud container), Node 22.23.5, npm 10.9.9, TypeScript 5.9.3, UI5 CLI from the locked dev dependencies. Baseline 0.3.2 at `97f93f8`. No editor host and no SAP system were available.

| Command | Observed |
| --- | --- |
| npm ci --ignore-scripts | Clean install |
| npm test at `97f93f8` (0.3.2) | 205 passed, 0 failed, 1 skipped (Windows-only junction test), as root with umask 0022 |
| Regression test on 0.3.2 code (`test/commands.test.cjs`, first test) | Failed from both Deploy buttons (tree and notification): the teammate's second edit of `Component.js` on simulated SAP was overwritten with the local file. Reproduces the reported overwrite |
| Pull mode test on 0.3.2 code | Failed: a 0640 file became 0600 under umask 0077 |
| `bash factory/checks.sh` (lint, tsc, `npm test`, VSIX packaging and listing rules) | Exit 0: 227 tests, 226 passed, 0 failed, 1 skipped (Windows-only junction test). 21 of them are new for 0.3.3 |
| npm run package, `vsce ls` | Ships `out/*.js`, README, guides, change log, licence, icons and the six README clips; no tests, specs, patch or test harness |
| npm run host | Not run: no desktop VS Code here. The scripted answers in `test/host.cjs` were changed to the new prompt order and are unverified. `test/commands.test.cjs` runs the registered commands in an in-memory editor (`test/vscode-fake.cjs`) instead |

What the new tests cover, all against Simulation, loopback mocks or pure functions, never a real SAP system:

- Deploy from a preview: refused after a change on SAP (edit, addition, deletion), a local edit, another target, another source, and for an old notification after a newer preview; zero writes, no history entry, no baseline. An unchanged review deploys once and its button is then void. A Command Palette deployment still compares directly and says that it overwrites.
- Simulation with a transportable package: Preview asks for and creates no request; Full creates it after the plan. An empty file stops the run before any request or write.
- Planner: conflicts only under Conflicts, files gone on both sides not kept, no preload upload when SAP already equals the project, a recorded build change still regenerates the preload, a preload changed on SAP uploaded only by Full.
- Import baseline handed to another workspace store, a teammate's edit after the import then blocks; an existing baseline is never replaced.
- Pull keeps the mode of a replaced file under umask 0022 and 0077, in child processes.

Pending: the desktop editor run (Preview, both Deploy buttons, cancel, retry, import handoff through a real new window), Windows, and every live SAP check of `SAP-UAT-GUIDE.md` section D.

## 0.2.0

Windows 11 Pro, Node 24.22.1, npm 11.19.1, TypeScript 5.9.3, UI5 CLI 4.1.0. Editor host: Antigravity IDE (VS Code 1.107.0 base, Electron 39.2.3) through CODE_BIN. No VS Code download.

### Local gates

| Command                                              | Observed                                                                                                                                                                                                                                                                           |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm ci --ignore-scripts                              | Clean install, deprecation warnings only                                                                                                                                                                                                                                           |
| npm run lint                                         | Prettier and strict tsc passed                                                                                                                                                                                                                                                     |
| npm test                                             | 35 passed, 0 failed (including import, catalogue parsing and unsafe-name tests). Includes real UI5 builds, the loopback HTTPS filestore mock, the write guard and the in-memory SAP adapter model                                                                                  |
| npm run host (Antigravity)                           | Two consecutive runs: exit 0, all 17 commands exercised in simulation, including the offline diagnostics report. One earlier run failed once, when a profile delete did not persist after a slow host start; it was not reproduced in 3 further runs and the root cause is unknown |
| npm audit, npm audit --omit=dev                      | 0 vulnerabilities                                                                                                                                                                                                                                                                  |
| npm run package; antigravity-ide --install-extension | fiori-deploy-manager-0.2.0.vsix installed, listed as internal-tools.fiori-deploy-manager@0.2.0. The VSIX contains no .env, samples or evidence                                                                                                                                     |
