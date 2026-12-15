DECISION: APPROVE

## Summary
- The mechanical part of marketplace readiness is built and stays inside the rescoped intake: listing metadata, PNG icon, allowlisted VSIX, prepublish build, removal of the four legacy "(Simulation)" commands, public README, `PUBLISHING.md`, changelog corrections.
- The owner decisions are untouched: `publisher`, `license`, `private`, `displayName` and `version` in `package.json` are identical to the base, `LICENSE` has no diff, and nothing was published or pushed.
- Round 2: `GATE: PASS` (112 tests, 0 failed) and code review `VERDICT: PASS` with no findings. Both round-1 findings (live claims without evidence) are fixed in the shipped documents.
- The non-blocking notes of round 2 are acceptable as they are; none overstates live SAP evidence. They are listed below as follow-ups, not as conditions.
- Not covered anywhere: a desktop VS Code (`npm run host`, Keyboard Shortcuts) and any SAP system. Both are steps in `PUBLISHING.md` before a first publication.

## Why
The code change only removes paths that the four removed commands alone could reach; the prompt order, the confirmation, the ETag handling and the release gate of job 002 are as on the base, which the reviewer checked command by command and the Simulation smoke test confirmed. Everything else is metadata and documents, and the documents now claim only what `TEST-RESULTS.md` records. Publication itself stays blocked on decisions only the owner can take, and they are all written down in `PUBLISHING.md`.

None of the escalation triggers applies. Two come close: the `package` script and `vscode:prepublish` change the packaging path, and the README and `description` are public listing copy. Both are named in the intake's Scope (FR-006/FR-011 and FR-008/FR-009), nothing is published, and the copy describes what the product does and its limits; it presupposes no owner decision (read in full: the README names no marketplace, no licence, no publisher or extension ID, its title is "Fiori Deploy Manager" without "SAP" and step 1 is just "Install the extension"). No dependency, no access or secret handling, no factory or CI file is touched.

## Acceptance criteria
In scope (intake):

1. FR-004 PNG icon, SVG stays the activity bar icon: met. `icon.png` is in the diff, `"icon": "icon.png"` in `package.json`; `test/package.test.cjs` reads 256x256 from the PNG header and checks the activity bar icon.
2. FR-005 repository, homepage, bugs: met. Read in the `package.json` diff: plain https URLs of the GitHub repository, no credentials. Whether the repository becomes public is an open decision in `PUBLISHING.md`.
3. FR-006 packaging without bypass flags: met. The `package` script is `vsce package --no-dependencies`; build.md records exit 0. README links resolve only once the repository is public, which `PUBLISHING.md` states.
4. FR-007 (note only): met. The README carries the non-affiliation note; `displayName` is unchanged.
5. FR-008 README for new users: met, without screenshots (deferred to spec 007 by the intake). Live claims are limited to the recorded evidence since round 2.
6. FR-009 description: met. Read in the diff: describes live deployment and the `$TMP` limit, no "read-only" or "simulated".
7. FR-010 category and seven keywords: met. Read in the diff.
8. FR-011 prepublish build, no bundling: met. `"vscode:prepublish": "npm run build"`; no `dependencies` added.
9. FR-012 / SC-002 package contents: met. `.vscodeignore` is an allowlist of `out/**`, README, CHANGELOG, LICENSE, two icons, USER-GUIDE, TROUBLESHOOTING; the file-list test passes.
10. FR-013 / SC-004 legacy commands: met. Spot-checked myself: `grep` over `src`, `package.json` and `test` finds "(Simulation)", the four ids and "transport creation is disabled" only in the assertions of `test/package.test.cjs`. Keyboard Shortcuts in a desktop editor was not looked at.
11. FR-014 "Package guard" entry: met. Read at `CHANGELOG.md:69`: it now says an existing application is refused when the chosen package is not its real package, with a "Corrected in 0.3.0" note; nothing about refusing everything outside `$TMP`.
12. SC-006 record of open decisions: met. `PUBLISHING.md` lists publisher, licence, `private`, display name, public repository, publication targets and version, each with the file to change.
13. FR-017: met. No dependency, no secret, no connection detail in the package.

Out of scope and unchanged, as the intake requires: FR-001, FR-002, FR-003, FR-015, the name part of FR-007. FR-016 (host tests, clean-profile install) is a step in `PUBLISHING.md`.

My own checks: README, the `CHANGELOG.md` and `USER-GUIDE.md` changes and `test/package.test.cjs` read in full (the feature bullets and the evidence table label every area as live, mocks or Simulation, in line with the round-1 review's comparison with `TEST-RESULTS.md`; the tests assert what build.md says they do); `npm test` in the worktree, 112 passed, 0 failed; `git status` shows only the `node_modules` link that was there before; the owner fields compared field by field with the base; the base moved since the branch point only in `factory/jobs/001-marketplace-readiness/`.

## Non-blocking notes of round 2, and why they do not block
- "covered by unit tests against mocks" for the SE80 display (`CHANGELOG.md:56`, `README.md:104`, `USER-GUIDE.md:28`): imprecise, since a mock cannot show what SE80 displays. Each of the three sentences also says that the SE80 display is not in the verification record, so no live behaviour is claimed. Acceptable.
- `TROUBLESHOOTING.md` row "Files show under MIMEs in SE80": its last clause states the unrecorded SE80 result. Nothing reaches the public before the owner closes the missing-evidence list in `PUBLISHING.md`, which names the SE80 display, and the README and user guide shipped next to it say that display is not recorded. The row's text predates this job and the file shipped in the VSIX before it. Acceptable for a merge; that list names only README, user guide and change log, so the row is named in the follow-ups below.
- `SapSession.lookup()` and `.transports()` without a caller in `src/`: dead code that existing tests still exercise. Acceptable.
- `test/host.cjs` edited without a run: the edit only removes four calls and their names; the next host run is a step in `PUBLISHING.md`. Acceptable.

Follow-ups for the orchestrator's run summary (not conditions of this approval): reword the three "covered by unit tests" sentences and the TROUBLESHOOTING row when the SE80 evidence is recorded or with the next change to these files; drop the two bypass flags from `factory/checks.sh`; remove or justify the two unused `SapSession` methods; record the next `npm run host` run.
