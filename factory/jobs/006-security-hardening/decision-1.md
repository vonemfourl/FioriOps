DECISION: ESCALATE

## Summary
- The security work is sound: the high finding (SA-01) and both medium ones (SA-02, SA-03) are fixed with tests, every low and info finding is fixed or accepted in `SECURITY.md`, and both reviewers passed round 2 with no findings.
- I escalate for three owner decisions, not for a defect in the fixes: the factory amended its own constitution (protected path, gate FAIL), the deploy direction now leaves out application-shaped files although the spec asks for this only on import and pull, and import refuses every dot name with no override.
- One case of the deploy change was not raised by either reviewer: a `*.config.js` module that is listed under `preloadExclude` ends up neither in the preload nor on SAP, and the run only counts it.
- The two behaviour decisions are recorded nowhere in `PUBLISHING.md`, so approving would rest on "the owner looks later", which is a condition.
- My recommendation is to accept the amendment and merge after deciding question 2; nothing here needs a rebuild of the security fixes.

## Why
The gate fails only because `.specify/memory/constitution.md` changed, and the one permission on record for that is the orchestrator's; a protected path exists so that the factory does not change the project's rules with no human looking, so I do not count that permission as the owner's. Taken alone I would have judged the amendment within what FR-009 needed. Together with a deploy behaviour change that goes beyond FR-006 and can leave a module missing on SAP, the owner has real decisions to make before this merges.

## The three weigh points

**1. High and medium findings (FR-003, FR-004): met.**
- SA-01 (high), SA-02 and SA-03 (medium) are fixed and tested; SA-04 to SA-06, SA-08 to SA-12 and SA-16 are fixed; SA-07, SA-13, SA-14 and SA-15 are accepted in `SECURITY.md` under "Accepted, not fixed" with reasons I find reasonable.
- The round-1 blocking finding (letters such as `ſ` and `ı` passing the name rule) is fixed by `fold()`; the security review of round 2 re-ran its probes and found nothing new.
- My own spot-check, on a fresh compile of `23a4655` outside the worktree: `toolName()` is true for `.git/config`, `node_modules/x/index.js`, `zapp/ui5.yaml`, `zapp/webapp/manifest.json`, `node_moduleſ/x.js`, `package.jſon`, `uı5.yaml`, and false for `Component.js`, `manifest.json`, `controller/Main.controller.js`, `i18n/i18n.properties`, `a~b.js`. `plain()` turned a text with a line break, a bracket link, an address, U+202E and `$(alert)` into one line without brackets, with `: //` and `$ (`.

**2. Behaviour changes ordinary users will meet.**
- Pull capped at 20 files and 64 MiB, `~<digits>` names refused, invisible characters refused: documented in `USER-GUIDE.md`, `CHANGELOG.md` and `TROUBLESHOOTING.md`, each with a way forward. Fine.
- Import refuses any dot name other than top-level `.Ui5Repository*`, with no override. This is what FR-006 says. The code reviewer noted in both rounds that BSPs deployed from Web IDE or Eclipse often hold `.project.json` or similar, and that skipping and reporting would be equally safe. Whether real BSPs hold such files is unknown here. Question 3.
- The deploy direction leaves out `package.json`, `ui5*.yaml`, `*.config.js` modules (with `-dbg` copies), a `manifest.json` in any folder named `webapp`, and `node_modules` at every level of a build output. It is counted in the preview summary and the confirmation and named in the log since round 2. It is the builder's choice beyond FR-006, with no override. Question 2.
- Not raised in the reviews: in `src/build.ts`, `snapshot()` drops a name of the rule before the exclude patterns are looked at, and the "Preload exclusion not applied" check in `prepare()` only looks at files that are deployed. So a module such as `model/app.config.js` listed in `preloadExclude` is in neither `Component-preload.js` nor the upload. On a new BSP the application gets a 404 for it; on an existing one the old copy stays under Kept on SAP. I read this in the code and did not run a UI5 build. Without `preloadExclude` the module is in the preload and only `sap-ui-debug=true` is affected, as the user guide says.

**3. What cannot be verified here, and `PUBLISHING.md`: met for the unverifiable items.**
- `PUBLISHING.md` lists, as open before a first public release: the desktop editor (notification rendering, `guard()` with the real window API, import Cancel, Git scan and workspace trust, proxy handling), Windows and macOS (file-system folding, 8.3 names, junctions, reserved names), an SAP system (which names the filestore stores and lists, one import and one sign-in with the new cookie handling), and an independent second review.
- Not listed there: the two owner decisions of point 2, and the round-2 note that a pull of a file with an accented name may be refused on macOS because local names are compared in NFKC form.

## The constitution amendment
- The diff is one sentence in principle V and the version (1.0.0 to 1.0.1). The governance section asks for an ADR and an `AGENTS.md` update; both are in `2abac48` (`CLAUDE.md` is a link to `AGENTS.md`).
- FR-009 itself says the constitution's wording, `SECURITY.md` and the code must agree. Before, the rule said "raw server output is never shown or logged" while the code logged up to 300 characters of SAP's message with line breaks. Now the code logs one line of at most 200 characters, so the amended rule is stricter than what was shipped.
- It is still a choice: the ADR names "log the status only" as the alternative that needed no amendment and rejects it for usability. SAP's message can name a lock holder or an authorization object, and it now reaches the log by rule.
- My judgment: within what the job needed, and I recommend accepting it. The owner should be the one to say so before it merges.

## Acceptance criteria
1. FR-001, SC-002 (cookies follow Domain, Path, expiry; never another origin): met. `test/cookies.test.cjs`; the security review ran foreign, sibling and look-alike domains.
2. FR-002 (limits, cleared on re-authentication): met. 32 cookies, 4096 bytes, in `SECURITY.md`; every operation builds a new session.
3. FR-003, SC-001 (high finding fixed and tested): met. See weigh point 1 and my spot-check.
4. FR-004 (medium fixed or accepted): met. SA-02 and SA-03 fixed and tested.
5. FR-005, SC-003 (`SECURITY.md`, `THREAT-MODEL.md` as built): met per both reviews; "before production" is gone from `SECURITY.md`.
6. FR-006, SC-004 (one name rule, whole operation refused before a write, nested manifests not listed): met for import and pull. The deploy direction goes beyond it (question 2).
7. FR-007 (pull shows every path or refuses): met. 21 files refused with 0 reads.
8. FR-008 (values validated, no links in notifications): met in unit tests; the rendering in an editor is open in `PUBLISHING.md`.
9. FR-009 (one bounded plain line; rule, docs and code agree): met in code and tests; it rests on the amendment (question 1).
10. FR-010 (no super-linear expression on SAP text): met. Timing test and the reviewer's own timing.
11. FR-011 (format characters refused): met, widened in round 2.
12. FR-012 (import cancellable, pull bounded): met in the engine tests; the Cancel button was not seen in an editor.
13. FR-013 (dead request code and helper token lines removed): met. The token is still in git history; it belonged to a local helper that is gone.
14. FR-014 (remaining findings fixed or accepted; SA-15 before parallel reads): met. Step 5 of the parallel-reads run in `PUBLISHING.md`.
15. FR-015 (documentation corrections): met per the code review.
- Gate: `factory/checks.sh` passed on `23a4655` (178 pass, 1 skipped, 0 fail); `GATE: FAIL` only for the protected constitution file. Both reviews of round 2: `VERDICT: PASS`.
- Scope: inside intake's Scope except the deploy-direction rule.

## For the human
Three decisions. Files: `.specify/memory/constitution.md` and `docs/adr/2026-12-15-sap-messages-are-shown-and-logged-as-one-plain-line.md` (question 1); `src/build.ts` `snapshot()`, `stage()` and the `leaked` check in `prepare()`, `USER-GUIDE.md` "Left out by name, and reported" (question 2); `src/names.ts` `toolName()` and `housekeeping()`, `TROUBLESHOOTING.md` row "Unsafe remote file names: N of M" (question 3).

1. **Do you accept the amendment to principle V (version 1.0.1)?** It allows SAP's message for a refused request to be shown and logged after it is reduced to one bounded plain line. The alternative is to log the status only and leave the constitution as it was. Recommendation: accept. The message is often the only hint why a write was refused, and the new rule is tighter than what the code did before.
2. **Should the deploy direction leave out `*.config.js` modules and nested `webapp/manifest.json` files?** The spec asks for the rule on import and pull only. Options: (a) merge as built; (b) send the job back for a third round to keep the rule on the deploy side for `package.json`, `ui5*.yaml` and `node_modules` but go on uploading `*.config.js` modules and nested manifests; (c) keep the rule and make the run stop when a left-out file is not in the preload. Recommendation: (c) or (b), because of the `preloadExclude` case above, where the application loses a module on SAP and the run only shows a count. If you choose (a), add the case to `PUBLISHING.md` as open before release.
3. **Should import refuse a BSP with any other dot file (for example `.project.json`), with no override, or skip and report such files as it does for `.Ui5Repository*`?** Recommendation: merge with the refusal, which is what FR-006 says and is the safe side, and decide after the first import from a real system shows whether such files occur; add that as an owner decision to `PUBLISHING.md`.

If the answers are accept, (a) and keep, the branch can merge as it is once `PUBLISHING.md` names the two open decisions.
