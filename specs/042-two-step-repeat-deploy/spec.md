# Feature Specification: Repeat deployment in two interactions

**Feature Branch**: `042-two-step-repeat-deploy`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4, roadmap release 0.6.0, job 060-B ("Make the repeat path two interactions"). Today **Deploy Changed Files (Incremental)** run from the Command Palette, or from a key binding, arrives in `run()` of `src/deployment.ts` without an argument. `remembered()` reads the remembered selection only when `arg.root` is set (`const saved = arg?.root ? state.get<Selection>("sel" + root) : undefined`), so the command asks for the application (when there are several), the system, the source, the package and the BSP every time, then the confirmation. `package.json` contributes no key binding.

## Problem Statement

A developer who deploys the same application to the same target ten times a day answers the same four or five questions each time, or has to find the application row and its button. The roadmap's target for a healthy repeat deployment is one to two interactions: the command, then one informed confirmation. Skipping questions is only safe when every answer would be the same as the last verified deployment and the readiness evidence (spec 041) is positive. Any drift (another target in `fdm.config.json`, a deleted connection, an unfinished run, a conflict, no baseline) must lead back to the full review, never to a silent guess.

## Goals

- A default key binding for `fdm.incremental` (changeable in VS Code's Keyboard Shortcuts).
- A **verified target** per application, written only after a Verified deployment, kept apart from the tentative selection `sel<root>` that the wizard writes.
- `fdm.incremental` without an argument uses the verified target when it is unambiguous and unchanged, asks nothing before the plan, and shows one confirmation with the actual counts, size, conflicts (0), request, source, index and snapshot plan, and the buttons **Deploy** and **Compare**.
- Any drift opens review: the full wizard (target drift) or a preview of the plan (plan drift), with the reason.
- After success, the measured duration and the existing launch options.

## Non-Goals

- No deploy on save, no background deployment, no Full mode on the shortcut.
- No change to `fdm.deploy`, the row buttons, the preview's Deploy button or `fdm.retry`.
- No new setting: the binding is changed through VS Code's own Keyboard Shortcuts editor.
- No change to the configuration precedence ADRs.

## User Scenarios & Testing

### User Story 1 - Healthy repeat: shortcut, then Deploy (Priority: P1)

A developer deployed ZAPP to DEV 001 (package ZPKG, request D01K900123) an hour ago, Verified. They edit `Main.controller.js` and press the shortcut with that file open. The plan is built and read from SAP without a question. One modal appears:

```text
Deploy to DEV 001?
ZAPP · ZPKG · D01K900123 · Source files
2 files (1 changed + Component-preload.js) · 3.1 KB · 0 conflicts
Application index refresh after verification · Recovery snapshots off
[Deploy] [Compare]
```

They click **Deploy**. Upload, readback and verification run as today; the notification says "Deployed and verified 2 files on ZAPP on DEV 001 · ZPKG · D01K900123 in 4.2 s." with the launch options that apply.

**Why this priority**: It is the feature.

**Independent Test**: In the fake editor, deploy once through the wizard, edit a file, run `fdm.incremental` with no argument and only "Deploy" scripted; assert exactly one question was asked and a second Verified entry exists.

**Acceptance Scenarios**:

1. **Given** a verified target for the only project root, a baseline, no conflicts and readiness checks Connection, Build and identity, Concurrency at Pass, **When** `fdm.incremental` runs without argument, **Then** the only question is the modal, titled "Deploy to <system name> <client>?" (Simulation: "Deploy to Simulation?").
2. **Given** the modal, **When** the user chooses **Compare**, **Then** nothing is written, Changes to Deploy shows the plan with its Deploy buttons, and the review is kept so that **Deploy N files** deploys exactly that plan (as a preview's button does).
3. **Given** the modal, **When** the user dismisses it, **Then** nothing is written and no message appears (as any cancelled question).
4. **Given** no file differs, **When** the shortcut runs, **Then** "ZAPP is up to date with your local files." appears and no modal (one interaction).
5. **Given** a transportable package whose remembered request is no longer offered by SAP (released), **When** the shortcut runs, **Then** the request question of `chooseRequest()` appears (review), and the modal follows it.

---

### User Story 2 - Drift opens review (Priority: P1)

**Acceptance Scenarios**:

1. **Given** `fdm.config.json` now names another BSP, package, description or client than when the target was verified, **When** the shortcut runs, **Then** the full wizard runs as today (first question "Deploy to which system?"), with the existing message naming what changed.
2. **Given** the connection of the verified target was deleted, or edited to another address or client, **Then** the full wizard runs.
3. **Given** `source` in `fdm.config.json` differs from the verified target's source, **Then** the full wizard runs.
4. **Given** the latest history entry for the root is not Verified (Cancelled or Interrupted), **Then** nothing is planned and the warning "ZAPP has an unfinished deployment. Continue it or preview first." offers **Continue Deployment** and **Preview Deployment**.
5. **Given** the plan has a conflict, or no baseline, or a readiness result among Connection, Build and identity, Concurrency that is not Pass, **Then** the run ends as a preview (rows, review kept, nothing written) with the notification "Repeat deployment needs a review: <label>: <explanation>." and the button **Deploy N files** of the preview when the plan can be deployed.
6. **Given** no verified target for the root, **Then** the full wizard runs (as today).

---

### User Story 3 - The application is chosen without a question when it is clear (Priority: P2)

**Acceptance Scenarios**:

1. **Given** one project root, **Then** it is used.
2. **Given** several roots and an active editor whose file lies inside one of them (compared on real paths), **Then** that root is used.
3. **Given** several roots and no active editor inside any, **Then** "Choose the application" is asked first (three interactions; reported as the exception in the user guide).

---

### User Story 4 - Keyboard and concurrency (Priority: P2)

**Acceptance Scenarios**:

1. **Given** the default binding Ctrl+Alt+Shift+D (macOS Cmd+Alt+Shift+D) in a trusted workspace, **When** pressed, **Then** `fdm.incremental` runs; in an untrusted workspace the binding is inactive (`when: "workspaceTrusted"`).
2. **Given** another FioriOps operation is running, **When** the shortcut is pressed, **Then** "Another FioriOps operation is still running." appears and nothing else (existing `busy` lock).
3. **Given** the modal is open, **Then** Deploy and Compare are reachable with the keyboard (VS Code modal buttons; checked in `test/host.cjs` only when `CODE_BIN` is set).

### Edge Cases

- The verified target names Simulation (`profile: ""`): the shortcut works the same; the modal title is "Deploy to Simulation?".
- Two windows on the same folder: the verified target is in workspace state, shared; SAP's ETags and the pre-write inventory still guard writes.
- A verified target older than any history (history cleared): still used; it holds no secret and is replaced at the next Verified run.
- The shortcut run while a preview of another application is on screen: the preview's rows are replaced, as any run does.
- `appIndex: false` in `fdm.config.json`: the modal line says "Application index refresh switched off".
- Spec 043 not landed: the modal says nothing about snapshots. Landed: "Recovery snapshots on (N copies)" or "Recovery snapshots off".
- The measured duration is from the Deploy click to the end of the final verification, rounded to 0.1 s; never a fixed value.
- `ui5-deploy.yaml` names another BSP or package than the verified target: it is the lowest-ranked source of proposals (ADR `2026-12-15-ui5-deploy-yaml-is-the-lowest-ranked-source-of-proposals.md`) and never outranks a verified target, so the repeat path is unchanged; the full wizard still shows its proposal when it runs.
- Any other change of `fdm.config.json` since the verified deployment (for example `exclude`, `appIndex`, `preloadExclude`): the run ends as a preview with "Repeat deployment needs a review: fdm.config.json changed since the last verified deployment." (FR-011).
- The modal is open and SAP changes (a teammate writes `Component.js`): Deploy is refused by the pre-write inventory of `deploy()` ("Remote changed. Preview again.") with zero writes, as for any deployment.
- Compare, then a local edit, then **Deploy N files** of the kept review: refused by the existing review check (`reviewMismatch()`), zero writes.
- Several roots and no active editor: "Choose the application" is one more question (Open Decision 2 (a)); the run is reported as an exception to the two-interaction target.

## Requirements

### Functional Requirements

- **FR-001**: `package.json` MUST contribute `{ "command": "fdm.incremental", "key": "ctrl+alt+shift+d", "mac": "cmd+alt+shift+d", "when": "workspaceTrusted" }` under `contributes.keybindings`.
- **FR-002**: `deployed()` MUST write the verified target to workspace state key `"ver" + root` as `{ profile, url, client, pkg, bsp, description, source, request, seen }` after the baseline is saved; no other code may write that key.
- **FR-003**: `run()` with `op === "incremental"` and no argument MUST resolve the root per User Story 3, then call `repeatable()`; when it returns `ok`, the run continues with `arg = { label: "", root, repeat: true }`.
- **FR-004**: `remembered()` MUST read `"ver" + root` instead of `"sel" + root` when `arg.repeat` is true; every other rule of `remembered()` (profile must exist, `stale()`, `reuses()`) applies unchanged.
- **FR-005**: `repeatable()` MUST return `ok` only when: a verified target exists; a profile with its `profile` id exists and has the same `url` and `client` (Simulation: `profile === ""`); `stale(config, …, seen)` is empty; `config.source` is unset or equals the verified source; and the newest history entry for the root is absent or Verified. Otherwise it returns `{ ok: false, why: "unfinished" | "target" }`.
- **FR-006**: With `arg.repeat`, after `showPlan()`: when `!x.base`, or `blocked`, or any of the readiness results `connection`, `build`, `concurrency` (spec 041, phase `preview`) is not Pass, the run MUST end through `previewEnd()` with the notification of User Story 2 scenario 5.
- **FR-007**: With `arg.repeat`, `chooseWriter()` MUST replace the confirmation by the modal of User Story 1 with the buttons `Deploy` and `Compare`; `Compare` keeps the review (as `previewEnd()` does) and ends the run without a message; anything other than `Deploy` writes nothing.
- **FR-008**: With `arg.repeat`, `deployed()` MUST append " in <s> s" (one decimal) to the success notification.
- **FR-009**: `Ui` MUST gain `activeFile(): string | undefined`; `src/extension.ts` implements it with `window.activeTextEditor?.document.uri` when its scheme is `file`.
- **FR-010**: The shortcut path MUST NOT change any golden trace of an existing test.
- **FR-011**: `ver<root>` MUST also hold `config`: `hash()` of the raw `fdm.config.json` bytes at verification (`""` when absent). When the current value differs and `repeatable()` would otherwise be `ok`, it MUST return `{ ok: false, why: "settings" }`, and `run()` MUST run the plan as a preview (`mode: "Preview"`, nothing written) followed by the notification "Repeat deployment needs a review: fdm.config.json changed since the last verified deployment."
- **FR-012**: With `arg.repeat`, Warning results of the execute-phase readiness (spec 041) MUST be reported apart from the success: after the success notification (with the applicable `launchOptions()` only), one warning notification "Deployed with warnings: <labels>." with the button **View Log** (`fdm.logs`); no such notification when every result is Pass or Not applicable.

### Key Entities

- **Verified target** (`ver<root>`, workspace state): the `Selection` fields plus `url` and `client` of the connection at verification time. Holds no secret.
- **Row.repeat** (`boolean`, optional): marks a run started by the repeat path; never set by a tree row or notification button.

## Success Criteria

- **SC-001**: In the fake editor, a healthy repeat asks exactly 1 question (`ed.asked.length === 1`).
- **SC-002**: Each drift case of User Story 2 asks at least one target question or ends as a preview, and writes zero files.
- **SC-003**: Golden traces of existing tests are byte-identical.
- **SC-004**: Dismissing the modal, SAP drift while it is open, and a stale kept review each write zero files (fake editor and loopback request logs).

## Proposed Architecture

```text
fdm.incremental (palette or key, no arg)
  run(): roots ─► root = only root | root of activeFile | pick
         repeatable(state, profiles, config, history) ─ ok ─► arg = {root, repeat:true}
                                                    └ unfinished ─► warn + Continue/Preview, stop
                                                    └ target ─────► arg stays undefined (full wizard)
  remembered(): saved = ver<root>   (repeat)          ─► chooseSystem/chooseApp ask nothing (reuse)
  planStage (unchanged) ─► cannotUpload ─► showPlan ─► readiness (041)
  repeat && (!base || blocked || connection/build/concurrency ≠ Pass) ─► previewEnd + "needs a review"
  chooseWriter: chooseRequest(silent) ─► repeat modal [Deploy|Compare] ─► record ─► deployed (+ duration, writes ver<root>)
```

`src/repeat.ts` (new, pure) holds `repeatRoot()`, `repeatable()` and `repeatQuestion()` (title and detail text). `src/deployment.ts` gains the calls; `planStage()` is not touched.

## Alternatives Considered

- **A context key (`fdm.repeatReady`) on the key binding.** Rejected: the readiness depends on SAP's current state, which is only known after the plan; a context key would be stale and would hide the binding when review is what the user needs.
- **Reuse `sel<root>` as the repeat target.** Rejected: the wizard writes `sel<root>` before mode, build and confirmation (finding R9, spec 026); a cancelled wizard would redirect the shortcut.
- **A new command `fdm.repeat`.** Rejected: the roadmap names `fdm.incremental`; a second command for the same mode doubles the README table and the palette.
- **Deploy immediately on the shortcut without a modal (one interaction).** Rejected: constitution III requires a confirmation of every change on SAP.
- **Treat the request question as drift and end as a preview.** Rejected: the request question is the review of exactly the changed fact, and it is followed by the modal.

## Risks & Mitigations

- **Key conflict** with another extension: VS Code shows both in Keyboard Shortcuts; the user rebinds. Open Decision 1.
- **Habitual confirmation.** The modal shows counts, size and conflicts every time; conflicts and missing baselines never reach the modal (FR-006).
- **`chooseWriter()` length** (96 lines): the repeat modal text is built in `src/repeat.ts`; `chooseWriter()` gains about 12 lines.
- **Spec 026 changes selection persistence.** If 026 already introduced a committed (verified) selection record with the fields of FR-002, `ver<root>` is that record and FR-002's write is not duplicated (re-verify after spec 026).

## Open Decisions

1. **Default key.** Options: (a) Ctrl+Alt+Shift+D / Cmd+Alt+Shift+D; (b) no default binding, only documentation. Recommended default: (a).
2. **Several roots without an active editor.** Options: (a) ask "Choose the application", then the repeat path; (b) full wizard. Recommended default: (a).

## Assumptions

- Spec 041 has landed (`evaluate()` and `Check` exist in `src/preflight.ts`).
- Spec 024 pins Continue Deployment to a journal ID; the warning of User Story 2 scenario 4 uses the pinned argument when 024 has landed (`{ label: "", root, journal: entry.id }`), otherwise `{ label: "", root }` (re-verify after spec 024).
- Spec 043 may have landed; the snapshot line reads its policy when present.

## Source Traceability

Sources: **Roadmap** = owner's review and plan to 1.0 (`FioriOps.md`, job 060-B and the sections that apply to every job); **Exec plan** = zero-rework execution plan (guardrails §1, release table §4); **Probes** = additional review test scripts (Script 7 and the per-job command sequence). Status: **Covered** (already in this spec), **Fixed** (added by the source audit; the new item is named), **Departs** (deliberate, with the reason). Nothing is left open.

| Source                                   | Item                                                                                                                                                                                                                                                                                                                                                 | Spec ref                                                                                                                          | Status  | Note                                                                                                                                                            |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Roadmap · 060-B                          | Configurable shortcut bound to `fdm.incremental` in a trusted, unambiguous project                                                                                                                                                                                                                                                                   | FR-001; US4.1; Non-Goals (rebind in Keyboard Shortcuts)                                                                           | Covered |                                                                                                                                                                 |
| Roadmap · 060-B                          | Respect configuration-precedence ADRs and `fdm.config.json`                                                                                                                                                                                                                                                                                          | FR-004, FR-005 (`stale()`); US2.1, US2.3                                                                                          | Covered |                                                                                                                                                                 |
| Roadmap · 060-B                          | Lower-priority `ui5-deploy.yaml` suggestions                                                                                                                                                                                                                                                                                                         | Edge Cases (`ui5-deploy.yaml`); test "ui5-deploy.yaml does not redirect the repeat"                                               | Fixed   |                                                                                                                                                                 |
| Roadmap · 060-B                          | Respect retry target pinning                                                                                                                                                                                                                                                                                                                         | US2.4; Assumptions (spec 024 pinned argument)                                                                                     | Covered |                                                                                                                                                                 |
| Roadmap · 060-B                          | Remember verified choices separately from tentative selections                                                                                                                                                                                                                                                                                       | FR-002; Key Entities; Alternatives (not `sel<root>`); test "a cancelled wizard does not redirect the shortcut"                    | Covered |                                                                                                                                                                 |
| Roadmap · 060-B                          | Revalidate every time                                                                                                                                                                                                                                                                                                                                | FR-006 (readiness each run); FR-007 (execute readiness via spec 041)                                                              | Covered |                                                                                                                                                                 |
| Roadmap · 060-B                          | Expired request opens review                                                                                                                                                                                                                                                                                                                         | US1.5; live test "a released request is asked again"                                                                              | Covered | Request question is the review of the changed fact                                                                                                              |
| Roadmap · 060-B                          | Changed source, new client opens review                                                                                                                                                                                                                                                                                                              | US2.2, US2.3; FR-005                                                                                                              | Covered |                                                                                                                                                                 |
| Roadmap · 060-B                          | Ambiguous root opens review                                                                                                                                                                                                                                                                                                                          | US3.3; Open Decision 2                                                                                                            | Departs | Open Decision 2 (a): one "Choose the application" question, then the verified-target checks; reported as an exception to the 1–2 interaction target             |
| Roadmap · 060-B                          | Unreviewed conflict opens review                                                                                                                                                                                                                                                                                                                     | US2.5; FR-006                                                                                                                     | Covered |                                                                                                                                                                 |
| Roadmap · 060-B                          | Changed settings open review                                                                                                                                                                                                                                                                                                                         | FR-011; Edge Cases; test "an fdm.config.json exclude change ends as a preview"                                                    | Fixed   | No VS Code settings exist (`package.json` contributes none); FioriOps settings are `fdm.config.json`                                                            |
| Roadmap · 060-B                          | Modal shows target, client, BSP, package, request, source, counts, size, conflicts, index plan, snapshot plan; Compare, Deploy, Cancel                                                                                                                                                                                                               | US1 modal; FR-007; Edge Cases (index off, spec 043)                                                                               | Covered | Cancel is the modal's own dismiss                                                                                                                               |
| Roadmap · 060-B                          | Show actual counts and sizes                                                                                                                                                                                                                                                                                                                         | `repeatQuestion()` (Phase 2); test "repeatQuestion text"                                                                          | Covered |                                                                                                                                                                 |
| Roadmap · 060-B                          | Compare returns to the same review unless stale                                                                                                                                                                                                                                                                                                      | US1.2; FR-007; test "Compare, then a local edit: the kept review is stale"                                                        | Fixed   | Stale case added                                                                                                                                                |
| Roadmap · 060-B                          | Open App, Launchpad and View Log only where applicable via `launchOptions()`                                                                                                                                                                                                                                                                         | FR-012; Phase 3 step 8                                                                                                            | Fixed   | View Log only with warnings; launch options as `deployed()`                                                                                                     |
| Roadmap · 060-B                          | Measured duration and separate warnings; never a hard-coded success time                                                                                                                                                                                                                                                                             | FR-008; FR-012; Edge Cases (duration)                                                                                             | Fixed   | Separate warning notification added                                                                                                                             |
| Roadmap · 060-B                          | Tests: keyboard-only use, cancellation, no-op, stale request, configuration change, concurrent commands                                                                                                                                                                                                                                              | US4.3 (`test/host.cjs`); tests "dismissing the modal", "unchanged project", "released request", "changed fdm.config.json", "busy" | Fixed   | Dismiss and SAP-drift-while-open tests added                                                                                                                    |
| Exec plan §4 · 0.6.0                     | Separate `verifiedTarget` from tentative wizard inputs permanently; two interactions only when every required preflight check passes on an unambiguous, unchanged target; any drift drops into full review                                                                                                                                           | FR-002, FR-005, FR-006, FR-011                                                                                                    | Covered |                                                                                                                                                                 |
| Roadmap · How to measure a 10/10 product | Healthy repeat deployment 1–2 interactions; count command and final consent; report exceptions separately                                                                                                                                                                                                                                            | SC-001; US3.3 exception in the user guide                                                                                         | Covered |                                                                                                                                                                 |
| Roadmap · Engineering rules              | Read constitution, ADRs, `specs/README.md`, `factory/README.md`, `factory/config.json`; one worktree job at a time; intake, build, gate, review and decision under `factory/jobs/<job>/`; UI and security reviews routed; three-round limit; short commits; unreleased changelog                                                                     | Acceptance gate steps 5, 8                                                                                                        | Fixed   | Gate section added                                                                                                                                              |
| Roadmap · Engineering rules              | `vscode` only in `src/extension.ts`; interactions through `src/ui.ts`; decisions in the headless engine tested against `out/*.js` with `node:test`; no runtime npm dependency; existing `fdm.*` commands, workspace trust, source and build modes and settings stay compatible                                                                       | FR-009 (`Ui.activeFile()`); `src/repeat.ts` pure                                                                                  | Covered |                                                                                                                                                                 |
| Roadmap · Engineering rules              | SecretStorage only; HTTPS, certificate, origin and path checks, bounded reads, CSRF, safe file names; `Shown`/`ensure()` for reviewed messages, `message()`/`plain()` for session and SAP text; no raw server text, arbitrary URLs, credential-bearing fixtures or telemetry                                                                         | No new text from SAP; modal built from validated names                                                                            | Covered |                                                                                                                                                                 |
| Roadmap · Engineering rules              | Preview, compare, baseline adoption and health checks cause zero SAP mutations; mutations counted by operation; explicit consent per mutation; never delete on SAP, release, deploy on save, silently switch target or blindly retry an ambiguous write                                                                                              | FR-007 (modal is the consent); Non-Goals (no deploy on save); SC-002, SC-004                                                      | Covered |                                                                                                                                                                 |
| Roadmap · Engineering rules              | Real ETags, conditional creation, `corrNr`, per-file readback, final inventory, write-ahead journal; never wildcard `If-Match`; a failed verification stays unresolved; build, diff and snapshot logic agree about what was compared                                                                                                                 | Edge Cases (pre-write inventory while the modal is open); FR-007                                                                  | Covered |                                                                                                                                                                 |
| Roadmap · Engineering rules              | Exclude AI chat, generated commit messages, standalone apps, dashboards duplicating native views, unrelated platform expansion; spec 008 out                                                                                                                                                                                                         | Non-Goals; scope                                                                                                                  | Covered | Nothing of the kind is added                                                                                                                                    |
| Roadmap · Verification and handoff       | `npm ci --ignore-scripts`, `npm run build`, focused `node --test`, `bash factory/checks.sh`; golden traces reviewed line by line, never overwritten to turn a test green; packaged behaviour with `npm run package`, `npx vsce ls --no-dependencies`, clean profile; missing host or system recorded as pending; loopback never replaces a live pass | Acceptance gate steps 2, 6, 7                                                                                                     | Fixed   | Gate section added                                                                                                                                              |
| Roadmap · Verification and handoff       | Seven-line handoff report; definition of done (reproducible behaviour, every write explained, unverified results identified, safe recovery)                                                                                                                                                                                                          | Acceptance gate step 8                                                                                                            | Fixed   | Gate section added                                                                                                                                              |
| Roadmap · Verification table             | Editor and local safety: shortcut, stale rows                                                                                                                                                                                                                                                                                                        | `test/commands.test.cjs`, `test/host.cjs` cases                                                                                   | Covered |                                                                                                                                                                 |
| Exec plan §1.1, §5 rule 1                | Function-length headroom: extract first (traces byte-identical) before adding lines to a function of 120 lines or more (`planStage` 150, `chooseApp` 142, `prepare` 140, `activate` 139, `chooseRequest` 125, `planRows` 130); target ≤ 120                                                                                                          | Acceptance gate step 1; Phase 3 step 3 (`repeatArg()` when `run()` > 120)                                                         | Covered | `chooseApp()` (142) and `activate()` (139) are not touched; `chooseWriter()` 96 → about 108                                                                     |
| Exec plan §1.2 rule 1 (SA-07)            | Never `require()` a workspace package (`js-yaml`, `@ui5/*`) in the extension host; project inspection only in a bounded child process                                                                                                                                                                                                                | No project package is loaded by this job                                                                                          | Covered |                                                                                                                                                                 |
| Exec plan §1.2 rule 2                    | Raw SHA-256 plus byte length for local-change guards, build reuse and snapshot integrity; CRLF-normalised `digest()` only for SAP text comparison                                                                                                                                                                                                    | FR-011 hashes raw `fdm.config.json` bytes with `hash()`                                                                           | Covered |                                                                                                                                                                 |
| Exec plan §1.2 rule 3                    | Coupled files: `CHANGELOG.md` (Unreleased), `README.md`, `USER-GUIDE.md`, `TROUBLESHOOTING.md`, `SECURITY.md`, `ARCHITECTURE.md`, `PUBLISHING.md`; `close-transport-gate.patch` checked in the same commit whenever `README.md`, `package.json`, `src/cts.ts` or `test/sap.test.cjs` changes                                                         | Acceptance gate step 4; Phase 4 steps 3–4                                                                                         | Fixed   | Patch check widened from README-only to all four files                                                                                                          |
| Exec plan §1.2 rule 4                    | Protected files (`factory/checks.sh`, `factory/config.json`, `.specify/memory/constitution.md`) unchanged without an owner decision and ADR; no push, publish or merge to `main`                                                                                                                                                                     | Acceptance gate step 5                                                                                                            | Fixed   |                                                                                                                                                                 |
| Exec plan §1.2 rule 5                    | `Shown` only for reviewed messages with validated or `printable()`/`plain()` values; `check()` for invariants; no raw `error.message` in `Shown`                                                                                                                                                                                                     | Requirements (message texts); Acceptance gate step 6 (Script 7)                                                                   | Covered |                                                                                                                                                                 |
| Exec plan §1.2 rule 6                    | Test secrets from `crypto.randomUUID()`; canonical paths with `fs.realpathSync.native`; `--sync=off` kept in `test/run.cjs`                                                                                                                                                                                                                          | Acceptance gate step 3                                                                                                            | Fixed   |                                                                                                                                                                 |
| Exec plan §1.2 rule 7                    | Failing-first test recorded red before `src/` changes; never `UPDATE_TRACES=1` to silence a diff; `git diff test/traces/` read line by line                                                                                                                                                                                                          | Test Plan (failing first); Acceptance gate step 2                                                                                 | Covered |                                                                                                                                                                 |
| Exec plan §1.2 rule 8                    | Owner-reported DEV, loopback mock, Simulation and release-qualified evidence kept apart in prose, tables and labels                                                                                                                                                                                                                                  | Docs describe Simulation and mock tests only                                                                                      | Covered |                                                                                                                                                                 |
| Exec plan §4 · 0.6.0                     | `fdm.incremental` keybinding drops to two interactions only with every required check passing                                                                                                                                                                                                                                                        | FR-001, FR-006                                                                                                                    | Covered |                                                                                                                                                                 |
| Probes · Script 7                        | `review-zero-rework-gate.cjs --assert` passes: zero runtime dependencies, no function over 150 lines (no function of this job's diff in the 135–150 warning band), `vscode` import boundary, `plain()` sanitisation, no raw `e.message` in `Shown`, patch applies, test hygiene, R8 documentation honesty                                            | Acceptance gate step 6                                                                                                            | Fixed   | Acceptance criterion for this job                                                                                                                               |
| Probes · per-job sequence                | Run `bash factory/checks.sh`, then the meta-gate, then job probes with `--assert`; probes stay outside tracked commits (`$PROBES`, for example `${TMPDIR:-/tmp}/fdm-probes/`) until promoted into `test/*.test.cjs`                                                                                                                                  | Acceptance gate step 6                                                                                                            | Fixed   | No job-specific probe exists for 060-B; regression gates: `review-retry-pinning.cjs`, `review-status-handoff.cjs`, `review-build-isolation.cjs` with `--assert` |
| Roadmap · How to measure a 10/10 product | Actionable failures 100%: every tested failure names the failed operation, safe target, known effects, uncertain work and a next action                                                                                                                                                                                                              | US2.4 and US2.5 messages name the reason and offer Continue, Preview or the preview's Deploy                                      | Covered |                                                                                                                                                                 |
| Roadmap · Proposed release order         | 0.6.0 exit: one shortcut and one informed confirmation on a healthy target                                                                                                                                                                                                                                                                           | US1; SC-001                                                                                                                       | Covered |                                                                                                                                                                 |

## Detailed Implementation Plan

### Target Scope & File Boundary

Created:

- `src/repeat.ts`
- `test/repeat.test.cjs`
- `test/traces/sim-repeat.json` (new golden trace, written once by the new test and reviewed line by line)

Modified:

- `src/deployment.ts` (`run()`, `remembered()`, `showPlan()` return, `previewEnd()` extraction of `keepReview()`, `chooseWriter()`, `record()` call of `deployed()`, `deployed()`)
- `src/flow.ts` (`Row.repeat?: boolean`)
- `src/ui.ts` (`activeFile()`)
- `src/extension.ts` (`editorUi()`: `activeFile`)
- `test/vscode-fake.cjs` (`window.activeTextEditor`, settable)
- `test/commands.test.cjs`, `test/live.test.cjs`, `test/package.test.cjs` (key binding asserted), `test/host.cjs` (keyboard check, runs only with `CODE_BIN`)
- `package.json` (`contributes.keybindings`)
- `README.md` (one sentence under Commands), `USER-GUIDE.md` (new section "Deploy again with one key"), `CHANGELOG.md`, `ARCHITECTURE.md` (State table: `ver<root>`)
- `specs/020-reliability-0.3.3/close-transport-gate.patch` only if `git apply --check` fails after the README change

### Phase 1 — Extraction (behaviour-preserving; traces unchanged)

1. Move the review-keeping block of `previewEnd()` (`x.c.built?.set(...)` and `reviews.set(canon, Object.freeze({...}))`) into `function keepReview(x: Pick<Displayed, "c" | "canon" | "id" | "bundle" | "now">)` in `src/deployment.ts`; `previewEnd()` calls it. `npm test`: traces unchanged.
2. Change `deployed(x, where, verified)` to `deployed(x, where, verified, j: Entry)` and pass `j` from `record()`; no use of `j` yet. Skip if spec 045 already did this.

### Phase 2 — Pure module

1. Write `test/repeat.test.cjs` (first block of the Test Plan); confirm it fails.
2. Create `src/repeat.ts`:
   - `export type Verified = Selection & { url: string; client: string };` (`import type { Selection, Entry } from "./deployment"`).
   - `export function repeatRoot(roots: { root: string; real: string }[], active: string | undefined): string | undefined`: one root → it; else the root whose `real + sep` is a prefix of `active` (or equals it), choosing the longest `real`; else `undefined`.
   - `export function repeatable(o: { verified?: Verified; profiles: { id: string; url: string; client: string }[]; changed: string[]; configSource?: string; config: string; latest?: Pick<Entry, "result"> }): { ok: true } | { ok: false; why: "unfinished" | "target" | "settings" }`: order of checks: `latest && latest.result !== "Verified"` → `unfinished`; no `verified` → `target`; `verified.profile !== ""` and no profile with that id, `url` and `client` → `target`; `changed.length` → `target`; `configSource && configSource !== verified.source` → `target`; `(verified.config ?? "") !== config` → `settings`; else `ok`. `Verified` gains `config?: string`.
   - `export function repeatQuestion(o: { system: string; bsp: string; pkg: string; request: string; source: Source; upload: string[]; bytes: number; conflicts: number; appIndex: "requested" | "off" | "simulation"; snapshot?: string })` returning `{ title, detail }` exactly as User Story 1 (lines joined by "\n"; the count line is `plural(upload.length, "file")` and, when `Component-preload.js` is in `upload`, `" (" + (upload.length - 1) + " changed + Component-preload.js)"`; size with `kb()`; index line "Application index refresh after verification" / "Application index refresh switched off" / omitted for Simulation; snapshot line only when given).
3. Green: `node --test test/repeat.test.cjs`.

### Phase 3 — Wiring (re-verify after specs 024, 026, 041 and 043)

1. `src/ui.ts`: add `activeFile(): string | undefined;` to `Ui`. `src/extension.ts` `editorUi()`: `activeFile: () => { const d = v.window.activeTextEditor?.document; return d?.uri.scheme === "file" ? d.uri.fsPath : undefined; }`. `test/vscode-fake.cjs`: `window.activeTextEditor` defaults to `undefined` and is assignable by tests.
2. `src/flow.ts` `Row`: add `/** Started by the repeat path of fdm.incremental. */ repeat?: boolean;`.
3. `run()`: replace the root expression with:
   ```ts
   const repeat = op === "incremental" && !arg;
   const real = repeat
     ? await Promise.all(
         roots.map(async (r) => ({ root: r, real: await c.canonical(r) })),
       )
     : [];
   const root =
     arg?.root && roots.includes(arg.root)
       ? arg.root
       : ((repeat ? repeatRoot(real, ui.activeFile()) : undefined) ??
         (await pick(ui, "Choose the application", roots)));
   if (repeat) {
     const r = repeatable({
       verified: c.state.get<Verified>("ver" + root),
       profiles: c.profiles(),
       changed: changedFor(c, root),
       configSource: (await loadConfig(root)).source,
       config: await configHash(root),
       latest: history(c).find((h) => h.root === root),
     });
     if (!r.ok && r.why === "unfinished") return unfinished(c, root);
     if (r.ok) arg = { label: "", root, repeat: true };
   }
   ```
   (`arg` becomes `let`.) `why === "settings"` → continue with `op = "preview"` for that root and notify per FR-011 after `previewEnd()`. `configHash(root)` reads `fdm.config.json` raw bytes and returns `hash(bytes)` or `""` when the file is absent (no parsing; `hash` from `./build`). `changedFor()` is a new local helper that computes `stale(config, {bsp, package, description, client}, verified.seen)` exactly as `remembered()` does for `known`; it returns `[]` when there is no verified target. `unfinished()` shows the warning of User Story 2 scenario 4 with buttons `{ label: "Continue Deployment", command: "fdm.retry", arg: { label: "", root } }` and `{ label: "Preview Deployment", command: "fdm.preview", arg: { label: "", root } }`.
   If `run()` exceeds 120 lines after this step, move the block into `async function repeatArg(c, op, arg, roots)` returning `{ root, arg } | undefined`.
4. `remembered()`: `const saved = arg?.repeat ? state.get<Selection>("ver" + root) : arg?.root ? state.get<Selection>("sel" + root) : undefined;`.
5. `run()` after `const y: Displayed = ...`:
   ```ts
   if (arg?.repeat && mode !== "Preview") {
     const why = needsReview(y); // first of: !y.base → concurrency check text; y.blocked; readiness non-Pass among connection, build, concurrency
     if (why) {
       await previewEnd(y);
       ui.notify("warn", "Repeat deployment needs a review: " + why + ".");
       return;
     }
   }
   ```
   `needsReview` evaluates `evaluate(evidenceOf(...), "preview", new Date())` with the same evidence `showPlan()` used; to avoid computing twice, `showPlan()` returns `checks` and `Displayed` carries it.
6. `chooseWriter()`: replace `else await confirm(ui, question, detail);` by
   ```ts
   else if (x.repeat) {
     const q = repeatQuestion({...});
     const a = await ui.modal(q.title, q.detail, "Deploy", "Compare");
     if (a === "Compare") { keepReview(x); ui.focus(); }
     if (a !== "Deploy") throw cancel;
   } else await confirm(ui, question, detail);
   ```
   `x.repeat` comes from a new `Planned` field `repeat: Boolean(arg?.repeat)` set in `run()`; `WriterIn`/`UploadIn` gain `"repeat" | "canon" | "id" | "now"` as needed. The conflict branch (`p.conflicts.length`) is unreachable with `repeat` (FR-006) and stays as is.
7. `record()`: no change beyond Phase 1 step 2; the duration is measured from `j.start` (an ISO time set in `newJournal()`, after the Deploy click), so no new field is needed.
8. `deployed()`: after `await state.update("last" + k, target.request);` write `ver<root>` = `{ ...state.get<Selection>("sel" + root)!, profile: live?.p.id ?? "", url: live?.p.url ?? "SIM", client: live?.p.client ?? "000", request: target.request || undefined, config: <hash of the fdm.config.json bytes read by this run, or ""> }`. With `x.repeat` and any Warning in the execute readiness, notify per FR-012 after the success notification. With `x.repeat`, append `" in " + ((Date.now() - Date.parse(j.start)) / 1000).toFixed(1) + " s"` before the final "." of the success text.
9. `package.json`: add `contributes.keybindings` per FR-001.

### Phase 4 — Tests, trace, docs

1. Tests of the Test Plan; write `test/traces/sim-repeat.json` with `UPDATE_TRACES=1` for that test only (`node --test --test-name-pattern "healthy repeat"`), then read every line of it and check that: `asked` has exactly one `modal: Deploy to Simulation?`; `messages` has the modal text and the success with ` in <ms>`; `sap` is empty (Simulation).
2. `git diff --stat test/traces` shows only the new file.
3. README: after the Commands table, "**Deploy Changed Files (Incremental)** has the default key Ctrl+Alt+Shift+D (macOS Cmd+Alt+Shift+D). After a verified deployment it asks only for the final confirmation while the target is unchanged." Check the patch with `git apply --check`.
4. USER-GUIDE section, CHANGELOG, ARCHITECTURE State table (`ver<root>`: "verified target, written after a Verified deployment").
5. `bash factory/checks.sh`; `node factory/lengths.cjs 120`.

### Test Plan (failing first)

`test/repeat.test.cjs`:

- "repeatRoot": one root; two roots with active file inside the second (real paths via `fs.realpathSync.native`); nested roots pick the longest; no active file → `undefined`.
- "repeatable order": unfinished beats everything; missing verified → target; deleted profile → target; edited profile (other `client`) → target; changed config → target; other configured source → target; other `fdm.config.json` bytes (only `exclude` changed) → settings; Simulation target with `profile: ""` → ok.
- "repeatQuestion text": fixture with `sap.example.com`-based profile name "DEV", client "001", ZAPP, ZPKG, D01K900123, upload `["controller/Main.controller.js", "Component-preload.js"]`, 3174 bytes → exact title and detail of User Story 1.

`test/commands.test.cjs` (Simulation, fake editor):

- "healthy repeat asks one question": wizard deploy once; change `webapp/Component.js`; `ed.answers.push("Deploy")`; `await ed.run("fdm.incremental")`; `ed.asked.length` counted from before the run is 1; history has two Verified entries; golden `sim-repeat`.
- "Compare keeps the review": answer "Compare" → no new history entry and the rows of Changes to Deploy are shown; then run the Deploy row's command with its arguments → Verified, and no question other than the existing confirmation is asked.
- "unchanged project: up to date, no question".
- "a changed fdm.config.json opens the wizard": write `fdm.config.json` with another `bsp` → first asked title is "Deploy to which system?".
- "a teammate's change on SAP ends as a preview": set simulated remote `Component.js` to another digest → no modal; notification starts "Repeat deployment needs a review"; zero writes.
- "an unfinished run refuses and offers Continue": seed history with a Cancelled entry for the root → warning with buttons `Continue Deployment | Preview Deployment`, no plan.
- "a cancelled wizard does not redirect the shortcut": verified on ZREVIEW; start `fdm.deploy`, pick another BSP, dismiss at mode → shortcut still plans ZREVIEW (modal detail names ZREVIEW).
- "busy: the shortcut waits its turn": start a deployment that waits on a modal, press `fdm.incremental` → warning "Another FioriOps operation is still running.".
- "two roots: the active editor decides": two copies of `test/freestyle`; `ed.vscode.window.activeTextEditor` set to a file in the second → plan names the second.
- "dismissing the modal writes nothing": answer `undefined` → no new history entry, simulated index unchanged, no message (US1.3, SC-004).
- "Compare, then a local edit: the kept review is stale": answer "Compare", edit `webapp/Component.js`, run the Deploy row's command → refused by the review check, zero writes (SC-004).
- "an fdm.config.json exclude change ends as a preview": add `"exclude": ["*.md"]` → no modal, notification "…fdm.config.json changed since the last verified deployment.", zero writes (FR-011).
- "ui5-deploy.yaml does not redirect the repeat": write a `ui5-deploy.yaml` naming another BSP → modal names the verified BSP.
- "warnings come apart from the success": a repeat to a target whose readiness has a Warning (retained file kept on SAP) → success notification, then "Deployed with warnings: Retained files and index." with **View Log** (FR-012).

`test/live.test.cjs`:

- "repeat to a transportable package reuses the request silently": verified with request D01K900123 listed by the mock's transport check → asked = modal only; the PUTs carry `corrNr=D01K900123`.
- "a released request is asked again": mock no longer lists D01K900123 → the request quick pick is asked, then the modal.
- "SAP changes while the modal is open": the mock changes `Component.js` while the modal waits; Deploy → "Remote changed. Preview again.", zero `PUT`/`POST` below the filestore objects path (SC-004).

`test/package.test.cjs`:

- "the repeat key binding": `keybindings` contains exactly one entry for `fdm.incremental` with `when === "workspaceTrusted"` (the existing test already checks that it names a contributed command).

`test/host.cjs` (only with `CODE_BIN`):

- "the key binding is registered": `vscode.commands.getCommands()` includes `fdm.incremental` and the contributed key binding is listed by the extension's `packageJSON`.

### Acceptance gate and handoff (every job)

These steps apply to job 060-B in addition to the phases above (roadmap "Engineering rules" and "Verification and handoff"; exec plan §1 and §5; probes "Per-job command sequence").

1. **Length headroom first.** Before the first `src/` edit run `node factory/lengths.cjs 115 || true`. `run()` (98) moves the repeat block into `repeatArg()` if it would pass 120; `chooseWriter()` (96) stays ≤ 120; `chooseApp()` (142) and `activate()` (139) gain no line.
2. **Failing first.** Each Test Plan case that asserts new behaviour is written, compiled (`npm run build`) and run red for the expected reason before `src/` changes; the red output is kept in `factory/jobs/042-two-step-repeat-deploy/`. Golden traces are never regenerated in place with `UPDATE_TRACES=1`; every changed line of `git diff test/traces/` is explained in the job record.
3. **Test hygiene.** Secrets in new tests come from `crypto.randomUUID()`; canonical paths use `fs.realpathSync.native`; `--sync=off` stays in `test/run.cjs`.
4. **Coupled files.** `CHANGELOG.md` (Unreleased) and each of `README.md`, `USER-GUIDE.md`, `TROUBLESHOOTING.md`, `SECURITY.md`, `ARCHITECTURE.md`, `PUBLISHING.md` are checked and updated where this job affects them. Whenever `README.md`, `package.json`, `src/cts.ts` or `test/sap.test.cjs` changes, run `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch` and refresh the patch in the same commit if it fails.
5. **Protected files and branch.** `factory/checks.sh`, `factory/config.json` and `.specify/memory/constitution.md` are not edited; check the configured base branch in `factory/config.json` against the checkout; no push, publish or merge to `main`.
6. **Gate.** `npm ci --ignore-scripts`; `npm run build`; `node --test test/repeat.test.cjs test/commands.test.cjs test/live.test.cjs test/package.test.cjs`; `bash factory/checks.sh`; then `node "$PROBES/review-zero-rework-gate.cjs" --assert` (0 failures; no function this job adds or changes in the 135–150 warning band). Job probe: none is defined for 060-B. Regression: `review-retry-pinning.cjs`, `review-status-handoff.cjs` and `review-build-isolation.cjs` with `--assert`; a probe whose harness no longer matches the code is promoted into `test/*.test.cjs` and the record says so. `package.json` changes (key binding), so the patch check of step 4 is mandatory. The probe scripts stay outside tracked commits (`$PROBES`, for example `${TMPDIR:-/tmp}/fdm-probes/`).
7. **Packaged and editor checks.** `npm run package` and `npx vsce ls --no-dependencies`: the listing is unchanged apart from `package.json`. `npm run host` with `CODE_BIN` runs the key-binding check; without a desktop it is recorded as pending.
8. **Record and handoff.** `factory/jobs/042-two-step-repeat-deploy/` holds intake, build, gate, review (code, UI) and decision. The handoff report has seven lines: job and reviewed commit; user-visible outcome; changed files and decisions (with `node factory/lengths.cjs 120` output); acceptance criteria → tests → observed results; SAP mutations and local data retained; skipped checks and evidence still needed; remaining risks and next independent job. Done means a reviewer can reproduce the behaviour, explain every proposed or completed write, identify any unverified result and recover safely within the documented limits.
