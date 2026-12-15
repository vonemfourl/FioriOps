VERDICT: PASS

## Summary
- The branch adds `src/pull.ts` (headless), two row commands in `src/extension.ts`, a stricter `localSafe`, 17 `node:test` cases and docs. It meets FR-001 to FR-011 and the intake decisions.
- Path handling held against a probe of 44 hostile names (ADS, UNC, drive letters, Unicode slash look-alikes, device names, very long and deep names) run against `out/pull.js`: every write stayed below `webapp/`, no temporary file was left, and a parent swapped to a link during the write was refused with nothing written outside.
- Nothing reaches SAP except GETs; confirmation is modal and comes before any write; the baseline is patched for written files only; the old plan is dropped before the new preview runs.
- Tests use real temporary folders and real symbolic links with exact tree comparisons; the junction test is skipped visibly off Windows. The handler itself has no repo test (see Notes).
- No blocking findings. Windows and live SAP remain unverified, and the docs say so.

## Findings
None.

## Notes
What was checked, and the points that are not blocking.

Path handling (`src/pull.ts`, `src/importer.ts`)
- `localSafe` rejects per segment: empty, `.`, `..`, `< > : " | ? * \`, U+0000 to U+001F, U+007F to U+009F, trailing dot or space, device names with any extension or spaces, more than 255 UTF-16 units. With `:` and `\` gone, a drive letter, UNC path or alternate data stream cannot be formed on Windows, and `localPath` checks the joined path again. Reasoned for Windows, executed on Linux only.
- Accepted and harmless (stay inside `webapp/`): U+2215, U+FF0F, U+2044, fullwidth dots (NTFS does not fold them), ` con`, `clock$`, `~`, `.git/config` below `webapp/`.
- `%` and `#` pass `localSafe`, and a local file with such a name makes `snapshot()` fail with "Unsafe file path" on every later preview. Not reachable today: the filestore listing and `readFile` call `safe()` first (`src/filestore.ts:80`, `:229`), and Simulation names come from local files. `pull.ts` relies on that; calling `safe(rel)` in `localPath` would make it independent.
- Bidi and zero-width characters (U+202E, U+200B, U+2028) are accepted and shown in the confirmation and the output channel. The file still lands in `webapp/`, but the displayed name can mislead. Consider rejecting U+200B to U+200F, U+2028 to U+202E and U+2066 to U+2069 in `localSafe`.
- Windows 8.3 short names: a remote file `MAINVI~1.XML` could resolve to an existing longer-named file in the same folder. It stays in `webapp/`, the confirmation says "will be overwritten" with the short name. For folders the `realpath` comparison refuses it. Untested, Windows only.
- Names over 255 bytes in UTF-8 (200 times "é") end as "Could not read webapp/…" from the OS instead of "Unsafe remote file name". Fail-closed.
- The `realpath` comparison can refuse a legitimate folder on macOS when the stored name is NFD and SAP's is NFC, and it has never run on Windows. Fail-closed; worth a line in TROUBLESHOOTING once seen.

Links and races
- `inspect` runs `lstat` on the project folder, `webapp/`, each existing folder and the target; `replace` runs it three times (before, after the folders exist, after the temporary file is written). The temporary file is created with `wx` and a 48-bit random name in the checked folder. `rename` replaces a link placed at the target instead of following it.
- Residual window: between the last `inspect` and `rename`, and between `inspect` and the `wx` create, a process with write access to the project can swap a parent folder. Node has no `openat`, the attacker already owns the project folder, so this is reasonable. If the swap happens before the last check, the temporary file is removed through the same path (probe confirmed nothing left outside).
- Cleanup removes the temporary file and only folders the call created (`rmdir`, so only when empty).
- An existing file keeps its mode bits, minus the umask (0664 becomes 0644 under umask 022). Hard links are broken on purpose and tested.

`localSafe` and the importer
- New rejections: DEL and C1 controls, `CONIN$`/`CONOUT$`, device names followed by spaces. None is a name a UI5 application legitimately has. `test/importer.test.cjs` is unchanged and passes in the gate.

Handler (`src/extension.ts` `pull`)
- Names come from the preview (`pullRows`), never from the argument; a row of another root or an earlier preview gives the "Run Preview again" warning. `source === "dist"` and `Component-preload.js` are excluded in `canPull`, used by both the menu context and the handler.
- A row under Upload whose file is also a conflict, invoked directly: the check is by file name against `pv.conflicts`, so it is the same file with the same confirmation as from its Conflicts row. The commands are hidden from the palette and the menu is not shown there. Harmless.
- The ` pull` suffix on the row context: no code or test compares the context string exactly (`rowFile` and `test/host.cjs` do not read it), and the existing `^file` and `^file open` menu clauses still match.
- `refresh()` in the registrar's `finally` rebuilds the Applications view from history, the stored selection and `counts`; the pull deletes the `counts` entry, so no "N files to deploy" from the old plan survives a failed re-preview.
- FR-003 and the cap: past 20 paths per group the dialog ends "and N more" and the full list goes to the output channel before the dialog opens. Only Pull All can reach that. The dialog says where the full list is; acceptable, since a modal with hundreds of lines is unusable, but it is a deliberate reading of "listing the exact local paths".
- Cancel throws before `write`; no state is touched before it. The busy lock is taken in the registrar and released in `finally`. Registration is in `rowCommands` like `fdm.diff` and `fdm.open`.
- After a pull `preview` is set to `undefined`, the cache cleared and the view replaced before `run("preview")`, so a failed or dismissed preview leaves the placeholder, not the old plan. When the first write fails (0 written) the old plan stays, which is still true.
- All new texts match `SHOWN`; OS errors are replaced by "Could not read|write webapp/<rel>" with the original only as `cause`, which `fail` passes through `shown()` again. Absolute paths appear only in the confirmation and the output channel, and only below the project.
- `snapshot(pv.root).then(…, () => new Map())` swallows a snapshot error on purpose (then only existing entries are patched). Acceptable, the following preview reports the real error.
- After pulling the last source conflict, `Component-preload.js` can stay a conflict when SAP's preload changed too, so an Incremental deployment is still refused. USER-GUIDE says so; the single-file success message does not. A short hint there would help.

Decisions and extras in build.md
- No baseline entry for a pulled file that is never deployed: correct. `plan()` uploads the preload whenever a baseline name is missing from the local files, so an entry would do exactly that on every run. Tested.
- Case-only name check: a sound extra; without it a pull on Windows or macOS would overwrite a differently spelled file while the confirmation says "created".
- Unsaved-editor guard: sound; it runs before the confirmation and only reads editor state. Not tested in the repo.
- `realpath` second check: redundant with `lstat` on POSIX, fail-closed, unverified on Windows (see above).
- Stricter `localSafe` for the import too: acceptable, documented in CHANGELOG and USER-GUIDE.
- Dot names can be pulled into `webapp/` (for example `.vscode/settings.json` below `webapp/`, which the editor does not read as workspace settings): same as the importer, the path is in the confirmation, and such files stay under Kept on SAP. Acceptable.
- Refresh behaviour and the Upload-row case: see Handler.

Tests
- Real: `mkdtemp` under the OS temp folder, `symlinkSync` for file, folder, dangling, nested, `webapp/` and project-folder links, full tree comparison before and after, exact error texts. The GET-only test uses a real `SapSession` against the loopback HTTPS mock and asserts every request starts with `GET `.
- Loose: `a.ok(seen.length >= 5)` and `fails(…, /./)` in the GET test (the next line pins the message, so fine).
- Not tested in the repo: the handler's unsaved-editor guard, the cancel path, the state update, the placeholder row and the "SAP changed again" sentence. The decisions inside them (`pullRows`, `collect`, `listing`, `write`, `patched`) are all tested headless, and the handler is composition like `diff`. Acceptable for this job together with the orchestrator's Simulation smoke test. A `test/host.cjs` case (pull, cancel, pull again) should follow when a desktop editor is available.

Docs
- README, USER-GUIDE, TROUBLESHOOTING and CHANGELOG match the code, state mocks, temporary folders and Simulation as the only coverage, and state that bytes are written as SAP returns them. `TEST-RESULTS.md` is untouched.
- CHANGELOG: "so they have CRLF line endings" holds for files SAP stores in text mode only; text files that 0.2.0 created in binary mode come back with the endings they were uploaded with. "usually CRLF" would be exact.
