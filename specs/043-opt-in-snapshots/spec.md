# Feature Specification: Opt-in recovery snapshots and a versioned deployment journal

**Feature Branch**: `043-opt-in-snapshots`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4, roadmap release 0.7.0, job 070-A ("Store only approved recovery data"). FioriOps overwrites SAP files one by one and keeps only digests: `Entry` in `src/deployment.ts` records `planned`, `completed`, `failed`, `uncertain` and `overwrites` (digests of confirmed conflicts), history is trimmed to 100 entries in `record()` (`.slice(0, 100)`), and `SECURITY.md` ("Other") states "No encrypted source backup or rollback store". `specs/README.md` lists rollback under "Not planned".

## Problem Statement

After a deployment overwrote a file on SAP, the previous SAP version exists nowhere unless someone kept it. A developer who deployed the wrong branch can only redeploy an older checkout, if they still have one, and has no record of exactly what SAP held before. A restore feature (spec 044) needs the prior bytes of every overwritten file, captured after consent and before the first write, with proof that the bytes are exactly what SAP held and that nobody altered them at rest.

Keeping copies of SAP source on a developer's machine is a new kind of data for this extension. It must be off unless the user turns it on, stored outside the project and Git, encrypted with a key that lives only in VS Code SecretStorage, bounded in size and age, and deletable on demand.

## Goals

- An ADR that amends the "Not planned: rollback" line of `specs/README.md` to allow opt-in snapshots and controlled restore, while keeping constitution IV (never delete on SAP, never release).
- Default **metadata only**: no file content is stored unless the user opts in with the new command **Configure Recovery Snapshots**.
- Opt-in content store in the extension's global storage (`globalStorageUri`), encrypted with AES-256-GCM, key in SecretStorage, byte quota, retention period (TTL), delete-all control, restrictive file modes, atomic writes.
- Disabled in a remote window (a non-empty `vscode.env.remoteName`) until the user approves storage on that host.
- After consent and before the first write: read each file the plan will overwrite, check it against the plan, and store it with its raw SHA-256 and length (integrity) and the existing CRLF-normalised digest (comparison). Record absence for creates. If the promised capture cannot complete, stop before any write.
- Journal schema version 2: per-file before and intended digests, snapshot reference, BSP creation, parent run. Old entries stay readable as "No recovery content".
- History trimming keeps unresolved runs.
- **Compare Versions** on a History row: content comparison where both bodies are stored, metadata otherwise.
- **Export Deployment Report**: a redacted Markdown or JSON report of one run, previewed, then saved locally.

## Non-Goals

- Restoring anything (spec 044).
- Storing local project content or merge bases. Spec 039 (roadmap 050-C) keeps verified common bytes under the policy of this spec (opt-in, outside the project, never in `Memento`); it may reuse this module's store and encryption with its own folder and key purpose. Recovery copies of this spec (SAP's pre-images) stay distinct from merge bases (roadmap 050-C: "Keep pre-deployment recovery copies distinct").
- Deleting anything on SAP, or a transactional rollback.
- Syncing snapshots or the policy between machines (`globalState` keys are not registered with `setKeysForSync`).

## User Scenarios & Testing

### User Story 1 - Nothing is stored unless I opt in (Priority: P1)

A developer installs FioriOps and deploys. No file content is written anywhere; the history entry records digests only and says "No recovery content".

**Why this priority**: Default behaviour must not change what data the extension keeps.

**Independent Test**: Deploy in Simulation with no policy set; assert that the `snapshots` folder under the global storage does not exist and no SecretStorage key other than the connection passwords was written.

**Acceptance Scenarios**:

1. **Given** no policy, **When** a deployment overwrites three files, **Then** no file is created under `<globalStorage>/snapshots/` and the entry has `snapshot: { state: "off" }`.
2. **Given** no policy, **Then** the Readiness Recovery check (spec 041) says "Not applicable · content snapshots are off (metadata only)".

---

### User Story 2 - Opt in with a clear statement of what is kept (Priority: P1)

The developer runs **Configure Recovery Snapshots** and chooses "Keep encrypted copies of overwritten SAP files". A modal states the physical folder, the retention period, the quota, that the copies are SAP's previous versions (not the project), that they are encrypted with a key in VS Code secret storage, and that deleting the key makes them unreadable. The developer picks a quota (64, 256 or 1024 MiB) and a retention period (7, 30 or 90 days) and confirms.

**Acceptance Scenarios**:

1. **Given** the developer confirms, **Then** the policy `{ mode: "content", quotaMiB, days }` is saved in global state and nothing else happens until the next deployment.
2. **Given** a remote window (`remoteName` set, for example `ssh-remote`), **When** the developer opts in, **Then** a second modal says the copies are stored on that remote host; confirming records `remote: "ssh-remote"`; cancelling leaves the mode unchanged.
3. **Given** the developer chooses "Delete all stored copies now" and confirms, **Then** every run folder under `<globalStorage>/snapshots/v1/` is removed locally and the count deleted is shown.
4. **Given** the developer chooses "Metadata only", **Then** the policy is set to metadata and stored copies stay until their retention ends (the message says so and offers "Delete all stored copies now").

---

### User Story 3 - Capture before the first write, or stop (Priority: P1)

With content snapshots on, the developer confirms a deployment that overwrites `Component.js` and `Component-preload.js` and creates `view/New.view.xml`. Before the first write FioriOps reads both existing files from SAP, checks each against the digest in the plan, encrypts and stores them, and records `view/New.view.xml` as absent before the run. Then the upload starts.

**Acceptance Scenarios**:

1. **Given** content snapshots on, **When** the deployment runs, **Then** the GET of each overwritten file happens after Continue and before the first `PUT`/`POST` to the filestore, and the run folder holds one encrypted manifest and two encrypted bodies.
2. **Given** a file whose SAP digest at capture differs from the plan, **Then** the run stops with "SAP changed since the preview (Component.js). Nothing was uploaded. Preview again." and zero writes.
3. **Given** the quota would be exceeded even after removing expired copies, **Then** the run stops with "The recovery snapshot does not fit the quota (N MiB needed, M MiB free). Nothing was uploaded." and a button **Configure Recovery Snapshots**.
4. **Given** the key cannot be read or created in SecretStorage, or the folder cannot be written, **Then** the run stops before any write with "The recovery snapshot could not be stored. Nothing was uploaded." and the same button.
5. **Given** content snapshots on in a remote window without approval for that host, **Then** the run proceeds without content, the entry records `snapshot: { state: "off", reason: "remote" }`, and Readiness Recovery is Warning "Content snapshots are off in this remote window".
6. **Given** a CRLF text file on SAP, **Then** the stored record has `raw` = SHA-256 of the exact bytes read, `size` = their length, and `digest` = the CRLF-normalised digest equal to the plan's `p.remote` value.

---

### User Story 4 - Stored copies are bounded and private (Priority: P2)

**Acceptance Scenarios**:

1. **Given** run folders older than the retention period, **When** the extension activates or a capture starts, **Then** they are removed.
2. **Given** a capture that needs space, **Then** the oldest run folders are removed first until the new run fits; if it still does not fit, User Story 3 scenario 3 applies.
3. **Given** POSIX, **Then** folders are created with mode `0o700` and files with `0o600`; Windows relies on the profile folder's ACL (documented).
4. **Given** a stored body whose ciphertext, tag, run ID or entry name was altered, **When** it is read, **Then** reading fails and the run is marked "Recovery content damaged".
5. **Given** the SecretStorage key was deleted and content mode is on, **When** the next capture creates a new key, **Then** every existing run folder is removed first (it can no longer be read) and the log says how many.

---

### User Story 5 - The journal says what happened, per file (Priority: P2)

**Acceptance Scenarios**:

1. **Given** a new deployment, **Then** its entry has `schema: 2`, `files` with `before` (SAP digest or null) and `intended` (local digest) for each planned upload, `created` (paths absent before), `bspCreated` (true for a new BSP) and `snapshot` (state and run folder).
2. **Given** an entry written by 0.3.4 (no `schema`), **When** history is shown, **Then** it shows as before and its tooltip adds "No recovery content".
3. **Given** 100 entries and older entries with result `Interrupted` or `Cancelled` or a non-empty `uncertain`, **When** a new entry is saved, **Then** every such older unresolved entry is kept (no cap; they are rare and each is small), and only resolved entries beyond the 100 newest are dropped.
4. **Given** a completed upload, **Then** `files[n].observed` holds the digest read back after the write; for a failed file it holds the digest SAP answered afterwards or `"unknown"`; `folders` lists folders the run had to create; `request` and `requestCreated` record the transport request used and whether this run created it.

---

### User Story 6 - Compare versions of one run (Priority: P3)

From a History row the developer runs **Compare Versions** and picks a file of the run. When both bodies are held, a diff opens in memory: left the stored previous version (this run's snapshot), right the version that followed it, taken from the next content snapshot of the same target whose `before` digest equals this run's `intended` digest for that path. When either body is missing, a read-only text shows the metadata only: before, intended and observed digests, size, and why no content comparison is possible ("No recovery content for this run", "The following version is not stored"). Nothing is read from SAP and no decrypted byte is written to disk.

**Acceptance Scenarios**:

1. **Given** two consecutive content runs on the same target that both changed `Component.js`, **When** Compare Versions runs on the first, **Then** `Ui.diff()` opens with both texts in memory and the title "Component.js · before and after the run of <time>".
2. **Given** a metadata-only run, **Then** the metadata text is shown and no diff.
3. **Given** a binary file, **Then** sizes and raw SHA-256 values are shown instead of a diff.

---

### User Story 7 - Export a redacted report of one run (Priority: P3)

From a History row the developer runs **Export Deployment Report**, picks Markdown or JSON, sees a preview of the redacted report (a modal naming what is included and what is replaced or left out, with the first lines of the report), and chooses **Save**. The file is saved in the extension's storage and opened. It contains mode, source, result, times, counts, BSP-relative paths and digests; the system address, user, client, project path, BSP, package, transport request and Git branch are replaced by `<system>`, `<user>`, `<client>`, `<project>`, `<bsp>`, `<package>`, `<request>`, `<branch>`. No file content is ever in it.

**Acceptance Scenarios**:

1. **Given** an entry with system `https://sap.example.com:44300`, user `DEVELOPER`, root `/home/dev/zapp`, BSP `ZAPP`, package `ZPKG`, request `D01K900123`, **When** exported as JSON or Markdown, **Then** none of these strings occur in the file.
2. **Given** the preview modal, **When** the developer cancels, **Then** no file is written.

### Edge Cases

- A deployment with nothing overwritten (only creates): the manifest lists only absences; no body is stored; state `complete`.
- Full mode on an existing BSP overwrites every file: every existing file is captured, so the quota check is the guard.
- Simulation: bodies are read from the Simulator (`body()`); a file without stored simulated content stops the capture with "The previous version of <file> could not be read for the recovery snapshot. Nothing was uploaded." rather than proceeding without it. The same text applies to a live read that fails.
- A retry: captures the files the retry will overwrite, as any run; the earlier run's snapshot is not reused.
- The capture GETs count towards the request totals: traces of runs with content mode on gain one GET per overwritten file. Default traces do not change.
- Two windows deploying at once to different targets: run folders are named by run ID (UUID), so they never collide; quota purge may remove the other window's oldest folder, never one younger than 10 minutes (a capture in progress).
- A run folder whose capture was interrupted (`<runId>.tmp`) is removed at the next purge.
- Paths inside the manifest are encrypted; folder and file names on disk are the run ID and numbers only.
- The store root, a run folder or a stored file that is a symbolic link or junction (`lstat`): capture and reading refuse it ("The recovery snapshot could not be stored." / "The recovery content of this run is damaged.") and never follow it; a manifest path that fails `safe()` of `src/build.ts` or is not a key of the entry's `files` makes the run's content unusable.
- Reading a run for another target: `read(runId, target)` compares the manifest's `target` (`system`, `client`, `bsp`, `pkg`) with the expected one and refuses a mismatch (cross-target read).
- A file body never enters workspace or global state, the log, synced settings or an export: a marker string placed in a captured body is absent from every state value, every log line and every exported report (test).

## Requirements

### Functional Requirements

- **FR-001**: A new ADR `docs/adr/2026-12-17-opt-in-snapshots-and-controlled-restore.md` (text below) MUST be added, and the "Not planned" line of `specs/README.md` MUST be changed to name automatic or transactional rollback only.
- **FR-002**: With no policy or `mode: "metadata"`, no file content MAY be written anywhere and no snapshot key MAY be created.
- **FR-003**: The policy MUST be stored in global state under `snapshotPolicy` as `{ mode: "metadata" | "content"; quotaMiB: 64 | 256 | 1024; days: 7 | 30 | 90; remote?: string }`, written only by **Configure Recovery Snapshots** (`fdm.snapshots`). No workspace or project file may enable it.
- **FR-004**: The key MUST be 32 random bytes from `crypto.randomBytes`, stored base64 in SecretStorage under `fioriops.snapshots.key.v1`, read once per capture or read.
- **FR-005**: Each stored object MUST be `"FOS1"` (4 bytes) ‖ IV (12 random bytes) ‖ tag (16 bytes) ‖ AES-256-GCM ciphertext, with additional authenticated data `"FOS1|" + runId + "|" + entry` (`entry` = `"m"` for the manifest, the decimal body number otherwise).
- **FR-006**: The store root MUST be `<globalStorageUri>/snapshots/v1/`; each run is a folder named by the run ID containing `m.bin` and `0.bin`, `1.bin`, …; it MUST be written as `<runId>.tmp/` and renamed when complete.
- **FR-007**: Capture MUST happen after the confirmation and `bundle.verify()`, before the first write, for every planned upload present in the planned remote index; each body's `digest()` MUST equal `p.remote[name]`, otherwise the run stops with no write.
- **FR-008**: Each manifest file record MUST hold `path`, `blob`, `raw` (SHA-256 hex of the raw bytes), `size`, `digest` (CRLF-normalised `digest()`); creates are listed in `absent`.
- **FR-009**: Reading MUST verify GCM authentication, `raw`, `size` and `digest`; any mismatch makes that run's content unusable.
- **FR-010**: Purge MUST remove run folders older than `days`, `.tmp` folders older than 10 minutes, and, when a capture needs space, the oldest folders (never one younger than 10 minutes) until it fits.
- **FR-011**: With content mode and a remote window whose `remoteName` differs from the policy's `remote`, capture MUST be skipped and recorded as `state: "off", reason: "remote"`.
- **FR-012**: `Entry` MUST gain the optional fields of Key Entities; `newJournal()` MUST fill `schema`, `files`, `created`, `bspCreated`; `upload()` MUST fill `snapshot`.
- **FR-013**: History trimming MUST keep the 100 newest entries plus every older entry whose result is `Interrupted` or `Cancelled` or whose `uncertain` is non-empty.
- **FR-014**: **Export Deployment Report** (`fdm.exportReport`) MUST produce a redacted report per User Story 7, in Markdown or JSON, show the preview modal first, and only after **Save** write it through `Ui.saveReport()` and open it.
- **FR-015**: The Readiness Recovery rule of spec 041 MUST be replaced by the rule in "Recovery check" below.
- **FR-016**: `SECURITY.md`, `USER-GUIDE.md`, `README.md` (commands table, Security and privacy), `TROUBLESHOOTING.md`, `ARCHITECTURE.md` (State table) and `CHANGELOG.md` MUST describe the store; the README sentence "Deployments have no automatic rollback." MUST stay (asserted by `test/package.test.cjs`).
- **FR-017**: **Compare Versions** (`fdm.compareVersions`, History row context and palette) MUST follow User Story 6: content only through `Ui.diff()` with in-memory texts when both bodies are held and integrity-checked; metadata otherwise; zero SAP requests.
- **FR-018**: `files[n]` MUST gain `observed?: string`, set by `deploy()` in `src/core.ts` after the readback (the readback digest) or after a failed write (the digest SAP then answered, or `"unknown"`); `Entry` MUST gain `folders?: string[]` (folders absent before the run, derived from the planned remote index), `requestCreated?: boolean` (`tx.made === target.request`), and keep `target.request`.
- **FR-019**: The store MUST refuse symbolic links and junctions for its root, run folders and files (`lstat` before every open; `O_NOFOLLOW` where the platform offers it), MUST check every manifest path with `safe()` and membership in the entry's `files`, and `read()` MUST take the expected target and refuse a manifest for another target.

### Recovery check (replaces spec 041's rule)

| Policy and situation                           | Preview                                                                                                     | Execute                                                   |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| metadata (default)                             | Not applicable · "Content snapshots are off (metadata only)"                                                | same                                                      |
| content, remote window not approved            | Warning, optional · "Content snapshots are off in this remote window"                                       | same                                                      |
| content, store usable                          | Unknown, optional · "N files will be copied before they are overwritten; M new files have no prior version" | Pass, required · same text                                |
| content, key unreadable or folder not writable | Unknown, optional · "Checked before the first write"                                                        | Fail, blocking · "The recovery snapshot cannot be stored" |

"Store usable" at execute = the key was read or created and `<root>` is writable (checked by `openStore()` before the readiness evaluation in `chooseWriter()`). The quota is checked during capture (User Story 3 scenario 3), because prior sizes are known only after the reads.

### Key Entities

- **SnapshotPolicy**: FR-003.
- **Entry additions** (all optional, so 0.3.4 entries stay valid): `schema?: 2`; `parent?: string` (run ID of the run a restore reverses, set by spec 044); `files?: Record<string, { before: string | null; intended: string; observed?: string }>`; `created?: string[]`; `folders?: string[]`; `bspCreated?: boolean`; `requestCreated?: boolean`; `snapshot?: { state: "off" | "complete"; reason?: "policy" | "remote"; run?: string; bytes?: number }`. The observed outcome per file stays derived from `completed`, `failed` and `uncertain`.
- **Manifest** (encrypted): `{ schema: 1; runId; target: { system; client; bsp; pkg }; root: string (real path); createdAt; files: { path; blob; raw; size; digest }[]; absent: string[] }`.
- **Run folder**: `<root>/<runId>/m.bin`, `<n>.bin`.

## Success Criteria

- **SC-001**: With the default policy, zero bytes are written under `<globalStorage>/snapshots` across the whole test suite's Simulation deployments.
- **SC-002**: Altering any single byte of a stored object makes reading fail in 100% of the tamper tests.
- **SC-003**: A capture failure leads to zero filestore writes in Simulation and loopback tests.
- **SC-004**: An exported report contains none of the seven redacted values of the fixture.
- **SC-005**: A marker string in a captured body occurs in no state value, log line or exported report (100% of the marker tests).
- **SC-006**: A symlinked store root, run folder or body is refused in 100% of the link tests (POSIX; a junction on Windows).

## The ADR (to be written verbatim as `docs/adr/2026-12-17-opt-in-snapshots-and-controlled-restore.md`)

```markdown
# Opt-in snapshots and controlled restore

Date: 2026-12-17. Amends the "Not planned" line of `specs/README.md` (rollback). Keeps constitution IV.

## Decision

- FioriOps may keep copies of the SAP files a deployment overwrites, only after the user opts in with Configure Recovery Snapshots. The default is metadata only: digests, no content.
- Copies are SAP's previous versions, stored outside the project and Git in the extension's global storage, encrypted with AES-256-GCM, key in VS Code secret storage, with a byte quota, a retention period and a delete-all control. They are never stored in workspace or global state, logs, settings or exports. In a remote window they are off until the user approves storage on that host.
- A restore (spec 044) is a new, confirmed, verified forward deployment of earlier content. It never deletes a file on SAP, never releases a transport request, never overwrites a change made after the run it reverses, and is never called a rollback or transaction.
- Automatic or transactional rollback stays not planned.

## Why

- After a wrong deployment the earlier SAP version exists nowhere; redeploying an old checkout is guesswork when SAP held a teammate's change.
- Encryption with a key outside the storage folder keeps copies unreadable if the folder is copied, synced or backed up.

## Rejected

- **Store copies in workspace state.** State is not built for megabytes and is easy to export by accident.
- **Store copies in the project folder.** They would end up in Git.
- **Always on.** Keeping SAP source on every developer machine is a decision for the user, not a default.
- **Delete files the reversed run created.** Constitution IV; they are listed for a manual decision instead.
```

## Proposed Architecture

```text
extension.ts ── Ctx.storage = { dir: globalStorageUri.fsPath, remote: env.remoteName }
             └─ commands fdm.snapshots → snapshots.configure(c); fdm.exportReport → snapshots.exportReport(c, row)

deployment.ts upload():  chooseWriter (confirm) ─► newJournal (schema 2, files, created)
                         ─► capture(x, j)  [src/snapshots.ts]
                               policy? metadata → {state:"off",reason:"policy"}
                               remote not approved → {state:"off",reason:"remote"}
                               openStore → purge → read prior bodies (repo reader) → check digest
                               → quota → seal each → write <runId>.tmp → rename → {state:"complete"}
                         ─► record (unchanged loop)
```

`src/snapshots.ts` is headless (Node `crypto`, `fs`, `path` only) and receives a reader function `(name) => Promise<Buffer | undefined>`: `readFile(live.client, bsp, name)` from `src/filestore.ts` for live runs, `sim.body(name)` for Simulation. It never imports `vscode`, `./session` or `./sap`.

## Alternatives Considered

- **VS Code setting (`fioriops.snapshots`) for the policy.** Rejected: workspace settings are project-controlled (a cloned repository could switch content retention on), and Settings Sync would carry it to other machines.
- **Per-workspace storage (`ExtensionContext.storageUri`).** Rejected: it is undefined without an open folder and would let history trimming in one workspace decide; the brief and roadmap name global storage, and TTL plus quota bound it globally.
- **Plaintext copies relying on disk encryption.** Rejected: the roadmap forbids assuming the storage folder is encrypted; backups and sync tools copy profile folders.
- **One file per path named by its hash.** Rejected: names are guessable from known paths; numbered entries inside an encrypted manifest reveal nothing but counts and sizes.
- **Capture from the planning inventory reads.** Rejected: `inventory()` keeps digests only, and keeping every body of every planned run in memory until consent would hold the whole BSP; capturing after consent reads only what will be overwritten.
- **Continue without a snapshot when capture fails.** Rejected: the user was promised coverage; FR-007 stops instead and the user changes the policy explicitly.

## Risks & Mitigations

- **Extra reads per deployment** (one GET per overwritten file): only with content mode; documented in the confirmation text ("Copies of N files on SAP are stored first.").
- **Key loss** makes copies unreadable: stated at opt-in; on a new key old folders are removed.
- **Disk use**: quota and TTL; Delete all.
- **Data exposure through the report**: redaction is fixed and tested; bodies are never part of it.
- **Function length**: `record()` is 107 lines and stays untouched except the trimming call; capture is a new function in `src/snapshots.ts`; `upload()` gains three lines.

## Open Decisions

1. **Defaults** for quota and retention. Options: 64/256/1024 MiB and 7/30/90 days. Recommended default: 256 MiB, 30 days (preselected in the pickers).
2. **Remote windows**. Options: (a) off until approved per host name; (b) always off. Recommended default: (a).
3. **Simulation content**. Options: (a) capture simulated bodies like SAP's; (b) never capture in Simulation. Recommended default: (a), so restore can be drilled in Simulation (spec 044, spec 047).

## Assumptions

- Spec 025 adds per-file consent (`approved`) for retries; `files` here is a separate record of every upload and does not change retry decisions. Re-verify after spec 025 that the two field names do not collide.
- Spec 024 adds `journal?: string` to `Row` for pinned actions; this spec uses the same field on History rows. Re-verify after spec 024; if it is absent, add it as specified in Phase 4.
- Spec 041 has landed (`src/preflight.ts`); Phase 3 replaces its Recovery rule.

## Source Traceability

Sources: **Roadmap** = owner's review and plan to 1.0 (`FioriOps.md`, job 070-A and the sections that apply to every job); **Exec plan** = zero-rework execution plan (guardrails §1, release table §4); **Probes** = additional review test scripts (Script 7 and the per-job command sequence). Status: **Covered** (already in this spec), **Fixed** (added by the source audit; the new item is named), **Departs** (deliberate, with the reason). Nothing is left open.

| Source                                   | Item                                                                                                                                                                                                                                                                                                                                                 | Spec ref                                                                                                               | Status  | Note                                                                                                                                                                                      |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Roadmap · 070-A                          | Record an ADR for controlled restoration and update the old roadmap exclusion in `specs/README.md`; keep the prohibition on remote deletion                                                                                                                                                                                                          | FR-001; ADR text; Phase 5 step 1                                                                                       | Covered |                                                                                                                                                                                           |
| Roadmap · 070-A                          | History keeps up to 100 run entries; source retention is a separate decision                                                                                                                                                                                                                                                                         | Problem Statement; FR-002, FR-003                                                                                      | Covered |                                                                                                                                                                                           |
| Roadmap · 070-A                          | Default metadata only; explicit opt-in; approved local storage outside the project and Git                                                                                                                                                                                                                                                           | FR-002, FR-003; US1, US2                                                                                               | Covered |                                                                                                                                                                                           |
| Roadmap · 070-A                          | Show the physical storage location, retention period, byte quota and deletion control                                                                                                                                                                                                                                                                | US2 modal; Phase 4 step 3                                                                                              | Covered |                                                                                                                                                                                           |
| Roadmap · 070-A                          | Remote extension host: content retention off unless the storage boundary is approved                                                                                                                                                                                                                                                                 | FR-011; US2.2, US3.5                                                                                                   | Covered |                                                                                                                                                                                           |
| Roadmap · 070-A                          | Do not infer that the extension storage directory is encrypted                                                                                                                                                                                                                                                                                       | Goals (AES-256-GCM); Alternatives (no plaintext)                                                                       | Covered |                                                                                                                                                                                           |
| Roadmap · 070-A                          | `src/snapshots.ts`: versioning, scoped manifests, restrictive permissions, quotas, integrity, atomic writes, purge, expiry                                                                                                                                                                                                                           | FR-005, FR-006, FR-009, FR-010; US4                                                                                    | Covered |                                                                                                                                                                                           |
| Roadmap · 070-A                          | Authenticated encryption with reviewed Node crypto; keys in SecretStorage                                                                                                                                                                                                                                                                            | FR-004, FR-005                                                                                                         | Covered |                                                                                                                                                                                           |
| Roadmap · 070-A                          | Never store source in workspace state, logs, sync settings or exports                                                                                                                                                                                                                                                                                | FR-002; Non-Goals (no sync); Edge Cases (marker); SC-005                                                               | Fixed   | Marker test added                                                                                                                                                                         |
| Roadmap · 070-A                          | Refuse untrusted paths, links and cross-target reads                                                                                                                                                                                                                                                                                                 | FR-019; Edge Cases; SC-006                                                                                             | Fixed   | `lstat` link refusal, `safe()` on manifest paths, target check in `read()`                                                                                                                |
| Roadmap · 070-A                          | Lost keys or failed integrity checks disable restoration                                                                                                                                                                                                                                                                                             | US4.4, US4.5; FR-009                                                                                                   | Covered |                                                                                                                                                                                           |
| Roadmap · 070-A                          | After consent, before the first write, read every affected prior file and check it against the approved plan                                                                                                                                                                                                                                         | FR-007; US3.1, US3.2                                                                                                   | Covered |                                                                                                                                                                                           |
| Roadmap · 070-A                          | Raw SHA-256 for integrity alongside the CRLF-normalising comparison digest                                                                                                                                                                                                                                                                           | FR-008; US3.6; test "raw and normalised digests"                                                                       | Covered |                                                                                                                                                                                           |
| Roadmap · 070-A                          | Record absence explicitly for creates                                                                                                                                                                                                                                                                                                                | FR-008 (`absent`); test "creates are recorded as absent"                                                               | Covered |                                                                                                                                                                                           |
| Roadmap · 070-A                          | Requested snapshot cannot complete: stop before mutation and offer recovery options; never proceed silently                                                                                                                                                                                                                                          | US3.3, US3.4; Phase 3 step 2 (Configure button); SC-003                                                                | Covered |                                                                                                                                                                                           |
| Roadmap · 070-A                          | Journal: schema version, run ID, parent run, target identity, source mode, Git revision, time, request                                                                                                                                                                                                                                               | FR-012; Key Entities                                                                                                   | Covered | `id`, `target`, `source`, `git`, `start`/`end` exist on `Entry` today                                                                                                                     |
| Roadmap · 070-A                          | Journal: per-file before, intended and observed digests                                                                                                                                                                                                                                                                                              | FR-018; Key Entities; US5.4                                                                                            | Fixed   | `observed` set by `deploy()` after readback                                                                                                                                               |
| Roadmap · 070-A                          | Journal: snapshot references, completion, failure and uncertainty                                                                                                                                                                                                                                                                                    | FR-012 (`snapshot`); existing `completed`/`failed`/`uncertain`                                                         | Covered |                                                                                                                                                                                           |
| Roadmap · 070-A                          | Track BSP and folder creation, CTS and index outcomes separately                                                                                                                                                                                                                                                                                     | FR-012 (`bspCreated`); FR-018 (`folders`, `requestCreated`); spec 045 (`index`)                                        | Fixed   |                                                                                                                                                                                           |
| Roadmap · 070-A                          | Preserve uncertain records across restart and history trimming                                                                                                                                                                                                                                                                                       | FR-013; US5.3                                                                                                          | Fixed   | Cap of 20 removed: every unresolved entry is kept                                                                                                                                         |
| Roadmap · 070-A                          | Old entries remain readable with "No recovery content"                                                                                                                                                                                                                                                                                               | US5.2; test "a 0.3.4 entry reads as before"                                                                            | Fixed   | Test added                                                                                                                                                                                |
| Roadmap · 070-A                          | History: Compare Versions; content comparisons only where both bodies exist, otherwise metadata                                                                                                                                                                                                                                                      | US6; FR-017; test "Compare Versions shows content only where both bodies exist"                                        | Fixed   | Moved here from spec 044's Open Decision 1                                                                                                                                                |
| Roadmap · 070-A                          | History: Restore Previous Version                                                                                                                                                                                                                                                                                                                    | Spec 044                                                                                                               | Covered | Separate job 070-B                                                                                                                                                                        |
| Roadmap · 070-A                          | History: Export Deployment Report as redacted Markdown or JSON, locally, after preview; omit secrets, bodies, hostnames, usernames, absolute paths, sensitive identifiers by default                                                                                                                                                                 | US7; FR-014; SC-004                                                                                                    | Fixed   | Markdown and the preview modal added                                                                                                                                                      |
| Roadmap · 050-C                          | Content store under the policy of 070-A; keep pre-deployment recovery copies distinct from merge bases                                                                                                                                                                                                                                               | Non-Goals                                                                                                              | Fixed   | Relation stated                                                                                                                                                                           |
| Exec plan §4 · 0.7.0                     | ADR amending `specs/README.md` while keeping constitution IV                                                                                                                                                                                                                                                                                         | FR-001                                                                                                                 | Covered |                                                                                                                                                                                           |
| Exec plan §4 · 0.7.0                     | Default off; `globalStorageUri`; `0o700`/`0o600`; quota and TTL purge; `aes-256-gcm`; key in SecretStorage; off on remote hosts unless approved                                                                                                                                                                                                      | FR-003–FR-006, FR-010, FR-011; US4.3                                                                                   | Covered |                                                                                                                                                                                           |
| Exec plan §4 · 0.7.0                     | Store both raw SHA-256 (integrity) and CRLF-normalised digest (comparison)                                                                                                                                                                                                                                                                           | FR-008                                                                                                                 | Covered |                                                                                                                                                                                           |
| Roadmap · Verification table             | New services: content retention, journal migration and export redaction suites                                                                                                                                                                                                                                                                       | `test/snapshots.test.cjs`; commands tests                                                                              | Covered |                                                                                                                                                                                           |
| Roadmap · Engineering rules              | Read constitution, ADRs, `specs/README.md`, `factory/README.md`, `factory/config.json`; one worktree job at a time; intake, build, gate, review and decision under `factory/jobs/<job>/`; UI and security reviews routed; three-round limit; short commits; unreleased changelog                                                                     | Acceptance gate steps 5, 8                                                                                             | Fixed   | Gate section added                                                                                                                                                                        |
| Roadmap · Engineering rules              | `vscode` only in `src/extension.ts`; interactions through `src/ui.ts`; decisions in the headless engine tested against `out/*.js` with `node:test`; no runtime npm dependency; existing `fdm.*` commands, workspace trust, source and build modes and settings stay compatible                                                                       | `src/snapshots.ts` imports (Phase 1 step 3); `Ui` only                                                                 | Covered |                                                                                                                                                                                           |
| Roadmap · Engineering rules              | SecretStorage only; HTTPS, certificate, origin and path checks, bounded reads, CSRF, safe file names; `Shown`/`ensure()` for reviewed messages, `message()`/`plain()` for session and SAP text; no raw server text, arbitrary URLs, credential-bearing fixtures or telemetry                                                                         | FR-004, FR-005, FR-019; US7 redaction                                                                                  | Covered |                                                                                                                                                                                           |
| Roadmap · Engineering rules              | Preview, compare, baseline adoption and health checks cause zero SAP mutations; mutations counted by operation; explicit consent per mutation; never delete on SAP, release, deploy on save, silently switch target or blindly retry an ambiguous write                                                                                              | Capture adds only GETs after consent (Risks); zero writes on a refused capture (SC-003)                                | Covered |                                                                                                                                                                                           |
| Roadmap · Engineering rules              | Real ETags, conditional creation, `corrNr`, per-file readback, final inventory, write-ahead journal; never wildcard `If-Match`; a failed verification stays unresolved; build, diff and snapshot logic agree about what was compared                                                                                                                 | FR-007 (plan digest check before the first write); FR-018 (readback digest)                                            | Covered |                                                                                                                                                                                           |
| Roadmap · Engineering rules              | Exclude AI chat, generated commit messages, standalone apps, dashboards duplicating native views, unrelated platform expansion; spec 008 out                                                                                                                                                                                                         | Non-Goals; scope                                                                                                       | Covered | Nothing of the kind is added                                                                                                                                                              |
| Roadmap · Verification and handoff       | `npm ci --ignore-scripts`, `npm run build`, focused `node --test`, `bash factory/checks.sh`; golden traces reviewed line by line, never overwritten to turn a test green; packaged behaviour with `npm run package`, `npx vsce ls --no-dependencies`, clean profile; missing host or system recorded as pending; loopback never replaces a live pass | Acceptance gate steps 2, 6, 7                                                                                          | Fixed   | Gate section added                                                                                                                                                                        |
| Roadmap · Verification and handoff       | Seven-line handoff report; definition of done (reproducible behaviour, every write explained, unverified results identified, safe recovery)                                                                                                                                                                                                          | Acceptance gate step 8                                                                                                 | Fixed   | Gate section added                                                                                                                                                                        |
| Roadmap · Verification table             | New services: content retention, journal migration, export redaction                                                                                                                                                                                                                                                                                 | `test/snapshots.test.cjs`, `test/commands.test.cjs`, `test/live.test.cjs`                                              | Covered |                                                                                                                                                                                           |
| Exec plan §1.1, §5 rule 1                | Function-length headroom: extract first (traces byte-identical) before adding lines to a function of 120 lines or more (`planStage` 150, `chooseApp` 142, `prepare` 140, `activate` 139, `chooseRequest` 125, `planRows` 130); target ≤ 120                                                                                                          | Acceptance gate step 1; Phase 3 step 5 (`startUp()` extraction from `activate()`); `record()` 107 gains two lines      | Fixed   | Extraction from `activate()` (139) made mandatory before any added line                                                                                                                   |
| Exec plan §1.2 rule 1 (SA-07)            | Never `require()` a workspace package (`js-yaml`, `@ui5/*`) in the extension host; project inspection only in a bounded child process                                                                                                                                                                                                                | No project package is loaded by this job                                                                               | Covered |                                                                                                                                                                                           |
| Exec plan §1.2 rule 2                    | Raw SHA-256 plus byte length for local-change guards, build reuse and snapshot integrity; CRLF-normalised `digest()` only for SAP text comparison                                                                                                                                                                                                    | FR-008, FR-009 (raw SHA-256 and size for integrity; `digest()` for comparison)                                         | Covered |                                                                                                                                                                                           |
| Exec plan §1.2 rule 3                    | Coupled files: `CHANGELOG.md` (Unreleased), `README.md`, `USER-GUIDE.md`, `TROUBLESHOOTING.md`, `SECURITY.md`, `ARCHITECTURE.md`, `PUBLISHING.md`; `close-transport-gate.patch` checked in the same commit whenever `README.md`, `package.json`, `src/cts.ts` or `test/sap.test.cjs` changes                                                         | Acceptance gate step 4; FR-016; Phase 5                                                                                | Fixed   | Patch check widened from README-only to all four files                                                                                                                                    |
| Exec plan §1.2 rule 4                    | Protected files (`factory/checks.sh`, `factory/config.json`, `.specify/memory/constitution.md`) unchanged without an owner decision and ADR; no push, publish or merge to `main`                                                                                                                                                                     | Acceptance gate step 5                                                                                                 | Fixed   |                                                                                                                                                                                           |
| Exec plan §1.2 rule 5                    | `Shown` only for reviewed messages with validated or `printable()`/`plain()` values; `check()` for invariants; no raw `error.message` in `Shown`                                                                                                                                                                                                     | Requirements (message texts); Acceptance gate step 6 (Script 7)                                                        | Covered |                                                                                                                                                                                           |
| Exec plan §1.2 rule 6                    | Test secrets from `crypto.randomUUID()`; canonical paths with `fs.realpathSync.native`; `--sync=off` kept in `test/run.cjs`                                                                                                                                                                                                                          | Acceptance gate step 3                                                                                                 | Fixed   |                                                                                                                                                                                           |
| Exec plan §1.2 rule 7                    | Failing-first test recorded red before `src/` changes; never `UPDATE_TRACES=1` to silence a diff; `git diff test/traces/` read line by line                                                                                                                                                                                                          | Test Plan (failing first); Acceptance gate step 2                                                                      | Covered |                                                                                                                                                                                           |
| Exec plan §1.2 rule 8                    | Owner-reported DEV, loopback mock, Simulation and release-qualified evidence kept apart in prose, tables and labels                                                                                                                                                                                                                                  | FR-016 docs; no live claim (Simulation and loopback only)                                                              | Covered |                                                                                                                                                                                           |
| Exec plan §4 · 0.7.0                     | `src/snapshots.ts` encrypted, scoped local store                                                                                                                                                                                                                                                                                                     | Target Scope                                                                                                           | Covered |                                                                                                                                                                                           |
| Probes · Script 7                        | `review-zero-rework-gate.cjs --assert` passes: zero runtime dependencies, no function over 150 lines (no function of this job's diff in the 135–150 warning band), `vscode` import boundary, `plain()` sanitisation, no raw `e.message` in `Shown`, patch applies, test hygiene, R8 documentation honesty                                            | Acceptance gate step 6                                                                                                 | Fixed   | Acceptance criterion for this job                                                                                                                                                         |
| Probes · per-job sequence                | Run `bash factory/checks.sh`, then the meta-gate, then job probes with `--assert`; probes stay outside tracked commits (`$PROBES`, for example `${TMPDIR:-/tmp}/fdm-probes/`) until promoted into `test/*.test.cjs`                                                                                                                                  | Acceptance gate step 6                                                                                                 | Fixed   | No job-specific probe exists for 070-A; regression gates: `review-retry-pinning.cjs`, `review-status-handoff.cjs` with `--assert` (the `Entry` extension must not change retry or status) |
| Roadmap · How to measure a 10/10 product | Actionable failures 100%: every tested failure names the failed operation, safe target, known effects, uncertain work and a next action                                                                                                                                                                                                              | US3.2–US3.4 texts say what stopped, that nothing was uploaded, and offer Configure Recovery Snapshots or Preview again | Covered |                                                                                                                                                                                           |
| Roadmap · Proposed release order         | 0.7.0 exit: a recovery drill preserves later edits and explains manual steps (store half)                                                                                                                                                                                                                                                            | Spec 044 drills use this store; Open Decision 3 (Simulation capture)                                                   | Covered |                                                                                                                                                                                           |

## Detailed Implementation Plan

### Target Scope & File Boundary

Created:

- `src/snapshots.ts`
- `test/snapshots.test.cjs`
- `docs/adr/2026-12-17-opt-in-snapshots-and-controlled-restore.md`

Modified:

- `src/deployment.ts` (`Entry`, `Ctx`, `newJournal()`, `upload()`, `record()` trimming call, `chooseWriter()` readiness evidence)
- `src/preflight.ts` (Recovery rule; `Evidence.recovery`)
- `src/extension.ts` (`Ctx.storage`, two dispatch entries, History row `context` and `journal`, purge at activation, tooltip "No recovery content")
- `src/flow.ts` (only if spec 024 did not add `journal?: string` to `Row`)
- `package.json` (commands `fdm.snapshots` "Configure Recovery Snapshots", `fdm.exportReport` "Export Deployment Report"; menu `view/item/context` entry for `fdm.exportReport` with `when: "view == fdm3 && viewItem == run"`)
- `test/commands.test.cjs`, `test/live.test.cjs`, `test/preflight.test.cjs`, `test/package.test.cjs` (purity test for `src/snapshots.ts`), `test/vscode-fake.cjs` (`env.remoteName` settable; `ctx.globalStorageUri` already exists)
- `specs/README.md` ("Not planned" line), `SECURITY.md`, `USER-GUIDE.md`, `README.md`, `TROUBLESHOOTING.md`, `ARCHITECTURE.md`, `CHANGELOG.md`
- `specs/020-reliability-0.3.3/close-transport-gate.patch` (only if `git apply --check` fails after the README change)

No golden trace changes: the default policy adds no request, row or message. If one changes, stop and fix the code.

### Phase 1 — Store module (pure of the flow; build green)

1. Write `test/snapshots.test.cjs` (Test Plan, first block); confirm it fails.
2. Create `src/snapshots.ts`:
   - Constants: `POLICY_KEY = "snapshotPolicy"`, `KEY_SECRET = "fioriops.snapshots.key.v1"`, `MAGIC = Buffer.from("FOS1")`, `QUOTAS = [64, 256, 1024]`, `DAYS = [7, 30, 90]`, `YOUNG_MS = 10 * 60 * 1000`.
   - `export type Policy = { mode: "metadata" | "content"; quotaMiB: number; days: number; remote?: string }`; `export const policyOf = (g: Store) => g.get<Policy>(POLICY_KEY) ?? { mode: "metadata", quotaMiB: 256, days: 30 }` (type `Store` from `./ui`).
   - `export function seal(key: Buffer, aad: string, plain: Buffer): Buffer` with `createCipheriv("aes-256-gcm", key, iv)`, `setAAD(Buffer.from(aad))`; output `MAGIC ‖ iv ‖ tag ‖ ct`.
   - `export function unseal(key, aad, sealed): Buffer` checks magic and length ≥ 32, `setAuthTag`, throws `Shown("Recovery content damaged")` (via `ensure`) on any failure (catch the decipher error, never expose its text).
   - `export async function keyOf(secrets: Secrets, create: boolean): Promise<{ key: Buffer; created: boolean } | undefined>`: read `KEY_SECRET`; valid when base64 decodes to 32 bytes; else when `create`, generate, `store`, return `created: true`.
   - `export class SnapshotStore { constructor(readonly root: string, private key: Buffer) }` with:
     - `static async open(dir: string, secrets: Secrets, create: boolean)`: `root = join(dir, "snapshots", "v1")`; `mkdir(root, { recursive: true, mode: 0o700 })`; `keyOf`; when `created`, remove every entry of `root` (`rm(..., { recursive: true, force: true })`) and return `{ store, cleared: n }`; returns `undefined` when no key and `!create`.
     - `async purge(p: Policy, now: number, need = 0)`: list `root`; for each dir entry `stat`; remove `.tmp` folders with `mtime < now - YOUNG_MS`; remove folders with `mtime < now - p.days * 864e5`; then while `used + need > p.quotaMiB * 2**20`, remove the oldest folder with `mtime < now - YOUNG_MS`; return `{ used, free }`.
     - `async write(runId: string, m: Manifest, bodies: Buffer[])`: `tmp = join(root, runId + ".tmp")`, `mkdir(tmp, { mode: 0o700 })`; each body `i` → `writeFile(join(tmp, i + ".bin"), seal(key, "FOS1|" + runId + "|" + i, body), { mode: 0o600, flag: "wx" })`; manifest JSON → `m.bin` with entry `m`; `rename(tmp, join(root, runId))`; return total bytes.
     - `async read(runId: string)`: reads and unseals `m.bin`, returns `{ manifest, body(path) }` where `body` unseals `<blob>.bin` and checks `raw`, `size`, `digest` (`hash`, `digest` from `./build`), throwing `Shown("Recovery content damaged")` on mismatch. `runId` must match `/^[0-9a-f-]{36}$/` (`check`).
     - `async clear()`: removes every entry under `root`, returns count.
   - `export async function capture(o: { policy: Policy; remote?: string; dir?: string; secrets: Secrets; runId: string; target: { system: string; client: string; bsp: string; pkg: string }; root: string; upload: string[]; remote: Index; read: (n: string) => Promise<Buffer | undefined>; now: number; log: (s: string) => void })` returning `Entry["snapshot"]`:
     1. `policy.mode !== "content"` → `{ state: "off", reason: "policy" }`.
     2. `o.remote && o.remote !== policy.remote` → `{ state: "off", reason: "remote" }`.
     3. `ensure(o.dir, STORE_FAILED)`; `open(dir, secrets, true)` inside try → on error `throw new Shown(STORE_FAILED)`; log cleared count when `cleared`.
     4. For each `n` of `upload` with `Object.hasOwn(remote, n)`: `b = await read(n).catch(() => undefined)`; `ensure(b, UNREADABLE(n))` with `UNREADABLE = (n) => "The previous version of " + printable(n) + " could not be read for the recovery snapshot. Nothing was uploaded."`; `ensure(digest(b) === remote[n], "SAP changed since the preview (" + printable(n) + "). Nothing was uploaded. Preview again.")`; push `{ path: n, blob: i, raw: hash(b), size: b.length, digest: remote[n] }`. Paths without a remote entry go to `absent`.
     5. `need = sum(size) + 4096`; `{ free } = await store.purge(policy, now, need)`; `ensure(need <= free + 0, quota text)` where quota text = "The recovery snapshot does not fit the quota (" + ceil MiB needed + " MiB needed, " + floor MiB free + " MiB free). Nothing was uploaded."
     6. `bytes = await store.write(runId, manifest, bodies)` in try; on error remove `<runId>.tmp` and throw `Shown(STORE_FAILED)`.
     7. Return `{ state: "complete", run: runId, bytes }`.
        `STORE_FAILED = "The recovery snapshot could not be stored. Nothing was uploaded."`
   - `export function redact(e: Entry): object` per User Story 7: copy `mode, source, result, start, end, planned, completed, failed, uncertain, files, created, bspCreated, schema`, `snapshot.state`; `target` → `{ system: "<system>", client: "<client>", user: "<user>", bsp: "<bsp>", pkg: "<package>", request: e.target.request ? "<request>" : "" }`; `root` → `"<project>"`; `git` → commit part kept only when it matches `/^[0-9a-f]{40}$/`, branch replaced by `<branch>`.
3. `test/package.test.cjs`: "src/snapshots.ts reaches SAP only through the reader it is given": its imports are only from `node:crypto`, `node:fs/promises`, `node:path`, `./build`, `./core` (types), `./names`, `./ui`, `./connections` (type `Secrets`, `import type`), `./deployment` (type `Entry`, `import type`); no other import specifier is allowed.
4. `npm run build && node --test test/snapshots.test.cjs test/package.test.cjs` green.

### Phase 2 — Journal schema and trimming (re-verify after specs 024 and 025, which extend `Entry`)

1. `Entry` gains the Key Entities fields. `deploy()` in `src/core.ts` (75 lines) sets `j.files[n].observed` where it pushes to `completed` or records a failure (two lines; `Journal` gains the optional `files` field so `core.ts` needs no import from `deployment.ts`). `record()` sets `requestCreated: x.tx.made === target.request` (one line). `newJournal()` sets `folders` = parent folders of `created` paths with no remote entry below them, `schema: 2`, `files: Object.fromEntries(p.upload.map(n => [n, { before: Object.hasOwn(x.remoteIndex, n) ? x.remoteIndex[n] : null, intended: p.next.index[n] }]))`, `created: p.upload.filter(n => !Object.hasOwn(x.remoteIndex, n))`, `bspCreated: x.fresh` (`JournalIn` gains `"fresh"`).
2. Add `export function trim(list: Entry[])` in `src/deployment.ts` next to `history`: `[...list.slice(0, 100), ...list.slice(100).filter(e => e.result === "Interrupted" || e.result === "Cancelled" || e.uncertain.length)]`; `record()`'s `save()` uses `trim([...])` instead of `.slice(0, 100)`.
3. Tests (Phase 2 block) green; `npm test` green, traces unchanged.

### Phase 3 — Capture in the flow and the Recovery check

1. `Ctx` gains `storage?: { dir: string; remote?: string }`. `src/extension.ts` sets `storage: { dir: ctx.globalStorageUri.fsPath, remote: v.env.remoteName }` in `cx`.
2. `upload()` in `src/deployment.ts`: after `const j = await newJournal(x);` add
   `j.snapshot = await capture({ policy: policyOf(x.c.g), remote: x.c.storage?.remote, dir: x.c.storage?.dir, secrets: x.c.secrets, runId: j.id, target: x.target, root: x.canon, upload: x.p.upload, remote: x.remoteIndex, read: x.live ? (n) => readFile(x.live!.client, x.bsp, n).then((r) => r.body) : async (n) => x.sim!.body(n), now: Date.now(), log: (s) => x.c.ui.log(s) });`
   The capture throws before `record()`, so no history entry exists for a refused run and the existing `finally` reports an unused transport request. A `Shown` capture error also gets a notification button: wrap the call in try/catch, on `Shown` call `x.c.ui.notify("warn", plain message, { label: "Configure Recovery Snapshots", command: "fdm.snapshots" })` and rethrow `cancel` (the user was told; `failure()` shows nothing for `cancel`).
   Import `readFile` from `./filestore` and `capture, policyOf` from `./snapshots`.
3. `chooseWriter()`: before evaluating readiness, when `policyOf(g).mode === "content"` and the remote check passes, `const opened = await SnapshotStore.open(dir, secrets, true).then(() => true, () => false)`; pass `recovery: { policy: mode, remoteOff, usable: opened, copies: count of upload present remotely, creates: count absent }` in the evidence. Add "\n\nCopies of N files on SAP are stored first." to the detail when content mode applies.
4. `src/preflight.ts`: `Evidence` gains `recovery?: { policy: "metadata" | "content"; remoteOff: boolean; usable?: boolean; copies: number; creates: number }`; the `recovery` result follows the Recovery check table (missing `recovery` = metadata). Update `test/preflight.test.cjs` "recovery is not applicable" to the four rows.
5. Activation (`activate()` is 139 lines; exec plan §1.1): first, in its own behaviour-preserving commit with traces unchanged, extract the start-up housekeeping of `activate()` (the `dropOldHandoffs(g)` call and what logs its result) into `function startUp(cx: Ctx, g: v.Memento)`, so `activate()` drops below 130 lines; then add `void purgeAtStart(cx)` inside `startUp()`. The `storage` field of step 1 is the only line `activate()` gains = when the policy is content, `SnapshotStore.open(dir, secrets, false)` then `purge(policy, Date.now())`, errors ignored (logged as "Recovery snapshots: cleanup failed").

### Phase 4 — Commands and History rows

1. `package.json`: add the three commands `fdm.snapshots`, `fdm.exportReport`, `fdm.compareVersions` "Compare Versions" (palette-visible) and the History context menu entries (`viewItem == run` for Export and Compare). Do not add `activationEvents`. `package.json` changes, so the patch check of the Acceptance gate applies.
2. `src/extension.ts` `dispatch()`: `snapshots: () => configure(cx)`, `exportReport: () => exportReport(cx, arg)`, `compareVersions: () => compareVersions(cx, arg)`; `dispatch` passes `arg` to these two (change `commands` values to `(arg?: Row) => unknown` and call `commands[op](arg)`).
3. `configure(c)` in `src/snapshots.ts` (it uses only `Ui`): quickPick of three items ("Metadata only (default)", "Keep encrypted copies of overwritten SAP files", "Delete all stored copies now"); for content: quickPick quota (labels "64 MiB", "256 MiB", "1024 MiB", 256 first), quickPick days ("7 days", "30 days", "90 days", 30 first), modal with the text of User Story 2 naming `join(dir, "snapshots", "v1")`, then for a remote window a second modal; `g.update(POLICY_KEY, ...)`. Delete all: modal, then `clear()`, notify "Deleted N stored copies."
4. History rows in `showRows()`: add `context: "run"`, `journal: h.id`, and tooltip line `h.snapshot?.state === "complete" ? "\nRecovery content stored" : "\nNo recovery content"`.
5. `exportReport(c, row)`: entry = `history(c).find(h => h.id === row?.journal)` or a quickPick of entries (label `bsp · result · start`); quickPick format (Markdown, JSON); text = `JSON.stringify(redact(e), null, 2)` or `markdown(redact(e))`; preview modal "Export this report? Included: mode, source, result, times, counts, paths, digests. Replaced: system, user, client, project, BSP, package, request, branch. Left out: file contents." with the first 12 lines of the text as detail and the button **Save**; only then `ui.saveReport("fdm-run-" + start without ":" and "." + ".md" | ".json", text)`, `ui.showDocument(file)`.
6. `compareVersions(c, row)` in `src/snapshots.ts`: entry from `row.journal`; quickPick of `Object.keys(e.files)`; when `e.snapshot.state === "complete"` and the path has a stored body, find the next newer entry with the same `target` (`system`, `client`, `bsp`), `snapshot.state === "complete"` and `files[path].before === e.files[path].intended`; read both bodies (`read(runId, target)`, integrity-checked); text files → `ui.diff(ref, earlier, later, title)` with strings (the `Ref` uses `conn: "snapshot"`, `ts: 0`); binary or a missing body → `ui.showDocument(await ui.saveReport(name, metadataText))` where `metadataText` holds digests, sizes and the reason, never content.
7. README commands table: two rows ("Configure Recovery Snapshots" — "Turns encrypted copies of overwritten SAP files on or off, or deletes them"; "Export Deployment Report" — "Saves a redacted JSON report of one run"). Run `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch`; regenerate the patch only if it fails.

### Phase 5 — Docs and gate

1. Write the ADR file verbatim; change `specs/README.md` "Not planned" to: "rollback (automatic or transactional; a controlled restore is specs 043–044, ADR of 2026-12-17), CI or headless mode (not planned for v1.0); …".
2. `SECURITY.md` "Other": replace "No encrypted source backup or rollback store." with the store description (opt-in, location, AES-256-GCM, key in SecretStorage, quota, TTL, delete, remote rule, Windows ACL note).
3. `USER-GUIDE.md`: new section "Recovery snapshots"; `TROUBLESHOOTING.md`: the three capture refusals; `ARCHITECTURE.md`: State table row "Extension global storage: encrypted recovery snapshots (opt-in)"; module row for `snapshots.ts`; `CHANGELOG.md` Unreleased.
4. `bash factory/checks.sh`.

### Test Plan (failing first)

`test/snapshots.test.cjs`:

- "seal and unseal round-trip" with a random 32-byte key; output starts with `FOS1`, length = 32 + plain length.
- "a flipped byte anywhere fails": for 50 random positions in a sealed buffer, `unseal` throws `Recovery content damaged`.
- "another run or entry cannot open it": unseal with AAD of another run ID or entry throws.
- "metadata policy stores nothing": `capture` with default policy returns `{ state: "off", reason: "policy" }`, the reader is never called, `dir/snapshots` does not exist.
- "remote window without approval": returns `reason: "remote"`.
- "capture checks SAP's bytes against the plan": a reader returning other bytes → throws the "SAP changed since the preview" text; no run folder.
- "raw and normalised digests are both kept": a CRLF body → manifest record `raw === hash(body)`, `size === body.length`, `digest === digest(body)` and `raw !== digest`.
- "creates are recorded as absent".
- "quota: oldest folders go first, young ones stay": three folders with set `mtime`s; `purge` with `need` removes the oldest only; with an impossible need, capture throws the quota text.
- "retention removes old folders and stale .tmp".
- "modes are private" (skipped on win32): folder `0o700`, files `0o600`.
- "a new key removes unreadable folders": delete the secret, `open(..., true)` returns `cleared: n` and the folders are gone.
- "read verifies integrity": change `size` inside a re-sealed manifest → `body()` throws.
- "a symlinked store is refused" (POSIX; junction on win32): store root, run folder and one body as links → capture throws the store text, `read()` throws the damaged text, the link target is untouched (FR-019, SC-006).
- "manifest paths are checked": a re-sealed manifest with `../x.js` or a path not in `files` → `read()` throws.
- "a manifest for another target is refused": `read(runId, otherTarget)` throws (FR-019).
- "redact removes identifiers": fixture entry with `https://sap.example.com:44300`, `DEVELOPER`, `/home/dev/zapp`, `ZAPP`, `ZPKG`, `D01K900123`, `feature/x` → none occurs in `JSON.stringify(redact(e))`.
- Secrets in tests are `crypto.randomUUID()`-derived; temporary folders via `fs.mkdtempSync` and `fs.realpathSync.native`.

`test/commands.test.cjs`:

- "default policy: a Simulation deployment stores nothing": after the existing deploy flow, `<ws>/.global/snapshots` does not exist; entry has `schema: 2`, `files["Component.js"].before === "teammate-1"`, `snapshot.state === "off"`.
- "content policy: overwritten files are copied before the upload": set `snapshotPolicy` in global state; deploy; one run folder with `m.bin` and as many `.bin` bodies as overwritten files that had simulated content; entry `snapshot.state === "complete"`.
- "a missing simulated body stops before any write": remote index entry without body → warning "The previous version of Component.js could not be read for the recovery snapshot. Nothing was uploaded.", `history` unchanged, simulated index unchanged.
- "trimming keeps unresolved runs": seed 105 entries (100 Verified newest, 5 older with one Interrupted) → after a deploy the Interrupted one is still present and the list length is 100 + 1.
- "Export Deployment Report from a History row" writes a file without the fixture identifiers, in JSON and in Markdown; cancelling the preview modal writes nothing.
- "a body never leaves the store": a captured body containing `crypto.randomUUID()` as a marker; after deploy, Compare Versions and Export, the marker occurs in no `ed.ctx.workspaceState`/`globalState` value, no log line, no exported report (SC-005).
- "a 0.3.4 entry reads as before": seed an entry without `schema` → History row as before, tooltip ends "No recovery content"; Compare Versions shows metadata only.
- "Compare Versions shows content only where both bodies exist": two content runs changing `Component.js` → `ed.diffs` holds one diff with both texts; on a metadata-only run → a metadata document, no diff (FR-017).
- "observed digests, folders and request are recorded": a deploy creating `view/New.view.xml` in a new folder → `files[...].observed === intended`, `folders` contains `view`, `requestCreated` false for `$TMP` (FR-018).
- "trimming keeps every unresolved run": seed 130 entries with 25 older Cancelled or Interrupted → all 25 kept (FR-013).

`test/live.test.cjs`:

- "capture reads come after the confirmation and before the first write": loopback incremental with content policy; in the server's request log every `GET .../Component.js` of the capture is after the modal answer and before the first `PUT`.
- "SAP changed between plan and capture": the mock changes `Component.js` after the confirmation → run refused, zero `PUT`/`POST` below the filestore objects path.

`test/preflight.test.cjs`:

- "recovery rule": the four rows of the Recovery check table at both phases.

### Acceptance gate and handoff (every job)

These steps apply to job 070-A in addition to the phases above (roadmap "Engineering rules" and "Verification and handoff"; exec plan §1 and §5; probes "Per-job command sequence").

1. **Length headroom first.** Before the first `src/` edit run `node factory/lengths.cjs 115 || true`. `activate()` (139) is reduced first by the `startUp()` extraction (Phase 3 step 5); `record()` (107), `upload()` (26), `chooseWriter()` (96) and `deploy()` in `src/core.ts` (75) stay ≤ 120.
2. **Failing first.** Each Test Plan case that asserts new behaviour is written, compiled (`npm run build`) and run red for the expected reason before `src/` changes; the red output is kept in `factory/jobs/043-opt-in-snapshots/`. Golden traces are never regenerated in place with `UPDATE_TRACES=1`; every changed line of `git diff test/traces/` is explained in the job record.
3. **Test hygiene.** Secrets in new tests come from `crypto.randomUUID()`; canonical paths use `fs.realpathSync.native`; `--sync=off` stays in `test/run.cjs`.
4. **Coupled files.** `CHANGELOG.md` (Unreleased) and each of `README.md`, `USER-GUIDE.md`, `TROUBLESHOOTING.md`, `SECURITY.md`, `ARCHITECTURE.md`, `PUBLISHING.md` are checked and updated where this job affects them. Whenever `README.md`, `package.json`, `src/cts.ts` or `test/sap.test.cjs` changes, run `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch` and refresh the patch in the same commit if it fails.
5. **Protected files and branch.** `factory/checks.sh`, `factory/config.json` and `.specify/memory/constitution.md` are not edited; check the configured base branch in `factory/config.json` against the checkout; no push, publish or merge to `main`.
6. **Gate.** `npm ci --ignore-scripts`; `npm run build`; `node --test test/snapshots.test.cjs test/preflight.test.cjs test/commands.test.cjs test/live.test.cjs test/package.test.cjs`; `bash factory/checks.sh`; then `node "$PROBES/review-zero-rework-gate.cjs" --assert` (0 failures; no function this job adds or changes in the 135–150 warning band). Job probe: none is defined for 070-A. Regression: `review-retry-pinning.cjs` and `review-status-handoff.cjs` with `--assert`; a probe whose harness no longer matches the code is promoted into `test/*.test.cjs` and the record says so. The probe scripts stay outside tracked commits (`$PROBES`, for example `${TMPDIR:-/tmp}/fdm-probes/`).
7. **Packaged and editor checks.** `npm run package` and `npx vsce ls --no-dependencies`: no new shipped file. `npm run host` with `CODE_BIN` checks the three commands and the History context menu; otherwise recorded as pending.
8. **Record and handoff.** `factory/jobs/043-opt-in-snapshots/` holds intake, build, gate, review (code, security, UI) and decision. The handoff report has seven lines: job and reviewed commit; user-visible outcome; changed files and decisions (with `node factory/lengths.cjs 120` output); acceptance criteria → tests → observed results; SAP mutations and local data retained; skipped checks and evidence still needed; remaining risks and next independent job. Done means a reviewer can reproduce the behaviour, explain every proposed or completed write, identify any unverified result and recover safely within the documented limits.
