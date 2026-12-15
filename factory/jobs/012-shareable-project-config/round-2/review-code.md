VERDICT: CHANGES

## Summary
- Reviewed `2d708f2..d1b9e3a` (2 commits, 9 files): `reuses()` helper, the one-condition change in `run()`, the stricter `description` check, docs, a new ADR.
- Round 1 Finding 1 is fixed as asked: `op === "retry"` keeps the remembered selection when `stale()` reports a change; the other row buttons still ask. The orchestrator's Simulation smoke test confirms it, with the deviation line in the confirmation.
- One new blocking finding, caused by the fix: the retry saves the selection with the changed file's values as `seen`, so the change counts as acknowledged although nobody was asked. The next row-button run reuses the old target without the message, while USER-GUIDE and the ADR say it asks.
- Notes 1, 4 and 6 of round 1 were taken correctly; leaving 2, 3 and 5 is acceptable. Nothing else new came in; tests only add, `test/package.test.cjs` and `TEST-RESULTS.md` are untouched.

## Findings
1. `src/extension.ts:1182` `seen: shared(config)` is written on every run, also on a retry that kept the remembered target although `changed` was not empty. Sequence: target ZOLD remembered with `seen.bsp = ZOLD`; the file is changed to ZNEW; Continue Deployment runs on ZOLD (correct) and stores `seen.bsp = ZNEW`; from then on `stale()` returns `[]`, so Deploy / Deploy N files / Preview from the row reuse ZOLD silently, without "fdm.config.json now names another bsp …" and without the wizard. Only the deviation line in the confirmation is left. This contradicts
   - `USER-GUIDE.md` ("Which value is used"): "The next run from another row button asks as described above.",
   - the new ADR, third bullet of Decision (row buttons "do not reuse the remembered target: a message says so and the dialog asks again") and its first Why ("A colleague's change has to reach the others").

   The direction is safe (the deployment stays on the target the user chose, and the confirmation names the file's values), but the documented behaviour does not happen and the smoke test did not cover the step after the retry. Wanted: a retry that kept the target in spite of a changed file keeps the stored `seen` of the remembered selection (for example `seen: op === "retry" && changed.length ? known.seen : shared(config)`, preferably decided by a small pure helper next to `reuses` in `src/config.ts`), with a `node:test` case for the sequence above: after the retry `stale()` still reports the change for a row button. A selection saved before this feature has no `seen`; keeping `undefined` there is right, it stays stale.

## Notes
- Finding 1 of round 1: `reuses(retry, changed)` is `retry || !changed.length`; `run()` uses it at `src/extension.ts:1019`. With a retry `reuse` is the remembered selection, so no system, BSP, package or mode prompt and no information message; `deviations` still feeds the summary. For `op !== "retry"` the expression equals the round 1 code. The sel overwrite before the history lookup is harmless again, because the target is unchanged.
- `description` (`src/config.ts:217-225`): still passes `bspDescription` first, then rejects C0/C1 controls, DEL and the direction marks; the message is "Invalid description in fdm.config.json. Use 1 to 60 characters on one line." and is covered by `SHOWN` ("Invalid description"). Typed descriptions and `createApp` keep the old rule, so live requests are unchanged. Four test cases added to the existing invalid-value test; none removed.
- ADR `docs/adr/2026-12-15-a-changed-project-file-outranks-the-remembered-target-once.md`: format matches the other ADRs, listed in AGENTS.md, and accurate except for the point in Finding 1 (after a retry the change no longer makes the row buttons ask). It becomes accurate with the code fix; no text change needed then.
- Coverage wording (README, USER-GUIDE, CHANGELOG) now separates unit-tested rules, the dialog tried in Simulation, and the live prompts not run live. `round-2/ui-smoke.md` supports "tried in Simulation". No live behaviour is claimed.
- Notes left by the builder: 2 (`typed`/`fallback` only in the helper) and 5 (`ı`/`ß`) are fine as they are. 3 (`description` in `stale()`): the builder's reason holds for a BSP that is not created yet; accepted.
- Non-blocking: `CLAUDE.md` in the main checkout lists the ADRs too and does not have the new line; the worktree only has `AGENTS.md`, so that is for whoever merges.
