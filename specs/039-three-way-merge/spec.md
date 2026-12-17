# Feature Specification: Three-way merge only with real common bytes

**Feature Branch**: `039-three-way-merge`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4, roadmap release 0.5.0, job 050-C: "The current `Base` stores an index, build fingerprint and optional preload digest. A hash cannot reconstruct a merge base." Offer a three-way merge only where the actual common bytes were recorded, in an opt-in content store that follows the rules of roadmap job 070-A (spec 043) (not in VS Code `Memento` state); otherwise fall back to the two-way comparison.

## User Scenarios & Testing

### User Story 1 - Merge a file both sides changed (Priority: P1)

A developer has opted in to keeping common versions. They deployed `controller/Main.controller.js`; since then they changed `onInit` and a teammate changed `onExit` on SAP. Preview lists the file under Conflicts ("changed here and on SAP", spec 037). The developer chooses **Merge with SAP…** on the row. FioriOps opens three editors: Base ↔ Local, Base ↔ SAP, and an editable draft that already contains both changes (they do not overlap). The developer reviews it and clicks **Accept Merge Result**. The draft replaces `webapp/controller/Main.controller.js`; the file's comparison reference becomes the SAP version they reviewed, so the next Preview lists the file as a local change (their edit plus the merge), not as a conflict. Nothing is uploaded.

**Why this priority**: Today the only ways out of a conflict are Pull (loses the local edit) or Full (loses the teammate's edit).

**Independent Test**: Command test in Simulation with the store enabled: deploy, edit locally, change the simulated SAP body, merge, accept; assert the local file holds both changes, zero SAP writes, and the next Preview has the file under Upload with no conflict.

**Acceptance Scenarios**:

1. **Given** stored base bytes whose digest equals the baseline digest, text on all three sides, each at most 1 MiB, **When** Merge with SAP runs, **Then** Base ↔ Local, Base ↔ SAP and the draft open; the draft holds a line merge.
2. **Given** overlapping changes, **Then** the draft contains conflict markers `<<<<<<< Local`, `||||||| Base`, `=======`, `>>>>>>> SAP`, and Accept is refused until none remain.
3. **Given** Accept, **When** the local file and SAP still hold what they held when the merge started, **Then** the draft is written to the local file (same safe write as Pull: no link, mode kept, temporary file then rename), the baseline entry of that path becomes the reviewed SAP digest, the SAP bytes are recorded as common content, and nothing is sent to SAP.
4. **Given** the local file was saved or edited in an editor after the merge started, or SAP changed, **When** Accept runs, **Then** nothing is written, the draft is kept, and the message says which side changed: "SAP changed since the merge started. Your draft is kept: merge again." / "Main.controller.js changed here since the merge started. Your draft is kept: merge again."
5. **Given** Discard, **Then** the draft is deleted and nothing else changes.

---

### User Story 2 - Without real common bytes there is no fake merge (Priority: P1)

A developer has not opted in, or the stored base is missing, expired, damaged or belongs to another target. Merge with SAP is then not offered on the row (the context value lacks `merge`); invoked from the palette it says "No stored common version of Main.controller.js. Showing a two-way comparison." and opens the existing Compare with SAP.

**Why this priority**: A merge against a guessed base (a previous SAP version, a Git commit) silently drops edits.

**Independent Test**: Unit tests of the store (missing, expired, wrong digest, link, other scope) and a command test without the setting.

**Acceptance Scenarios**:

1. **Given** the setting off, **Then** no file is written under the store directory and no row offers Merge.
2. **Given** a stored blob whose raw SHA-256 no longer matches its name, **Then** it is treated as missing and deleted.
3. **Given** a base recorded for client 100, **When** the preview is for client 200 of the same URL, **Then** no base is found.
4. **Given** a binary file, `Component-preload.js`, a deleted side, a file over 1 MiB or build files mode, **Then** Merge is not offered.

---

### User Story 3 - The developer controls what is kept (Priority: P2)

The setting `fdm.keepCommonVersions` (default off, machine scope) turns the store on. **Manage Stored Common Versions…** shows the folder on disk, the space used against the 100 MiB quota, the 90-day retention, and offers **Delete All Stored Versions**. On a remote extension host (`vscode.env.remoteName` set) the store stays off whatever the setting says, and the command says so.

**Why this priority**: Roadmap 070-A requires the storage location, retention, quota and deletion control to be visible.

**Independent Test**: Command test: run the command, check the shown text, choose delete, assert the folder is empty.

**Acceptance Scenarios**:

1. **Given** the setting on, **When** a deployment is verified, a pull writes files, Use SAP Version as Baseline succeeds or an import completes, **Then** the text files involved (not the preload, at most 1 MiB each) are recorded for that target.
2. **Given** the store above quota, **Then** the oldest entries are removed first until it fits; entries older than 90 days are removed at activation and after each record.
3. **Given** Delete All Stored Versions, **Then** the store folder is removed and Merge is no longer offered.

### Edge Cases

- **Base equals SAP or Local**: not a conflict (spec 037 rules); Merge is not offered.
- **Line endings**: all three texts are compared with CRLF normalised to LF (as `digest()` does); the draft uses the local file's line ending (CRLF when every line break of the local file is CRLF, else LF).
- **Byte-order mark**: kept as in the local file.
- **More than 4,000 lines on any side**: no automatic line merge; the draft is the local text, and the message says "Too large for an automatic merge; edit the draft by hand." The two diffs still open.
- **Second edit before deployment**: after Accept the file is a local change; any further edit is an ordinary local change.
- **Cancelled merge** (window closed, extension restarted): drafts older than 7 days are removed at activation; a draft of an earlier session is never accepted (the merge record lives in memory).
- **Remote host**: the store is off; Merge is not offered.
- **Multi-root**: the scope includes the canonical folder path, so two folders never share entries.
- **Package or application changed** (the BSP was moved, or another app was deployed into it): no base (FR-011); Merge is not offered until a new common version is recorded.
- **Baseline older than the store**: two-way comparison only (FR-012).

## Requirements

### Functional Requirements

- **FR-001**: Common bytes MUST be stored only when `fdm.keepCommonVersions` is true and the extension host is local; never in workspace state, global state, settings sync, logs or the project folder.
- **FR-002**: The store MUST live under the extension's global storage folder in `content-v1/`, with folders `0o700` and files `0o600` (POSIX), writes to a temporary name then `rename`, and no link followed (`lstat` before each read).
- **FR-003**: Each entry MUST be content-addressed by the raw SHA-256 of its bytes and listed in a per-scope manifest with the path, the `digest()` value, raw SHA-256, size and record time.
- **FR-004**: The scope key MUST be `hash(JSON.stringify(["content-v1", canonicalRoot, url, client, bsp, source]))`; Simulation uses `url = "SIM"`, `client = "000"`. Baseline keys (`key()` in `src/core.ts`) are not changed by this spec.
- **FR-005**: A base is usable only when the manifest has the path with `digest` equal to the baseline digest of that path, the blob's raw SHA-256 equals its name, and `digest(blob)` equals the baseline digest.
- **FR-006**: Merge MUST be offered only for a conflict of kind `edit-edit` (spec 037) on a text file of at most 1 MiB per side, in source files mode, with a usable base.
- **FR-007**: The draft MUST be an ordinary file under the store's `merge/` folder; Accept MUST re-check the local file (raw SHA-256 and size, and editor state through `Ui.document()`) and re-read SAP before writing; any difference keeps the draft and writes nothing.
- **FR-008**: Accept MUST write only the local file and the baseline entry of that path; it MUST NOT upload, and MUST NOT change other baseline entries.
- **FR-009**: Quota 100 MiB of blobs in total, retention 90 days; both enforced after every record and at activation.
- **FR-010**: Without a usable base, the two-way comparison (spec 003) is used, with the message of User Story 2.
- **FR-011**: Each scope manifest MUST also record the package and the application ID (`sap.app.id` of the manifest) of the target when the entry was recorded. `base()` returns nothing when either differs from the current preview's package or application ID. These two are validated separately from the scope key, so a BSP moved to another package, or holding another application, needs a fresh comparison and gets no merge.
- **FR-012**: Nothing is migrated:
  - Baseline keys (`key()` in `src/core.ts`) are read as today and never erased or rewritten, except the one path entry that Accept sets (FR-008).
  - A baseline recorded before the store was enabled, or before this version, has no common bytes. Its conflicts get the two-way comparison, and content is never reconstructed from a digest.
  - Scopes are new keys (`content-v1`). A later layout reads `content-v1` without erasing it.
- **FR-013**: When Accept is refused because a side changed (User Story 1, scenario 4), the message MUST offer **Merge Again**. It recomputes the merge from the current local and SAP bytes against the same base and opens a new draft. The refused draft is kept until the new merge is accepted or discarded, so the developer can copy from it.
- **FR-014**: No common bytes, draft text or merge record MAY reach workspace state, global state, settings, the log or an export. The log names paths and counts only.

### Key Entities

- **Scope**: the target a common version belongs to (folder, connection URL, client, BSP, source).
- **Manifest entry**: `{ path, digest, sha, size, at }`.
- **Merge record** (memory only): `{ id, root, name, base digest, SAP digest, SAP bytes, local held (sha, size), editor version, draft path, baseline key, the preview's conflicts and SAP preload digest }`.

## Success Criteria

- **SC-001**: A non-overlapping three-way change merges with zero conflict markers; an overlapping one yields exactly one marked block.
- **SC-002**: Zero SAP write requests in every merge test.
- **SC-003**: With the setting off, the store folder does not exist after the full command test suite.
- **SC-004**: `bash factory/checks.sh` passes after every phase.

## Assumptions

- The extension's global storage folder is on the local disk of the machine running a local extension host.
- Text files of a Fiori app are UTF-8 (the existing `isText()` rule); other encodings are treated as binary and not merged.
- Spec 037 provides conflict kinds; until it is built, every conflict of a local text file is a merge candidate when a base exists.

## Problem Statement

`Base` (`src/core.ts`) holds digests only. When both sides changed a file, FioriOps can show Local ↔ SAP but cannot show what each side changed relative to the common version, and cannot combine them. A previous SAP version is not necessarily the common ancestor (a teammate may have deployed several times), and Git `HEAD` is not necessarily what was deployed. Only bytes recorded at a moment when local and SAP were known to agree are a true merge base.

## Goals & Non-Goals

**Goals**: an opt-in store of verified common bytes; a three-way merge with an editable draft; a strict fallback to two-way.

**Non-Goals**:

- Recovery copies before deployment, restore, journal schema, export (roadmap 070-A/070-B). This store holds common bytes only; recovery copies will live elsewhere.
- Encryption of the store (Open Decision D2).
- Merging binary, generated, deleted or oversized files.
- Automatic upload after a merge.
- Migrating baseline keys to a versioned key. Spec 026 keys only its in-memory status by folder, target and source and migrates no baseline key (checked); no spec before 070-A migrates `key()`, so this spec reads baselines as they are (FR-012; flagged to the coordinator).

## Proposed Architecture

```text
src/content.ts   ContentStore (fs only, headless): record, base, get, purge, clear, usage
src/merge.ts     merge3(base, local, sap) -> { text, conflicts }   (pure, line based)
src/rowcommands.ts  mergeRow(c, r), acceptMerge(c, arg), discardMerge(c, arg)
src/deployment.ts   Ctx.content?: ContentStore; Ctx.storage: string; Ctx.merges: Map
                    deployed() / adopt() record; importflow.ts / rowcommands advance() record
src/extension.ts    builds ContentStore from globalStorageUri.fsPath when the setting is on and remoteName is undefined;
                    BASE document scheme; commands fdm.merge, fdm.acceptMerge, fdm.discardMerge, fdm.commonVersions
```

The base side is shown through a third read-only document scheme `fdm-base`, served from the existing in-memory `Cache` like `fdm-sap` and `fdm-local`.

## Alternatives Considered

1. **Keep base bytes in `workspaceState`/`globalState`.** Rejected: the execution plan forbids `Memento` for content; state is synced and size-limited, and constitution V's spirit keeps file content out of state.
2. **Use the SAP version read at the last preview as the base.** Rejected: a previous SAP version is not the common ancestor when SAP changed more than once.
3. **Use Git `HEAD` as the base.** Rejected: `HEAD` may contain commits never deployed or lack the deployed edit; a digest match is possible but rare after both sides changed, and the result would sometimes be a two-way merge in disguise.
4. **VS Code's merge editor.** Rejected for now: VS Code 1.96 (`engines.vscode`) exposes no public merge editor API (`@types/vscode` 1.96 has none); using the internal `_open.mergeEditor` command would break silently between releases. Two base-relative diffs plus an editable draft work with the public API.
5. **Wait for roadmap 070-A's snapshot store.** Kept as Open Decision D1 option (b): no merge in 0.5.0.

## Risks & Mitigations

- **Unencrypted copies of source on disk.** The bytes are the developer's own project files, already on the same disk in plain text; the store adds copies that survive local deletion for up to 90 days. Mitigation: off by default, machine-scope setting (a workspace cannot turn it on), visible location, Delete All, off on remote hosts, `0o600` files.
- **Wrong base.** Mitigation: FR-005's triple check; any doubt falls back to two-way.
- **Lost draft.** Mitigation: the draft is a real file, kept whenever Accept refuses; removed after Accept, Discard or 7 days.
- **Disk use.** Mitigation: content addressing (one copy per distinct content), 100 MiB quota, text only, 1 MiB per file.
- **`activate()` length (139).** Mitigation: phase 0 moves command registration of the new commands into `registerRowCommands()` (spec 038 phase 0; reuse when present).

## Open Decisions

- **D1. Build the minimal store now, or wait for roadmap 070-A (spec 043, release 0.7.0).** (a) Build `src/content.ts` now with an ADR "Common versions are kept only on request, outside the project", designed so spec 043's `src/snapshots.ts` keeps recovery copies beside it (spec 043 states that spec 039 decides its own store and may reuse 043's encryption) (recommended; 050-C cannot be delivered otherwise); (b) wait, and ship 0.5.0 without merge. The plan implements (a). The ADR is written in phase 1 and names the 070-A rules it already meets (opt-in, location shown, retention, quota, deletion control, remote host off, restrictive permissions, integrity, atomic writes, no links) and the one it defers (encryption).
- **D2. Encryption.** Option (a) departs from roadmap 070-A's rule of authenticated encryption with the key in SecretStorage, which execution plan §4 applies to this store; the owner decides in the phase 1 ADR. (a) No encryption in 0.5.0, stated in the setting's description and USER-GUIDE (recommended: the bytes are the user's own local sources; adding AES-GCM with a key in SecretStorage brings key-loss handling that 070-A must design anyway); (b) AES-256-GCM now. The plan implements (a).
- **D3. Owner of versioned target keys.** Spec 026 keys status by folder, target and source; this spec defines a separate content scope and leaves baseline keys alone. The coordinator should confirm that no spec before 070-A migrates `key()`.

## Source Traceability

Sources: **Review** = the 0.3.4 code review and development plan to 1.0 (job 050-C, job 070-A storage rules, engineering rules, verification table); **Plan** = the zero-rework execution plan (§1 guardrails, §4 module map for 0.5.0 and the 070-A rules); **Scripts** = the additional review test scripts (Script 7). Status: Covered, Fixed (added or completed in this revision), Departs (with the reason), N/A.

| Source                            | Item                                                                                                                                                                | Spec ref                                            | Status  | Note                                                                                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Review 050-C                      | A digest cannot reconstruct a merge base                                                                                                                            | Problem Statement, FR-005                           | Covered |                                                                                                                                                                       |
| Review 050-C, Plan §4             | Optional content store under the 070-A policy; never in `Memento`                                                                                                   | FR-001, FR-002, FR-014, D1                          | Covered |                                                                                                                                                                       |
| Review 070-A, Plan §4             | Opt-in, default off; outside workspace and Git; `0o700`/`0o600`; quota; retention; deletion control; off on remote hosts                                            | US3, FR-001, FR-002, FR-009                         | Covered |                                                                                                                                                                       |
| Review 070-A, Plan §4             | Versioning, scoped manifests, integrity, atomic writes, no links, no cross-target reads; raw SHA-256 and normalised digest both stored                              | FR-002 to FR-005, US2                               | Covered |                                                                                                                                                                       |
| Review 070-A, Plan §4             | Authenticated encryption with the key in SecretStorage                                                                                                              | D2                                                  | Departs | Owner decision in the phase 1 ADR: the bytes are the developer's own sources already on the same disk, and key-loss handling is 070-A's design (spec 043)             |
| Review 070-A                      | Never in workspace state, logs, sync settings or exports                                                                                                            | FR-001, FR-014, test                                | Fixed   | Test added; exports named                                                                                                                                             |
| Review 050-C                      | Record verified common bytes on import, confirmed adoption, successful pull, verified deployment                                                                    | US3 scenario 1, phase 2                             | Covered |                                                                                                                                                                       |
| Review 050-C                      | Keep pre-deployment recovery copies distinct                                                                                                                        | Non-Goals                                           | Covered |                                                                                                                                                                       |
| Review 050-C                      | A previous SAP version is not necessarily the common ancestor                                                                                                       | Alternatives 2                                      | Covered |                                                                                                                                                                       |
| Review 050-C                      | Versioned target key: workspace root, resolved connection identity, client, BSP, source mode                                                                        | FR-004                                              | Covered |                                                                                                                                                                       |
| Review 050-C                      | Validate package and app ID separately                                                                                                                              | FR-011, tests                                       | Fixed   |                                                                                                                                                                       |
| Review 050-C                      | Read old keys without erasing them; migrate a hash only when unambiguous; fresh comparison for uncertain legacy scope; never migrate hashes into fictitious content | FR-012, edge case, test                             | Fixed   | Nothing is migrated; old baselines give the two-way comparison. Spec 026 does not own baseline-key migration (checked), so no spec before 070-A migrates `key()` (D3) |
| Review 050-C                      | Three-way view with Base, Local, SAP and an isolated editable result                                                                                                | US1, phase 4                                        | Covered |                                                                                                                                                                       |
| Review 050-C                      | Verify native merge support in VS Code 1.96; otherwise two base-relative diffs and an editable result                                                               | Alternatives 4                                      | Covered | `@types/vscode` 1.96.0 (the `engines` minimum) has no merge editor API (checked)                                                                                      |
| Review 050-C                      | Without trustworthy base bytes, a two-way diff                                                                                                                      | US2, FR-010                                         | Covered |                                                                                                                                                                       |
| Review 050-C                      | No automatic binary, generated, deleted or oversized merge                                                                                                          | US2 scenario 4, FR-006                              | Covered |                                                                                                                                                                       |
| Review 050-C                      | Before accepting, check editor state and re-read SAP; if either changed, preserve the draft and recompute                                                           | FR-007, US1 scenario 4, FR-013                      | Fixed   | Merge Again recomputes; draft kept                                                                                                                                    |
| Review 050-C                      | After the explicit save, the reviewed SAP version is the new reference for that path; merged edits stay a local delta                                               | US1 scenario 3, FR-008                              | Covered |                                                                                                                                                                       |
| Review 050-C                      | Never upload on merge                                                                                                                                               | FR-008, SC-002                                      | Covered |                                                                                                                                                                       |
| Review 050-C                      | Tests: conflict markers, cancellation, missing content, remote drift, second edit before deployment                                                                 | Phase 4 tests                                       | Fixed   | Earlier-session draft and second edit added                                                                                                                           |
| Plan §1.2 rule 1                  | Editor state through `src/ui.ts`                                                                                                                                    | FR-007 (`Ui.document()`)                            | Covered | `Ui.document()` exists after job 023 (checked)                                                                                                                        |
| Plan §1.2 rule 2                  | Raw SHA-256 and byte length for the local-file guard and stored content                                                                                             | FR-003, FR-007                                      | Covered |                                                                                                                                                                       |
| Plan §1.1                         | `activate()` 139/150; `planRows()` 130/150                                                                                                                          | Phase 0                                             | Covered |                                                                                                                                                                       |
| Plan §1.2 rule 3                  | `README.md` and `package.json` change: patch check                                                                                                                  | File boundary                                       | Covered |                                                                                                                                                                       |
| Review engineering rules          | Snapshot logic agrees with diff and build about what was compared                                                                                                   | FR-005 (`digest()` equals the baseline digest)      | Covered |                                                                                                                                                                       |
| Review 10/10 table                | Actionable failures: every refusal names what happened and the next action                                                                                          | US1 scenario 4, phase 4 refusal texts, FR-013       | Covered | Each refusal keeps the draft and says what to do (merge again, save, resolve markers)                                                                                 |
| Plan §1, Review engineering rules | Every-job rules                                                                                                                                                     | Detailed Implementation Plan › Every-job guardrails | Fixed   |                                                                                                                                                                       |
| Scripts, Script 7                 | `review-zero-rework-gate.cjs --assert` passes                                                                                                                       | Every-job guardrails                                | Fixed   |                                                                                                                                                                       |
| Scripts 1 to 6                    | No probe targets 050-C                                                                                                                                              | —                                                   | N/A     |                                                                                                                                                                       |

## Detailed Implementation Plan

### Target Scope & File Boundary

Created:

- `src/content.ts`, `src/merge.ts`
- `test/content.test.cjs`, `test/merge.test.cjs`
- `docs/adr/2026-12-17-common-versions-are-kept-only-on-request.md`

Modified:

- `src/deployment.ts` (`Ctx` fields; `deployed()` and `adopt()` record)
- `src/importflow.ts` (`importApp()` records)
- `src/rowcommands.ts` (`advance()` records; `mergeRow`, `acceptMerge`, `discardMerge`, `commonVersions`)
- `src/pull.ts` (export the existing `held()`; no other change)
- `src/flow.ts` (`fileRow()`/`planRows()` context `merge`)
- `src/diff.ts` (`BASE` scheme constant)
- `src/ui.ts` (`Ui.diff` optional left scheme)
- `src/extension.ts` (store construction, `fdm-base` provider, commands, setting read)
- `package.json` (`contributes.configuration` with `fdm.keepCommonVersions`; commands `fdm.merge` "Merge with SAP…", `fdm.acceptMerge` "Accept Merge Result", `fdm.discardMerge` "Discard Merge", `fdm.commonVersions` "Manage Stored Common Versions…"; menu `view == fdm2 && viewItem =~ / merge/`)
- `test/vscode-fake.cjs` (`workspace.getConfiguration`, `env.remoteName`)
- `test/commands.test.cjs`
- `USER-GUIDE.md`, `SECURITY.md` (local storage section), `ARCHITECTURE.md` (modules; State table row "Extension storage, opt-in"), `CHANGELOG.md` (Unreleased), `README.md` (feature line)

Check after editing `README.md`/`package.json`: `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch`; regenerate the hunk in the same commit if it fails.

### Phase 0 · Extraction

When spec 038 phase 0 is merged, `registerRowCommands()` exists; add the new commands there. Otherwise do spec 038's phase 0 step 1 here first (behaviour-preserving, traces identical).

- `src/flow.ts` `planRows()` is 130 lines. This spec's edits to it rely on spec 037's phase 0 extraction of `fileRow()`; when spec 037 is not merged, do that step first, exactly as spec 037 defines it (behaviour-preserving, traces identical).

### Phase 1 · Content store and ADR

`src/content.ts`:

```ts
export const CONTENT_DIR = "content-v1";
export const QUOTA = 100 * 1024 * 1024,
  DAYS = 90,
  MAX_FILE = 1024 * 1024;
export const scopeKey = (x: {
  root: string;
  url: string;
  client: string;
  bsp: string;
  source: string;
}) =>
  hash(
    JSON.stringify(["content-v1", x.root, x.url, x.client, x.bsp, x.source]),
  );
/** Package and application ID of the target, validated apart from the scope (FR-011). */
export type Meta = { pkg: string; app: string };
export class ContentStore {
  constructor(
    private dir: string,
    private now = () => Date.now(),
  ) {}
  record(
    scope: string,
    files: Iterable<[string, Buffer]>,
    meta: Meta,
  ): Promise<void>;
  base(
    scope: string,
    path: string,
    want: string,
    meta: Meta,
  ): Promise<Buffer | undefined>;
  get(scope: string, want: string, meta: Meta): Promise<Buffer | undefined>; // any path, used by spec 040
  has(
    scope: string,
    meta: Meta,
  ): Promise<(path: string, digest: string) => boolean>;
  usage(): Promise<{ bytes: number; entries: number }>;
  purge(): Promise<void>;
  clear(): Promise<void>;
}
```

- Layout: `<dir>/content-v1/blobs/<sha>`; `<dir>/content-v1/scopes/<scope>.json` = `{ v: 1, pkg, app, entries: { [path]: { digest, sha, size, at } } }`; `record()` with another `pkg` or `app` than the manifest's starts the manifest afresh.
- `record`: skips `Component-preload.js`, `!isText(name, bytes)`, `bytes.length > MAX_FILE`, unsafe names (`safe()` throws → skip). For each kept file: blob written when absent (`writeFile(tmp, { mode: 0o600, flag: "wx" })` then `rename`); manifest entry replaced; manifest written atomically; then `purge()`.
- `base`, `get` and `has` return nothing (undefined, or a lookup that is always false) when the manifest's `pkg` or `app` differs from `meta` (FR-011).
- `base`: manifest entry for `path` with `digest === want`; `lstat` the blob (regular file, not a link); read; `hash(bytes) === entry.sha` and `digest(bytes) === want`; else delete the blob and the entry and return undefined.
- `get`: first entry of the scope with `digest === want`, same checks.
- `purge`: drop entries with `at < now - DAYS days`; while total blob bytes > `QUOTA`, drop the oldest entry across scopes; delete blobs no manifest references.
- `clear`: `fs.rm(<dir>/content-v1, { recursive: true, force: true })`.
- `mkdir(..., { recursive: true, mode: 0o700 })` for every folder; a manifest that fails to parse is treated as empty and rewritten.

ADR file `docs/adr/2026-12-17-common-versions-are-kept-only-on-request.md` (Decision, Why, Rejected: Memento, SAP as base, Git as base, encryption now). It is referenced from `ARCHITECTURE.md`; `CLAUDE.md`'s decision list is left to the owner (outside this boundary).

Tests, `test/content.test.cjs` (failing first):

- "record and base: a text file comes back only for its scope, path and digest".
- "base: another package or application ID in the manifest returns nothing" (FR-011).
- "record skips the preload, binaries, files over 1 MiB and unsafe names".
- "a damaged blob is missing and removed; a link in place of a blob is refused".
- "files are 0o600 and folders 0o700" (skipped on Windows with `{ skip: process.platform === "win32" }`).
- "purge: entries older than 90 days go; over quota the oldest go first; unreferenced blobs are deleted" (inject `now`).
- "clear removes everything; a broken manifest reads as empty".

### Phase 2 · Recording points

`src/deployment.ts`: `Ctx` gains `storage: string` (always set; absolute folder for drafts), `content?: ContentStore`, `merges: Map<string, Merge>`, `mergedNames: Set<string>` (cleared in `showPlan()`) (type exported from `src/rowcommands.ts`). Helper `async function remember(c: Ctx, x: { root: string; url: string; client: string; bsp: string; source: Source; pkg: string; app: string }, files: Iterable<[string, Buffer]>)` (`pkg` of the target, `app` = `sap.app.id` of the bundle's manifest) that does nothing without `c.content` and swallows store errors after `c.ui.log("Common versions could not be stored.")` (a failed record never fails a deployment).

- `deployed()`: after the baseline is saved, `remember(... bundle.files ...)` (source files mode only; `dist` skipped because local files are build output).
- `adopt()`: after the baseline is saved, the same with the local files.
- `src/importflow.ts` `importApp()`: after the baseline and handoff are saved, `remember()` with the imported files (scope root = the new folder's canonical path).
- `src/rowcommands.ts` `advance()`: after the baseline update, `remember()` with the written items' SAP bytes (`items.filter(i => written.includes(i.name)).map(i => [i.name, i.body])`).

Tests (failing first), `test/commands.test.cjs`:

- "with keepCommonVersions on, a verified deployment stores its text files; with it off nothing is stored" (fake `getConfiguration` returns the value; inspect `<global>/content-v1`).
- "on a remote host nothing is stored" (`env.remoteName = "ssh-remote"`).

### Phase 3 · Line merge (pure)

`src/merge.ts`:

```ts
export const MAX_LINES = 4000;
export function merge3(
  base: string,
  local: string,
  sap: string,
): { text: string; conflicts: number } | undefined;
```

- Normalise `\r\n` to `\n` in all three; split on `\n` keeping a trailing empty element semantics (a final newline is a line terminator).
- Any side over `MAX_LINES` lines → `undefined`.
- `hunks(a, b)`: longest common subsequence by dynamic programming over lines (O(n·m), bounded by `MAX_LINES`²), returned as a list of `{ start, end, lines }` replacements of base ranges.
- Walk base ranges in order; a hunk only on one side is applied; hunks on both sides that overlap or touch the same base range: identical replacement → applied once; different → one block `<<<<<<< Local\n…\n||||||| Base\n…\n=======\n…\n>>>>>>> SAP\n` and `conflicts++`.
- Return LF text; the caller applies the local line ending and BOM.

Tests, `test/merge.test.cjs` (failing first):

- "non-overlapping edits merge without markers".
- "the same edit on both sides is applied once".
- "overlapping edits give one marked block with all three versions".
- "insertions at the same place conflict; at different places merge".
- "CRLF input merges like LF".
- "over 4000 lines returns undefined".

### Phase 4 · Merge command, draft, accept and discard

`src/diff.ts`: `export const BASE = "fdm-base";`. `src/ui.ts`: `diff(ref, left, right, title, leftScheme?: string)`; `src/extension.ts` registers the content provider for `[SAP, LOCAL, BASE]` and uses `leftScheme ?? SAP` for the left document.

`src/flow.ts`: `planRows()` takes `canMerge: (n: string) => boolean` (default `() => false`); a conflict row whose verdict kind is `edit-edit` (spec 037; until then every conflict row of a local file) and `canMerge(n)` gets `" merge"` appended to its context. `src/content.ts` `has(scope, meta)` (declared above) reads the scope's manifest once and returns a synchronous lookup (no blob is read). `src/deployment.ts` `showPlan()` awaits it once before `planRows()` and passes `canMerge = (n) => look(n, base.index[n])` (blob integrity is checked later, in `mergeRow()`, through `base()`). `showPlan()` therefore becomes `async`; its single caller in `run()` awaits it.

`src/rowcommands.ts`:

- `type Merge = { id; root; name; base: string; sapDigest: string; sapBytes: Buffer; held: Held | undefined; version?: number; draft: string; baseKey: string; conflicts: string[]; sapPreload?: string }` (`baseKey`, `conflicts` and `sapPreload = pv.index["Component-preload.js"]` copied from the preview when the merge starts).
- `mergeRow(c, r)`: `current(c, r)` (spec 038; until then `rowFile()`); requires the conditions of FR-006; reads base via `c.content.base(scope, name, base.index[name], { pkg, app })` (the preview's package and the manifest's `sap.app.id`), SAP via `sapSide()`, local via `readFile` and `held(localPath(root, name))` (`held` is exported from `src/pull.ts`, unchanged; `localPath` already is), records `version = ui.document(localFile)?.version`; `merge3`; draft text = result (or local text when undefined) with local line ending and BOM; write the draft to `<c.storage>/merge/<id>/<basename>` (`mkdir` 0o700, `writeFile` 0o600, `flag: "wx"`); store the record in `c.merges`; `ui.diff(ref, baseText, { path: local }, app + ": " + name + " (Base ↔ Local)", BASE)`; `ui.diff(ref2, baseText, sapText, app + ": " + name + " (Base ↔ SAP)", BASE)` with `ref2.ts = ref.ts + 1` so the cache entries differ; `ui.open(draft)`; `ui.notify("info", conflicts ? plural(conflicts, "conflict") + " to resolve in the draft of " + name + "." : "Both changes are in the draft of " + name + ". Review it, then accept.", { label: "Accept Merge Result", command: "fdm.acceptMerge", arg: { label: "", root, file: name, merge: id } }, { label: "Discard", command: "fdm.discardMerge", arg: { ... } })`. `Row` gains `merge?: string`.
- Without a usable base: `ui.notify("warn", "No stored common version of " + name + ". Showing a two-way comparison.")` then `diff(c, r)`.
- `acceptMerge(c, arg)`, in this order, each refusal keeping the draft and writing nothing:
  1. Record by `arg.merge`, else `"This merge is no longer open. Merge again."`.
  2. `ui.document(rec.draft)?.dirty` → `"Save the merge draft first."` (Accept reads the draft from disk).
  3. Draft bytes from disk; any line that starts with `<<<<<<< `, `>>>>>>> `, `||||||| ` or equals `=======` → `"Resolve the conflict markers in the draft first."`.
  4. Local editor: `ui.document(localFile)` dirty, or its version differs from `rec.version` → the local-changed message of User Story 1.
  5. SAP: `sapSide()` again; `digest(bytes) !== rec.sapDigest` → the SAP-changed message.
  6. Write: `replace(rec.root, rec.name, draftBytes, { exists: true, held: rec.held }, fs, busy)` from `src/pull.ts` (`rel` is the BSP-relative name; `localPath()` adds `webapp/`; `busy` built as `editing()` in `src/rowcommands.ts` does for pull); a `LocalChanged` from it maps to the local-changed message.
  7. Baseline: `const base = state.get<Base>(rec.baseKey)`; `next = { ...base, index: { ...base.index, [rec.name]: rec.sapDigest } }` (the path is in the baseline: an `edit-edit` conflict has B). `c.mergedNames` (a `Set` on `Ctx`, memory only, cleared by every new preview) gains `rec.name`. When every entry of `rec.conflicts` other than `Component-preload.js` is in `c.mergedNames`, and `rec.conflicts` includes the preload, set `next.preload = rec.sapPreload`, as `advance()` does after a pull; the next Incremental then replaces the teammate's preload only after the existing confirmation that names it (re-verify after spec 029, which narrows that rule). Save `next` under `rec.baseKey`.
  8. `remember()` with `[[rec.name, rec.sapBytes]]`; delete the draft folder; `c.merges.delete(id)`; notify `"Merged into webapp/" + name + ". It is listed as a local change; deploy when ready."`
- Refusals at steps 4 to 6 add the button **Merge Again** (`fdm.merge` with `{ label: "", root, file: name, again: id }`); `mergeRow()` with `again` reads the current sides, writes a new draft folder and keeps the old one until the new merge is accepted or discarded (FR-013).
- `discardMerge(c, arg)`: delete the draft folder and the record.
- `commonVersions(c)`: when `!c.content`: explain "Stored common versions are off." plus the reason (setting off, or remote host); else `usage()` and `ui.modal("Stored common versions", "Folder: " + dir + "\nUsed: " + kb + " of 100 MiB\nKept for 90 days", "Delete All Stored Versions")`; on choice `clear()`.

`src/extension.ts`: `const keep = v.workspace.getConfiguration("fdm").get<boolean>("keepCommonVersions", false) && v.env.remoteName === undefined;` `cx.storage = ctx.globalStorageUri.fsPath`; `cx.content = keep ? new ContentStore(cx.storage) : undefined`; `void cx.content?.purge()`; remove `merge/` subfolders older than 7 days at activation; re-read on `onDidChangeConfiguration("fdm.keepCommonVersions")`. Commands `fdm.merge`, `fdm.acceptMerge`, `fdm.discardMerge` (locking), `fdm.commonVersions` (not locking).
`package.json` configuration:

```json
"configuration": { "title": "FioriOps", "properties": { "fdm.keepCommonVersions": {
  "type": "boolean", "default": false, "scope": "machine",
  "description": "Keep a copy of each text file as it was when your project and SAP last agreed, so that Merge with SAP can compare both changes with it. Stored unencrypted in the extension's storage folder for 90 days, at most 100 MiB. Off on remote hosts." } } }
```

Tests (failing first), `test/commands.test.cjs` (Simulation, setting on, `workspace()` fixture with `controller/Main.controller.js`):

- "merge: both changes land in the draft; accept writes the local file, moves the baseline to SAP's version and sends nothing" — after accept, a Preview lists the file under Upload, not Conflicts; `Simulator` index unchanged.
- "merge: overlapping changes give markers; accept is refused until they are gone".
- "merge: a save of the local file after the merge started keeps the draft and writes nothing".
- "merge: SAP changed after the merge started keeps the draft and writes nothing".
- "merge: without a stored base the row offers no merge and the palette command falls back to the two-way comparison".
- "merge: discard deletes the draft".
- "merge: an unsaved draft is refused".
- "merge: after merging the last conflicting source, Incremental replaces the teammate's preload only after the confirmation that names it".
- "Manage Stored Common Versions shows folder, use and retention, and deletes everything".
- "merge: a refused accept offers Merge Again, which recomputes from the new side and keeps the old draft until the new one is accepted or discarded" (FR-013).
- "merge: a second local edit after Accept is an ordinary local change; the next Preview uploads it with the merged edits and shows no conflict".
- "merge: an Accept from an earlier session (a draft folder without a merge record) is refused; drafts older than 7 days are removed at activation" (cancellation by restart).
- "merge: a base recorded for another package or application ID is not used" (FR-011).
- "merge: a baseline from before the store gives the two-way comparison" (FR-012).
- "merge and recording keep content out of state and the log" (FR-014): after a merge and a recording, no value in `workspaceState` or `globalState` and no log line contains a marker string of the merged file.

### Phase 5 · Docs

`USER-GUIDE.md` (Merge with SAP, the setting, what is stored, where, how long, how to delete), `SECURITY.md` ("Local storage": unencrypted, off by default, machine scope, 90 days, 100 MiB, never in state or the project), `ARCHITECTURE.md` (modules `content.ts`, `merge.ts`; State table row; ADR), `README.md` feature line, `CHANGELOG.md` Unreleased.

### Every-job guardrails and acceptance commands

These apply to every phase of this job (execution plan §1, review "Engineering rules for every job" and "Verification and handoff").

- **Failing first**: each new test is run against the code before its phase and fails there for the stated reason; the red run is recorded in `factory/jobs/<job>/`.
- **Function length**: a function at 120 lines or more is not extended without a behaviour-preserving extraction commit first (golden traces byte-identical); the handoff lists `node factory/lengths.cjs 120`.
- **Boundaries**: only `src/extension.ts` imports `vscode`; editor state goes through `src/ui.ts`; nothing from the project's workspace (`js-yaml`, `@ui5/*`) is loaded into the extension host.
- **Digests**: local-file guards, build reuse and stored content compare raw SHA-256 plus byte length (`hash()`); `digest()` (CRLF-normalised) only for comparisons with SAP.
- **Messages**: reviewed user text through `ensure()`/`Shown`; SAP text through `plain()`; no raw server output, no credentials in fixtures, no telemetry.
- **Tests**: secrets from `crypto.randomUUID()` (never `"pw"`), canonical paths with `fs.realpathSync.native`, `--sync=off` kept in `test/run.cjs`.
- **Coupled files**: `CHANGELOG.md` (Unreleased) and, where affected, `README.md`, `USER-GUIDE.md`, `TROUBLESHOOTING.md`, `SECURITY.md`, `ARCHITECTURE.md`, `PUBLISHING.md`. After a change to `README.md`, `package.json`, `src/cts.ts` or `test/sap.test.cjs`, run `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch` and refresh the patch in the same commit. Protected files (`factory/checks.sh`, `factory/config.json`, `.specify/memory/constitution.md`) are not edited; nothing is pushed, published or merged to `main`.
- **Traces**: never `UPDATE_TRACES=1` to silence a difference; `git diff test/traces/` is reviewed line by line and every changed line is justified.
- **SAP**: preview, compare, baseline adoption and health checks cause zero mutations, counted by operation (HTTP methods do not identify side effects); every mutation has explicit consent, a real `If-Match`, `corrNr` where required and a readback; never delete on SAP or release a request.
- **Evidence**: owner-reported live, loopback mock, Simulation and editor-host results stay separately labelled; a missing host or system is recorded as pending, never as passed.
- **Acceptance commands** (the review probes are kept outside the checkout, in `$PROBES`):

  ```sh
  npm run build && node --test test/content.test.cjs test/merge.test.cjs test/commands.test.cjs
  bash factory/checks.sh
  node "$PROBES/review-zero-rework-gate.cjs" --assert
  ```

  The zero-rework gate must report 0 failures and no new hotspot warning for a function this job touched.

- **Handoff**: the roadmap's seven-part report (job and commit; outcome; files and decisions; criteria → tests → results; SAP mutations and local data; skipped checks and evidence still needed; risks and next job).

### Test Plan summary

| File                     | Test                                                                                                                                                 | Asserts          |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `test/content.test.cjs`  | scope, skips, integrity, links, permissions, purge, clear                                                                                            | phase 1          |
| `test/merge.test.cjs`    | clean, same edit, overlap, insertions, CRLF, size cap                                                                                                | phase 3          |
| `test/commands.test.cjs` | recording on/off, remote host                                                                                                                        | phase 2          |
| `test/commands.test.cjs` | merge accept, markers, local change, SAP change, no base, discard, manage                                                                            | phase 4          |
| `test/commands.test.cjs` | Merge Again, second edit before deployment, earlier-session draft, package or app changed, baseline older than the store, no content in state or log | FR-011 to FR-014 |
| `test/content.test.cjs`  | package and app ID validated                                                                                                                         | FR-011           |
