# 021 · Quality plan toward 0.4.0

Status: proposed · Baseline: 0.3.3 candidate on `main` · Measured with `docs/scorecard.md` (fixed rubric, side-by-side scoring of the previous release).

## Why scores went down while the product improved

The 6.5 for 0.3.2 and the 5.5 for the 0.3.3 candidate came from two graders with two different rubrics; the second was told to be adversarial and to give 8 or more only with strong evidence. Neither number says how 0.3.3 compares with 0.3.2. From now on both versions are scored with the same rubric and prompt in the same session (`docs/scorecard.md`), and the plan below names evidence, not promised numbers: an LLM grader moves by about a point on its own.

Measured baseline (same rubric, fresh graders, 2026-12-16): 0.3.2 scores 4.8, the 0.3.3 candidate 5.1. The details are in the record of `docs/scorecard.md`.

## What holds the score down

The categories with the lowest scores share four causes. Three can be fixed in this repository; one needs the owner's SAP system.

| Cause                                                                                    | Categories it holds down                                  | Who                                              |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------ |
| No recorded run on a real SAP system, no editor host run since 0.2.0, nothing on Windows | Production readiness, Testing, Product, Security          | Owner's laptop                                   |
| All orchestration in one ~1,170-line `run()`; deploy flow 56% covered                    | Architecture, Code quality, Testing, Developer experience | Here                                             |
| No CI                                                                                    | Testing, Production readiness                             | Here (workflow file), owner (repository setting) |
| Every deployment reads every SAP file 3–4 times, one at a time                           | Performance, Developer experience                         | Here (mocks), owner (live confirmation)          |

Stale internal records (version number, `TEST-RESULTS.md` mixing 0.2.0 and 0.3.3, `ARCHITECTURE.md`, `PUBLISHING.md`) cost Documentation points and are fixed first.

## Phases

Each phase leaves `bash factory/checks.sh` green and ends with a Goldfish review of its diff. Constitution I–VI stay as they are.

### Phase A · Housekeeping (here, small)

- `package.json` and `package-lock.json` to 0.3.3; the change log heading stays "Unreleased" until the owner publishes.
- `TEST-RESULTS.md`: one section per version, newest first; the 0.2.0 tables under their own heading.
- `ARCHITECTURE.md` rewritten from the code (modules, data flow, the review record, the request-after-plan order); `PUBLISHING.md` version row current; `AGENTS.md` layout lists `appindex.ts` and `diagnostics.ts`, the duplicate ADR line removed.
- `test/commands.test.cjs`: link `node_modules` as a junction on Windows (a directory symlink needs admin rights or Developer Mode there).

Evidence: the gate; a Goldfish documentation pass finds no stale statement about the current version.

### Phase B · CI (here; the owner enables Actions)

- `.github/workflows/ci.yml`: `npm ci --ignore-scripts` and `bash factory/checks.sh` on `ubuntu-latest` and `windows-latest`, Node 22 and 24, on push and pull request. No secrets, no SAP.
- The editor host test in CI would download VS Code, which `test/run.cjs` forbids today: owner decision. Until then CI runs the command-level tests, and the host test stays a release-checklist step on the laptop.

Evidence: a green run on both platforms, linked from `TEST-RESULTS.md`.

### Phase C · Orchestration out of `src/extension.ts` (here, largest)

- New headless module (`src/flow.ts`): target resolution inputs, build, inventory, plan, review check, upload check, request step, confirmation text, deploy and the journal, behind a small `Ui` port (pick, input, confirm, notify, progress, tree). `src/extension.ts` keeps the VS Code adapter of that port, the views and command registration.
- Steps one at a time, each behind the existing command tests: (1) pure helpers (summary text, rows, cancel text), (2) planning stage, (3) writing stage, (4) retry and reconcile.
- Targets: no function in the deploy path over ~150 lines; line coverage of the deploy flow from 56% to 80% or more under `node --test --experimental-test-coverage`; the command-level tests run against `flow.ts` without the fake editor where possible.

Evidence: coverage report in `TEST-RESULTS.md`; function sizes listed by a small script in the gate.

Status 2026-12-16: partly done. Step (1) is done: the pure parts moved to `src/flow.ts` (100% covered). `run()` is split into stage functions of under 150 lines each, and coverage of the deploy flow is 90%, measured with command tests against Simulation and a loopback HTTPS SAP whose golden traces held through the split. Not done: the `Ui` port. The stages are still closures inside `activate` (2,310 lines) that call the editor directly, so the orchestration still lives in the UI module.

Update 2026-12-16: the deploy flow is out. `src/deployment.ts` holds it as top-level functions that reach the editor only through the `Ui` port in `src/ui.ts`; `src/extension.ts` went from 2,567 to 1,053 lines. Every golden trace stayed the same through the move, and 17 more Simulation traces were added before it. Compare, open and pull followed in `src/rowcommands.ts` (`extension.ts` now 840 lines), with a new command test that passed on the code before and after the move. Import (`src/importflow.ts`) and connections (`src/connections.ts`) followed, each checked by command tests that passed on the code before and after its move. `src/extension.ts` now holds the views, the adapter and command registration only (524 lines). `factory/lengths.cjs` fails the gate for any function in `src/` over 150 lines, arrow functions and methods included; `activate` and `planRows` were split to pass it. Phase C is done.

### Phase D · Fewer and faster reads (here under mocks; live confirmation by the owner)

- Measure first: a benchmark against the loopback mock with injected latency, 10, 100 and 500 files, zero and one change; count reads, writes, bytes and time for Preview and for Deploy. Record the numbers per release.
- Fix audit note SA-15 under mocks: the first 401 stops the reads that have not started, so a wrong password cannot lock the user out at parallel reads.
- Reduce reads without weakening constitution III. The pre-write inventory is what notices a change on SAP to a file that is not uploaded, so it cannot simply be dropped. Candidates, each with an ADR and confirmed in the live run: use listing metadata (ETag or timestamp) instead of file bodies if the filestore listing carries it; read back only the uploaded files in the final check; switch on parallel reads (`READ_LIMIT = 6`, already built and tested).
- Keep `READ_LIMIT = 1` until the live run of `PUBLISHING.md` passes.

Evidence: benchmark table before and after; SA-15 test; ADR.

Status 2026-12-16: benchmark and SA-15 done (mocks). Read option D is done: planning and the first repository check share the package lookup and the transport check, 2 fewer requests for a new BSP and 3 for an existing one (SAP service mocks only). Options B and C stay proposed in `docs/adr/2026-12-16-fewer-reads-per-deployment.md` and wait for the owner after the live run.

### Phase E · Live evidence (owner's laptop, with Claude Code there)

- `npm run host` on the desktop editor for the release; Windows run of the gate.
- `SAP-UAT-GUIDE.md` section D on a development system: `$TMP` deploy, incremental, conflict, transport deployment with SE09/SE10 check, application index, pull, import, cancel and retry. Redacted as the earlier laptop prompt requires; recorded in `TEST-RESULTS.md` with the SAP release.
- If a live run of 0.3.0 was made and its record removed for redaction, record it again in redacted form.

Evidence: the records. Production readiness cannot rise above about 4 without this phase, whatever the other phases ship.

### Phase F · Reach and assurance (later, owner decisions)

- Sign-in beyond passwords (spec 016: SAML/X.509 or reentrance tickets), which lifts Product and Security.
- Settle the provisional amendment of constitution principle V.
- An independent security review of the SAP write path, `src/names.ts`, `src/cookies.ts`, `src/importer.ts`, `src/pull.ts`.

## Order

A → B → C → D can run here back to back; E runs on the laptop in parallel and is the one that moves production readiness. After each phase: score the previous release and the new state with `docs/scorecard.md` in one session and add both to its record.
