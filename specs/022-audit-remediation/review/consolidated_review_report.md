# Consolidated review · round 1 (stages 5–9)

Reports: [zoom out](zoom_out_report.md) · [comprehension](comprehension_report.md) · [critic, structure, style](critic_report.md) · [intermediate zoom out](intermediate_zoom_out_report.md) · [implementation readiness](implementation_readiness_report.md)

## Blockers and their resolution

| Finding | Source | Resolution in `design.md` |
| --- | --- | --- |
| Problem and Non-goals ignore the owner's live run | 5, 8 | Problem restated; evidence route without system detail (B15); constitution VI to the owner |
| Verdict and action mixed in one column; six disputed items had no fix | 6, 7, 8 | Separate Action column; the six items are B11, B12, A1, B13, A2, A3 |
| Step 10 cites fields `Preview` lacks and breaks the stale tests | 9 | B10 narrowed: `Preview` keeps review id, files and `verify`; SAP still read before confirmation; `verify()` failure maps to `refuse("local")`; stale goldens unchanged |
| Step 10 changes the SAP request sequence against the ADR | 9 | Skipping the planning read moved to ADR B/C (Alternatives) |
| `SHOWN` cannot be used by the engine | 9 | A1: typed `Shown` errors replace `SHOWN` |

## Majors

| Finding | Source | Resolution |
| --- | --- | --- |
| Build messages not enumerated; cause logging contradicts `failure()` | 9 | B1 lists them; `failure()` logs the class only; deterministic "Invalid preload" test |
| B2 would release a running lock in `finally` | 9 | B2 skips the lock and the `finally` |
| CA read timing open; constructor is synchronous | 9 | B3: one synchronous guarded read in the constructor |
| Child-process contract missing | 9 | B4: stdin script, JSON argument, exit codes 3/4, 30 s |
| Storage model of step 8 wrong (`Store` has no `keys()`) | 9 | B8 removes keys named by `pkgs<id>`; Edit included; no interface change |
| Steps without a failing-first test | 7, 9 | Goal 2 names the exceptions; B9 gets a slow-`git` test |
| 150-line function gate | 9 | Constraint: extract a helper first |
| "or" choices in cells; no Create/Modify markers | 9 | Decided per row; C/M markers |
| B5 example wrong | 9 | Corrected (`DevUser`/`devuser`, `dev@user`/`dev%40user`) |
| Existing `ui5deploy` assertion reversed | 9 | Named in B7 |
| Fake SAP: `exchange()` always sends auth | 9 | B14 checks the credentials' value, not their presence |

## Nits

Uppercase `&#X` accepted and single-pass decode (B6); `--- # comment` accepted (B7); "goldfish review" linked to the procedure; `node --version` cache dropped (3.3c Kept: it is part of the build fingerprint).
