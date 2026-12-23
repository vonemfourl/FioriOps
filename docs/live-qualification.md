# Live qualification of a release candidate

The checklist for one run of FioriOps against a private SAP development system. The owner runs it; `docs/live-test-prompt.md` lets Claude Code on the owner's laptop lead through it. Nothing in this file is a result, and nothing here names a system: `SYSTEM`, `PKG` (transportable test package), `BSP1`, `BSP2`, `REQ1` and `USER_OTHER` are placeholders.

**Outcomes:** PASS, FAIL, BLOCKED (a precondition failed) or NOT RUN (with the reason, for example "not authorised"). A case that was not run is never PASS. A pass with the mock, in Simulation or in the editor test is not a live pass.

**For every case.** Kept privately, outside the checkout (`~/fioriops-live/<version>/`): the description of what was seen, the FioriOps output log, and the request contents where a request is involved. Public, only if the owner decides so: the case ID, its generic title and the outcome, in the form of `docs/live-result-template.md`.

## Before the run (with Basis)

Agree in writing:

- [ ] the system is a development system, and its release may be recorded privately;
- [ ] the client, and the test accounts: one for the run, a second one (`USER_OTHER`) for the lock cases, one without deployment authorization;
- [ ] a disposable BSP name for `$TMP` and one for `PKG`;
- [ ] the allowed operations: create and update of these BSPs, creation of transport requests, changes in SE80 to provoke conflicts;
- [ ] the time window, and who cleans up by hand afterwards. FioriOps never deletes files and never releases a request;
- [ ] the value of `login/fails_to_user_lock` (M3).

Record privately: the approved build (commit and the SHA-256 of the VSIX), the SAP release, the editor version and the operating system.

## Read-only discovery

Do this first. Nothing here changes SAP.

- [ ] LQ-R1 · **Test Connection.** One sign-in; the log shows no refusal.
- [ ] LQ-R2 · **Run SAP Diagnostics** with `BSP1` or a known application. The report says "GET only" and holds no host, user or file contents.
- [ ] LQ-R3 · **Preview Deployment** to a known application. The file list, the package and the counts match SE80; SE09 shows no new request.

## Stop rules

Stop, record what happened, do not retry, and ask the owner when any of these happens:

- SAP changed in a way the case does not describe;
- an authorization error that the case does not expect;
- the target (system, client, package, BSP or request) is not the one agreed;
- a user is locked.

## Cases

### Existing BSP and import

- [ ] LQ-01 · **Preview of a known application.** Expected: manifest ID, package and file list agree with SE80; files only on SAP are under Kept on SAP.
- [ ] LQ-02 · **Import into a new folder.** Expected: text and binary files arrive intact; unsafe names are refused; the files that were skipped are named.
- [ ] LQ-03 · **An application deployed with SAP's own tooling.** Note privately which dot names and `.Ui5Repository…` files it holds, and whether import refuses or skips them.
- [ ] LQ-04 · **Storage in SE80.** Text files open as page fragments, images as MIME objects. An update of a text file keeps its storage mode.
- [ ] LQ-05 · **An application below `webapp/` or `WebContent/` in its BSP.** Expected: the deployment writes into that folder and creates no second copy.

### Create and update

- [ ] LQ-06 · **A new local BSP with folders and files (`$TMP`, Full).** Expected: Verified; content, folders and description are right in SE80.
- [ ] LQ-07 · **An update.** Change one file and deploy Incremental. Expected: Verified, and only that file (plus the preload when the bundle changed) is written.
- [ ] LQ-08 · **A stale update.** See M1.
- [ ] LQ-09 · **Two creations of the same file at the same time**, on a disposable BSP only. Create the file in SE80 after the preview and before the write. A 404 followed by POST alone does not prove create-only behaviour: compare the content afterwards. If SAP replaced the other file, see Contingency.

### Delta and repeat

- [ ] LQ-10 · **200 originals plus preload**, Full. Expected: Verified.
- [ ] LQ-11 · **Two controllers and one view**, each with a change that reaches the bundle. Expected: exactly four file bodies are written, preload last.
- [ ] LQ-12 · **One bundled file added, deployed, then removed locally.** Expected: a warning, and the retained remote copy is listed under Kept on SAP.
- [ ] LQ-13 · **Deploy again with nothing changed.** Expected: zero mutations. Count operations (created or updated files, requests), not HTTP methods: reading the transport information is a POST and changes nothing.

### Conflict and interruption

- [ ] LQ-14 · **A file changed in SE80 after the preview.** Expected: the deployment stops before the first write and the change on SAP is untouched.
- [ ] LQ-14a · **An image and a controller changed in SE80, nothing here.** Expected: both under Remote changes; after pulling the controller, an Incremental deployment of another file leaves the image as it is on SAP and is Verified.
- [ ] LQ-15 · **A file changed between the file read and its PUT.** Expected: a stop, an entry in History, and the change on SAP is untouched.
- [ ] LQ-16 · **A build that fails.** Expected: nothing is written.
- [ ] LQ-17 · **Cancel in the middle, then Continue Deployment.** Expected: only the remaining files are written, then Verified.
- [ ] LQ-18 · **Network lost during the final check.** Expected: the run is not Verified; Continue Deployment finishes the check.
- [ ] LQ-19 · **Independent readback.** After LQ-17, compare two files in SE80 with the local ones.

### Transport

For `PKG`. After each successful run look into the request and its task in SE09 or SE10, and record privately which objects are in it (the whole BSP or single files) and any exception. FioriOps and the tester never release a request; for LQ-T05 to LQ-T07 use a request that Basis released, or release a disposable one by hand after agreement.

- [ ] LQ-T01 · New BSP, new request created in the dialog. Expected: request and task exist, the BSP is recorded there.
- [ ] LQ-T02 · Existing BSP, existing request chosen. Expected: only the changed files (and the preload when it changed) are written, all under that request.
- [ ] LQ-T03 · BSP locked in the user's own request. Expected: that request is used without a question.
- [ ] LQ-T04 · BSP locked in a request of `USER_OTHER`. Expected: a clear message and no change. Record privately what SAP does.
- [ ] LQ-T05 · A released, unknown or unsuitable request entered. Expected: refused before the first write.
- [ ] LQ-T06 · The request is released after the preview. Expected: refused before the first write.
- [ ] LQ-T07 · The request is released during the deployment. Expected: a stop marked Interrupted; Continue Deployment works with a new request.
- [ ] LQ-T08 · A user without the authorization. Expected: a clear message, nothing written.
- [ ] LQ-T09 · Network lost after several files, then Continue Deployment. Expected: only the remaining files are written, then Verified.
- [ ] LQ-T10 · A new request created, then the confirmation cancelled. Expected: no file written; the message names the empty request.
- [ ] LQ-T11 · Deploy again with no changes. Expected: zero mutations.
- [ ] LQ-T12 · Preview, and a plan with only conflicts. Expected: no request is created.
- [ ] LQ-T13 · An unused request after a cancel is reported as empty, and is offered again by the next deployment.
- [ ] LQ-T14 · A wrong package entered for an existing BSP. Expected: refused, nothing written.

### Runtime

The request result is not proof of runtime freshness: record separately what the browser shows.

- [ ] LQ-20 · Application index recalculated after a deployment: enabled, disabled, not available on the system, and denied by authorization. Expected: each ends with its own message, and the deployment stays Verified.
- [ ] LQ-21 · The standalone URL opens the application with the right client.
- [ ] LQ-22 · The Launchpad URL opens it with the right intent.
- [ ] LQ-23 · Debug sources load (`sap-ui-debug=true`), and the changed text is seen without a stale cache.

## Parallel inventory (candidate build)

- [ ] LQ-P01 · Only with the owner's agreement and the answer to M3; otherwise NOT RUN. Follow `docs/PUBLISHING.md`, "Parallel reads", steps 2 to 5, on a `$TMP` BSP with 50 or more files. Compare a build with `READ_LIMIT = 1` and a private test build with `READ_LIMIT = 6`: the preview lists must be equal, an Incremental deployment must end Verified, and an Import must succeed. Record the preview times, any refused request (401, 403, 429, 5xx, timeout), and whether SM04 or SM21 showed anything unusual (yes or no). The released constant stays 1 until the owner decides.

## Changed since the earlier DEV pass

The earlier run (2026-12-17) did not cover these. Recheck each on the release candidate.

| Changed                                               | Spec              | Case                                                                                                                                                                                              |
| ----------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pull keeps a newer local save                         | 023               | LQ-C1: save the file while the pull question is open. Expected: refused, your save stays                                                                                                          |
| Continue Deployment continues exactly one run         | 024               | LQ-17 with two applications interrupted                                                                                                                                                           |
| A retry overwrites only what was approved             | 025               | LQ-C2: interrupt a Full deployment, change a remaining file in SE80, continue. Expected: blocked                                                                                                  |
| Applications and Changes to Deploy agree              | 026               | LQ-17: compare both views                                                                                                                                                                         |
| A build is reused only when its inputs are known      | 027               | LQ-C3: `ui5.yaml` with another source folder; edit there after a preview. Expected: a new build                                                                                                   |
| An unconfirmed request creation is remembered         | 028               | LQ-C4: cut the network while a request is created. Expected: a warning at the next deployment; count the requests in SE09                                                                         |
| A teammate's new module keeps the preload a conflict  | 029               | LQ-C5: a teammate adds a controller and deploys. Expected: it is listed; after pulling it, the next deployment is as shown                                                                        |
| The preload is uploaded only when it changed          | 030               | LQ-C6: change only a comment. Expected: one file written, no preload                                                                                                                              |
| The size on SAP is checked before a request is chosen | 031               | Mock only; LQ-10 shows that the check does not refuse a normal application                                                                                                                        |
| The first edit after an import is compared with it    | 032               | LQ-02, Open in New Window, then edit one file. Expected: Local changes (1), no sign-in                                                                                                            |
| Every application gets its own transport request      | 1.0.0             | LQ-T15: deploy two applications of `PKG` one after the other. Expected: the second is asked for its request; deployed again, each uses its own                                                    |
| The default connection, two windows                   | ADR of 2026-12-23 | LQ-C7: with two windows and two connections, select one as default in window A, the other in window B, and the first again in A. Expected: both windows show the last choice, also after a reload |
| A deleted connection, two windows                     | ADR of 2026-12-23 | LQ-C8: add a connection in window A, delete it in B, reload both. Expected: it stays deleted                                                                                                      |
| The confirmed connection is checked again             | ADR of 2026-12-23 | LQ-C9: while window A asks to deploy, delete or edit its connection in B, then continue. Expected: a stop, nothing written                                                                        |
| Pull updates Applications                             | 1.0.0             | LQ-C10: a file changed here and on SAP, a second one only on SAP; pull the first. Expected: Applications names one file changed on SAP and no local change                                        |
| The documents agree with the evidence                 | 033               | None: documents only                                                                                                                                                                              |

## Measurements

Record only the category given here.

- [ ] M1 · **Is a stale timestamp ETag refused?** On a disposable BSP, change a text file in SE80 between the extension's read and its PUT. Category: refused / accepted.
- [ ] M2 · **Is the session kept by its cookie?** Run two previews in a row and compare the sign-ins in the log. Category: kept / not kept.
- [ ] M3 · **Failed sign-ins before a lock.** Never measured by trying: Basis states `login/fails_to_user_lock`. Category: above 6 / 6 or lower.
- [ ] M4 · **Are idle connections closed?** Run a preview after 5, 15 and 30 minutes without activity. Category: works / closed after idle, and after which pause.
- [ ] M5 · **Does a listing carry a version per file?** `listingFields` in the diagnostics report. Category: yes / no.
- [ ] M6 · **Is text or binary storage visible?** `storage` per file in the diagnostics report, checked against SE80 for one of each. Category: yes / no.

## Contingency

Each of these is the owner's decision; nothing changes by itself.

- **SAP replaced a competing file on create (LQ-09):** disable that path in a new release: "disable the path if SAP replaces a competing create".
- **SAP accepted a stale ETag (M1):** stop updates and transport deployments until it is fixed.
- **A transport case fails:** set `TRANSPORT_DEPLOY` in `src/cts.ts` to `false` and release that; see `docs/SAP-UAT-GUIDE.md`, section D. The patch prepared for 0.3.3 no longer applies.

## Privacy

The privacy and safety rules of `docs/live-test-prompt.md` apply to the whole run. `npm test` finds hosts, addresses, clients and transport numbers in the public documents; it cannot find user, package or BSP names. For those, the search with the private list in the prompt is the only check.
