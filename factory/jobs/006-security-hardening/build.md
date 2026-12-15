STATUS: READY

# Build: Security hardening

## Summary

- Import and pull share one rule for remote names (`src/names.ts`): dot names, `node_modules`, `package.json`, `ui5*.yaml`, a nested `webapp/manifest.json`, `*.config.js` modules and names with format characters are refused before anything is written. This closes the high finding SA-01 with SA-03 and SA-05.
- Values and text from SAP are validated or reduced to one plain bounded line before they reach a notification or the log (SA-02, SA-06); the quadratic search expression is gone (SA-04).
- Session cookies follow Domain, Path and expiry with limits (`src/cookies.ts`, FR-001/FR-002); import can be cancelled, a pull is bounded to 20 files and 64 MiB (SA-08, SA-09).
- Low and informational findings are fixed (SA-10, SA-11, SA-12, SA-16) or accepted in `SECURITY.md` (SA-07, SA-13, SA-14, SA-15); docs corrected (FR-015) and brought up to date.
- Everything is covered by `node:test` against mocks and temporary folders only. Nothing was run in a desktop editor, on Windows or against SAP; `PUBLISHING.md` lists that as open.

## Changes

Commits on `factory/006-security-hardening` (base `claude/eager-fermi-n7qh4l`), in the audit's fix order:

| Commit    | What                                                                                                    |
| --------- | ------------------------------------------------------------------------------------------------------- |
| `d60bc5a` | SA-01, SA-03, SA-05: name rule, used by import, pull and the deploy direction; `projects()`; pull cap   |
| `c429f37` | SA-02: `bspPackage()` validates; `shown()` and every notification go through `plain()`                  |
| `b6df427` | SA-06: `adtMessage()` is one plain line; constitution 1.0.1, ADR, `AGENTS.md`                           |
| `089316f` | SA-04: `parseSearch()` with the tokenizer, 1 MiB                                                        |
| `ec433a9` | FR-015 documentation corrections                                                                        |
| `525442e` | SA-08, SA-09: tests and the cancel message (the engine part is in `d60bc5a`)                            |
| `3a5a39c` | SA-10, SA-16                                                                                            |
| `4059fce` | FR-001, FR-002: `src/cookies.ts`                                                                        |
| `96519f8` | SA-11, SA-12, SA-15 comment                                                                             |
| `9da54c8` | CHANGELOG "Security" group, `SECURITY.md`, `THREAT-MODEL.md`, `PUBLISHING.md`, status table in the audit |

Files:

- `src/names.ts` (new): `toolName()` (the rule), `housekeeping()` (`.Ui5Repository…` at the top of a BSP), `refuseToolNames()` (count and up to three escaped names), `FORMAT`, `plain()` (one line, no control or format characters, no square brackets), `printable()` (escapes everything outside printable ASCII), `outermost()` (project roots not inside another project's `webapp/`).
- `src/cookies.ts` (new): `CookieJar` with `MAX_COOKIES` 32 and `MAX_COOKIE_BYTES` 4096.
- `src/importer.ts`: skips housekeeping files, refuses the rule's names before `mkdir`, takes an `isCancelled` callback, removes what it wrote on cancel (only after the "absent or empty" check passed), `ImportResult.skipped`.
- `src/pull.ts`: `MAX_PULL_FILES` 20 and `MAX_PULL_BYTES` 64 MiB; `collect()` refuses the count and the rule's names before any read; `localPath()` refuses them as a second layer; `canPull()` is false for them; `listing()` shows every path (no cap parameter).
- `src/filestore.ts`: `parseListing()` refuses format characters; `PACKAGE_RE` lives here now (re-exported by `src/cts.ts`); `bspPackage()` requires a package name; `parseApps()` descriptions and `adtMessage()` go through `plain()`; comment at `READ_LIMIT` (SA-15).
- `src/build.ts`: `snapshot()` and `stage()` skip `toolName()` names; one `SECRET` list for both (adds `.pfx`, `.env` to source mode).
- `src/config.ts`: `globToRegExp()` replaced by `glob()`, a state machine (pattern length × name length).
- `src/session.ts`: uses `CookieJar`; `parseSearch()`; `lookup()` and `transports()` removed.
- `src/cts.ts`: `clean` is `plain`.
- `src/extension.ts`: `projects()` uses `outermost()`; `guarded()` wraps the window API so every notification text passes `plain()`; `shown()` uses `plain()`; import has Cancel and logs skipped files; pull dialog shows every path; two new `SHOWN` prefixes ("Too many files to pull at once", "Too large to pull at once").
- `.specify/memory/constitution.md`: one sentence added to principle V, version 1.0.1 (see Decisions). `docs/adr/2026-12-15-sap-messages-are-shown-and-logged-as-one-plain-line.md` (new), `AGENTS.md` (rule 6, decisions list, layout).
- `evidence/v0.2/host-run1.txt`, `host-run2.txt`: the one line with the helper token and port in each is replaced by `[removed: token and port of a local editor helper process]`. Nothing else in them changed.
- Docs: `README.md`, `USER-GUIDE.md`, `CHANGELOG.md`, `TROUBLESHOOTING.md`, `SECURITY.md`, `THREAT-MODEL.md`, `PUBLISHING.md`, `API-SPECIFICATION.md`, `docs/SECURITY-AUDIT.md` (only a "Status after job 006" table appended).
- Tests: `test/names.test.cjs` and `test/cookies.test.cjs` (new); additions in `test/import.test.cjs`, `test/pull.test.cjs`, `test/sap.test.cjs`, `test/filestore.test.cjs`, `test/session.test.cjs`, `test/config.test.cjs`.

### Decisions a reviewer should check

1. **The rule.** Refused, case-insensitive: a segment starting with a dot, a `node_modules` segment, `package.json`, `ui5*.yaml`/`.yml`, `manifest.json` directly in a folder named `webapp`, and `*.config.{js,cjs,mjs,ts,cts,mts}`. The last group goes beyond the spec's list: editors' linters and formatters walk up from an opened file and run `eslint.config.js`, `prettier.config.js` and the like, which is the same chain as the `.eslintrc.js` the audit names. Not covered and accepted in `SECURITY.md`: `Gruntfile.js`, `gulpfile.js`, `karma.conf.js`, `tsconfig.json`, `jsconfig.json` (they need the developer to run the tool, or a package from the refused `node_modules`). Still imported: `-dbg.js`, `.map`, `Component-preload.js`, `test/`, `localService/`.
2. **`.Ui5Repository…` files are skipped and reported, not refused.** Only at the top level and only names matching `^\.Ui5Repository[A-Za-z]{1,40}$`. They are not written, not in the baseline, appear under Kept on SAP, and cannot be pulled. No listing of a real system with such a file is in `evidence/`, `TEST-RESULTS.md` or `samples/`, so the user guide and the code comment say this is taken from SAP's documentation, not recorded. Every other dot name (including `.project.json`, `.settings/`) refuses the import; there is no override.
3. **The deploy direction follows the same rule (behaviour change).** `snapshot()` and `stage()` no longer upload `package.json`, `ui5*.yaml`, a nested `webapp/manifest.json` or `*.config.js` modules, and `stage()` leaves `node_modules` out at every level (before: top level only). Reason: the two directions agree, so an application deployed by this extension can always be imported by it. Such files are silently not deployed, like dot files before; the user guide ("File policy") and the changelog say so.
4. **Pull.** Rows with a refused name get no pull button. Pull All Conflicting Files keeps such names in the request so that the whole pull is refused with a count, as FR-006 words it, instead of silently skipping them. More than 20 files are refused before any read (FR-007); 20 was the length the dialog showed before.
5. **Format characters** are refused in `parseListing()`, so a BSP that holds such a name cannot be previewed, deployed to, imported or pulled from ("Unsafe remote file name"). That is as strict as the existing refusal of `%`, `#`, `:` in remote names.
6. **SA-06 and the constitution.** The code now logs and shows SAP's message as one plain line of at most 200 characters. I changed the wording of principle V rather than log the status only, because the message is the only hint why a write was refused, and the transport check texts were already shown in cleaned form, so the old wording was ambiguous either way. Change: one sentence added, version 1.0.0 to 1.0.1; the governance section asks for an ADR and an `AGENTS.md` update, both are in `b6df427`. `factory/config.json` lists the constitution as protected; the orchestrator allowed this edit for this job.
7. **Cookies.** A cookie whose Domain does not cover the host is dropped; one that does is kept for this host only. A cookie **without** a Path applies to the whole origin, not to the browser's default path. A first version with the default path broke two existing session tests that model a path-less session cookie; rather than change those tests I kept the earlier behaviour for that case and documented it (`SECURITY.md`): user name and password go to every path of the origin anyway. Path is honoured when the attribute is present. Clearing on re-authentication or removal: every operation creates a new `SapSession` (`session(p)` in `src/extension.ts`), so no jar outlives one; a test shows a second session starts without cookies. No explicit clear call was added to the extension.
8. **SA-07 is accepted, not fixed** (reason in `SECURITY.md`): moving the YAML rewrite into a child process changes the build path and I could not run a desktop build here.

### Existing tests that were changed on purpose

- `test/pull.test.cjs` "a remote path maps to the file under webapp/": `.hidden` moved from the allowed names to an assertion that it is refused.
- `test/pull.test.cjs` "the confirmation lists exact paths…": the assertions for "and 3 more" and the uncapped log variant are replaced by assertions that all 23 paths are present and no "more" appears.
- `test/pull.test.cjs` "a pulled file that is never deployed gets no baseline entry": `.hidden` is no longer pulled; the test asserts it is not offered and refused, and keeps the other two names.
- `test/dist.test.cjs` "stage(): links, unsafe names…": `thirdparty/pkg/node_modules/x.js` is no longer expected in the staged files (decision 3).
- `test/session.test.cjs` first test: the two lines calling `lookup()` and `transports()` and their two mock branches are removed with the methods (SA-10). No test existed only for them.
- `test/config.test.cjs`: two lines call `glob()` instead of `globToRegExp()`, same assertions.

## Acceptance criteria

1. [x] FR-001 / SC-002 cookie rules: `test/cookies.test.cjs`, five tests against a loopback HTTPS server (Domain, Path, expiry and deletion with set-and-delete in one reply, limits, SAP's cookie shapes and HTTPS only). Mutation check: removing the Domain check or the Path match makes its test fail.
2. [x] FR-002 limits and clearing: 32 cookies, 4096 bytes, documented in `SECURITY.md` and `src/cookies.ts`; "a new session starts empty" in the fifth cookie test.
3. [x] FR-003 / SC-001: SA-01 fixed and tested (`test/names.test.cjs`).
4. [x] FR-004: SA-02 and SA-03 fixed and tested.
5. [x] FR-005 / SC-003: `SECURITY.md` and `THREAT-MODEL.md` rewritten; `grep -n "before production" SECURITY.md` prints nothing.
6. [x] FR-006 / SC-004: "a hostile listing cannot make import or pull write any file (loopback mock)": a loopback server lists `.git/config`, `.git/HEAD`, `node_modules/x/index.js`, `zapp/ui5.yaml`, `zapp/webapp/manifest.json` next to a normal application; import rejects, the folder stays empty and no file was requested; pull rejects as a whole and per name at `collect`, `inspect` and `replace`; the directory tree is unchanged. "each refused name alone stops an import before the first write" covers 23 names. `outermost()` has its own test.
7. [x] FR-007: "a pull shows every path or is refused before anything is read" (21 files: refused, 0 reads; 20 files: all paths in the text).
8. [x] FR-008: `test/sap.test.cjs` "a package name from SAP that is not a package name never reaches a message" (seven hostile values, no write attempted) and the `plain()` assertions. Not covered by a unit test: that `guarded()` in `src/extension.ts` is what every `show…Message` call goes through (it needs an editor).
9. [x] FR-009: `test/filestore.test.cjs` "the message of a refused write is one bounded plain line"; constitution, ADR, `SECURITY.md` say the same.
10. [x] FR-010: `test/session.test.cjs` "the package search answer is parsed in linear time": 4 × 1 MiB of hostile input in about 25 ms here, limit 5 s (the old expression needs more than 10 s for the first input alone by the audit's measurements).
11. [x] FR-011: "names with format characters are refused in every listing and never shown raw" and "a name with a direction override stops import and pull (loopback mock)".
12. [x] FR-012: "a cancelled import stops reading and removes what it wrote" (new folder removed, pre-existing empty folder kept, a non-empty folder never touched); "a pull holds at most 64 MiB of file content in memory".
13. [x] FR-013: `grep -n "lookup\|transports()" src/session.ts` prints nothing; `grep -rn csrfToken evidence` prints nothing.
14. [x] FR-014: SA-11 ("globs match in bounded time and exactly as the expression they replace": 24,000+ comparisons with the old translation, the audit's patterns under 3 s), SA-12 (in "the deploy direction never takes what an import would refuse"), SA-07/13/14/15 in `SECURITY.md`, SA-15 comment at `READ_LIMIT` and step 5 of the parallel-reads run in `PUBLISHING.md`.
15. [x] FR-015: (a) README, USER-GUIDE, CHANGELOG say "the requests and the mode handling are covered by unit tests against mocks; the SE80 display has not been recorded"; (b) TROUBLESHOOTING row reworded; (c) CHANGELOG pull entry and USER-GUIDE say CRLF only for files SAP stores in text mode; (d) USER-GUIDE and CHANGELOG give the address form for a namespaced BSP, marked as not opened on a real system.

## Validation

- `cd <worktree> && bash factory/checks.sh`: passed ("checks passed"; 176 tests pass, 1 skipped as before, 0 fail; VSIX packaged, no development file in it).
- Mutation checks on the compiled files (each restored afterwards): removing `refuseToolNames` in import or pull, the format check in `parseListing`, the package check in `bspPackage`, the Domain check, the Path match, the `outermost` filter, the pull cap or `plain()` in `adtMessage` makes the matching test fail.
- Not run: `npm run host` (no desktop editor; `test/host.cjs` was not touched). Not run on Windows. Not run against an SAP system. The Simulation smoke tests in a browser host are left to the orchestrator: the flows they use (preview, deploy/cancel/continue, pull a file, config defaults) go through `guarded()` for notifications and through the new checks in `collect()`; the file names in `samples/fdm-dummy/webapp` do not match the rule.

## Not done / open

- SA-07 is accepted, not fixed (decision 8).
- The notification wrapper, the import's Cancel button and the pull dialog were not seen in an editor.
- Whether real BSPs hold dot files other than `.Ui5Repository…` (for example from old Eclipse or Web IDE deployments) is unknown here; such an application would now be refused by Import with the count and example names. Listed in `PUBLISHING.md` under the SAP system checks.

## Log

### Round 1

Built the audit's fix order in ten commits, each with tests. Read `AGENTS.md`, the constitution, the three ADRs, the spec, the audit report, `SECURITY.md` and `THREAT-MODEL.md` first. Changed six existing tests on purpose (listed above). Amended the constitution by one sentence with ADR and version bump, as the job allowed for FR-009.
