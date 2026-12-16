VERDICT: PASS

## Summary
- Round 2 follows feedback-1.md: `READ_LIMIT` is 1 and `PARALLEL_READ_LIMIT` is 6 in `src/filestore.ts`; every live path reads one request at a time in this build.
- No live caller passes a limit: `src/extension.ts` is unchanged (import at 610, BSP existence check at 681, the one `new FilestoreRepository` at 1163 without the new argument), diagnostics passes a literal 1. Six is reachable only from tests.
- `readLimit` is a trailing constructor parameter of `FilestoreRepository` with the constant as default; nothing in config, state or `package.json` feeds it (`package.json` unchanged, no `contributes.configuration`, asserted by the new release-gate test).
- Round 1 notes 1 and 2 are fixed and tested: `mapLimit` rejects a limit that is not an integer >= 1, and a throwing cancel predicate is caught, awaited and reported like any failure.
- Tests are not weakened: all parallel tests pass 6 explicitly with unchanged assertions, plus a new test that the default paths never have two requests in progress. Docs say "built, mock-covered, switched off"; `PUBLISHING.md` lists the live run.

## Findings
None.

## Notes
Round 1 follow-up:
- Note 1 (limit <= 0 / NaN): fixed, `src/filestore.ts:108`; cases 0, -1, 1.5, NaN, Infinity tested. The text "Invalid read limit" is internal and falls to the generic allowlist message; fine, it cannot occur with the constants.
- Note 2 (predicate outside `try`): fixed, `src/filestore.ts:113-120`; the loop still stops on cancel because `failed` is set.
- Note 6 (timing figures): removed from `CHANGELOG.md`; build.md now marks SC-005 as not met.
- Notes 3 and 7 (several re-authentications at once, total timeout on a shared link): carried into the live run in `PUBLISHING.md` step 4.
- Notes 4 and 5: unchanged, accepted in decision-1.md.

Checked in round 2:
- `git diff b4bb447..HEAD` touches `src/filestore.ts`, `src/sap.ts`, `src/diagnostics.ts`, the test, docs and `PUBLISHING.md` only. `src/session.ts`, `src/extension.ts`, `package.json`, `TEST-RESULTS.md` and `test/filestore.test.cjs` are untouched.
- With limit 1 `mapLimit` runs one worker, so requests go strictly one after another in listing order, as on the base. The only remaining difference from the base is the level-wise 404 handling (round 1 note 4), which gives the same result for the same remote state.
- Skipped test: still 1 of 147, the existing Windows junction test in `test/pull.test.cjs`; `test/parallel.test.cjs` has no skip.
- Docs: README and USER-GUIDE say reads go one after another and parallel reads are switched off; CHANGELOG says nothing changes for users; none claims real-system behaviour. `PUBLISHING.md` marks the item as not blocking publication and says the gate test must be changed together with the constant.

Non-blocking:
1. The release-gate test covers `inventory`, `FilestoreRepository.inventory` and `importBsp` with defaults. A bare `list()` (the BSP existence check) is covered only through them; it uses the same default, so this is enough.
2. `PUBLISHING.md` step 4 asks to record "no 401, 403, 429 or 5xx"; feedback-1.md's condition names 401/429/5xx. The stricter list is harmless.
