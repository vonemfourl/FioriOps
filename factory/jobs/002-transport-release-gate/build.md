STATUS: READY

# Build: Live Transport Validation and Release Gate (gate only)

## Summary
- Live deployment to a transportable package is refused in the engine before any write; `$TMP`, Preview and baseline adoption work as before.
- Creating a transport request is refused too, because the wizard creates it before the deployment is validated.
- The override is the build-time constant `TRANSPORT_DEPLOY` in `src/cts.ts` (false); there is no setting, and a build with it switched on fails `npm test`.
- README, user guide, troubleshooting, UAT guide and changelog say that transportable deployment is switched off; no live result is claimed.
- Round 1: gate, tests and docs built; `factory/checks.sh` passes with 55 of 55 tests.

## Changes
- `src/cts.ts`: `TRANSPORT_DEPLOY = false` and the refusal text `gated(pkg)`. `createTransport()` takes an `allow` parameter (default: the constant) and refuses before the request is sent.
- `src/sap.ts`: `FilestoreRepository` takes a sixth constructor parameter `transportable` (default: the constant). `validate()` refuses right after `transportCheck()` reports a non-local package, unless the repository is read-only. `put()` refuses a write that carries a transport request, in case `validate()` was skipped.
- `src/extension.ts`: one new prefix in the `SHOWN` allowlist, "Transportable deployment is switched off". Nothing else.
- `test/sap.test.cjs`: the two existing tests that deploy to or validate transportable packages pass the explicit opt-in (`false, true`); their assertions are unchanged. Four new "release gate" tests.
- `test/cts.test.cjs`: the two existing `createTransport` calls pass the opt-in; one new test that the default creates no request.
- `README.md`, `USER-GUIDE.md`, `TROUBLESHOOTING.md`: transportable deployment is switched off in this build, `$TMP` and Preview work.
- `SAP-UAT-GUIDE.md`: new section D, how the test build enables the path and that it must not be distributed.
- `CHANGELOG.md`: new "## 0.3.0 • unreleased" section.

## Acceptance criteria
User story 1 (the scope of this job, see intake.md):

1. [x] Transportable target, any deployment command: rejected with a clear message and zero writes. The only code that writes to the filestore is `FilestoreRepository.put()` (`src/sap.ts`); the extension builds the repository in one place (`run()`, `src/extension.ts:1067`), which every command including Retry goes through, and calls `repo.validate(target)`; `deploy()` (`src/core.ts:100`) validates again. Errors from `run()` are shown through `shown()` (`src/extension.ts:1453`), so the refusal reaches the user from both `validate()` and `createTransport()`. Test "release gate: a transportable target is refused with zero writes": `validate()` and `deploy()` reject with "Transportable deployment is switched off in this build: package ZDEMO …", with and without a request, for a new application and for an existing one in package ZDEMO locked in a request; no write is logged in either case and no file exists. Test "release gate: no transport request is created in this build" (cts): 0 calls to `createTransport`.
2. [x] `$TMP` deployment runs as before: test "release gate: $TMP deployment still works" ends `Verified` with every file byte-identical; all earlier `$TMP` tests pass unchanged.
3. [x] Preview and baseline adoption of a transportable target complete: test "release gate: preview and baseline adoption of a transportable target still work" (read-only repository, with and without a remembered request, validate and inventory succeed, zero writes). The earlier test "preview in a transportable package needs no request and can never write" passes unchanged.
4. [x] No setting turns the gate off: `package.json` contributes no `configuration`; the test "release gate: the shipped constant is off and no setting overrides it" asserts this and that `TRANSPORT_DEPLOY === false`.

Requirements: FR-001, FR-002, FR-003, FR-004 are met by the above. FR-014: README states the limit. Edge case "existing application whose real package is transportable, user selected `$TMP`": already refused by the package check (existing test, unchanged). User stories 2 and 3 and FR-005 to FR-013, FR-015 (live test, evidence, gate removal) are out of scope per intake.md and are not built.

All evidence is `node:test` output against in-memory mocks. Nothing was run against SAP.

## Validation
- `cd <worktree> && bash factory/checks.sh`: passed ("checks passed"; lint clean, 55 tests, 55 pass, 0 fail, 0 skipped; VSIX packaged; no development files in the VSIX).
- `npx prettier --check` on the changed Markdown files: clean.

## Notes for reviewers
- Found while building: `chooseRequest()` in `src/extension.ts` offers "Create new transport request…" and creates the request before `repo.validate()` runs. A gate in `validate()` alone would have let a gated build create a request on SAP and only then refuse. Because `extension.ts` changes were limited to the allowlist, the creation is gated in the engine (`createTransport()` in `src/cts.ts`). The user still sees the request picker and the creation prompt before the refusal; hiding them needs a change in `extension.ts`, which is left for a follow-up.
- A read-only transport check (POST to `/sap/bc/adt/cts/transportchecks`, changes nothing on SAP) still runs before the refusal; the gate depends on its answer.
- `SAP-UAT-GUIDE.md` still carries its old status line and phase B text ("This VSIX cannot run phase C"). Correcting the runbook is FR-008, part of the live test, and was left alone.
- `git status` shows `?? node_modules`: the link set up for this worktree, not part of the build and not staged.

## Log
### Round 1
Read AGENTS.md, the constitution, intake.md, spec.md and FEATURE-PLAN.md Feature 12. Added the gate constant and message in `src/cts.ts`, the check in `FilestoreRepository.validate()` and `put()`, the guard in `createTransport()`, and the allowlist prefix. Passed the explicit opt-in in the existing transportable tests without touching their assertions, added five tests, updated the docs. Three commits on `factory/002-transport-release-gate`: `b94c62d` (code and tests), `c0a9438` (docs), `b3401fe` (existing-application test case, docs mark the gate as covered by mocks only). No push, no PR (local mode).
