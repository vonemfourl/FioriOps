# FioriOps

VS Code extension that deploys SAP Fiori / SAPUI5 apps to an SAP ABAP system, file by file, through the ADT UI5 filestore.

## Commands

```sh
npm ci --ignore-scripts   # fresh checkout
npm run lint              # prettier --check + tsc --noEmit
npm test                  # tsc, then node --test test/*.test.cjs (loopback HTTPS mocks)
npm run package           # builds the VSIX
bash factory/checks.sh    # everything the factory gate runs, with the 150-line function check; CI runs it too (.github/workflows/ci.yml)
```

`npm run host` and `npm run firstrun` (the packaged demo in a clean profile) need a desktop VS Code in `CODE_BIN`; both also run in CI, so look at the CI result of every push; it cannot run headless without one. `npm run host -- --repeat 10` runs it ten times, each in a new profile. `node test/bench.cjs` measures requests and time against the loopback mock. Format changed files with `npx prettier --write <file>`.

## Layout

- `src/extension.ts` is the only file that imports `vscode`: command registration, the views and the editor adapter of the `Ui` port (`src/ui.ts`). Every flow is headless behind that port.
- `src/core.ts` (planner, deploy loop, simulator), `build.ts`, `filestore.ts`, `sap.ts`, `diff.ts`, `cts.ts`, `session.ts`, `importer.ts`, `pull.ts`, `config.ts`, `launch.ts`, `xml.ts`, `names.ts`, `preflight.ts` (readiness checks, pure), `repeat.ts` (the short way to deploy again), `snapshots.ts` (encrypted copies of what a deployment overwrites, redacted reports) and `snapshotflow.ts` (their commands), `restore.ts` (write a run's previous versions back), `health.ts` (Check Application Health, GET only), `transports.ts` (the Transports view, read-only), `demo.ts` and `playground.ts` (the demo application of `samples/playground/`: Simulation only, ready-made bundles), `cookies.ts`, `kept.ts` (global state that survives the editor handing back an older copy), `ui5deploy.ts` (reader for `ui5-deploy.yaml`), `ui5project.ts` (source folder and build reuse, from `ui5.yaml`), `yaml.ts` (YAML subset reader), `appindex.ts` (application index), `deployment.ts` (the deploy flow: target, plan, preview or deployment, behind the `Ui` port of `ui.ts`), `rowcommands.ts` (compare, open and pull from a row of Changes to Deploy), `local.ts` (Changes to Deploy after a local edit, without SAP), `importflow.ts` (import a BSP into a new folder), `connections.ts` (add, edit, test and delete connections; diagnostics), `flow.ts` (modes, review record, rows and texts of a deployment), `retry.ts` (which run a Continue Deployment continues), `sync.ts` (the three-way state of each file), `merge.ts`, `mergeflow.ts`, `content.ts`, `common.ts`, `vault.ts` (merge with a stored, encrypted common version), `selection.ts` (deploy selected files from a temporary copy), `surface.ts` (stale rows and the heading of Changes to Deploy), `status.ts` (the status shown in Applications and Changes to Deploy), `diagnostics.ts` (read-only system report), `artifact.ts` (when the preload alone may be replaced, pure), `activity.ts` (the running operation, for the status bar), `fresh.ts` (Start Fresh: forget remembered choices and Simulation data) are the headless engine.
- `samples/playground/` is the demo as shipped, byte for byte. After any change to it run `node test/playground-fixtures.cjs` and keep `TUTORIAL.md` in step with `states.json`.
- `test/commands.test.cjs` runs the registered commands in an in-memory editor (`test/vscode-fake.cjs`) against Simulation.
- Every document is in `docs/`, listed in `docs/README.md`. Only `README.md`, `CHANGELOG.md`, `LICENSE`, `AGENTS.md` and `CLAUDE.md` stay in the root; `test/package.test.cjs` checks this and every link.
- `docs/live-test-prompt.md` is the prompt for the live SAP test on the owner's laptop; its results stay outside the repository.
- `docs/ux-study.md` is the protocol for watching people use FioriOps for the first time.
- `docs/live-qualification.md` is the checklist of a live run and `docs/live-result-template.md` the only form in which its results become public; `test/evidence.test.cjs` scans the public documents for system details.
- `docs/OPERATIONS.md` lists every request to SAP; `test/qualification.test.cjs` checks it against `src/` and checks the capability matrix of `docs/TEST-RESULTS.md`. `test/upgrade.test.cjs` opens the state of earlier releases; `test/upgrade-fixtures.cjs` records it.
- `docs/scorecard.md` is the fixed quality rubric; `specs/021-quality-plan/plan.md` the current quality plan.
- `test/*.test.cjs` test the compiled `out/*.js` with `node:test`. `test/host.cjs` runs inside an editor.
- `specs/` holds the Spec Kit specifications, `specs/README.md` the prioritized, grouped list.
- `.vscodeignore` is an allowlist: a file ships in the VSIX only when it is named there. `docs/PUBLISHING.md` holds the publishing steps and the open owner decisions.
- `factory/` holds the software factory: `checks.sh`, `config.json` and one folder per job in `factory/jobs/`.

## Rules that every change keeps

The full text is in `.specify/memory/constitution.md`. In short:

1. No runtime npm dependencies. Node built-ins only.
2. The engine files never import `vscode`, so every protocol and planner behaviour is tested under `node --test`.
3. Every change on SAP needs an explicit confirmation, a real `If-Match` ETag (never `*`), `corrNr` for transportable packages, and a readback.
4. Deployments never delete files on SAP, and nothing ever releases a transport request.
5. Secrets live only in VS Code `SecretStorage`. Never in config files, state or logs.
6. Error text shown to users is either a `Shown` error (thrown with `ensure()` from `src/build.ts`, for a message written for the user) or an entry of `message()` in `src/session.ts` (session errors). Anything else is shown as the generic text; never show or log raw server output. A message from SAP passes `plain()` in `src/names.ts` first (one bounded line, no link syntax).
7. No live SAP behaviour is claimed without evidence in `docs/TEST-RESULTS.md`. Mark anything only covered by mocks as such.

## Working conventions

- Match the surrounding code: terse names, prettier formatting, comments only where the reason is not obvious.
- New behaviour gets a `node:test` case. Do not weaken or skip existing tests.
- One short commit message per distinct batch of changes, in the style of `git log --oneline`.
- Update `CHANGELOG.md` (under the unreleased heading) and the user docs a change affects.

## Decisions

Standing decisions are in `docs/adr/`, one file each. Read the ones touching an area before changing it.

- Development runs through Spec Kit specs and a local software factory: `docs/adr/2026-12-15-specs-and-a-local-factory-drive-development.md`
- A retry without a baseline compares directly with SAP and overwrites files that differ: `docs/adr/2026-12-15-retry-without-a-baseline-compares-directly-with-sap.md`
- A changed `fdm.config.json` outranks the remembered target once; a retry keeps its target: `docs/adr/2026-12-15-a-changed-project-file-outranks-the-remembered-target-once.md`
- `ui5-deploy.yaml` is the lowest-ranked source of proposals, read by a built-in reader: `docs/adr/2026-12-15-ui5-deploy-yaml-is-the-lowest-ranked-source-of-proposals.md`
- A message from SAP is shown and logged only as one bounded plain line: `docs/adr/2026-12-15-sap-messages-are-shown-and-logged-as-one-plain-line.md`
- Transport deployment shipped switched on before its live test; owner-reported live on 2026-12-21, no longer labelled experimental: `docs/adr/2026-12-16-transport-deployment-ships-before-its-live-test.md`
- Fewer reads per deployment: option D done (shared package lookup and planning check); B and C wait for the owner after the live run: `docs/adr/2026-12-16-fewer-reads-per-deployment.md`
- A generated preload may be replaced, a retry keeps confirmed overwrites, mixed line ends go up as CRLF: `docs/adr/2026-12-16-generated-preload-confirmed-overwrites-and-mixed-line-ends.md`
- A BSP that holds a whole project is used through its `webapp/` folder: `docs/adr/2026-12-17-a-bsp-that-holds-a-whole-project-is-used-through-its-webapp-folder.md`
- Continue Deployment is pinned to its history entry: `docs/adr/2026-12-17-continue-deployment-is-pinned-to-its-history-entry.md`
- A retry overwrites a file only while SAP and the project still hold what was approved; anything else blocks: `docs/adr/2026-12-17-retry-consent-per-file.md`
- The layout in `ui5.yaml` is read by the built-in reader; a build with inputs it cannot list is not reused: `docs/adr/2026-12-17-ui5-yaml-layout-is-read-by-the-built-in-reader.md`
- A preload is replaced only when the project holds every module SAP got since the last deployment: `docs/adr/2026-12-17-preload-replacement-needs-every-bundle-input.md`
- Pulling every module a teammate added settles their preload: `docs/adr/2026-12-22-pulling-the-added-modules-settles-the-preload.md`
- An identical preload is not uploaded again; a run with nothing to upload moves the baseline: `docs/adr/2026-12-22-an-identical-preload-is-not-uploaded-again.md`
- A cancelled final check is Unverified, never Verified; confirmed by the owner with the merge of 0.4.0: `docs/adr/2026-12-22-a-cancelled-final-check-is-unverified.md`
- With one application open, Preview and Full use its remembered target; Deploy… asks: `docs/adr/2026-12-22-a-known-target-is-used-without-asking.md`
- Every SAP request is in `docs/OPERATIONS.md`, and every claim of 1.0 names its kind of evidence: `docs/adr/2026-12-22-requests-are-documented-and-claims-carry-their-evidence.md`
- The demo is known by its place in the extension's folder, deploys to Simulation only and ships ready-made bundles: `docs/adr/2026-12-22-the-demo-is-known-by-its-place-and-uses-ready-made-bundles.md`
- The Transports view is read-only; only SAP's own list confirms that an application is recorded: `docs/adr/2026-12-22-the-transports-view-reads-and-never-changes.md`
- Check Application Health reads only, and calls Unknown what it cannot see: `docs/adr/2026-12-22-the-health-check-says-only-what-it-saw.md`
- Restore Previous Version is a new, confirmed deployment of a run's previous files; one file changed since blocks it, and nothing is deleted: `docs/adr/2026-12-22-a-restore-is-a-new-deployment-of-earlier-content.md`
- Recovery snapshots of overwritten SAP files are off until the user asks for them, encrypted, bounded, and stored before the first write or the deployment stops: `docs/adr/2026-12-22-recovery-snapshots-are-kept-only-on-request.md`
- Selected files: the other files come from Git HEAD or the store only when their digest is the deployed one: `docs/adr/2026-12-22-git-head-is-accepted-as-the-deployed-version-by-digest.md`
- Common versions for a merge are stored only on request, encrypted, outside the project: `docs/adr/2026-12-22-common-versions-are-kept-only-on-request.md`
- A file only SAP changed and that is in no preload neither blocks nor is uploaded; confirmed by the merge of 0.5.0: `docs/adr/2026-12-22-remote-changes-outside-the-preload-do-not-block.md`
- The preload alone, when nothing else differs, is replaced only by its own confirmed command: `docs/adr/2026-12-22-the-preload-alone-is-replaced-only-by-an-explicit-command.md`
- A late copy of the connections is known by the mark of its write, never by its value; the confirmed connection must still be saved before the first write: `docs/adr/2026-12-23-a-late-copy-is-known-by-its-mark.md`
- The transport request is asked for only when SAP holds the application in none, and once: `docs/adr/2026-12-23-sap-decides-whether-the-request-is-asked.md`
- Older decisions are in `docs/DECISION-LOG.md`.
