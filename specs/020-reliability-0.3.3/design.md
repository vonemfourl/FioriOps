# 020 · Reliability and release transparency (0.3.3)

Status: implemented, merged to main; transport gate kept open by owner decision (2026-12-16) · Baseline: `97f93f8` (0.3.2) · Source: an external review of 0.3.2 (score 6.5/10) with six fixes for 0.3.3.

## Problem

1. **A Deploy button deploys something other than what was reviewed.** Preview with no saved baseline compares directly with SAP. Its Deploy button (tree row and notification) runs `fdm.deploy` with only `{ root }`. That run reads SAP again and, still without a baseline, uses the *new* SAP snapshot as its baseline. A teammate's edit made between Preview and Deploy is then silently overwritten, and the run ends Verified.
2. **The listing hides how far the product was tested.** Demo clips are recorded in Simulation, transport deployment has no live evidence, and `test/package.test.cjs` forbids the very phrases that would say so. This breaks constitution principle VI.
3. **A run can fail half way for reasons known up front.** An empty file or a file too large to read back is refused only by the writer, after earlier files were written. A transport request is chosen, and possibly created, before the build, the inventory and the plan exist, so a Preview or a run that ends with zero uploads can still create a request.
4. **The Changes list is not accurate.** A file changed only on SAP appears as both a Conflict and Unchanged, and as an Upload. A file gone on both sides is listed as "Kept on SAP". With no baseline, an unknown build history counts as a build change, so a BSP that already equals the project still uploads `Component-preload.js`. A conflict-only plan can report "up to date".
5. **An import loses its baseline when it opens elsewhere.** Import stores the baseline in the importing window's `workspaceState`. "Open in New Window" and "Add to Workspace" (which turns a folder into an untitled multi-root workspace) read a different store, so the first deployment falls back to a fresh SAP snapshot.
6. **Pull narrows file permissions.** Pull writes a temporary file with `mode`, which the umask reduces, then renames it over the original. Under umask 0077 a 0640 file becomes 0600.

## Goals

- A Deploy action that came from a preview deploys exactly the reviewed plan, or nothing.
- The listing, the guides and the tests say what was tested where.
- Every failure that is known before the first write stops the run before the first write, and before any transport request is created.
- Conflicts, uploads, unchanged files and kept files are listed once each, and the tree, summary, log and confirmation agree.
- An imported baseline survives a move to another window or workspace, or the user is told it did not.
- Pull keeps the permissions of the file it replaces.

## Non-goals

- Closing the transport release gate (an owner decision, prepared as a separate proposal, see Fix 2).
- Live SAP runs, publishing, tagging (0.4.0 work).
- Moving orchestration out of `src/extension.ts` (0.4.0).

## Constraints

Constitution I–VI apply unchanged: no runtime dependencies; only `src/extension.ts` imports `vscode`; confirmation, real `If-Match` ETag, `corrNr`, readback; no deletion, no release; secrets only in SecretStorage; shown errors only from `SHOWN`/`message()`; no live claim without evidence.

## Detailed Implementation Plan

### Fix 1 · Deploy exactly the reviewed plan

**Record.** `src/core.ts` gets a pure, engine-side record and comparison:

```ts
export type Review = {
  id: string;            // randomUUID, opaque
  root: string;          // canonical (realpath) project root
  conn: string;          // profile id or SIMULATION
  system: string;        // endpoint URL, or "SIM"
  client: string;
  user: string;
  bsp: string;
  exists: boolean;       // BSP existed at preview (not fresh)
  pkg: string;
  source: Source;
  build: string;         // bundle.build fingerprint
  config: string;        // hash of the loaded fdm.config.json values
  base: string;          // hash of the saved baseline, "" when none
  local: Index;          // p.next.index
  remote: Index;         // the SAP inventory the plan used
  mode: "Incremental" | "Full";
  upload: string[];      // p.upload, in order
};
export function reviewMismatch(r: Review, now: Omit<Review, "id">): string | undefined
```

`reviewMismatch` compares every field; indexes with `sameIndex`, `upload` as an ordered path list. It returns the first differing field name (for the log only) or `undefined`. Records are frozen (`Object.freeze`, deep for the two indexes and the list). No credentials, no file contents.

**Store.** In `activate()`: `const reviews = new Map<string, Review>()` keyed by canonical root, so a newer preview of the same application replaces (and so invalidates) the older one. Removed by: a deployment that starts from it (consumed once, after the confirmation), any other deployment, Reconcile or Pull of that root, `forget(conn)` for its connection, and an edit or deletion of a connection. In memory only: a reload drops it, which makes the old buttons inert.

**Actions.** The tree row "Deploy N files" and the notification button pass `{ label: "", root, review: id }`. The generic dispatcher already passes `arg` when it has a `root`. `Row` gets `review?: string`.

**Run with a review.** In `run("deploy", arg)` when `arg.review` is set:

1. Look up `reviews.get(canonical(root))`. Missing or different `id` → stale.
2. Force reuse of the remembered target; if `reuse` is undefined (connection gone, project file changed) → stale. Never fall back to the wizard.
3. The mode is `record.mode`; `pickMode` is never asked.
4. Build, read SAP, and plan exactly as Preview did (same `direct` rule, same baseline).
5. Compute the current record and call `reviewMismatch`. Any mismatch → stale.
6. Stale: delete the record, write nothing, create no request, log the field, and show the warning "The deployment plan changed. Review the files again." with a "Preview Again" button that runs `fdm.preview` for that root. This prefix is added to `SHOWN`.
7. Otherwise continue to the request choice (Fix 3), the normal confirmation and `deploy()`. `deploy()` keeps its own `sameIndex(before, p.remote)` check and per-file `If-Match`, so a change after the confirmation is still caught.

Without `arg.review` (Command Palette, Applications row buttons, "Deploy…" in the conflict warning, retry), the run behaves as today, including the summary line "Compared directly with the files on SAP … Files that differ are overwritten."

### Fix 2 · Disclose the validation status

- README: a short "Preview release" statement directly under the tagline, above the clips, in the wording of the plan (Simulation clips, mock-tested, no live transport evidence, start on a disposable development app, no automatic rollback); each clip heading says "(Simulation)". "Verified" is explained: every uploaded file was read back and matched; it says nothing about the transport contents, the application index or a working launch.
- `package.json` description, `USER-GUIDE.md`, `TROUBLESHOOTING.md`, `SAP-UAT-GUIDE.md`, `PUBLISHING.md`, `CHANGELOG.md` aligned.
- `test/package.test.cjs`: replace the negative phrase test with positive assertions: README states the validation status and that clips are Simulation, the description names the transport capability and its status, both gate states asserted (open: experimental transport wording present; closed: `$TMP` wording present).
- Gate: kept open (ADR of 2026-12-16 stands). A closing proposal is prepared as `specs/020-reliability-0.3.3/close-transport-gate.patch` with its README wording, for the owner to accept or reject. With the gate open, the first live transport action of a session (request choice for a transportable package) shows "Transport deployment is experimental …" once in the request picker's placeholder and in the confirmation detail.

### Fix 3 · Validate the whole upload before anything is created

- `src/core.ts`: `export function unfit(files: Files, names: string[]): { name: string; why: string }[]` and `export const MAX_STORED_BYTES = MAX_BYTES` (16 MiB, the readback limit of `src/session.ts`). Per file: zero bytes → "empty"; stored size (binary: length; text per `isText`: length plus the number of LF not preceded by CR, because SAP stores text with CRLF) over the limit → "too large to read back". Aggregate over all planned files: total over `MAX_TOTAL_BYTES` or more than `MAX_NODES` files plus folders → "application too large".
- Called in `run()` right after `plan()` for every mode, Preview included, over `p.upload` (Full: every file). A non-empty result: no request, no write, the tree shows a "Cannot deploy" group with at most 20 rows (printable names) plus "and N more", and the error "Some files cannot be uploaded: …" (new `SHOWN` prefix) names the first five and the fix ("remove the file or add content", "split or exclude it in fdm.config.json").
- `Simulator.put` also refuses empty files (second line, like the live writer).
- Request after planning: `liveTarget` is always called with `needsRequest = false`; Simulation's `transport()` moves too. After the plan, the stale check (Fix 1), the unfit check, the conflict/baseline blocks and the zero-upload shortcut, and only for a mode that writes (Incremental, Full; never Preview, Reconcile, a retry that ends in Reconcile), the request is chosen (`chooseRequest` / `transport`), then the writing `FilestoreRepository` is constructed with it and validated. Creation keeps its own confirmation. If a request was created and the user then cancels the deployment confirmation, the log and a notification say "Transport request X was created and is empty. Nothing was uploaded."

### Fix 4 · An accurate Changes list

`plan()` changes, `added`/`modified` keep their meaning (local change since the baseline, drives the preload rule and the row labels):

| Case | conflicts | upload (Incremental) | unchanged | deleted (Kept on SAP) |
| --- | --- | --- | --- | --- |
| only SAP changed | yes | no | no | – |
| both changed to the same content | no | no | yes ("same on SAP") | – |
| local changed, SAP as baseline | no | yes | no | – |
| only on SAP | – | – | – | yes |
| in baseline, gone locally and on SAP | – | – | – | no |
| Full | listed | every file | none | as above |

- Unknown build history: a baseline whose `build` is `""` (direct comparison, import) does not force the preload; a recorded, different build still does.
- `run()`: the conflict/baseline block is checked before "up to date", in Preview and in Incremental. `counts` (Applications view) adds unresolved conflicts so a conflict-only app never shows "up to date".

### Fix 5 · Keep the import baseline across windows

- After an import, also write `globalState["handoff:" + sha256(realpath(folder))] = { system, client, bsp, index, ts }`.
- In `run()`, before reading the baseline: if `state.get(k)` is empty and a handoff for `realpath(root)` matches the target's `system`, `client` and `bsp` and is younger than 30 days → store it as the baseline for `k`, delete the handoff, log "Baseline from the import of BSP was used." Never replace an existing baseline (the handoff is then deleted). A mismatch keeps the handoff and changes nothing. Expired handoffs are deleted on activation.
- No file contents, no credentials: digests only, as the baseline today.

### Fix 6 · Keep file permissions on Pull

`src/pull.ts` `replace()`: after the exclusive write of the temporary file and before the rename, when the original exists and the platform is not Windows, `chmod(tmp, mode)` through the `Io` interface (`io.chmod`, defaulting to `fs.chmod`). New files keep the umask. Errors follow the existing cleanup path.

### Tests

- `test/commands.test.cjs` (new): loads `out/extension.js` with an in-memory `vscode` module (`test/vscode-fake.cjs`): commands, tree providers, Memento state, scripted quick picks, input boxes and message buttons, progress, `findFiles` over a temp workspace. Scenario of the plan: `test/freestyle` copied to a temp folder, Simulation, `$TMP`, existing simulated BSP `ZREVIEW`, no baseline, remote index = local digests except `Component.js`. Preview → capture the tree action and the notification action → change the remote `Component.js` digest → invoke → assert: third digest survives, zero writes, no baseline, no history entry, warning shown. Variants: remote addition, remote deletion, local edit, changed target, changed source, old notification after a newer preview, unchanged review succeeds once and a second invocation is stale, Command Palette deploy still warns about overwriting.
- `test/core.test.cjs`: `plan()` table above; `unfit()` limits (empty, at limit, over limit, CRLF expansion, aggregate); `reviewMismatch` field by field.
- `test/pull.test.cjs`: replace under umask 0077 and 0022 in child processes; mode kept, content right, cleanup on failure.
- Fix 5: command-level test with two fake workspace stores sharing one global store.
- Fix 3: command-level tests: invalid last file → zero writes and no request; Preview creates no request.

## Review record (Elephant-Goldfish)

Two Goldfish reviewers (implementation readiness, codebase details) read the plan above against the code at `97f93f8` without this conversation's context. Both rated it not ready. Resolution, as built:

| Finding | Resolution |
| --- | --- |
| 🔴 A request chosen after the plan breaks Simulation and live runs on transportable packages before the plan (both validators require a request) | Planning uses a read-only repository in every mode: `FilestoreRepository(..., readOnly = true)` and a new `Simulator` `readOnly` flag that skips the request check and refuses `put`. After the plan the request is chosen, the Simulator gets a fresh `requests()` and turns writable, or a writing `FilestoreRepository` is made; it is validated before the confirmation. Command test: Simulation `ZFIORI`, Preview asks nothing and creates nothing; Full creates the request after the plan. |
| 🟡 Record creation, `mode`, and the place of the stale check unspecified | The record is stored only when the Deploy row is offered (after the conflict and up-to-date checks); every run without a review id deletes the record of its root first. `mode = base or existing BSP ? Incremental : Full`. The check runs directly after `plan()`, before the tree, the preview, the counts and the log; a changed source (`switched`) counts as a mismatch. |
| 🟡 `Selection.request` and `where` computed before the request | The remembered request is kept across read-only runs and updated after the choice; `where` and the confirmation name the request. |
| 🟡 Aggregate limits use the wrong set | `unfit(files, uploads, remote)`: per-file checks on the uploads; node count over local files, files kept on SAP and their folders; byte total over local files (a lower bound: sizes of files kept on SAP are not known). Reconcile is not checked. |
| 🟡 Fix 4 table incomplete; preload double-listed | Predicates as built: `conflict = actual ≠ before ∧ actual ≠ local`; `upload = full ∨ (¬conflict ∧ actual ≠ local)`; `unchanged = ¬full ∧ ¬conflict ∧ actual = local` (may overlap `added`/`modified`, which still drive the preload rule, row note "changed here, already the same on SAP"). Unchanged: a file deleted locally but changed on SAP stays a conflict (no deployment deletes); a preload changed only on SAP is a conflict and not an upload, except in Full. Applications row: "N files to review" for plans with conflicts. |
| 🟡 Both gate states cannot be tested in one build | The open state is asserted on the README and description; the closed state is asserted on `close-transport-gate.patch`, and `git apply --check` keeps the patch current. ADR amended. The experimental note is always in the confirmation detail, and in the picker when it is shown. |
| 🟡 Gate check must come before request creation | `chooseRequest` checks `TRANSPORT_DEPLOY` right after SAP's transport check. |
| 🟡 Empty created request on every exit | A `try/finally` from the request choice to the end of the run reports "Transport request … was created for this deployment, but no file was uploaded into it." whenever no file was written or left uncertain. |
| 🟡 Fix 5: user not told; BSP proposal lost in the new window | A handoff that does not match the target is reported once per run (live only). `chooseLiveBsp` proposes the imported BSP. All ops adopt a matching handoff; an existing baseline is never replaced. |
| 🟡 `test/host.cjs` answer order; fake surface; phases and file list | Host answers updated (request answers only for writing runs). The fake covers what `activate()` and `run()` call; message buttons are clicked after the previous command settled. Built in the order Fix 6, 4, 3+1, 5, 2 with the suite green after each. |
| 🟢 SHOWN entry unnecessary for direct warnings; Fix 6 already done | Not added to `SHOWN` (shown directly, through `guard()`); Fix 6 landed first (`f7a6781`). |

Files: `src/core.ts`, `src/extension.ts`, `src/pull.ts`; `test/commands.test.cjs`, `test/vscode-fake.cjs` (new), `test/core.test.cjs`, `test/pull.test.cjs`, `test/package.test.cjs`, `test/host.cjs`; `README.md`, `package.json`, `USER-GUIDE.md`, `TROUBLESHOOTING.md`, `SAP-UAT-GUIDE.md`, `PUBLISHING.md`, `CHANGELOG.md`, `TEST-RESULTS.md`, the 2026-12-16 ADR; `specs/020-reliability-0.3.3/close-transport-gate.patch` (not applied).

### Code review (Goldfish, on the diff `97f93f8..50cf56f`)

No blocker. Fixed: the "created but no file uploaded" message now appears only when no write was attempted (a failed first file of a new BSP may already have created the application in the request); Simulation reports its unused simulated request the same way (command test). The dead request branch of `liveTarget` is removed. A remembered request is kept only for the same connection. A non-matching import handoff is reported once per session. Kept: a Preview with files that cannot be uploaded shows only "Cannot deploy" (its conflict mark is cleared); the node count of `unfit()` may differ by one from the inventory's own count around the root folder (unverified, far from the limit in practice).
