# SAP acceptance runbook

**Status: the owner reports live runs on an SAP development system, the cases of `docs/live-test-prompt.md` (2026-12-17) and transport deployments end to end (2026-12-21): see "Real SAP systems" in `docs/TEST-RESULTS.md`. A record that names the SAP release is still open.**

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

## D. The live transport test

The qualification of a release candidate follows `docs/live-qualification.md`; its cases LQ-T01 to LQ-T14 are the transport scenarios below.

To run sections A and D with Claude Code on the owner's laptop, use the prompt in `docs/live-test-prompt.md`. It keeps every SAP detail, log and result outside the repository.

Since 0.3.1 the released build deploys to transportable packages: `TRANSPORT_DEPLOY` in `src/cts.ts` is `true` by owner decision (2026-12-16). The owner reported transport deployments run end to end on 2026-12-21; creating a new request from FioriOps was not reported separately. Up to 0.3.0 the build refused it.

The live transport test (FEATURE-PLAN.md, Feature 12, eleven scenarios) has no record per scenario yet. To make one, with the released build:

1. Only on a development system, with a transportable test package, a BSP name that may be thrown away, and the agreement named in phase C.
2. Run the eleven scenarios. After each deployment check the request in SE09 or SE10: the BSP application and its files are recorded in it.
3. Record in `docs/TEST-RESULTS.md`: SAP_BASIS and SAP_UI versions, the date, the outcome of every scenario, every refusal SAP gave, and the FioriOps output log without host and user names.

Until that record exists, no document names a supported SAP release. If a scenario fails, set the constant back to `false`, say in README and listing that live deployment is only for local objects (package `$TMP`), and release that; `test/package.test.cjs` checks both states. The prepared `specs/020-reliability-0.3.3/close-transport-gate.patch` is for 0.3.3 and no longer applies.

Since 0.3.3 a transport request is chosen or created only after the plan, when files are to be uploaded. Add to the scenarios: a Preview and a plan with only conflicts create no request; a request created and then not used (cancel at the confirmation) is reported as empty.

## E. Recovery drills

Run these on a development system with a throw-away BSP before you rely on FioriOps. The steps for each result are in `docs/USER-GUIDE.md`, "Recover from a failed or wrong deployment".

1. **Cancelled.** Cancel a deployment after the first file, then Continue Deployment. Only the remaining files are uploaded.
2. **Connection lost.** Cut the network during an upload, reconnect, then Continue Deployment. The uncertain file is read first.
3. **Colleague's change.** Cancel a deployment, change one of its files in SE80, then Continue Deployment. It stops, and the change in SE80 is still there.
4. **Go back.** With recovery snapshots on, deploy a wrong version, then Restore Previous Version. SAP holds the old content, and files the deployment created are still there and listed.
5. **By hand.** Remove a created file in SE80, and an unused request in SE09.

Restore was tested with mocks and Simulation only (`docs/TEST-RESULTS.md`), so drill 4 is also its first live test.
