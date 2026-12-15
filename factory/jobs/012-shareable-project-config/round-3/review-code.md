VERDICT: PASS

## Summary
- Reviewed `d1b9e3a..611bba8` (1 commit, 3 files): `seenAfter()` helper in `src/config.ts`, its one use in `run()`, one new test.
- Round 2 Finding 1 is fixed as asked: a retry that kept the remembered target although the file changed keeps the stored `seen` (also `undefined`), so the next row-button run still reports the change and asks.
- Every other run stamps the file's values exactly as before (`kept && changed.length` is only true for a retry, because `reuses()` drops the selection otherwise).
- USER-GUIDE ("The next run from another row button asks as described above") and the ADR's Decision bullets now match the code; the orchestrator's Simulation smoke test in `round-3/ui-smoke.md` shows the sequence.
- Nothing else changed; no doc, `test/package.test.cjs` or `TEST-RESULTS.md` in the diff; the test file only gains a test.

## Findings
None.

## Notes
- `src/extension.ts:1182` `seen: seenAfter(config, changed, Boolean(reuse), known?.seen)`: `reuse` with a non-empty `changed` can only come from `op === "retry"`. With an unchanged file, or after the wizard was answered, the result is `shared(config)` as in round 2. The now unused `shared` import was removed from `src/extension.ts`; the gate (lint) passed on `611bba8`.
- The test walks the full sequence from round 2 (ZOLD remembered, file changed to ZNEW, retry keeps ZOLD and `seen`, row button still stale, answered run stamps ZNEW, selection without `seen` stays stale). It covers the helpers; the wiring is the single call above and was exercised in Simulation by the smoke test.
- Still open from earlier rounds, all non-blocking and accepted: `typed`/`fallback` of `settle` are used by the tests only; `description` is part of `stale()`; `ı`/`ß` upper-case to ASCII as for typed names.
- Not covered anywhere, and stated so in the docs: live systems and a desktop VS Code. The live prompts (`chooseLiveBsp`, `choosePackage`, connection order) rest on the unit-tested helpers only.
- For the merge: a separate `CLAUDE.md` in the main checkout needs the new ADR line that `AGENTS.md` has.
