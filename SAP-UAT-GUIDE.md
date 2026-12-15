# SAP acceptance runbook

**Status: pending. No live request or modification performed during development.**

## A. Corporate read-only checks available now

0. (0.2.0) Run SAP Diagnostics. Enter an existing BSP whose sources you have locally, and select that local project for comparison. The report opens as JSON in the editor and is stored under the extension's global storage. It uses GET only and contains no credentials, cookies, tokens, origin or file contents. Review it before sharing, because it does contain file paths.
1. Install the VSIX, configure a local profile and run Fiori Deploy → Run SAP Diagnostics. Inspect Fiori Deploy output for both paths, status and hints. An OK marker indicates recognizable text only. Have Basis confirm the authenticated principal, client and service alias.
2. Run Preview Deployment with the real profile (read-only on SAP). For a new BSP, use Search packages on SAP with the approved prefix; for an existing one, enter its exact name and check the package the preview reports. Compare the transport requests offered by a build made for the transport test (section D) with SAP. The separate selection commands of 0.2.0 were removed in 0.3.0. Check against known objects and a read-only account. Failed or empty parsing requires inspecting the sanitized XML shape.
3. Record release, patch, timestamp, path, method, status, response schema and advertised collections, allowed methods and content types. Ask Basis to review official documentation for the installed version. Provide sanitized results only. Exclude authentication, cookies, CSRF, source contents, personal names and internal hostnames.

## B. Engineering gate

Use reviewed contracts to implement the real adapter and contract fixtures. Require file-level create/update, authoritative digest or binary reads, sibling preservation, authorization, CTS recording and conflict protection. Where standard options fail, document the evidence and obtain separate backend design and installation approval. This VSIX cannot run phase C.

## C. Only with written authorization and a subsequent write-capable build

- Agree disposable BSP name, isolated package, owner, developer task, allowed endpoint list, recovery procedure and window. Inventory before any change. Verify creation and reject wrong package, unauthorized actor, locked object and released request.
- Create a test Workbench request and task. Confirm assignment in CTS. Do not release. Deploy 200 approved originals plus preload. Read back binary digests, inspect CTS and launch the application with caches accounted for.
- Change two controllers and one view. Capture sanitized request path, payload size and digest per operation. Require exactly four file bodies, preload last. Compare all untouched server digests and metadata. A complete ZIP fails the test.
- Add one source and expect two file bodies. Remove it locally and check warning and retained remote object. Repeat unchanged for zero writes. Break the build for zero BSP modifications.
- Introduce remote drift and verify the stop. Interrupt after several writes, compare journal to readback, retry only pending work and retest runtime. Test concurrent modification between preview and write.
- Have Basis review cleanup separately. Record each scenario with expected/actual, evidence reference, pass/fail, deviations, tester and sign-off. Stop on unexpected mutation or authorization. No automatic cleanup or rollback.

## D. Release gate and the transport test build (0.3.0)

Public builds refuse live deployment to transportable packages. `TRANSPORT_DEPLOY` in `src/cts.ts` is `false`, so `FilestoreRepository.validate()` rejects every non-local package once SAP's transport check has answered, and `createTransport()` creates no request. Both happen before the first write. `$TMP` deployment, Preview and baseline adoption are not affected. There is no setting for this.

The live transport test (FEATURE-PLAN.md, Feature 12, eleven scenarios) needs a build with the gate bypassed:

1. Only after the written approval and the agreement with Basis named in phase C.
2. In a separate checkout, set `TRANSPORT_DEPLOY` to `true` in `src/cts.ts` and run `npm run package`. Do not commit that change.
3. `npm test` fails in that checkout on purpose ("release gate: …"), so `factory/checks.sh` cannot pass and the build cannot be released by accident.
4. Install the VSIX only on the tester's machine. Never distribute it, and delete it after the test.

The gate is removed only in the release whose `TEST-RESULTS.md` holds the evidence for all eleven scenarios and names the tested SAP_BASIS and SAP_UI versions. No transport deployment has been run live so far.
