VERDICT: PASS

## Summary
- The gate is a build-time constant (`TRANSPORT_DEPLOY = false`, `src/cts.ts:36`); no setting, config file or stored state feeds it, and `package.json` contributes no configuration.
- The refusal sits in the engine before any write: `validate()` after SAP's read-only transport check, `put()` as a second guard, and `createTransport()` before its POST. Every live command builds its repository at `src/extension.ts:1067` and calls `validate()` first.
- `$TMP` (returns at `c.local` before the gate) and Preview / baseline adoption (`readOnly`) are untouched and each has a new test.
- No existing assertion was lost or weakened: the only changes to existing tests are four call sites in three tests (two in `test/sap.test.cjs`, two in one `test/cts.test.cjs` test), which now pass the explicit opt-in so they keep exercising the transport path. No `skip` or `only`.
- The docs say the gate and the transport path are covered by mocks only; no live SAP result is claimed.

## Findings
None.

## Notes
Checked against the base (`git diff claude/eager-fermi-n7qh4l...HEAD`), read `src/sap.ts` in full, `deploy()` in `src/core.ts` and the callers in `src/extension.ts`. `ByteWriter.write` is not called from `extension.ts`, `importer.ts` or `diagnostics.ts`, so `FilestoreRepository.put()` and `createTransport()` are the only live write paths the extension reaches. Tests were not rerun (gate passed on 6cd7d17, 55 of 55).

- `src/extension.ts:694` / `chooseRequest()`: with a transportable target the user still goes through the request picker, and for "Create new transport request…" through the description and the confirmation dialog, before the refusal appears. Nothing is written, so the spec is met, but the user confirms an action that is then refused. The builder left this for a follow-up because `extension.ts` changes were limited to the allowlist; it is worth a job of its own (refuse in `liveTarget()` once the package is known to be transportable).
- `src/sap.ts:107`: the `put()` guard only fires when the placement carries a request. A transportable placement without a request, written without `validate()`, would pass this guard and be sent without `corrNr`. It is not reachable today: `deploy()` calls `repo.validate(t)` (`src/core.ts:100`) before the first `put()`, and `extension.ts:1075` validates before that. A reason to treat `validate()` as the gate and `put()` as a backstop only.
- `test/sap.test.cjs:471` reads `src/extension.ts` as text to check the allowlist entry. No other test in the file reads sources; it works, but it breaks if the alternation order in `SHOWN` changes. The `host.cjs` run would be the natural place once it can run.
- The gate cannot be switched on by a user, but the two engine entry points take it as a default parameter (`FilestoreRepository` sixth argument, `createTransport` fifth). No caller in `src/` passes it; a later change in `extension.ts` that passes `true` would bypass the gate without failing the "shipped constant" test. Acceptable for a test seam; reviewers of later jobs should watch for it.
- `README.md:3` says the transport code is covered by "unit tests against mocks and read-only SAP probes". The wording is carried over from the base. The only recorded probe is the GET-only discovery in `SAP-API-FEASIBILITY.md:33-39`, which shows that `cts/transports` and `cts/transportchecks` are advertised; the transport check itself was never called live (`TEST-RESULTS.md:44`). Not a new claim and not a deployment result, but "read-only discovery shows the endpoints exist" would be more exact.
- `README.md:3` still opens with "Internal evaluation build 0.2.0" and `package.json` is 0.2.0, while the gate is described under "0.3.0 • unreleased" in `CHANGELOG.md` and "(0.3.0)" in `SAP-UAT-GUIDE.md` section D. The version bump belongs to the release, not to this job.
- `SAP-UAT-GUIDE.md:3` keeps its old status line ("No live request or modification performed during development"), which no longer matches `TEST-RESULTS.md` for `$TMP`. It predates this branch, understates rather than overstates, and its correction is FR-008 (out of scope per intake.md).
- `USER-GUIDE.md:21`: step 3 now mixes the "switched off" notice and the test-build instructions in one paragraph; readable, but a separate line for the notice would be clearer.
- The Simulator path is not gated (simulated transportable packages and requests still work). That is correct: the spec gates live deployment only.
