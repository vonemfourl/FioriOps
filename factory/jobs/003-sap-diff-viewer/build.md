STATUS: READY

# Build: Side-by-Side Diff Viewer (Local vs. Live SAP)

## Summary
- After a preview, a file row in **Changes to Deploy** opens a side-by-side comparison with its copy on SAP (read-only SAP side); it also works in Simulation.
- New engine module `src/diff.ts` holds everything that needs no `vscode`: remote read, stale-preview check, text/binary decision, line-ending normalisation, bounded in-memory cache, URIs. 16 new `node:test` cases; gate passes with 86 tests.
- The overwrite confirmation of a Full deployment with conflicts has **Review Conflicts**, which cancels before any write and focuses Changes to Deploy.
- The Simulator now keeps the content it "received" (capped, persisted with its existing workspace state) so there is something to compare in Simulation.
- Not verified here: the real editor UI (no desktop editor, `npm run host` cannot run) and any live SAP system. No live SAP claim is made.

## Changes
- `src/diff.ts` (new, engine, no `vscode`):
  - `remote(reader, bsp, name)`: one GET; `undefined` on 404, rejects on every other failure and on an HTML login page, so a failed read never looks like an absent file.
  - `compare(name, local, remote, previewed)`: returns `stale` (digest of the fresh SAP bytes differs from the previewed index value, including created/deleted since), `binary` (either side fails `isText` from `build.ts`; size and SHA-256 summary) or `text` (SAP text converted to the local file's line endings, LF without a local file; a missing side is `""`; a leading byte order mark is dropped, as the editor does for files).
  - `Cache`: document text in memory, least recently used out, capped at `MAX_BYTES` (16 MiB); `clear(conn)` and `clear(conn, ts)`. A stored empty side (`""`) is distinct from a miss (`undefined`).
  - `rowFile(preview, arg)` (round 2): the previewed file a row argument names, or `undefined` for another root, an earlier preview or a name that was never listed; `onDisk` says whether it is a file under `webapp/`.
  - `uri` / `parse`: `fdm-sap:/<enc(conn)>/<enc(bsp)>/<path>?ts=<previewTime>`; the file path stays last, `safe()` runs on both ways.
- `src/core.ts`: `Simulator` gets two optional constructor arguments after the existing ones (`bodies`, cap) and a `body(name)` method; `put` stores the body as base64 while the total stays under `SIM_BODY_CHARS` (4 MiB of base64). `body()` rejects with "No simulated content for this file. Deploy it again in Simulation." when content was not kept or does not match the index. Existing interface and tests are unchanged.
- `src/extension.ts` (wiring only):
  - Two `TextDocumentContentProvider`s (`fdm-sap`, and `fdm-local` for staged content that has no file). They only serve from the cache; on a miss they throw "This comparison is no longer in memory…", never an empty document.
  - An in-memory `preview` record (root, preview time, connection, BSP, source, remote index, staged files) is set wherever the file rows are set, in every mode.
  - `fdm.diff`: reads the SAP side now, runs `compare`, then calls `vscode.diff`. Stale: warning with **Preview Again**, no diff opens. Binary: modal summary, no diff.
  - `fdm.open`: opens `webapp/<file>` of the row.
  - File rows carry `root`, `file` and a `contextValue` (`file` / `file open`). Kept on SAP rows are now file rows too.
  - **Review Conflicts** on the confirmation whenever the plan has conflicts (live and Simulation).
  - `forget(conn)` on connection Delete, Edit and Reauthenticate: clears the cache and the preview record of that connection and closes its comparison tabs.
  - Simulator bodies are loaded from and saved to workspace state key `bodies<key>` next to the existing `remote<key>`. Only simulated data goes there.
  - `SHOWN` allowlist: added "No simulated content for this file".
- `package.json`: commands `fdm.diff` (Compare with SAP, `$(diff)`) and `fdm.open` (Open Local File, `$(go-to-file)`); inline buttons and context-menu entries on `fdm2` file rows; both hidden from the Command Palette (they need a row).
- `test/diff.test.cjs` (new): 16 cases, see below.
- `test/host.cjs`: unchanged. Its build-files assertion (the new `Component-dbg.js` row has no command) still holds; checked in the fake-`vscode` run. The host test itself could not be run here.
- `USER-GUIDE.md` (new section "Compare a file with SAP", build-files bullet corrected), `README.md`, `CHANGELOG.md` (under 0.3.0 • unreleased), `AGENTS.md` (layout line names `diff.ts`).

### Command registration (the loop pitfall)
Every contributed command used to be registered in one loop that takes the `busy` lock, runs `run()` and drops arguments without `root`. `fdm.diff` and `fdm.open` are registered in their own small loop before it (`rowCommands`), and the main loop skips them (`if (command in rowCommands) continue`). They:
- require a trusted workspace (same warning text);
- never call `run()`, so no wizard;
- do not take the `busy` lock. `fdm.diff` refuses while another operation runs ("Another Fiori Deploy operation is still running."), because that operation is replacing the preview; `fdm.open` works at any time;
- share the error path of the other commands (`fail()`: allowlisted text via `shown()`, logged, shown as an error).

### Decisions a reviewer should know
- **Stale preview: message, no diff.** When SAP no longer matches the preview, the warning is shown and nothing opens. So a URI with a given preview time always maps to the same SAP content.
- **Which rows open a comparison on click:** text rows marked *changed* / *differs from SAP*, rows under Conflicts, and rows under Kept on SAP (they had no click action before). New, unchanged, binary and preload rows keep their old click; all file rows have the **Compare with SAP** inline button and context-menu entry (this is the FR-013 preload action).
- **Binary:** the click still opens the local file as before (source-files mode); **Compare with SAP** shows size and SHA-256 of both sides in a modal message.
- **Open tabs after a new preview:** the cache entries of the earlier preview are dropped, but an already open comparison tab keeps its text in the editor until closed. Reopening from the list uses the new preview. On connection Delete/Edit/Reauthenticate the tabs of that connection are closed.
- **Local side:** source-files mode: the real file under `webapp/` (editable). Build-files mode and Component-preload.js: the staged buffer of the preview as a read-only `fdm-local` document. No local file: empty `fdm-local` document.

## Acceptance criteria
Evidence is `node --test test/diff.test.cjs` (engine) and, for wiring, an ad-hoc run of the compiled extension against a fake `vscode` module in Simulation (scripts kept outside the repo: `/tmp/claude-0/s/528924964082/scratchpad/harness/drive.cjs` on a copy of `test/freestyle`, `/tmp/claude-0/s/528924964082/scratchpad/harness/drive2.cjs` on two copies of `samples/fdm-dummy`; not a substitute for the real editor). Nothing was run in a real editor or against SAP.

User story 1
1. [x] Click on a conflicting text file opens SAP vs. local, titled with application and path: fake-`vscode` run: Conflicts row `Component.js` has command `fdm.diff`; `vscode.diff` received `fdm-sap:/simulation/ZDIFF/Component.js?ts=…`, the file URI `webapp/Component.js` and title `app · ZDIFF: Component.js (Simulated SAP ↔ Local)` (live title: `(SAP ↔ Local)`). Real editor: not verified.
2. [x] LF/CRLF-only difference shows nothing: test "a file that differs only in LF/CRLF compares as equal text".
3. [x] CRLF on SAP, one edited line: test "CRLF on SAP with one edited line leaves exactly that line different"; also "the SAP text follows a local file that uses CRLF".
4. [x] Inline open-file action: `fdm.open` contributed as inline button on `viewItem =~ /^file open/`; fake-`vscode` run: it executed `vscode.open` on the row's file. Real editor: not verified.
5. [x] New preview, reopened comparison shows the new state: the preview time is in the URI and the old cache entries are cleared; tests "the cache tells an empty document from a missing one" (new preview, new key) and "the cache is cleared per connection and per preview"; fake-`vscode` run: after a new preview the old document is rejected, not empty.

User story 2
1. [x] SAP changed after the preview: test "a preview that no longer matches SAP is reported as stale" (changed, deleted, created; exact message text). Fake-`vscode` run: warning `SAP changed again since this preview. Run Preview again.` with **Preview Again**, no `vscode.diff` call.
2. [x] Expired session: test "reading the SAP side: content, absence and failures (loopback mock)": 401 → "Authentication failed or expired", 403, 500, HTML login page, connection cut, over 16 MiB → "Response too large"; each rejects, none returns content. Mock only.
3. [x] New file, empty SAP side: test "one-sided files get an empty document on the missing side"; fake-`vscode` run: SAP document is `""`.
4. [x] Kept on SAP, empty local side: same test; fake-`vscode` run: Kept row `util.js` opens with an empty `fdm-local` document and the SAP content on the left.

User story 3
1. [x] Confirmation includes Review Conflicts: fake-`vscode` run in Simulation with a conflict: `Overwrite 1 file that changed on simulated SAP? | Continue | Review Conflicts` (live: "…changed on SAP?"). Not covered by `node:test` (it is `vscode` code); real editor not verified.
2. [x] Choosing it cancels with zero writes and opens the view: same run: no history entry added, simulated index unchanged, `fdm2.focus` executed. The choice is handled before the journal and the first `save()`.

User story 4
1. [x] Binary rows: test "binary files never become a text comparison" (by name, by content, one side only). Fake-`vscode` run: `logo.png` row keeps `vscode.open`; Compare shows the summary and opens no diff.
2. [x] Preload comparison from the context menu: fake-`vscode` run: `fdm-sap:…/Component-preload.js` vs `fdm-local:…/Component-preload.js`, both non-empty.

Edge cases and other requirements
- [x] 16 MiB limit: "Response too large" in the loopback test; cache rejects anything above its cap.
- [x] FR-014/FR-015 memory only, cleared with the connection: SAP text lives only in `Cache`; `forget()` runs on Delete, Edit and Reauthenticate. Cache clearing is unit-tested; the tab closing in `forget()` was **not exercised** by any run.
- [x] FR-017: no new dependency; no credential handling added (a comparison creates a session the same way a preview does).
- [x] Build-files mode: fake-`vscode` run on the sample, build files previewed against the source-deployed BSP: changed rows carry `fdm.diff` and context `file` (no Open Local File button); new `-dbg.js` rows have no click command; `Component.js` opened as `fdm-sap` vs a non-empty read-only `fdm-local` document, title `… (Simulated SAP ↔ Local build output)`.
- [x] Sample files with a byte order mark (`model/bom.js`) and CRLF (`model/util/crlf.js`): unchanged after deployment, both sides equal in the fake-`vscode` run; test "a byte order mark is not shown as a difference".
- [x] Simulation: tests "the simulator keeps what it received, across a save and reload" and "simulated content that was not kept is an error, not an empty file".

## UI smoke test in Simulation (click path)
Project: `samples/fdm-dummy` (needs its `@ui5/cli`, as for any preview). Steps 1 to 4, 6 and 8 to 10 were replayed against the fake `vscode` module with these files; the real editor was not available.
1. Fiori Deploy view → **Applications** → title button **Deploy…** → pick the app (if asked) → **Simulation** → **Source files (webapp/)** → `$TMP` → **New BSP** → name `ZDIFF1` → a description → mode **Full** → **Continue**. Wait for "Deployed and verified 12 files".
2. Edit `webapp/controller/Main.controller.js`: change or add one line, save.
3. Click the **Preview** (eye) button on the application row.
4. In **Changes to Deploy** → **Upload**: click `controller/Main.controller.js` (*changed*). Expected: a diff tab titled `fdm-dummy · ZDIFF1: controller/Main.controller.js (Simulated SAP ↔ Local)`, left side read-only with the deployed content, only the edited line marked.
5. On the same row, click the inline **Open Local File** button: the file opens in a normal editor.
6. On the `Component-preload.js` row, click the inline **Compare with SAP** button (or right-click → Compare with SAP): both sides read-only, title ends with `(Simulated SAP ↔ Local build output)`.
7. Add a new text file, for example `webapp/model/extra.js`, preview again, use **Compare with SAP** on the *new* row: left side empty. A plain click on it still opens the file.
8. Delete `webapp/controller/Detail.controller.js` (the build still passes without it), preview again, expand **Kept on SAP**, click the row: right side empty, title ends with `(Simulated SAP ↔ Not in project)`.
9. Expand **Unchanged**, on `img/logo.png` use **Compare with SAP**: a dialog with sizes and SHA-256 ("Identical."), no diff tab. Also in **Unchanged**: **Compare with SAP** on `model/bom.js` and `model/util/crlf.js` shows no differences.
10. Review Conflicts needs a conflict. Shortest way: copy the project folder to a second folder in the workspace (without `node_modules` if it has its own), edit `webapp/controller/Main.controller.js` in the copy, then **Deploy…** from the view title → the copy → **Simulation** → **Source files** → `$TMP` → `ZDIFF1` → **Full**. The copy has no deployment record, so every file that differs from the simulated BSP is a conflict. Expected: "Overwrite N files that changed on simulated SAP?" with **Continue**, **Review Conflicts** and Cancel. **Review Conflicts** sends nothing (History gets no entry) and shows Changes to Deploy with a **Conflicts** group; clicking a row there opens the diff.

A BSP simulated before this build has digests but no content: comparing gives "No simulated content for this file. Deploy it again in Simulation."

## Validation
- `cd <worktree> && bash factory/checks.sh`: passed ("checks passed"; lint, type check, 86 tests, 0 failed, 0 skipped, VSIX packaging and content check).
- `node --test test/diff.test.cjs`: 16 passed (run as part of the gate in round 2).
- Ad-hoc fake-`vscode` runs of `out/extension.js` in Simulation (`drive.cjs`, `drive2.cjs`): all assertions passed; all 20 contributed commands registered once, no activation error.
- Not run: `npm run host` (no desktop editor), anything against a live SAP system. `TEST-RESULTS.md` is unchanged.

## Log
### Round 1
Built the whole spec on `factory/003-sap-diff-viewer` in four commits: engine and simulator content with tests; extension wiring and `package.json`; docs; a follow-up (byte order mark hidden, comparison content dropped after a verified deployment, a comparison whose preview was replaced during the read is not opened). Open points for review: the real editor behaviour (diff tab, inline buttons, provider error on a cache miss, tab closing when a connection is removed) is unverified here.

### Round 2
Gate passed in round 1; `round-1/review-code.md` asked for changes. One commit.
1. **Row arguments not checked against the preview** (`fdm.open`, `fdm.diff`): fixed. Both commands now go through `rowFile()` in `src/diff.ts`: a preview must exist, `root` must be its root, and `file` must be an own key of its staged files or its remote index. `fdm.open` also requires the on-disk condition (source files, not the preload, staged) and builds the path from the preview's root, not from the argument. Anything else shows "Run Preview again to compare files with SAP." and reads nothing from SAP. Test "row commands act only on files of the current preview" (traversal, inherited keys such as `__proto__`, other root, no preview, build-files mode, preload).
   - Follow-on in the row wiring: a file that is only in the baseline (gone locally and on SAP) has nothing to compare, so its row now gets no compare click and no buttons instead of a command that would be refused.
2. **Late `cache.set` after a forgotten connection or a new preview**: fixed. The `preview !== pv` check now runs after the local file read, directly before `compare` and `cache.set`; there is no `await` between the check and `cache.set`. This ordering is `vscode` code and has no `node:test` case.
- Non-blocking note taken: the conflict confirmation in Simulation now reads "Overwrite N files that changed on simulated SAP?". The other non-blocking notes (how often `bodies` is saved, the cap sum, the repeated HTML check, mixed line endings) are left as they are.
- Still unverified anywhere: the tab closing in `forget()`, and one-sided files, binary files and Review Conflicts in a real editor.
- Validation: `bash factory/checks.sh` passed (86 tests, 0 failed, 0 skipped). Both fake-`vscode` runs pass again, including preview → edit → preview → changed row opens the diff; they are not a substitute for the real editor.
