STATUS: READY

# Build: Shareable Project Configuration (rescoped: shared target settings, no import)

## Summary
- `fdm.config.json` accepts `bsp`, `package`, `description`, `client` and `language`, validated with the rules for typed values; an invalid value stops the run with "Invalid <key> in fdm.config.json. …".
- A file with a credential key (`password`, `passphrase`, `secret`, `token`, `user`, `username`, `auth`, `credentials`, any letter case, top level) is rejected first with the exact intake message; the value never reaches a message, cause or log.
- The wizard proposes the file's values on live systems and in Simulation (prefilled boxes, first entry in the lists, matching-client connections first). No prompt, confirmation or guard is skipped.
- Precedence typed > remembered > file > default; a file changed after a choice was remembered stops the silent reuse once (a retry keeps the target of the interrupted run), and a target that differs from the file is named in the summary and confirmation.
- Not built (as scoped by intake): import from `ui5-deploy.yaml` / `.nwabaprc` / `package.json`, and `appIndex`. `language` is validated and stored only; nothing reads it.

## Changes
- `src/config.ts`: new keys in `DeployConfig`/`KEYS`; `FORBIDDEN`, `NO_CREDENTIALS`; `loadConfig` checks forbidden keys (lower-cased names only) directly after `JSON.parse`, before the unknown-key and every other check; validation of the new keys through `bspName`, `packageName`, `bspDescription`, `CLIENT_RE` (errors are caught and replaced by a fixed message without value or cause); `bsp`, `package`, `language` are upper-cased like typed names. New pure helpers used by the wizard: `settle` (precedence), `hint` (prompt note), `stale` (file changed since the remembered choice), `reuses` (a changed file stops the reuse, except for a retry), `seenAfter` (a retry that kept the target despite a changed file keeps the stored `seen`), `deviations` (summary line), `byClient` (connection order), `leading` (file value first in a quick pick), `shared` (the file's target values stored with a selection).
- `src/filestore.ts`: `bspDescription()` holds the description rule that was inline in `createApp`; `createApp` calls it (same rule, same message).
- `src/session.ts`: `CLIENT_RE` exported and used by `validate` (same rule).
- `src/core.ts`: `Simulator.validate` accepts any syntactically valid package equal to its own, not only ZFIORI and $TMP, so a package named in the file can be rehearsed. The transport rule for non-$TMP packages is unchanged.
- `src/extension.ts`: `SHOWN` gets `Invalid (bsp|package|client|language) in` and `Credentials must not be placed in fdm\.config\.json` (`Invalid description` was already there). `run()`: connections sorted with `byClient`, matching ones marked, placeholder note when none matches; `reuse` is dropped (with an information message) when `stale()` reports a changed file and the run is not a retry (`reuses`); Simulation package and BSP lists use `leading`; name and description boxes are prefilled; `Selection.seen` stores the file's values (through `seenAfter`); summary gets the `deviations` line. `chooseLiveBsp` / `choosePackage` / `liveTarget` take the config for the prefill and the first list entry. A config value is never passed as `reuse` or as the `known` BSP, so it cannot skip a prompt or choose the mode.
- `test/config.test.cjs`: 10 new tests (see Validation).
- `docs/adr/2026-12-15-a-changed-project-file-outranks-the-remembered-target-once.md` and its line in `AGENTS.md` (round 2).
- `USER-GUIDE.md` (new section "Shared deployment target: fdm.config.json": keys, example, credentials warning, what each prompt proposes, precedence), `README.md` (feature bullet), `TROUBLESHOOTING.md` (6 rows), `CHANGELOG.md` (0.3.0 unreleased). `TEST-RESULTS.md` untouched.
- `test/host.cjs` not touched. It could not be executed here (no desktop editor). With a file without the new keys the prompt sequence and item order are unchanged, so its positional answers still apply.

## Wizard with fdm.config.json: prompts and what each proposes (for the smoke test)

Example file: `{ "bsp": "ZFIORI_TRAVEL", "package": "ZFIORI_PKG", "description": "Travel Expense Approval" }`. Names are shown in upper case even when the file has lower case.

Simulation, started from the Command Palette (e.g. **Deploy All Files (Full)**), BSP not yet simulated:
1. "Choose the application" (unchanged).
2. "Deploy to which system?": saved connections, then **Simulation** (unchanged without `client`). Pick Simulation.
3. "What should be deployed from …?" (unchanged; not asked when the file sets `source`).
4. Quick pick "Simulation · package": first entry **ZFIORI_PKG** with the second line "from fdm.config.json", then ZFIORI, $TMP. (With `"package": "$TMP"` or `"ZFIORI"` that existing entry is moved to the top and gets the same line.)
5. Quick pick "Simulation • BSP": only **New BSP** on the first run, with the second line "ZFIORI_TRAVEL from fdm.config.json". Once ZFIORI_TRAVEL exists in that package it is the first entry with "from fdm.config.json", before New BSP.
6. After New BSP: input box "New BSP name (Z…, up to 15 characters). Proposed by fdm.config.json", prefilled **ZFIORI_TRAVEL**.
7. Input box "Description for the new BSP ZFIORI_TRAVEL (max 60 characters). Proposed by fdm.config.json", prefilled **Travel Expense Approval**.
8. For a package other than $TMP: "Simulation • Workbench transport" (unchanged: Create simulated request → description → confirmation). Not shown for $TMP.
9. Mode (only for Deploy…), build, then the confirmation "Run the simulated deployment?" as before. If the user changed the name or package, the detail has the line "fdm.config.json names bsp ZFIORI_TRAVEL, package ZFIORI_PKG, not this target."

A Simulation BSP name must start with Z (existing rule); a file name with a namespace prefix is proposed but refused there with "Invalid or duplicate BSP".

Row buttons / "Deploy N files" after a preview: no prompts as before (the remembered selection is reused), unless the file's `bsp`, `package`, `description` or `client` was changed since that selection was saved and differs from it. **Continue Deployment / Retry Interrupted Deployment** from a row are excluded: they reuse the remembered target without message or prompts, and the confirmation has the line "fdm.config.json names bsp …, not this target." For the other row buttons an information message "fdm.config.json now names another bsp than the one used last (ZOLD · $TMP). Choose the target again." appears and the prompts 2 to 9 are asked once, with the file's values proposed.

Live system (not executable here):
- "Deploy to which system?": connections whose client equals `client` first, each with the second line "client NNN from fdm.config.json"; when none matches, the usual order and the placeholder "fdm.config.json expects client NNN; no saved connection has it".
- "BSP application name on …": prefilled with the name used last on this system, else the file's `bsp` (". Proposed by fdm.config.json"). If both exist and differ: the file's name with ". fdm.config.json now names X; last used here: Y" when the file changed since the last choice, otherwise the remembered name with ". Used last time; fdm.config.json names X". The file counts as unchanged only when the last selection for the application was that name on that connection.
- "Package for the new BSP": the file's `package` first with "from fdm.config.json" (new BSP only; an existing BSP keeps its package from SAP, and a difference is named in the summary).
- "Description for the new BSP": prefilled.
- Transport prompt, release gate, `repo.validate` (package ownership, transport check), forced preview after a source switch and the confirmation: code paths unchanged.

## Acceptance criteria
1. [x] Story 1.1, `bsp`/`package`/`description` proposed and changeable: prefills and first entries as listed above; `settle`, `hint`, `leading` tested in "precedence: typed, remembered, file, default" and "proposals in the pickers". The wizard was not run by the builder (no editor); the orchestrator's Simulation smoke test (round-1/ui-smoke.md, PASS) showed these proposals.
2. [x] Story 1.2, connection matching `client` proposed: `byClient` in the system picker, tested in "proposals in the pickers: matching client and file value first"; no match leaves the order and adds the note. No system ID matching: the file has no such key.
3. [x] Story 1.3 / FR-007, file with only old keys behaves as before: test "shared target keys: valid values" asserts `deepEqual` with the earlier object for old-key files; all earlier tests pass unchanged; prompt order unchanged without the new keys.
4. [x] Story 1.4 / FR-006, confirmation still required: config values only reach `input(..., value)`, item order and notes; `reuse`, `known`, mode choice, `repo.validate`, transport and `confirm()` are not fed from the file (see diff of `run()`).
5. [x] Story 2.1 / FR-003 / SC-002: test "credential keys are rejected first, by name, in any letter case": 8 keys × 4 letter cases × 4 files (alone, nested value, together with an invalid `exclude`, an unknown key and an invalid `bsp`, together with valid keys) all give exactly the intake message.
6. [x] Story 2.2, value never surfaces: same test, sentinel absent from message, stack, own properties, `cause` (undefined) and captured console output, also through `prepare()` and `snapshot()` and for a file with broken JSON.
7. [x] FR-001/FR-002, every key validated, message names the key: test "an invalid value names the key, never the value" (wrong types and invalid values for all five keys; message starts "Invalid <key> in fdm.config.json. Use "); unknown keys such as `appIndex` still give "Unknown keys in".
8. [x] FR-012 docs: USER-GUIDE section with all keys, precedence, example and the credentials warning; README, TROUBLESHOOTING, CHANGELOG updated.
9. [x] FR-013 (part in scope) / FR-014: tests run under `node --test` without VS Code; no dependency added.
10. [x] Precedence and disagreement: tests "precedence…" (four levels, disagreement with and without `seen`) and "a remembered selection is not reused once the file names another target" (`stale`), "the summary names file values the target differs from" (`deviations`), "a retry keeps the target of the interrupted run when the file changed" (`reuses`).
- Out of scope by intake: Story 3, FR-008 to FR-011, SC-003, SC-004, `appIndex`.

## Validation
- `cd <worktree> && bash factory/checks.sh`: passed ("checks passed"; lint, 157 tests: 156 pass, 1 skipped as before, VSIX packaging and content check).
- `node --test test/config.test.cjs`: 13 pass (3 existing, 10 new).
- `SHOWN` checked with a one-off script against the new messages: all six match, "Invalid foo in" does not.
- Not run: `npm run host` / `test/host.cjs` (needs a desktop editor), anything against SAP. The wizard proposals on a live system are covered by the unit-tested helpers only, and the docs say so.

## Notes for reviewers
- `test/package.test.cjs` forbids the text "client 100" in the user docs, so the guide's prose uses client 200; the JSON example keeps `"client": "100"`.
- Adding a key to the file changes the build fingerprint once (the file is one of the fingerprint inputs, as for every change to it); documented in the guide.
- Lower-case `bsp`/`package`/`language` are accepted and upper-cased, as the wizard does with typed names; `client` must be a string of three digits.
- The description rule is the one `createApp` applies (non-blank, at most 60 characters); a value from the file must also be free of control and direction characters, which a single-line box cannot hold (round 2).

## Log
### Round 1
Read AGENTS.md, the constitution, intake, spec and Feature 10. Built the engine part (keys, credential rejection, validators shared with the wizard and the requests, precedence helpers) with tests, then the thin wizard change, the Simulation package relaxation, and the docs. Gate passed. Five commits on `factory/012-shareable-project-config`; nothing pushed, no PR (local mode).

### Round 2
Review `round-1/review-code.md` (VERDICT: CHANGES).
- Finding 1 (retry asked for a target after the file changed): fixed. New pure helper `reuses(retry, changed)` in `src/config.ts`; `run()` uses it, so `op === "retry"` keeps the remembered selection when `stale()` reports a change: no information message, no wizard. The `deviations` line still names the file's values in the summary and the confirmation. Test "a retry keeps the target of the interrupted run when the file changed". USER-GUIDE ("Which value is used") and CHANGELOG say so. The wizard path was not executed here (no editor); the change is one condition.
- Non-blocking notes taken: 1 (a `description` in the file with control or direction characters is rejected with the description message; test cases added; docs say "one line"), 4 (coverage wording in README, USER-GUIDE and CHANGELOG: rules unit-tested, dialog tried in Simulation, connection list and live prompts not run live), 6 (ADR added and listed in AGENTS.md).
- Notes left: 2 (`typed`/`fallback` of `settle` are not passed by the wizard; the prompt itself realises "typed wins", and the helper stays the documented rule), 3 (`description` stays in `stale()`: for a BSP not yet created the remembered description would otherwise be used silently although the file changed; the cost is one extra question), 5 (`ı`/`ß` upper-casing is the same as for a typed name).
- Gate passed. Two commits added (seven on the branch); nothing pushed.

### Round 3
Review `round-2/review-code.md` (VERDICT: CHANGES).
- Finding 1 (a retry stored the changed file's values as `seen`, so later row buttons reused the old target without asking): fixed. New pure helper `seenAfter(config, changed, kept, before)` next to `reuses` in `src/config.ts`; `run()` stores `seenAfter(config, changed, Boolean(reuse), known?.seen)`. A run that reused the remembered target although `stale()` reported a change (only a retry can) keeps the stored `seen`, including `undefined` for a selection from before the feature; every other run stamps the file's values as before. Test "a retry on the kept target does not count the changed file as seen" walks the sequence: ZOLD remembered, file changed to ZNEW, retry keeps ZOLD and `seen`, `stale()` still reports `bsp` and `reuses(false, …)` is false for a row button, the answered run then stamps ZNEW; a selection without `seen` stays stale.
- USER-GUIDE ("The next run from another row button asks as described above") and the ADR (third and fourth bullet of Decision) now match the code; no text change was needed.
- Nothing else changed. Gate passed. One commit added (eight on the branch); nothing pushed. Not executed here: the wizard itself (no editor).
- For whoever merges (reviewer's note): `CLAUDE.md` in the worktree is a link to `AGENTS.md`, which has the new ADR line; a separate `CLAUDE.md` in the main checkout would need the same line.
