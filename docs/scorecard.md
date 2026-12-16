# Quality scorecard

A fixed rubric, so that two scorings of two versions can be compared. Score every version with the same rubric and the same reviewer prompt (below), and score the previous release again in the same session: a grader's own calibration moves a score by about a point, so only a side-by-side scoring shows a real change.

Each category is scored 0–10 from evidence in the repository. The anchors say what a 4, a 6 and an 8 need; scores in between are interpolated. Evidence is a file, a test, a recorded run or a measurement, never a claim in prose alone.

| Category                    | 4                                                    | 6                                                                      | 8                                                                                                                           |
| --------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Product idea and usefulness | Solves a real task, but a common setup cannot use it | Useful for its stated audience; main limits documented                 | Covers the main sign-in and system setups of the audience; shown working on a real system                                   |
| Architecture                | Layers exist but leak; one module holds most logic   | Engine separated from the UI; orchestration still in a large UI module | Orchestration in testable modules; UI adapters thin; dependencies and data flow documented and current                      |
| Code quality                | Works, hard to change; little type safety            | Strict types, explicit invariants; some very large functions           | Small functions with clear names; no function over ~150 lines in the core path; consistent error handling                   |
| Security design             | Basic TLS and secret storage                         | Defense in depth in code, audit done, findings tracked                 | Plus independent review or penetration test, no provisional principle changes, least-privilege sign-in options              |
| Automated testing           | Unit tests for parts of the engine                   | Engine well covered; UI flow partly covered; no CI                     | CI on the supported platforms; user flows covered by command-level tests; editor host test run for the release              |
| Developer experience        | Usable with documentation at hand                    | Guided setup, preview, clear messages; slow or rough spots             | Fast for typical apps; recoverable errors with actions; contributors can change one feature without touching a central file |
| Documentation               | User docs exist, partly stale                        | User docs clear and honest; internal records stale                     | User and internal docs current for the release; test status per version; architecture document matches the code             |
| Performance and scalability | Every run reads everything serially, several times   | Measured; reads reduced or parallel where proven                       | Measured for 10, 100 and 500 files with latency; no redundant full reads; numbers recorded per release                      |
| Production readiness        | Not run on a real system; no CI                      | Run on one real system for the main path; release checklist followed   | Live acceptance of every write path recorded; CI; release gates closed by evidence, not by decision                         |

## Reviewer prompt

> You are an independent reviewer with no history of this project; judge only what the repository at the given commit shows. Read `docs/scorecard.md` and score each of its nine categories 0–10 using its anchors, with 2–4 sentences of evidence each (files, lines, test runs), then an overall score (the mean, one decimal). Read AGENTS.md, the constitution, README, USER-GUIDE, TROUBLESHOOTING, CHANGELOG, TEST-RESULTS, PUBLISHING, SECURITY, docs/adr, specs/README, src and test; run `npx tsc && npm test`. Read-only. Final message: the score table, the evidence, and the three changes that would raise the score most.

## Record

| Date       | Version (commit)                                                 | Overall | Notes                                                                                                                                                |
| ---------- | ---------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-16 | 0.3.2 (`97f93f8`)                                                | 6.5     | External review with another rubric; not comparable                                                                                                  |
| 2026-12-16 | 0.3.3 candidate (`af27513`)                                      | 5.5     | Adversarial prompt without this rubric; not comparable                                                                                               |
| 2026-12-16 | 0.3.2 (`97f93f8`)                                                | 4.8     | This rubric, fresh grader. Product 5, Architecture 5, Code 5, Security 6, Testing 5, DX 6, Docs 4, Performance 4, Readiness 3                        |
| 2026-12-16 | 0.3.3 candidate (`ff92c17`)                                      | 5.1     | This rubric, fresh grader. Product 5, Architecture 6, Code 5, Security 6, Testing 6, DX 5, Docs 6, Performance 4, Readiness 3. Baseline for spec 021 |
| 2026-12-16 | 0.3.3 candidate after spec 021 phases A–D (`71b1140`)            | 5.8     | This rubric, fresh grader. Product 5, Architecture 6, Code 6, Security 6, Testing 7, DX 6, Docs 7, Performance 5, Readiness 4                        |
| 2026-12-16 | 0.3.3 candidate after phase C done and read option D (`6e31c7b`) | 6.2     | This rubric, fresh grader. Product 5, Architecture 7.5, Code 7, Security 6, Testing 7, DX 6.5, Docs 7, Performance 5.5, Readiness 4                  |
