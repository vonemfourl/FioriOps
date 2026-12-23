# Architecture

FioriOps is a VS Code extension with a headless engine. Only `src/extension.ts` imports `vscode`; every other module runs under `node --test` (constitution II). There are no runtime npm dependencies (constitution I).

```mermaid
flowchart TD
  subgraph Editor["src/extension.ts (VS Code adapter)"]
    Cmd[Commands and buttons] --> Port["Ui port (ui.ts), on VS Code"]
    Port --> Views[Connections · Applications · Changes to Deploy · History · Transports]
    Cmd --> State[(Workspace and global state, SecretStorage)]
  end
  Cmd --> Run["deployment.ts run(): target, build, plan, confirm, deploy"]
  Run -. asks and shows through .-> Port
  Run --> Reviews[(Review records, in memory)]
  Run --> Config["config.ts · ui5deploy.ts (targets from fdm.config.json, ui5-deploy.yaml)"]
  Run --> Build["build.ts (snapshot, UI5 build, preload, digests)"]
  Run --> Flow["flow.ts (mode, review record, rows, texts)"]
  Run --> Retry["retry.ts (which run a retry continues)"]
  Run --> Core["core.ts (plan, review check, upload check, deploy loop, Simulator)"]
  Core --> Adapter{{RepositoryAdapter}}
  Adapter --> Sim[Simulator, workspace state]
  Adapter --> Sap["sap.ts FilestoreRepository"]
  Sap --> Fs["filestore.ts (ADT UI5 filestore: list, read, create, update)"]
  Sap --> Cts["cts.ts (transport check, requests, release gate)"]
  Fs --> Session["session.ts (HTTPS, CSRF, cookies.ts, bounded replies)"]
  Cts --> Session
  Run --> Diff["diff.ts · pull.ts · importer.ts (compare, pull, import)"]
  Run --> After["appindex.ts · launch.ts (after a deployment)"]
  Run --> Diag["diagnostics.ts (read-only report)"]
  Run --> Pre["preflight.ts · repeat.ts · sync.ts (readiness, one-question repeat, who changed what)"]
  Cmd --> Merge["mergeflow.ts · merge.ts (three-way merge)"]
  Cmd --> Restore["restore.ts (write an earlier version back)"]
  Run --> Vault["vault.ts and the encrypted stores (snapshots, common versions)"]
  Cmd --> Read["health.ts · transports.ts (read-only)"]
  Names["names.ts · xml.ts (name rules, plain(), tokenizer)"] -.-> Fs
  Names -.-> Diff
```

## Modules

| Module                                       | Owns                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `extension.ts`                               | Command registration, the five views, the VS Code adapter of the `Ui` port, and SecretStorage. It holds no flow of its own.                                                                                                                                                                            |
| `deployment.ts`, `ui.ts`                     | The deploy flow, headless: `run()` calls one stage after another (see "A deployment"); each stage is a function of under 150 lines. It reaches the editor only through `Ui` (pick, input, modal, notify, progress, tree).                                                                              |
| `flow.ts`                                    | What the stages compute without the editor: the mode of a command, the review record, the rows of Changes to Deploy, the plan summary and log, the Cannot deploy and Cancel views.                                                                                                                     |
| `core.ts`                                    | `plan()` (what to upload, conflicts, kept and unchanged files), `reviewMismatch()`, `unfit()` (files that cannot be uploaded and verified, and the size of the application after the deployment), `deploy()` (the write loop with journal and readback), the `Simulator`.                              |
| `build.ts`                                   | Local snapshot of `webapp/` or of the UI5 build output (from the source folder of `ui5.yaml`), the generated `Component-preload.js`, digests (LF/CRLF-insensitive for text), the build fingerprint.                                                                                                    |
| `sap.ts`                                     | `FilestoreRepository`: target validation against SAP's package and transport check, inventory, conditional writes with the ETag of a digest-checked read. Read-only for planning.                                                                                                                      |
| `filestore.ts`                               | ADT UI5 filestore requests and their limits (`MAX_NODES`, `MAX_TOTAL_BYTES`, `READ_LIMIT`).                                                                                                                                                                                                            |
| `session.ts`                                 | HTTPS with certificate checks, no redirects, CSRF token, cookies, 16 MiB reply limit, messages from an allowlist; the CA file is read once per session, and the first request of a session goes alone.                                                                                                 |
| `cts.ts`                                     | Transport check, request list and creation, the release gate `TRANSPORT_DEPLOY`. Nothing releases a request.                                                                                                                                                                                           |
| `config.ts`, `ui5deploy.ts`                  | `fdm.config.json` (shared project settings) and proposals read from `ui5-deploy.yaml`.                                                                                                                                                                                                                 |
| `ui5project.ts`, `yaml.ts`                   | The UI5 layout of a project: the source folder from `ui5.yaml`, and whether a build may be reused. The YAML subset reader and the bounded file read it shares with `ui5deploy.ts`. Text only.                                                                                                          |
| `diff.ts`, `pull.ts`, `importer.ts`          | Compare with SAP, pull files into the project, import a BSP into a new folder; hostile names refused.                                                                                                                                                                                                  |
| `rowcommands.ts`                             | The row commands of Changes to Deploy: compare with SAP, open the local file, pull from SAP. Headless, through `Ui`; open documents are asked through `Ui.document()`.                                                                                                                                 |
| `local.ts`                                   | Changes to Deploy after a local edit: the files changed since the last deployment, from local files and the stored baseline. Records them for the status. Never asks SAP. In a window without a baseline for the folder, it takes over the one an import left in global state. Headless, through `Ui`. |
| `retry.ts`                                   | Which deployment a Continue Deployment action continues: the open run of a target, the pinned history entry or the user's pick; refuses stale ones. Pure.                                                                                                                                              |
| `status.ts`                                  | One status per application, target and source, for Applications and Changes to Deploy: incomplete run, comparison needed, conflicts, local changes, files to deploy, up to date. Evidence is kept in memory only.                                                                                      |
| `sync.ts`                                    | The state of each file from three digests: last deployed, here, on SAP. Pure.                                                                                                                                                                                                                          |
| `surface.ts`                                 | Which comparison a row belongs to, the heading of Changes to Deploy, and when a comparison is out of date.                                                                                                                                                                                             |
| `mergeflow.ts`                               | Merge with SAP: draft, accept, discard, and the command that shows and deletes the stored versions. Writes local files only.                                                                                                                                                                           |
| `selection.ts`                               | Selected files: which content the other files get, the refusals, and the temporary project that is built.                                                                                                                                                                                              |
| `repeat.ts`                                  | Deploy again: whether the last verified target (`ver<root>`) may be used without asking, and the one question.                                                                                                                                                                                         |
| `snapshots.ts`, `snapshotflow.ts`            | Recovery snapshots: the encrypted store, the capture before the first write, redacted reports; and the commands Configure Recovery Snapshots, Compare Versions and Export Deployment Report.                                                                                                           |
| `restore.ts`                                 | Restore Previous Version: the decision per file (pure), then a new deployment of the earlier content through `deploy()`.                                                                                                                                                                               |
| `health.ts`                                  | Check Application Health: five findings (pure) from GET requests and History, written as a Markdown report.                                                                                                                                                                                            |
| `transports.ts`                              | The Transports view: the user's modifiable requests, what History sent into which request, and how far SAP's own list confirms it. Reads only.                                                                                                                                                         |
| `demo.ts`, `playground.ts`                   | The demo: its rules (known by its place in the extension's folder, Simulation only, ready-made bundles) and its commands.                                                                                                                                                                              |
| `preflight.ts`                               | Readiness: seven checks with status, evidence and blocking rule, judged from what the run already read. Pure: imports no SAP, file or process module.                                                                                                                                                  |
| `merge.ts`                                   | Line merge of two versions with their common one. Pure.                                                                                                                                                                                                                                                |
| `content.ts`                                 | Encrypted store of common versions, on request. `common.ts` says when they are recorded and which conflicts can use one.                                                                                                                                                                               |
| `vault.ts`                                   | AES-256-GCM sealing and its key in SecretStorage.                                                                                                                                                                                                                                                      |
| `importflow.ts`                              | Import a BSP into a new folder, with its baseline and the handoff for another window. Headless, through `Ui`.                                                                                                                                                                                          |
| `artifact.ts`                                | Whether `Component-preload.js` alone may be replaced on SAP, and the plan and record of that run. Pure.                                                                                                                                                                                                |
| `activity.ts`                                | The running operation and its step: shown in the status bar, and named to a command that has to wait                                                                                                                                                                                                   |
| `fresh.ts`                                   | Start Fresh: forgets the remembered target, source, request and BSP of each application and, if asked, the Simulation's BSPs, requests and history. Local state only. Headless, through `Ui`.                                                                                                          |
| `connections.ts`                             | Add, edit, reauthenticate, delete and test connections; the read-only diagnostics report. Passwords go to SecretStorage only. Headless, through `Ui`.                                                                                                                                                  |
| `appindex.ts`, `launch.ts`, `diagnostics.ts` | Application index after a deployment, launch links, the read-only system report.                                                                                                                                                                                                                       |
| `names.ts`, `xml.ts`, `cookies.ts`           | Name rules, one-line plain text for messages, the XML tokenizer, the cookie jar.                                                                                                                                                                                                                       |
| `kept.ts`                                    | Global state. A late copy of the connections or of the default one is known by the mark of the write it came from; one write at a time.                                                                                                                                                                |

## A deployment

1. **Target.** System (a connection or Simulation), source (`webapp/` or build output), BSP, package. Remembered per application; `fdm.config.json` outranks the remembered target once it changes (ADR of 2026-12-15).
2. **Planning, read-only.** A read-only repository validates the target, the project is built, SAP's files are read (inventory) and `plan()` compares local, SAP and the baseline (the state of the last verified deployment). Without a baseline, SAP's files are the comparison (ADR of 2026-12-15).
3. **Checks before anything is created.** A Deploy button of a preview carries the id of its review record; the run must produce the same plan (`reviewMismatch()`) or nothing is sent. `unfit()` names empty and oversized files. Conflicts and a missing baseline stop an incremental run. `evaluate()` in `preflight.ts` judges the seven readiness checks for the preview and again after the request is chosen; a failed or missing required one stops the run before the confirmation.
4. **Transport request.** Only now, for a plan that writes: chosen or created (with its own confirmation), the release gate checked first. The writing repository is made for that request and validated.
5. **Confirmation**, a last look that the confirmed connection is still saved unchanged, then `deploy()`: the inventory is read again and must equal the planned one; each file is read, compared with the planned digest, written with that read's ETag, and read back; `Component-preload.js` goes last; a final inventory must match the plan. The journal records every file as uncertain before its write, so an interruption is resolved by digest on retry.
6. **After.** Baseline and history saved, application index recalculated, launch links offered.

A notification's buttons are data (a command and its argument, or a link); the adapter runs the command through VS Code, so the busy lock and the trust check apply to it as to any other command. Every text shown passes `plain()` in the adapter (constitution, rule 6). An error's text is shown only when it is a `Shown` error (thrown with `ensure()` for a message written for the user) or an entry of `message()` in `session.ts`; anything else is shown as the generic text. Show Log and History run without the busy lock; every other command takes it. Commands are dispatched by a table in `extension.ts`, and an unknown name is logged, never taken for the deploy flow.

Preview stops after step 3 and stores the review record when it offers Deploy. Cancel stops between two files; retry continues from the journal.

In `src/deployment.ts` the steps are the functions `remembered`, `chooseSystem`, `chooseApp` and `targetKeys` (1), `planStage` and `modeOf` (2), the review check, `cannotUpload`, `showPlan` and `previewEnd` (3), `chooseWriter` (4), `newJournal`, `record`, `deployed` and `stopped` (5, 6), and `adopt` for Use SAP Version as Baseline.

## State

| Where                 | What                                                                                                                                                                                                                                                                                                                                    |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Global state          | Connections (no secrets) and the default one, each with the mark of its last write; recent packages and requests; import handoffs (baseline digests waiting for a folder opened in another window, 30 days).                                                                                                                            |
| SecretStorage         | Passwords, and the keys of the encrypted stores (`vault.ts`).                                                                                                                                                                                                                                                                           |
| Global storage folder | Common versions (`content-v1/`, encrypted, only with `fdm.keepCommonVersions`), merge drafts (`merge/`), recovery snapshots (`snapshots/v1/<run>/`, encrypted, only on request), diagnostic and deployment reports.                                                                                                                     |
| Workspace state       | Per application: remembered target, baseline (`key(target, root)`: system, client, BSP, folder) with SAP's digests of the files kept on SAP, source, history (100 entries), a transport request creation that SAP did not confirm (time, SAP user, description; per address, client, package and BSP), Simulation's files and requests. |
| Memory only           | Review records of the latest preview per application; comparison documents.                                                                                                                                                                                                                                                             |

No file content, password or token is stored in state, history or logs (constitution V).

## Limits of the design

- One operation at a time per editor window; no lock across windows or users. SAP's ETags and the pre-write inventory catch concurrent changes; nothing prevents them.
- Reads go one at a time (`READ_LIMIT = 1`) until parallel reads pass their live run. A deployment reads every file of the BSP up to three times: planning, before the first write, final check.
- Memory grows with the size of the application (all files are held as buffers).
