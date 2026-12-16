DECISION: APPROVE

## Summary
- `fdm.config.json` now accepts `bsp`, `package`, `description`, `client` and `language`; the wizard proposes them, and no prompt, check or confirmation is skipped.
- A file with a credential key is rejected first, by key name only; the value reaches no message, cause or log.
- Three build rounds: rounds 1 and 2 each had one blocking finding about retries after a changed file; both are fixed and round 3 is `GATE: PASS` with `VERDICT: PASS` and no findings.
- The change stays inside intake's rescoped Scope: no import from other tools' files, no `appIndex`, no new dependency, no deploy or CI config.
- Not exercised anywhere: live SAP and a desktop VS Code. The docs say so and claim no live behaviour.

## Why
Every in-scope acceptance criterion is met, with unit tests and three Simulation smoke tests of the packaged VSIX behind them, and my own probes of `loadConfig` agree with build.md. The file's values only prefill a box, order a list or add a note; `reuse`, the mode, `repo.validate`, the transport prompt and `confirm()` are not fed from it, so rules 3 to 6 of the project hold. The one behaviour decision the job made (a changed file outranks the remembered target once, a retry keeps its target) errs on the side of asking and is recorded in an ADR.

## Acceptance criteria
1. Story 1.1, `bsp`/`package`/`description` proposed and changeable: met. Diff of `run()`, `chooseLiveBsp`, `choosePackage` (values only reach `input(..., value)` and `leading()`); round-1 ui-smoke shows the prefilled boxes and first entries in Simulation.
2. Story 1.2, connection matching `client` proposed: met for the rule (`byClient`, unit-tested, wired in the system picker). Not seen in an editor: no saved connection existed in the smoke tests. System ID matching is not possible, the file has no such key (stated in the guide).
3. Story 1.3 / FR-007 / SC-005, old-key file behaves as before: met. My probe: `{"exclude":["a"]}` loads as `{"exclude":["a"],"preloadExclude":[]}`; no existing test was removed or changed (the test diff only removes the two import lines it widens); round-1 ui-smoke step 3.
4. Story 1.4 / FR-006, confirmation still required: met. No config value is passed as `reuse` or `known`; the confirmation appeared in all three smoke tests.
5. Story 2.1 / FR-003 / SC-002, credential keys rejected: met. Test over 8 keys × 4 letter cases × 4 files; my probe `{"ToKeN":…,"bsp":1}` gives exactly the intake message, before the invalid `bsp` is reported.
6. Story 2.2, value never surfaces: met. Sentinel test (message, stack, properties, cause, console); round-1 ui-smoke searched the editor's logs and state; my probe of broken JSON holding a password gives "Invalid JSON in fdm.config.json" without a cause.
7. FR-001 (as rescoped) / FR-002, every key validated and named: met. My probes: `"ZFOO?x"` → "Invalid bsp in …", client as number → "Invalid client in …", description with a line break → "Invalid description in …", `"../x"` → "Invalid package in …", `appIndex` → "Unknown keys in fdm.config.json". All messages match `SHOWN`.
8. FR-012, docs: met. USER-GUIDE section with all five keys, precedence and the credentials warning; README, TROUBLESHOOTING, CHANGELOG updated; `language` described as checked but unused.
9. FR-013 (in-scope part) / FR-014: met. 10 new `node:test` cases without VS Code; `package.json` is not in the diff.
10. Precedence and a changed file (round 1 and 2 findings): met. `reuses`, `seenAfter`, `stale`, `deviations` are unit-tested; round-2 and round-3 ui-smoke show the retry keeping ZTRAVEL_APP with the deviation line, and the next row button asking again.
- Out of scope by intake, not built: Story 3, FR-008 to FR-011, SC-003, SC-004, `appIndex`.

## Notes
- Round-3 `checks.md` was taken on `6eac28c`, which is the branch head.
- `src/core.ts`: `Simulator.validate` now accepts any syntactically valid package equal to its own. It is Simulation-only and needed to rehearse a package named in the file; the transport rule for packages other than `$TMP` is unchanged.
- Open, non-blocking and accepted by the reviewer: `typed`/`fallback` of `settle` are used by tests only; `description` is part of `stale()`; `ı`/`ß` upper-case to ASCII as for typed names.
- `CLAUDE.md` is a link to `AGENTS.md` in the main checkout as well, so the new ADR line needs no second edit at merge.
