# Stage 8 · Intermediate Zoom Out

Reviewer: egm-zoom-out (zoom-out-standard), fresh subagent; audited the stage 5–7 reports against the design, the audit, the constitution, the read ADR and the code, with the owner's later facts (live run reported as passing; no SAP detail may be published; all six partly-true/not-confirmed concerns to be fixed).

## Findings

1. 🔴 **Premise and evidence route out of date.** The three-phase gate assumes no live run and no owner ruling. "Everything worked" does not supply Phase 2's measurements (`READ_LIMIT = 1` ships, so parallel reads were not exercised). Constitution VI wants `TEST-RESULTS.md` to name the SAP release; the owner forbids system details. Needs one evidence route without system detail, an owner decision on whether the release counts as a detail (possibly a VI amendment), restated Problem and Non-goals, Phase 2 reduced to what is unmeasured.
2. 🔴 **Verdict and disposition mixed.** Keep the evidence honest (`SHOWN` is anchored; `dropOldHandoffs()` writes nothing in a fresh profile) and add an Action column; move the six owner items into Phase 1 as "owner directive, hardening". Fix the extra labels and the `|` in row 1.5b.
3. 🟡 **Typed errors must replace the string classifiers, not sit beside them:** `SHOWN`, `message()`, the prefix pass-through in `prepare()`, and the scrape of `SHOWN` in `test/launch.test.cjs`. One marker class (style of `Cancelled`) thrown by `check()`; `shown()`/`message()` use `instanceof`. Fix 1 follows from it. Changes AGENTS.md rule 6 wording; every shown `check()` text must be local.
4. 🟡 **1.3a: skip and report through the existing `housekeeping` path,** which also settles 1.3b. State what happens to dot names and `node_modules`, to the single-file pull (`check(!toolName(rel), …)`), and whether deployments should leave `tsconfig.json`/`jsconfig.json` out.
5. 🟡 **Split fix 10:** local build reuse in Phase 1; skipping the planning read goes to the ADR B/C decision.
6. 🟡 **1.4b as a session latch:** first request alone, parallel only after a non-401 answer; `READ_LIMIT` stays 1. Mock test: 401 on the first request, no second request starts.
7. 🟡 **Rulings:** CA keeps replace semantics, one guarded synchronous read in the `SapSession` constructor, shape check only in `fieldError()`. Fix 8 narrow: reset `active`, remove `pkgs<id>`/`req<id>…` with an exact separator. Fix 9: drop the version cache, keep the `git` timeout.
8. 🟡 **4.1 and 4.3d at interface level:** named stage interfaces instead of `Before`/`Planned`/`Shown`, traces unchanged as the guard, ordered before trace-changing work. Typed op dispatch so an unknown op cannot open the wizard; a behavioural loop over `contributes.commands`.
9. 🟡 **Goal 2 exceptions:** 2.7c, 4.1, 4.3d, 12a, 12b have guards, not failing-first tests.
10. 🟡 **Scope:** two tracks: (a) structural, traces unchanged (typed errors, stage interfaces, typed dispatch); (b) local fixes each with its test; one commit batch per item.
11. 🟢 Cap additions: alternatives and risks only for contested choices; missing audit items as one "noted, no action" list; link IDs instead of a glossary.
12. 🟢 Fix 6 guard sentence (decoded names pass the name and path guards; no NUL, controls, surrogates).
13. 🟢 Fix 4 via stdin, no temp script.
14. 🟢 Pin a commit.

## Rulings on conflicts between earlier reports

| Point | Disagreement | Ruling |
|---|---|---|
| CA trust | design merges; Inventive 2, Critic D5 replace | Replace |
| Fix 8 scope | Critic D8 widen; Zoom Out 4 narrow | Narrow |
| Fix 10 | four added conditions | Split |
| Typed errors vs split | owner wants both now | typed errors, then stage interfaces, track (a) |

Over-complicating if applied as written: Critic D1 and D7, Critic D8, Comprehension 8–10.
