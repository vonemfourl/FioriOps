DECISION: APPROVE

## Summary
- Job 019 adds a built-in reader for `ui5-deploy.yaml` and uses six of its values as the lowest-ranked proposals in the deployment dialog. Round 1 passed the code and the security review; round 2 closed five low findings and passed its review with no finding.
- The gate passed on 2434287, the head of `factory/019-ui5-deploy-yaml`: 197 tests, 196 pass, 1 skipped (an older Windows-only case).
- The change stays inside intake's scope: no dependency, no change to `src/cts.ts`, `src/sap.ts`, `src/core.ts` or `src/filestore.ts`, transportable deployment still switched off, no prompt or confirmation removed.
- Never run against a real SAP system or in a desktop editor. Tried once in Simulation in a browser-hosted editor; the docs say exactly that.
- Four open notes for the owner are below. None blocks the merge.

## Why
Every acceptance criterion is met by `node:test` cases that I find convincing, and I checked SC-001 and the credential rule myself on the compiled reader. Both review rounds are PASS and their notes describe limits and refinements, not defects. The file can only fill or mark prompts that are still asked, so the risk a wrong value carries is one the confirmation dialog already covers.

## Acceptance criteria
1. Scenario 1 (name, package, description proposed, file named as the source): met. Unit tests for `settle`, `hint`, `propose`; seen in the round-1 smoke in Simulation.
2. Scenario 2 (connections with the file's address and client first, none created or changed): met by unit tests of `byTarget`, `matched`, `expects`. Not seen in an editor: the smoke had no live connection list.
3. Scenario 3 (`fdm.config.json` wins): met, test "precedence: ui5-deploy.yaml ranks below fdm.config.json and a remembered choice".
4. Scenario 4 (no file, nothing changes): met; `readTarget` gives no note for a missing file and the helpers give the old results (round-1 code review, tests).
5. FR-001, FR-002: met. Node built-ins only; only the six keys of the first `deploy-to-abap` task leave the reader.
6. FR-003: met. Invalid values are dropped and named by key; round 2 added the host charset and the `env:` refusal for all six keys.
7. FR-004, SC-002: met for the rules (unit tests) and by two reviewers reading `run()`. The wiring itself has no automated test.
8. FR-005: met. Spot-checked: the generator layout with a `credentials` block holding two sentinel references returns the six values and no sentinel text in values or notes.
9. FR-006: met. Malformed input, the 64 KiB limit, links, anchors, aliases, tags and the rest of the unsupported YAML are tested without VS Code.
10. FR-007: met. README (lines 47 and 98), USER-GUIDE, CHANGELOG, TROUBLESHOOTING and an ADR say what is read, what is ignored, the rank, and that nothing was tried against a real system.
11. SC-001: met. Spot-checked with the compiled `detect()`: all six values are returned for the generator's layout.
12. `bash factory/checks.sh`: `GATE: PASS` in `round-2/checks.md`, on the commit that is HEAD.

## What was verified and what was not
- Verified by tests and probes of the compiled engine: the reader, the validation rules, the rank of the values, the ordering and labelling of connections, the log lines.
- Verified once by hand in round 1, in Simulation in a browser-hosted editor (code-server): the package list, the BSP list, the BSP name and the description show the file's values, and every prompt is still asked.
- Verified by reading only: the dialog wiring in `src/extension.ts` (`run()`, `liveTarget`, `chooseLiveBsp`, `chooseRequest`).
- Not verified: anything against a real SAP system; a desktop VS Code; the live connection list ordered by the file; the transport prompt; a remembered choice and a retry with the file present; Windows.

## Open notes for the owner
1. **Strict address spelling.** `target.url` is proposed only when it is spelled exactly as a saved connection's origin: lower case, no trailing slash, no `:443`, host of letters, digits, dots and hyphens. `https://Host.example.com:44300` or `https://host:44300/` is dropped with one log line and the connection ordering falls away. This is the rule the spec and the docs state; normalising the spelling would be a later refinement.
2. **Windows `O_NOFOLLOW`.** On Windows the check that the file is no link rests on `lstat` alone; a link swapped in between the check and the read would be followed. It needs a local process racing the read, at most 64 KiB + 1 are read and only six validated values can leave. Recorded as a known limit, not tested on Windows.
3. **Constitution, principle I.** `.specify/memory/constitution.md:6` still says YAML parsing resolves `js-yaml` from the project's `@ui5/cli`. The new reader does not; the ADR `docs/adr/2026-12-15-ui5-deploy-yaml-is-the-lowest-ranked-source-of-proposals.md` explains why. The constitution needs a half sentence to match; that is the owner's file to amend.
4. **No automated test of the dialog wiring.** The helpers are unit-tested; how `run()` uses them, including the new `logged()` call, is covered by reading and one Simulation smoke only. `npm run host` needs a desktop editor.

Smaller points from `round-2/review.md`, for a later job if wanted:
- The description rule (also for `fdm.config.json`, where an invalid value stops the run) now refuses more than the user guide lists: ideographic and Mongolian variation selectors, emoji tag sequences such as the flag of Scotland, the Arabic number signs, the Hangul fillers. The `description` key is unreleased, so no shipped file is affected.
- `env:` behind a leading space or an allowed invisible character still passes as a description; only a variable's name could be shown, never its value.
- The host in the connection list's placeholder has a fixed charset but no length limit below 255.

Nothing was merged, pushed or committed by this step.
