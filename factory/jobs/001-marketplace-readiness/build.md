STATUS: READY

# Build: Marketplace Readiness (mechanical part, rescoped)

## Summary
- The package is ready for a listing except for the owner decisions: publisher, licence/`LICENSE`, `private`, `displayName` and where to publish are unchanged. Nothing was published or pushed.
- `package.json` now has a true description (live deployment, limited to `$TMP`), a 256x256 PNG icon, category, the seven keywords, repository/homepage/bugs, and `vscode:prepublish`. `npm run package` needs no bypass flags.
- The VSIX holds 22 files: compiled code, README, CHANGELOG, LICENSE, two icons, USER-GUIDE and TROUBLESHOOTING. `.vscodeignore` is now an allowlist.
- The four legacy "(Simulation)" commands and the "Live transport creation is disabled." message are removed from the manifest, the code, the host test and the docs. The Simulation target is unchanged.
- New README for first-time users, `PUBLISHING.md` (steps and open decisions), CHANGELOG 0.3.0 entry and the FR-014 correction, and `test/package.test.cjs` (7 tests).
- Round 2 (documents only): the shipped documents no longer claim live evidence that `TEST-RESULTS.md` does not hold, for transport creation and for text-mode storage and its SE80 display; the missing evidence is listed in `PUBLISHING.md`.

## Changes
Branch `factory/001-marketplace-readiness`, four commits on top of `d09d0ac`: `5edc9c5`, `cf2a46c`, `6e8a67d`, `7c9a480` (round 2, documents only). 15 files.

- `package.json`: new `description`; `icon: icon.png`; `categories: ["Other"]`; `keywords`; `repository`, `homepage`, `bugs` (`https://github.com/vonemfourl/Fiori-Deployment-Manager`, from `git remote get-url origin`, no credentials or proxy host); `vscode:prepublish: npm run build`; `package` script is now `vsce package --no-dependencies`; the commands `fdm.package`, `fdm.bsp`, `fdm.create`, `fdm.transport` removed from `commands` and `menus.commandPalette`. `publisher`, `license`, `private`, `displayName`, `version` untouched.
- `icon.png` (new): 256x256 RGBA. `icon.svg` is a white-stroke glyph that would be invisible on a white listing, so it sits on a solid rounded square in dark teal-blue `#0F5E7A` (chosen so that it is not SAP's brand blue). Rendered with Chromium from the unchanged SVG by a throwaway script outside the worktree. `icon.svg` stays the activity bar icon.
- `.vscodeignore`: allowlist (`**`, then `!out/**`, README, CHANGELOG, LICENSE, both icons, USER-GUIDE, TROUBLESHOOTING). Nothing in `samples/` or `evidence/` is read at runtime (`grep` over `src/`: no reference).
- `src/extension.ts`: in `run()`, removed the `standalone` branch, the read-only branch for a live system that only those four commands reached (it held the "disabled" warning), the three early returns for `package`/`create`/`transport`/`bsp`, and the `deploying` flag, which is now always true. `transport()` (simulated request picker, still used by the Simulation target) lost its `create` parameter. The prompt order of the remaining commands is unchanged. The release-gate refusal of job 002 is untouched.
- `test/host.cjs`: the four `exec()` calls for the removed commands and their names in the PASS text removed. **Not executed: there is no desktop editor here.**
- `test/package.test.cjs` (new): see Validation.
- `README.md`: rewritten for new users (features, evidence table, requirements, setup, commands, where credentials and data are stored, known limits, non-affiliation note). Links only to USER-GUIDE.md, TROUBLESHOOTING.md, CHANGELOG.md and LICENSE, which all ship. Title is "Fiori Deploy Manager" (the `displayName` is not changed).
- `USER-GUIDE.md`: the first two sections ("Try it in Simulation", "Later runs") rewritten with the current command and view names; they named commands that no longer exist and `test/freestyle`, which is not in the VSIX.
- `TROUBLESHOOTING.md`: the row about typing ZDEMO (0.2.0 behaviour that no longer exists) removed; the "BSP X belongs to package Y" row corrected to what `FilestoreRepository.validate()` does now. The rest of the diff is table padding from prettier (`git diff -w`: one line).
- `CHANGELOG.md`: entry under "0.3.0 • unreleased"; "Package guard" of 0.2.0 corrected (FR-014); the test application name replaced by "a disposable test BSP" (SC-002). Round 2: a sentence at the head of 0.2.0 says the older entries describe internal evaluation builds and name internal documents; "verified on the reference system" removed from the transport-request line and from the text-mode item, each with a "Corrected in 0.3.0" note; a 0.3.0 bullet records both corrections.
- `PUBLISHING.md` (new, not in the VSIX): the open owner decisions, each with the file and field to change, and the publishing steps. Round 2: the version number is a decision of its own; a list of the SAP evidence that is missing before a first public release; a note that `factory/checks.sh` still uses the bypass flags.
- `SAP-UAT-GUIDE.md` step A.2, `INSTALLATION-GUIDE.md` (one sentence on packaging), `MARKETPLACE-CHECKLIST.md` (done items ticked, status line), `AGENTS.md` (one layout line: allowlist and PUBLISHING.md). These are outside the VSIX; they were changed because they named removed commands or flags.

## Acceptance criteria
In scope (intake):

1. [x] FR-004 PNG icon, SVG stays the activity bar icon: `file icon.png` → `PNG image data, 256 x 256, 8-bit/color RGBA`; viewed. Manifest: `<Icon>extension/icon.png</Icon>`. Test "listing metadata" reads the size from the PNG header and checks `viewsContainers…icon === "icon.svg"`.
2. [x] FR-005 links: manifest has `Links.Source`/`Links.Support` (`…/issues`)/`Links.Learn` (`…#readme`). Whether the repository becomes public is listed as an open decision in PUBLISHING.md.
3. [x] FR-006 no bypass flags: `npx vsce package --no-dependencies --out …` exits 0; README links in the VSIX are rewritten to `https://github.com/vonemfourl/Fiori-Deployment-Manager/blob/HEAD/<file>`. **They resolve only once the repository is public** (not checked; no network publish here).
4. [x] FR-007 note: README says "not affiliated with, sponsored by or endorsed by SAP SE". Display name not changed.
5. [x] FR-008 README: features, requirements, setup, credential storage, known limits, "Deploy All Files (Full)" and "Deploy Changed Files (Incremental)". **No screenshots: deferred to spec 007**, as the intake says. Live claims are limited to what TEST-RESULTS.md records (a development system, its SAP_UI release: `$TMP` deployment through the engine, import); everything else is labelled mocks or Simulation only. Since round 2 this also holds for text-mode storage: README and user guide state only the recorded probe (text-mode creation, CRLF conversion, mode fixed at creation) and say that the SE80 display, mode-keeping updates and the storage mode of the recorded runs are not in the record.
6. [x] FR-009 description: describes live deployment and the `$TMP` limit; test asserts it has no "read-only"/"simulated" and, while the gate constant is off, contains `$TMP`.
7. [x] FR-010: manifest `<Tags>sap,fiori,ui5,abap,bsp,deploy,adt</Tags>`, `<Categories>Other</Categories>`.
8. [x] FR-011: `rm -rf out && npx vsce package --no-dependencies` prints `Executing prepublish script 'npm run vscode:prepublish'...`, runs `tsc`, exits 0, and the VSIX holds 12 `extension/out/*.js`. No bundling, no runtime dependency.
9. [x] FR-012 / SC-002: `npx vsce ls --no-dependencies`:
   ```
   CHANGELOG.md
   LICENSE
   README.md
   TROUBLESHOOTING.md
   USER-GUIDE.md
   icon.png
   icon.svg
   package.json
   out/build.js
   out/config.js
   out/core.js
   out/cts.js
   out/diagnostics.js
   out/diff.js
   out/extension.js
   out/filestore.js
   out/importer.js
   out/sap.js
   out/session.js
   out/xml.js
   ```
   `grep -rlE "ZFDM_|client 100|sign-off|x-access-token"` over the unpacked VSIX: no file.
10. [x] FR-013 / SC-004: no contributed title contains "(Simulation)"; the four ids are gone from `commands`, `commandPalette`, `run()` and `test/host.cjs`; "transport creation is disabled" no longer occurs in `src/`. Tests 1 to 3 of `test/package.test.cjs`. Keyboard Shortcuts in an editor was not looked at (no editor here).
11. [x] FR-014: the "Package guard" entry no longer says applications outside `$TMP` are refused or that transportable packages are unsupported.
12. [x] SC-006 (record): PUBLISHING.md lists publisher, licence, `private`, display name, public repository and publication targets, each with the file to change.
13. [x] FR-017: no dependency added (`package.json` `dependencies` absent, dev dependencies unchanged), no secret or connection detail in the package.

Out of scope and unchanged, as the intake requires: FR-001, FR-002, FR-003, FR-015, the name part of FR-007. `git diff d09d0ac..HEAD -- LICENSE factory .specify` is empty; `publisher`, `license`, `private`, `displayName` in `package.json` are unchanged. FR-016 (host tests, install in a clean profile) cannot be done here and is a step in PUBLISHING.md.

## Validation
- `bash factory/checks.sh` in the worktree: passed (lint, 112 tests, 0 failed, packaging, VSIX file check), last run on the content of `7c9a480` (round 2).
- `node --test test/package.test.cjs`: 7 passed. They check: no "(Simulation)" title and no legacy id; the contributed commands equal exactly the names handled in `run()` plus the row commands (an unknown name would start the wizard); menus, keybindings and welcome links name contributed commands only; icon, category, keywords, links, description; prepublish script and no bypass flags; the VSIX file list (through `@vscode/vsce` `listFiles`) holds only listing files, every relative README link and anchor resolves to a shipped file, and no shipped file names the test application or client; README note and command names.
- `npx vsce package --no-dependencies` without bypass flags, from a tree without `out/`: exit 0, 22 files, 83 KB.
- `npm run host`: **not run** (no desktop editor). `test/host.cjs` was edited without being executed.
- `git status --porcelain` shows only `?? node_modules`: the symlink that was in the worktree before the build (`.gitignore` has `node_modules/`, which does not match a link). Not added.

## Notes to the orchestrator
- `factory/checks.sh` (protected, not edited) still packages with `--allow-missing-repository --no-rewrite-relative-links` and checks the VSIX with a denylist. Suggested: drop both flags, so that a missing repository or an unresolvable README link fails the gate, and replace the denylist by an allowlist. Until then `test/package.test.cjs` does the allowlist check inside `npm test`.
- `vsce ls` and `vsce package` now run the build first (`vscode:prepublish`), so the gate compiles twice more. It still passes in about 35 s.
- `specs/README.md` and the spec status were not updated.

## Things a reviewer should know
- `SapSession.lookup()` and `.transports()` now have no caller in `src/`; only `test/session.test.cjs` uses them. Kept, because removing them would cut existing assertions.
- The shipped CHANGELOG still has 0.2.0 and 0.1.0 text that is history of its time ("internal evaluation" headings, "Writes remain disabled", `isBinary=true`, names of files that do not ship). Since round 2 a sentence at the head of 0.2.0 says so. The two claims without evidence were corrected in round 2.
- Evidence looked for in round 2 and not found: `evidence/v0.2/sap-incremental.json` (the ten engine runs) has no field for the storage mode, and `SAP-API-FEASIBILITY.md` records all 12 first uploads as `isBinary=true` plus one text-mode probe. So the README says the storage mode of the recorded runs is not recorded. `TEST-RESULTS.md` was not touched.
- The description says "SAP Fiori and SAPUI5 apps … SAP ABAP system": descriptive use of the names; the trademark check is part of the open display-name decision.
- `version` is still 0.2.0 while the CHANGELOG heading is 0.3.0 unreleased; PUBLISHING.md has the step.
- The README states "VS Code 1.96 itself has not been tested" (from MARKETPLACE-CHECKLIST.md) and "sends no telemetry" (no telemetry code in `src/`).

## Log
### Round 1
Read AGENTS.md, the constitution, intake, spec and checklist. Removed the legacy commands and their code paths, added the metadata, icon and allowlist, rewrote the README and the two stale user-guide sections, wrote PUBLISHING.md and the manifest tests, corrected the changelog. Verified with the gate, a package run without bypass flags from a tree without `out/`, and an inspection of the unpacked VSIX.

### Round 2
Review `round-1/review-code.md`, VERDICT: CHANGES, documents only. No code, test or manifest change.

1. Finding 1 (CHANGELOG 0.2.0 said creating a transport request was "verified on the reference system"): removed from that line; the "Transportable packages" item now carries "(Corrected in 0.3.0: …)" saying transport creation, selection and CTS recording were covered by mocks only, were not exercised on the reference system, and that live deployment to transportable packages is switched off in 0.3.0. Added to the 0.3.0 bullets.
2. Finding 2 (text mode and SE80 stated as fact): I found no evidence the reviewer missed. `README.md` (feature bullet, evidence table row 1, a new known limit) and `USER-GUIDE.md` now state only the recorded probe and mark the SE80 display, mode-keeping updates and the storage mode of the recorded runs as not in the verification record. `CHANGELOG.md` 0.2.0: "All of this was verified on the reference system" replaced by a "Corrected in 0.3.0" note. `PUBLISHING.md` lists the missing evidence as open before a first public release.
3. Notes taken: one sentence at the head of the 0.2.0 entry about internal evaluation builds and internal documents; `PUBLISHING.md` names the version/CHANGELOG heading mismatch as a decision and notes the bypass flags in `factory/checks.sh`. `factory/checks.sh` not edited.
4. Not changed: `SapSession.lookup()`/`.transports()` stay (non-blocking, left for a later job); the long transport step in the user guide stays until spec 002 closes; `TROUBLESHOOTING.md` row "Files show under MIMEs in SE80" is unchanged (the review did not ask for it; it describes the same unrecorded SE80 display and may want the same wording).

Gate: `bash factory/checks.sh` passed, 112 tests, 0 failed. Commit `7c9a480`.
