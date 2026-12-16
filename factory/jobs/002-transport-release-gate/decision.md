APPROVE

## Summary
- The job adds the release gate only: live deployment to a transportable package, and creating a transport request, are refused in the engine before any write.
- The gate is the build-time constant `TRANSPORT_DEPLOY = false` in `src/cts.ts`; there is no setting, and no caller in `src/` passes the opt-in.
- Round 1 gate is PASS (55 of 55 tests) and the code review is PASS with no findings; I reran `npm test` on `6cd7d17` and got the same 55 of 55.
- The change only tightens the write path: no dependency, no deletion, no transport release, no removed confirmation, no secret or TLS change, and the docs claim no live SAP result.
- Known cosmetic gap for a follow-up job: the user still walks through the request picker and the creation confirmation before the refusal appears.

## Why
All four acceptance scenarios of user story 1 (the scope set in intake.md) are met and each has a test that I read and reran. The diff stays inside the scope: two engine files, one allowlist entry in `src/extension.ts`, tests and docs. None of the things a human must always see for this project applies, since the change removes a capability that was never proven live instead of adding one; the owner still reviews `claude/eager-fermi-n7qh4l` before anything reaches main.

## Acceptance criteria
1. Transportable target, any deployment command, is rejected with a clear message and zero writes: met. `FilestoreRepository.validate()` refuses right after SAP's read-only transport check reports a non-local package (`src/sap.ts:68`), `put()` refuses a write that carries a request (`src/sap.ts:107`), and `createTransport()` refuses before its POST (`src/cts.ts:228`). I checked that the only live repository is built at `src/extension.ts:1067` without the opt-in argument and validated on the next statement, that `deploy()` validates again (`src/core.ts:100`), and that the message prefix is on the `SHOWN` allowlist. The create-request path is `createSapTransport()` at `src/extension.ts:694`, called without the opt-in from `chooseRequest()` -> `liveTarget()` -> `run()` (`:733`, `:892`), so its refusal reaches the same catch at `src/extension.ts:1450-1457` and is shown verbatim through `shown()`. The UI path itself has no automated test (`test/host.cjs` cannot run headless); this is from reading the code. Tests "release gate: a transportable target is refused with zero writes" and "release gate: no transport request is created in this build" pass in my rerun.
2. `$TMP` deployment runs as before: met. `validate()` returns at `c.local` before the gate; test "release gate: $TMP deployment still works" ends `Verified`, and the earlier `$TMP` tests pass unchanged.
3. Preview and baseline adoption of a transportable target complete: met. The gate is skipped for a read-only repository; test "release gate: preview and baseline adoption of a transportable target still work" passes with zero writes.
4. No setting turns the gate off: met. `package.json` contributes no `configuration`, and the test "release gate: the shipped constant is off and no setting overrides it" asserts that and `TRANSPORT_DEPLOY === false`.

Requirements in scope: FR-001 to FR-004 follow from the above; FR-014 is met by the README statement that live deployment is limited to `$TMP`. User stories 2 and 3 and FR-005 to FR-013 and FR-015 are out of scope per intake.md and were not built.

Notes carried from the review, none of them a blocker:
- `chooseRequest()` in `src/extension.ts` still asks for a request, and for a new request its description and confirmation, before the refusal. Nothing is written. Worth its own job: refuse in the target step once the package is known to be transportable.
- The `put()` guard only fires when the placement carries a request; `validate()` is the gate and `put()` a backstop. Not reachable without `validate()` today.
- The opt-in is a default parameter on `FilestoreRepository` and `createTransport()`. A later change that passes `true` from `src/extension.ts` would bypass the gate without failing the "shipped constant" test; reviewers of later jobs should watch for it.
- `README.md` still says "Internal evaluation build 0.2.0" while the changelog entry is under "0.3.0 • unreleased"; the version bump belongs to the release.
- `README.md`: this job rewrote the transport sentence and carried forward the phrase "read-only SAP probes". The recorded probe is the GET-only discovery in `SAP-API-FEASIBILITY.md` ("Target evidence (D)"), which shows that the CTS endpoints are advertised; `TEST-RESULTS.md` says transport creation, selection and recording were not exercised. The phrase sits in a sentence that explains why the path is off, so it is not a claim of live transport behaviour, but the owner may prefer "read-only discovery shows the endpoints exist".
- `SAP-UAT-GUIDE.md` keeps its old status line; correcting the runbook is FR-008 and out of scope.
