# Feature Specification: The application after a deployment must fit what FioriOps can read back

**Feature Branch**: `031-projected-capacity`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4 (finding R7, job 036-B, code review, no large upload attempted): "Inventory enforces the remote size limit while reading but returns no per-path lengths. Preflight counts local bytes and inferred folders. A 500 MiB remote app with 400 MiB retained content, 100 MiB matching sources and two new 10 MiB files can pass a 120 MiB local check then exceed the 512 MiB verification limit." Today `src/filestore.ts:inventory` sums `body.length` against `MAX_TOTAL_BYTES` and drops the lengths; `src/core.ts:unfit` totals the stored size of the local files only and derives folders from file paths, so files kept on SAP add no bytes and empty folders on SAP add no nodes.

## Problem Statement

`deploy()` ends with a full inventory that reads every file of the BSP back (`src/core.ts:deploy`, "Final verification"). That read stops with "Response too large" above `MAX_TOTAL_BYTES` (512 MiB) or "Too many objects" above `MAX_NODES` (5,000 files and folders). The check before the first write (`unfit()`, called by `cannotUpload()` in `src/deployment.ts`) is meant to prevent exactly this, but it measures the wrong thing: local bytes instead of what SAP will hold. Files that stay on SAP (FioriOps never deletes) and empty folders on SAP are not counted. A deployment can therefore pass the check, write every file, choose or create a transport request, and then fail its own verification, leaving a run that can never be verified and a journal that says Interrupted.

## Goals & Non-Goals

**Goals**

- The planning inventory keeps the length of every file it reads (bytes as SAP returns them) and the list of every folder, empty ones included.
- Before the transport request is chosen and before any write, project the BSP after the deployment: every file SAP keeps plus every upload, every folder SAP has plus every folder an upload creates. Block when the projected stored bytes exceed `MAX_TOTAL_BYTES` or the projected files and folders exceed `MAX_NODES`.
- Name the figures in the block message: projected bytes on SAP, local bytes to upload, the same as stored on SAP (text with CRLF), and bytes already on SAP.
- Keep the `{ name, why }[]` result of `unfit()` and its "application larger than FioriOps can read" wording (spec 041 and the review probe read both).

**Non-Goals**

- Raising the limits or reading faster (specs 010/035).
- A projection for Import (it reads with its own byte limit in `src/importer.ts`).
- A per-request transmitted-bytes figure. The request body equals the local bytes except for text with mixed line ends, which is sent with CRLF throughout (`src/filestore.ts:body`); its stored size is already the CRLF size. The message shows local and stored bytes; transmitted bytes are not shown separately (see Alternatives).

## User Scenarios & Testing

### User Story 1 - A deployment that SAP could not read back is stopped before anything is sent (Priority: P1)

A BSP on SAP holds 400 MiB that the project no longer has (Kept on SAP) and 100 MiB that equals the project. The developer adds two 10 MiB files.

**Why this priority**: Otherwise the run writes, then fails verification, with a transport request already used.

**Independent Test**: unit test of `unfit()` with synthetic sizes; Simulation command test with a seeded size.

**Acceptance Scenarios**:

1. **Given** the BSP above, **When** Preview or a deployment plans, **Then** Changes to Deploy shows "Cannot deploy" with the application named and "application larger than FioriOps can read: 520.0 MiB on SAP after this deployment, more than 512.0 MiB; 20.0 MiB of local files to upload, 20.0 MiB as stored on SAP, 500.0 MiB already on SAP" (figures from the test), nothing is written, no transport request is chosen or created and no confirmation is asked.
2. **Given** projected bytes exactly 512 MiB, **Then** the plan runs.

### User Story 2 - Empty folders on SAP count towards the node limit (Priority: P1)

**Acceptance Scenarios**:

1. **Given** 4,995 files on SAP, a project whose only upload is `Component-preload.js` and 5 empty folders on SAP, **When** the plan is checked, **Then** it is blocked with "application larger than FioriOps can read: 5001 files and folders on SAP after this deployment, more than 5000".
2. **Given** 4 empty folders instead, **Then** it is not blocked (5,000 exactly).

### User Story 3 - A replaced file counts once, at its new size (Priority: P2)

**Acceptance Scenarios**:

1. **Given** a file on SAP whose size alone is 512 MiB and an upload that replaces it with 5 bytes, **Then** the projection counts the 5 bytes, not SAP's size, and the plan runs; **Given** the same file kept (not uploaded), **Then** the plan is blocked.

### Edge Cases

- **Text stored with CRLF**: uploads count `storedSize()` (one CR per lone LF), as today.
- **A plan with no uploads** cannot be blocked: the projection is SAP's inventory, which the read already limited.
- **Simulation** has no folders and keeps file content only up to 4 MiB. Simulated sizes are recorded per upload in workspace state; a simulated file without a recorded size (deployed before this change) counts the stored size of the local file of the same name, else 0. Simulation is practice; the live inventory always has every size.
- **Retry**: plans like any run, with a fresh inventory; already uploaded files are on SAP and counted once.
- **Reconcile** (Use SAP Version as Baseline) uploads nothing and is not checked, as today.
- **Several problems**: empty and oversized files are listed as today; the capacity entry is one more entry. When the capacity entry is the only one, the warning is worded for it (FR-007).

## Requirements

### Functional Requirements

- **FR-001**: `src/filestore.ts:inventory` MUST return `sizes: Record<string, number>`, the byte length of each file body as read, built in the same order as `index`; `{ exists: false, index: {}, sizes: {}, folders: [] }` when the BSP does not exist.
- **FR-002**: `RepositoryAdapter` MUST offer `layout(): Layout` (`Layout = { sizes: Record<string, number>; folders: string[] }`): the sizes and folders of the last complete `inventory()`. `FilestoreRepository.layout()` MUST fail with an internal error (`check`) when no inventory completed. `inventory()` keeps returning `Promise<Index>`.
- **FR-003**: `Simulator` MUST record `sizes[name] = storedSize(name, bytes)` on every `put()`, and `layout()` MUST return, for each simulated file, its recorded size when present; folders `[]`.
- **FR-004**: Simulated sizes MUST be kept in workspace state under `"sizes" + key(target)` next to `"remote" + key(target)` and `"bodies" + key(target)`, loaded before the check and saved with them after each simulated write.
- **FR-005**: `unfit(files, names, remote, layout)` MUST project: files after = keys of `remote` ∪ `names`; bytes after = Σ `storedSize` of each name in `names` + Σ for each other file after: `layout.sizes[n]`, else `storedSize` of the local file of that name, else 0; folders after = `layout.folders` ∪ every parent folder of every file after; nodes = files after + folders after. Block when bytes after > `MAX_TOTAL_BYTES` or nodes > `MAX_NODES`, each with its own entry (`name: ""`).
- **FR-006**: `cannotUpload()` MUST call `unfit()` with the planning repository's `layout()`; it runs before `upload()`, so before any transport request and any write.
- **FR-007**: When every entry of the report has `name: ""`, the warning MUST read "Cannot deploy: <entries>. After a deployment FioriOps reads the whole application back, files kept on SAP included. Nothing was sent." Otherwise the existing warning is unchanged.
- **FR-008**: `README.md` (Known limits, Size), `USER-GUIDE.md`, `TROUBLESHOOTING.md` and `ARCHITECTURE.md` MUST describe the projected limit; the README change MUST be mirrored in the context lines of `specs/020-reliability-0.3.3/close-transport-gate.patch`.

### Key Entities

- **Layout**: `{ sizes: Record<string, number>; folders: string[] }`; sizes in bytes as SAP returns the file; folders as BSP-relative paths (`controller`, `img/icons`).
- **Simulated sizes**: workspace state `"sizes" + key(target)`: `Record<string, number>`.

## Success Criteria

- **SC-001**: The red tests of the Test Plan fail at `HEAD` and pass after the change; the review probe `review-capacity-and-protocol.cjs` checks 036-B.1 and 036-B.2 pass (external probe, not kept in the repository).
- **SC-002**: No golden trace changes (`sim-unfit.json` included: its only entry is an empty file).
- **SC-003**: `bash factory/checks.sh` passes; `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch` passes inside it.

## Assumptions

- The final inventory's byte limit counts `body.length` as read (`src/filestore.ts:inventory`), which for text is the CRLF size SAP stores; `storedSize()` models that for uploads.
- The listing root is not counted as a node (as in `list()`), so the projection does not count it either.
- Specs 041 (preflight evidence) reads `unfit()` results; its Build check keeps working because the shape and wording stay. Re-verify after spec 041 if it lands first.
- `planStage()` is 150/150 lines; this spec does not touch it (sizes reach the Simulator in `cannotUpload()`). Re-verify after specs 025/027, which extract helpers from it: if `planStage()` then constructs the Simulator in a helper with headroom, the sizes line stays in `cannotUpload()` anyway (one place).

## Proposed Architecture

1. `src/filestore.ts:inventory` keeps each body's length; `Inventory` gains `sizes`.
2. `src/sap.ts:FilestoreRepository` stores the last complete inventory's `{ sizes, folders }` (a copy that `ensureFolders()` does not mutate) and returns it from `layout()`.
3. `src/core.ts`: `Layout` type, `RepositoryAdapter.layout()`, `Simulator.sizes` and `layout()`, and the projection in `unfit()`.
4. `src/deployment.ts`: `targetKeys()` returns the key `sizes`; `cannotUpload()` loads simulated sizes into `sim` and passes `repo.layout()`; `record()` saves `sim.sizes`.
5. `src/flow.ts:unfitReport` words the capacity-only warning.

```mermaid
flowchart LR
  I["planning inventory: index, sizes, folders"] --> L["repo.layout()"]
  L --> U["unfit(files, upload, remote, layout)"]
  U -- blocked --> R["Cannot deploy rows and warning; nothing sent, no request"]
  U -- fits --> W["upload(): request, writes, final inventory"]
```

## Alternatives Considered

1. **Return sizes from `inventory()` by changing its type to `Inventory`.** Rejected: `deploy()`, `adopt()`, `record()`, the Simulator and many tests use the `Index` it returns; a separate `layout()` changes no caller.
2. **Read the remote sizes with HEAD requests or listing metadata.** Rejected: the planning inventory already reads every body; extra requests cost time and the listing does not carry a reliable size.
3. **Check in `deploy()` before the first write.** Rejected: by then the transport request has been chosen or created (`chooseWriter()`), which the finding asks to avoid.
4. **Keep simulated sizes in memory only, from kept bodies.** Rejected: bodies are capped at 4 MiB in total, so any larger simulated app would count 0 for most files, and the Simulation test of the block could not be written without allocating hundreds of MiB. One more state key next to `remote` and `bodies` is cheap.
5. **Show a separate transmitted-bytes figure.** Rejected: it equals the local bytes except for mixed-line-end text, and the exact request body depends on the stored text or binary mode that `updateFile()` learns from the ETag of a read made at write time. Local and stored bytes are both shown.
6. **Count local files that are neither uploaded nor on SAP** (today's lower bound). Rejected: such a file (a conflict where SAP deleted it) is not on SAP after the run.

## Risks & Mitigations

| Risk                                                                              | Mitigation                                                                                                                                                                         |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An app that deployed before is now refused because files kept on SAP are counted. | Correct: its final verification could not have succeeded. The warning says files kept on SAP count; TROUBLESHOOTING says how to proceed (exclude, or remove files on SAP by hand). |
| `layout()` called before an inventory returns stale or empty data.                | `FilestoreRepository.layout()` fails with an internal error before the first inventory; `cannotUpload()` runs only after the planning inventory.                                   |
| Legacy simulated state without sizes under-counts.                                | Falls back to the local file's stored size; Simulation never writes to SAP.                                                                                                        |
| README edit breaks the gate patch.                                                | The patch context line is updated in the same commit; `package.test.cjs` runs `git apply --check` (verified on a scratch copy).                                                    |
| Test memory: synthetic hundreds of MiB.                                           | Byte tests use sizes in `layout.sizes` only; uploads use one shared 10 MiB `Buffer`.                                                                                               |

## Open Decisions

1. **A separate transmitted-bytes figure.** R7 names local, stored and transmitted bytes. Recommended default: do not show transmitted bytes separately; the message shows local bytes and stored bytes. Reason: the request body equals the local bytes except for mixed-line-end text, which is sent as CRLF and so equals its stored size; an exact figure would need the text or binary mode that `updateFile()` learns only at write time. If the owner wants the figure, it is one more term in the message and one more assertion in Test 2; nothing else changes.

Whether to raise `MAX_TOTAL_BYTES` is spec 035's measurement question, not this spec's.

## Source Traceability

Sources: (1) the owner's review "FioriOps 0.3.4", section "036-B · R7"; (2) the owner's zero-rework execution plan, section 3 table row `036-B` and the rules of sections 1 and 5; (3) the owner's review test scripts, Script 6 `review-capacity-and-protocol.cjs` (checks 036-B.1, 036-B.2, plus SA-15, SSO and `/NSP/APP` guards) and Script 7. Tests added during this audit are marked "added in the source audit, not run".

| Source | Item                                                                                                                                                               | Spec ref                                                             | Status               | Note                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1, 2   | Trap: `inventory()` sums `body.length` and drops it                                                                                                                | FR-001; Phase 1.1                                                    | Covered              | Checked in `src/filestore.ts:inventory` at `d1bd9d5`.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 1, 2   | Trap: `unfit()` ignores retained remote files and empty remote folders                                                                                             | FR-005; Phase 3.1                                                    | Covered              | `src/core.ts:unfit` at `d1bd9d5` totals local files only and derives folders from paths.                                                                                                                                                                                                                                                                                                                                                                                                  |
| 1, 2   | Retain bounded lengths and real folders from the existing reads; return sizes and folders from the repository and the Simulator                                    | FR-001–FR-004                                                        | Covered              | `layout()` is the plan's "or add `inventoryMeta()`" option: `inventory()` keeps returning `Index`.                                                                                                                                                                                                                                                                                                                                                                                        |
| 1, 2   | Overlay planned changes once: retained files, replacements, new and empty folders, normalized (stored) text sizes                                                  | FR-005; US2, US3; tests 4, 5, 6                                      | Covered              | Uploads count `storedSize()` (CRLF).                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2      | Node count = retained remote folders + new folders + retained remote files + local files                                                                           | FR-005; Alternative 6                                                | Deliberately departs | Local files neither uploaded nor on SAP are not counted: they are not on SAP after the run (a conflict where SAP deleted the file).                                                                                                                                                                                                                                                                                                                                                       |
| 1, 2   | Label staged, transmitted and stored bytes distinctly                                                                                                              | Goals 3; FR-005 message; Non-Goals 3; Alternative 5; Open Decision 1 | Deliberately departs | Staged (local) and stored bytes are shown; transmitted bytes are not. The exact transmitted body is not known at plan time: `src/filestore.ts:updateFile` takes the text or binary mode from `storedAsBinary(etag)` of the ETag read then, and `body()` converts only mixed-line-end text, whose transmitted size then equals its stored size. An estimate from the local text or binary guess (the one `storedSize()` uses) is possible; whether to show it is left to the owner (OD-1). |
| 1, 2   | Block before transport selection or any write                                                                                                                      | FR-006; test 10                                                      | Covered              | `cannotUpload()` runs in `run()` before `upload()`, the only caller of `chooseWriter()`. Test 10 runs in a transportable simulated package and asserts no request question and no request. A loopback (live-path) variant is not added: reaching 5,000 nodes or 512 MiB on the loopback SAP needs thousands of listing reads or hundreds of MiB of transfer; the ordering is the same code.                                                                                               |
| 2      | Test: 400 MiB retained + 100 MiB unchanged + 2 × 10 MiB new = 520 MiB blocked                                                                                      | Test 1 (unit), test 10 (Simulation)                                  | Covered              |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 1, 2   | Tests around 512 MiB                                                                                                                                               | Tests 2, 3                                                           | Covered              |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 1, 2   | Tests around 5,000 nodes, retained empty remote folders included                                                                                                   | Tests 4, 8                                                           | Covered              |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 3      | 036-B.1 (120 MiB local + 405 MiB kept → 525 MiB)                                                                                                                   | FR-005; test 12(a)                                                   | Missing → added      | The probe calls `unfit(files, names, remote, { sizes, folders })`, the signature of FR-005.                                                                                                                                                                                                                                                                                                                                                                                               |
| 3      | 036-B.2 (4,995 files + 10 empty folders → 5,005)                                                                                                                   | FR-005; test 12(b)                                                   | Missing → added      |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 3      | SA-15 single-request lock guard, SSO HTML 200, `/NSP/APP` entities                                                                                                 | Not in scope                                                         | Covered              | Pass at `d1bd9d5`; not touched by this spec.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 3      | Probe run with `--assert`                                                                                                                                          | SC-001                                                               | Partly               | At `d1bd9d5`: 036-B.1 FAIL, 036-B.2 FAIL, the three protocol checks PASS. After this spec all five must pass, so the script passes `--assert`.                                                                                                                                                                                                                                                                                                                                            |
| 2      | Coupled docs and patch: README line 156 is a context line of the patch's second hunk                                                                               | FR-008; Phase 4.1; SC-003                                            | Covered              | Verified at `d1bd9d5`: the hunk `@@ -150,7 +150,7 @@` ends with the Size line.                                                                                                                                                                                                                                                                                                                                                                                                            |
| 2      | Generic factory rules (failing-first, headless engine, no `planStage()` change, typed errors, golden traces unchanged, evidence honesty, protected files, no push) | Phases 1–5; SC-002                                                   | Covered              | No new live test, so no new secret.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

## Detailed Implementation Plan

### Target Scope & File Boundary

Modified:

- `src/filestore.ts` (`Inventory`, `inventory`)
- `src/sap.ts` (`FilestoreRepository`: field `read`, `inventory`, new `layout`)
- `src/core.ts` (`Layout`, `RepositoryAdapter`, `Simulator.sizes`, `Simulator.put`, `Simulator.layout`, `unfit`, new `mib`)
- `src/deployment.ts` (`targetKeys`, `FitIn`, `RecordIn`, `UploadIn`, `cannotUpload`, `record`)
- `src/flow.ts` (`unfitReport`)
- `test/core.test.cjs`, `test/filestore.test.cjs`, `test/sap.test.cjs`, `test/flow.test.cjs`, `test/commands.test.cjs`
- `README.md` (line 156), `specs/020-reliability-0.3.3/close-transport-gate.patch` (the same line, a context line of the second hunk), `USER-GUIDE.md` (line 53), `TROUBLESHOOTING.md` (one new row after line 46), `ARCHITECTURE.md` (rows of `core.ts`, `sap.ts`), `CHANGELOG.md`, `TEST-RESULTS.md`

Not touched: `planStage()`, `deploy()`, `src/importer.ts`, `factory/`.

### Phase 1 - Data only (build green, no behaviour change)

1. `src/filestore.ts`:
   - `export type Inventory = { exists: boolean; index: Record<string, string>; sizes: Record<string, number>; folders: string[] };`
   - In `inventory()`: the not-exists return becomes `{ exists: false, index: {}, sizes: {}, folders: [] }`. The `mapLimit` callback returns `{ digest: digest(body), size: body.length }` (the `total` check stays). After it: `const index = Object.create(null), sizes: Record<string, number> = Object.create(null); listing.files.forEach((f, i) => { index[f] = read[i].digest; sizes[f] = read[i].size; });` (rename the `mapLimit` result to `read`). Return `{ exists: true, index, sizes, folders: listing.folders }`.
2. `src/core.ts`:
   - Add `export type Layout = { sizes: Record<string, number>; folders: string[] };` after `Index`.
   - Add to `RepositoryAdapter`: `/** Sizes (bytes as read) and every folder of the last complete inventory(). */ layout(): Layout;`
   - `Simulator`: field `public sizes: Record<string, number> = {};` (not a constructor parameter); in `put()`, after `this.index[n] = digest(b);`, add `this.sizes[n] = storedSize(n, b);`; method `layout(): Layout { const sizes: Record<string, number> = {}; for (const n of Object.keys(this.index)) if (Object.hasOwn(this.sizes, n)) sizes[n] = this.sizes[n]; return { sizes, folders: [] }; }`.
3. `src/sap.ts:FilestoreRepository`: field `private read?: Layout;` (import `Layout` type from `./core`). In `inventory()`, after `this.folders = new Set(inv.folders);` add `this.read = { sizes: inv.sizes, folders: [...inv.folders] };`. Method `layout(): Layout { check(this.read, "Inventory not read"); return this.read!; }` (import `check` from `./build`).
4. `test/filestore.test.cjs` "loopback inventory: …": the ZNONE expectation becomes `{ exists: false, index: {}, sizes: {}, folders: [] }`; add `a.equal(inv.sizes["img/logo.png"], BIN.length);`.

Run `npx tsc && node --test test/filestore.test.cjs test/sap.test.cjs test/parallel.test.cjs test/core.test.cjs`: green.

### Phase 2 - Failing-first tests (recorded red)

Add tests 1–6, 8 and 12 of the Test Plan; record which fail at this point (all except the guards) in `factory/jobs/<job>/`.

### Phase 3 - The projection

1. `src/core.ts`: add `const mib = (n: number) => (n / 1048576).toFixed(1) + " MiB";` above `unfit`. Replace `unfit` with:

   ```ts
   /**
    * Planned files that cannot be uploaded and verified, found before anything
    * is written: empty files, files too large to read back (`names`, the
    * uploads), and an application the final inventory could not read. That
    * inventory reads what SAP holds after the run: every file kept there (its
    * size as read while planning) and every upload (as stored: text with one
    * CR per LF), every folder SAP has, empty ones included, and every folder
    * an upload creates.
    */
   export function unfit(
     files: Files,
     names: string[],
     remote: Index = {},
     layout: Layout = { sizes: {}, folders: [] },
   ) {
     const bad: { name: string; why: string }[] = [];
     for (const n of names) {
       const b = files.get(n)!;
       if (!b.length) bad.push({ name: n, why: "empty" });
       else if (storedSize(n, b) > MAX_STORED_BYTES)
         bad.push({ name: n, why: "larger than 16 MiB on SAP" });
     }
     const up = new Set(names),
       after = new Set([...Object.keys(remote), ...names]),
       folders = new Set(layout.folders);
     let local = 0,
       stored = 0,
       kept = 0;
     for (const n of up) {
       const b = files.get(n)!;
       local += b.length;
       stored += storedSize(n, b);
     }
     for (const n of after) {
       if (!up.has(n))
         kept += Object.hasOwn(layout.sizes, n)
           ? layout.sizes[n]
           : files.has(n)
             ? storedSize(n, files.get(n)!)
             : 0;
       const parts = n.split("/");
       for (let i = 1; i < parts.length; i++)
         folders.add(parts.slice(0, i).join("/"));
     }
     const larger = "application larger than FioriOps can read: ";
     if (stored + kept > MAX_TOTAL_BYTES)
       bad.push({
         name: "",
         why:
           larger +
           mib(stored + kept) +
           " on SAP after this deployment, more than " +
           mib(MAX_TOTAL_BYTES) +
           "; " +
           mib(local) +
           " of local files to upload, " +
           mib(stored) +
           " as stored on SAP, " +
           mib(kept) +
           " already on SAP",
       });
     if (after.size + folders.size > MAX_NODES)
       bad.push({
         name: "",
         why:
           larger +
           (after.size + folders.size) +
           " files and folders on SAP after this deployment, more than " +
           MAX_NODES,
       });
     return bad;
   }
   ```

2. `src/deployment.ts`:
   - `targetKeys()`: add `sizes = "sizes" + key(target)` next to `remote` and `bodies`, and return `{ k, remote, bodies, sizes }`.
   - `type FitIn`: add `"repo" | "sim" | "sizes"` to the `Pick`.
   - `type RecordIn` and `type UploadIn`: add `"sizes"` to both (`upload()` passes its own input to `record()`, so `tsc` fails if only `RecordIn` has it).
   - `cannotUpload()`: read `state` from `x.c` and `repo`, `sim`, `sizes` from `x`; before `const bad`, add

     ```ts
     // Simulated sizes are kept in the workspace; the writer adds to them.
     if (sim) sim.sizes = { ...state.get<Record<string, number>>(sizes, {}) };
     ```

     and pass `repo.layout()` as the fourth argument of `unfit(...)`.

   - `record()`: read `sizes` from `x`; in `save()`, after `await state.update(bodies, sim.bodies);` add `await state.update(sizes, sim.sizes);`.
3. `src/flow.ts:unfitReport`: compute `const sizeOnly = bad.every((b) => !b.name);` and set `warning` to `sizeOnly ? "Cannot deploy: " + named.join(", ") + ". After a deployment FioriOps reads the whole application back, files kept on SAP included. Nothing was sent." : <the existing expression>`.

`npx prettier --write src/core.ts src/deployment.ts src/flow.ts src/sap.ts src/filestore.ts`; run the Phase 2 tests: green; `node factory/lengths.cjs 115` lists no new function.

### Phase 4 - Documents

1. `README.md` line 156 (and the identical context line in `specs/020-reliability-0.3.3/close-transport-gate.patch`, second hunk, line prefixed with one space): "- **Size:** empty files cannot be uploaded, and a file larger than 16 MiB as stored on SAP cannot be read back. After a deployment the whole application, files and folders kept on SAP included, must stay within 5,000 files and folders and 512 MiB as stored on SAP, so that it can be read back. FioriOps checks every file and these totals before the first upload and names what it cannot deploy." (Verified on a scratch copy: `git apply --check` and `test/package.test.cjs` pass.) Change only this line in the patch: spec 033 rewrites the `-` and `+` lines for README lines 7 and 153 in the same file, and the two edits work in either order (checked together on a scratch copy: the patch applies, `test/package.test.cjs` passes, and with the patch applied `test/package.test.cjs` and `test/sap.test.cjs` pass).
2. `USER-GUIDE.md` line 53, the "Cannot deploy" row: "Empty files, files too large for FioriOps to read back, or an application that would be larger after the deployment than FioriOps can read back (5,000 files and folders, 512 MiB, files kept on SAP included). Nothing is uploaded until they are fixed".
3. `TROUBLESHOOTING.md`, new row after "Some files cannot be uploaded": "| Cannot deploy: … application larger than FioriOps can read | After the deployment the application on SAP would hold more than 5,000 files and folders or more than 512 MiB as stored, files kept on SAP included. Leave files out with `exclude` in `fdm.config.json`, or have files that are no longer needed removed from the BSP on SAP (FioriOps never deletes there). Nothing was sent. |"
4. `ARCHITECTURE.md`: `core.ts` row: "`unfit()` (files that cannot be uploaded and verified, and the application size after the deployment)"; `sap.ts` row: "inventory with the sizes and folders it read (`layout()`)".
5. `CHANGELOG.md` under `## Unreleased`: "**Size checked as SAP will hold it.** Before anything is sent, FioriOps adds up what the application on SAP will be after the deployment: the files kept there (with their real size) and every empty folder, plus the files to upload as SAP stores them. An application over 5,000 files and folders or 512 MiB is stopped before a transport request is chosen, instead of failing its final check after the upload. Tested with SAP service mocks, Simulation and the engine tests."
6. `TEST-RESULTS.md`: the red-then-green record and the gate run, observed values only.

### Phase 5 - Gate

`bash factory/checks.sh`; confirm `git diff test/traces/` is empty.

### Test Plan

Drafting check (scratch copy on top of spec 030, not a record): with Phase 1 and 3 applied, `tsc` is clean, tests 1–11 pass (test 12 was added later, in the source audit, and has not been run) and the whole suite passes with `test/traces/` unchanged; with the source of spec 030 alone, tests 1 and 3–11 fail and test 2 passes.

`test/core.test.cjs` (`const { unfit, storedSize, Simulator } = require("../out/core"); const { MAX_NODES, MAX_TOTAL_BYTES } = require("../out/filestore");`, `MiB = 1048576`; one shared `const ten = Buffer.alloc(10 * MiB, 0x89)`):

1. "unfit: files kept on SAP count with their size; 520 MiB is refused before anything is sent" (red): `files = new Map([["n1.bin", ten], ["n2.bin", ten], [preload, Buffer.from("bundle")]])`; `names = ["n1.bin", "n2.bin", preload]`; `remote = { "kept.bin": "k".repeat(64), "same.bin": "s".repeat(64), [preload]: "p".repeat(64) }`; `layout = { sizes: { "kept.bin": 400 * MiB, "same.bin": 100 * MiB, [preload]: 6 }, folders: [] }`. Expect exactly one entry with `name: ""` whose `why` equals "application larger than FioriOps can read: 520.0 MiB on SAP after this deployment, more than 512.0 MiB; 20.0 MiB of local files to upload, 20.0 MiB as stored on SAP, 500.0 MiB already on SAP".
2. "unfit: exactly 512 MiB after the deployment fits" (guard): same files and names; `layout.sizes["kept.bin"] = MAX_TOTAL_BYTES - 100 * MiB - 2 * ten.length - storedSize(preload, Buffer.from("bundle"))`; expect `[]`.
3. "unfit: one byte more is refused" (red): as 2 with `+ 1`; expect one entry matching `/larger than FioriOps can read: 512\.0 MiB/`.
4. "unfit: empty folders on SAP count towards 5,000 files and folders" (red): `files = new Map([[preload, Buffer.from("bundle")]])`, `names = [preload]`, `remote` = 4,995 entries `f0.js` … `f4994.js` with any digest; `layout.folders = ["e0", "e1", "e2", "e3", "e4"]`: expect one entry `why` = "application larger than FioriOps can read: 5001 files and folders on SAP after this deployment, more than 5000". With `folders` `["e0", "e1", "e2", "e3"]`: expect `[]` (guard).
5. "unfit: a replaced file counts at its new stored size, once" (red): `remote = { "big.js": "x".repeat(64) }`, `layout.sizes = { "big.js": MAX_TOTAL_BYTES }`, `files = new Map([["big.js", Buffer.from("small")], [preload, Buffer.from("bundle")]])`, `names = ["big.js", preload]`: expect `[]`. With `names = [preload]` (not replaced): expect one byte entry.
6. "unfit: a file kept on SAP without a recorded size counts the local file's stored size" (red): `remote = { "a.txt": "x".repeat(64), "k.bin": "k".repeat(64) }`; `files = new Map([["a.txt", Buffer.from("x\n")], [preload, Buffer.from("bundle")]])`; `names = [preload]`; `layout = { sizes: { "k.bin": X }, folders: [] }` (no size for `a.txt`, whose fallback is `storedSize("a.txt", Buffer.from("x\n"))` = 3). With `X = MAX_TOTAL_BYTES - 9`: `[]`; with `X = MAX_TOTAL_BYTES - 8`: one byte entry.
7. "Simulator records the stored size of each upload" (guard after Phase 1): `const s = new Simulator("$TMP", "T", []); await s.put("a.txt", Buffer.from("a\nb\n"), undefined); a.deepEqual(s.layout(), { sizes: { "a.txt": 6 }, folders: [] });`.

`test/sap.test.cjs`:

8. "FilestoreRepository: layout() holds the sizes and folders the last inventory read, empty folders included" (red): `const sap = fakeSap()`; deploy `files(app)` Full with a `FilestoreRepository(sap, "ZAPP", { pkg: "$TMP" }, "Test app")` as in the first test of the file; then `await fsx.createFolder(sap, "ZAPP", "empty", { pkg: "$TMP" })`. A new `FilestoreRepository(sap, "ZAPP", { pkg: "$TMP" }, "", true)`: `a.throws(() => repo.layout())` before any inventory; after `await repo.inventory()`, `repo.layout().folders` deep-equals `["controller", "empty", "img", "view"]`, `Object.keys(repo.layout().sizes).sort()` deep-equals `Object.keys(app).sort()`, and for every name `repo.layout().sizes[n] === sap.files.get(n).bytes.length`.

`test/flow.test.cjs`:

9. "unfitReport: an application too large gets its own warning" (red): `unfitReport([{ name: "", why: "application larger than FioriOps can read: x" }], "/w/app", "ZAPP", "fdm.config.json").warning` equals "Cannot deploy: app (application larger than FioriOps can read: x). After a deployment FioriOps reads the whole application back, files kept on SAP included. Nothing was sent." The existing "unfitReport: at most 20 rows and 5 names in the warning" stays green.

`test/commands.test.cjs` (Simulation):

10. "a simulated BSP that would be too large after the deployment stops before a request or a write" (red): `setup()`; `const big = { system: "SIM", client: "000", bsp: "ZBIG" }`; add `{ label: "ZBIG", description: "Big app", pkg: "ZFIORI" }` to `catalog`; set `"remote" + key(big)` to the local digests of `prepare(root, "webapp")` plus `"kept/big.bin": "b".repeat(64)`; set `"sizes" + key(big)` to `{ "kept/big.bin": 520 * 1048576 }`. Push `"Simulation", 0, "ZFIORI", "ZBIG"` and run `fdm.full` with `{ label: "", root }`. Assert: every answer asked; no asked title matches `/transport|Run the simulated deployment/i`; `st.get("requests", [])` empty; `st.get("history", [])` empty; `st.get("remote" + key(big))` unchanged; `ed.rows()[0].label === "Cannot deploy"`; a warning message matching `/^Cannot deploy: freestyle \(application larger than FioriOps can read: 52\d\.\d MiB on SAP after this deployment/`.
11. "a simulated deployment records the size of each upload" (red): `setup()`; deploy Full to a new simulated BSP as in the existing test "Simulation, transportable package: …" but in `$TMP` (answers `"Simulation", 0, "$TMP", "New BSP", "ZSIZE", "Size app", "Continue"`); then `st.get("sizes" + key({ system: "SIM", client: "000", bsp: "ZSIZE" }))["Component.js"]` equals `storedSize("Component.js", <local Component.js bytes>)`.

`test/core.test.cjs`, added in the source audit:

12. "unfit: the review probe's figures are refused: 525 MiB with files kept on SAP, 5,005 files and folders" (red; promotes review probe checks 036-B.1 and 036-B.2; added in the source audit, not run): (a) `unit = Buffer.alloc(15 * MiB, 0x89)`; `files` = `[preload, Buffer.from("bundle")]` plus `asset0.png` … `asset7.png` = `unit`; `remote` = `{ [preload]: "a".repeat(64) }` plus `asset0.png` … `asset7.png` and `kept0.png` … `kept26.png` with any digest; `layout = { sizes: <15 MiB for each asset and kept file>, folders: [] }`; `unfit(files, ["asset0.png", preload], remote, layout)` has one entry with `name: ""` whose `why` starts "application larger than FioriOps can read: 525.0 MiB on SAP after this deployment". (b) `files` = `[preload, Buffer.from("bundle")]`, `remote` = 4,994 entries `f0.js` … `f4993.js`, `layout = { sizes: {}, folders: ["empty_dir_0" … "empty_dir_9"] }`; `unfit(files, [preload], remote, layout)` has one entry whose `why` is "application larger than FioriOps can read: 5005 files and folders on SAP after this deployment, more than 5000".
