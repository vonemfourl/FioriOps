# Spec list

Prioritized and grouped list of the Spec Kit specifications for Fiori Deploy Manager. Sources: `FEATURE-PLAN.md` (features 1 to 14 and the Codex suggestions) and `MARKETPLACE-CHECKLIST.md`, both reviewed on 2026-12-15.

Each spec is `specs/NNN-name/spec.md`. The number is the priority: lower is built first. Run `/speckit-plan` and `/speckit-tasks` on a spec to get its plan and task list; the factory (`factory/README.md`) builds from the spec.

## How the order was set

1. Anything that blocks publishing at all comes first (001).
2. Then the five first-release priorities from `FEATURE-PLAN.md`, in the order section 4 of that plan recommends: gate before anything is shared, then diff, cancel, sign-in limits, delete.
3. Security hardening and the listing material come before the first public release, after the code they describe exists.
4. The rest follows the plan's phases (v0.4, v0.5, v1.0), cheapest and most-used first.

## Priority list

| #   | Spec                                                                                          | Source                          | Release                                                | Group | Needs before it can be built                                                 |
| :-- | :-------------------------------------------------------------------------------------------- | :------------------------------ | :----------------------------------------------------- | :---- | :--------------------------------------------------------------------------- |
| 001 | [Marketplace readiness](001-marketplace-readiness/spec.md)                                    | Checklist                       | v0.3                                                   | A     | Owner decisions: publisher ID, licence, final name, where to publish         |
| 002 | [Transport release gate and live test](002-transport-release-gate/spec.md)                    | Feature 12                      | v0.3                                                   | B     | Gate: nothing. Live test: SAP approval, disposable BSP and package           |
| 003 | [Local vs. SAP diff viewer](003-sap-diff-viewer/spec.md)                                      | Feature 1                       | v0.3                                                   | C     | Nothing                                                                      |
| 004 | [Safe cancel during deployment](004-safe-cancel/spec.md)                                      | Feature 13                      | v0.3                                                   | B     | Nothing                                                                      |
| 005 | [Proxy check and clear sign-in limits](005-proxy-and-sign-in-limits/spec.md)                  | Feature 14                      | v0.3                                                   | D     | Messages: nothing. Proxy cases: a manual test on a corporate network         |
| 006 | [Security hardening](006-security-hardening/spec.md)                                          | Checklist, `SECURITY.md`, audit | v0.3                                                   | A     | The security audit (runs after the build step)                               |
| 007 | [Listing material and demo videos](007-listing-and-demo-media/spec.md)                        | Checklist                       | v0.3                                                   | A     | 001 and the features being shown                                             |
| 008 | [Opt-in deletion of old SAP files](008-orphan-delete/spec.md)                                 | Feature 3                       | v0.3 if approved                                       | B     | Decision change (deletion is "never used" today) and a live test of `DELETE` |
| 009 | [Pull files from SAP](009-pull-file-from-sap/spec.md)                                         | Feature 2                       | v0.3                                                   | C     | 003                                                                          |
| 010 | [Fast inventory](010-fast-inventory/spec.md)                                                  | Feature 8                       | v0.4                                                   | E     | Nothing                                                                      |
| 011 | [Local change badge and Explorer actions](011-dirty-file-badge/spec.md)                       | Feature 9                       | v0.4                                                   | E     | Nothing                                                                      |
| 012 | [Shareable project config](012-shareable-project-config/spec.md)                              | Feature 10                      | v0.4                                                   | F     | Nothing                                                                      |
| 013 | [App index and Launchpad launch](013-app-index-and-flp-launch/spec.md)                        | Feature 4                       | v0.3 or v0.4                                           | F     | Launch links: nothing. App index call: a live check                          |
| 014 | [Deploy source files or build files](014-dist-build-mode/spec.md)                             | Feature 5                       | v0.3 (moved up)                                        | F     | Nothing                                                                      |
| 015 | [Reverse-proxy base paths and logon language](015-base-path-and-language/spec.md)             | Feature 7                       | v0.5                                                   | D     | Nothing                                                                      |
| 016 | [Enterprise sign-in](016-enterprise-sign-in/spec.md)                                          | Feature 6                       | v0.5 to v1.0                                           | D     | A real system per sign-in method, and a security review                      |
| 017 | [Transport inspector view](017-transport-inspector/spec.md)                                   | Feature 11                      | v1.0                                                   | G     | 002 live test                                                                |
| 018 | [GA polish](018-ga-polish/spec.md)                                                            | Codex suggestions, Phase 4      | v1.0                                                   | G     | Supported SAP releases decided                                               |
| 023 | [Pull never replaces a newer local save](023-pull-keeps-newer-local-save/spec.md)             | Review of 0.3.4, R1 (035-A)     | v0.3.5                                                 | C     | Nothing                                                                      |
| 024 | [Continue Deployment continues exactly one run](024-retry-pinned-to-journal/spec.md)          | Review of 0.3.4, R2 (035-B)     | v0.3.7                                                 | B     | Nothing                                                                      |
| 025 | [A retry overwrites only what the user approved](025-retry-consent-per-file/spec.md)          | Review of 0.3.4, R3 (035-C)     | v0.3.7                                                 | B     | 024                                                                          |
| 026 | [Applications and Changes to Deploy tell the same status](026-unified-sidebar-status/spec.md) | Review of 0.3.4, R9 (035-D)     | v0.3.7                                                 | E     | 024                                                                          |
| 027 | [A build is reused only when its inputs are known](027-ui5-input-fingerprint/spec.md)         | Review of 0.3.4, R10 (035-E)    | v0.3.7                                                 | C     | 024, 025, 026                                                                |
| 028 | [An unconfirmed request creation is remembered](028-ambiguous-transport-creation/spec.md)     | Review of 0.3.4, R4 (035-F)     | v0.3.7                                                 | B     | 024                                                                          |
| 029 | [A preload is replaced only when nothing is missing](029-preload-replacement-guard/spec.md)   | Review of 0.3.4, R5 (035-G)     | v0.3.7                                                 | B     | 025                                                                          |
| 030 | [An identical preload is not uploaded again](030-skip-unchanged-preload/spec.md)              | Review of 0.3.4, R6 (036-A)     | v0.3.8                                                 | B     | 025, 029                                                                     |
| 031 | [The application after a deployment must fit](031-projected-capacity/spec.md)                 | Review of 0.3.4, R7 (036-B)     | v0.3.8                                                 | B     | 030                                                                          |
| 032 | [The first edit after an import is compared with it](032-import-handoff-first-edit/spec.md)   | Review of 0.3.4, R11 (036-C)    | v0.3.8                                                 | B     | 024, 026                                                                     |
| 033 | [Documents agree on the live evidence](033-live-evidence-wording/spec.md)                     | Review of 0.3.4, R8 (036-D)     | v0.3.8                                                 | B     | -                                                                            |
| 034 | [Validate the SAP contract on a private DEV system](034-live-sap-contract/spec.md)            | Roadmap 0.4.0 (040-A)           | v0.4.0 (checklist and tooling; the run is the owner's) | A     | The owner's live run                                                         |
| 035 | [Benchmark before parallel reads](035-benchmark-before-parallel-reads/spec.md)                | Roadmap 0.4.0 (040-B)           | v0.4.0                                                 | A     | Raising the limit: 034                                                       |
| 036 | [Assurance follow-up](036-assurance-follow-up/spec.md)                                        | Roadmap 0.4.0 (040-C)           | v0.4.0                                                 | C     | Host runs, reviewer and interviews: owner                                    |
| 037 | [Remote changes are not conflicts](037-sync-classifier/spec.md)                               | Roadmap 0.5.0 (050-A)           | v0.5.0                                                 | B     | 025, 029, 030                                                                |
| 038 | [The view says what it compared, and old rows do nothing](038-live-review-surface/spec.md)    | Roadmap 0.5.0 (050-B)           | v0.5.0                                                 | B     | 026, 037                                                                     |
| 039 | [Merge a file changed on both sides](039-three-way-merge/spec.md)                             | Roadmap 0.5.0 (050-C)           | v0.5.0                                                 | B     | 037, 038                                                                     |
| 040 | [Deploy selected files with a preload of only them](040-coherent-selection/spec.md)           | Roadmap 0.5.0 (050-D)           | v0.5.0                                                 | B     | 037, 038, 039                                                                |
| 041 | [See what was checked, and what was not, before deploying](041-preflight-evidence/spec.md)    | Roadmap 0.6.0 (060-A)           | v0.6.0                                                 | B     | 026, 037                                                                     |
| 042 | [Deploy again with one question](042-two-step-repeat-deploy/spec.md)                          | Roadmap 0.6.0 (060-B)           | v0.6.0                                                 | B     | 041                                                                          |
| 043 | [Keep SAP's previous files, if asked](043-opt-in-snapshots/spec.md)                           | Roadmap 0.7.0 (070-A)           | v0.7.0                                                 | B     | 041                                                                          |

## Groups

The factory builds one job at a time, because nearly every feature changes the same two files (`src/extension.ts` and `package.json`).

| Group | Theme                    | Specs                   | Why they belong together                                                                |
| :---- | :----------------------- | :---------------------- | :-------------------------------------------------------------------------------------- |
| A     | Release readiness        | 001, 006, 007           | What a stranger sees and trusts before installing: identity, licence, listing, security |
| B     | Safe deployment          | 002, 004, 008, 024, 025 | Everything that changes or stops a write on SAP                                         |
| C     | Review and sync          | 003, 009                | Seeing what differs on SAP and bringing it into the project                             |
| D     | Connectivity and sign-in | 005, 015, 016           | Reaching SAP on corporate networks                                                      |
| E     | Speed and feedback       | 010, 011, 026           | Faster previews and knowing when there is something to deploy                           |
| F     | Project setup and launch | 012, 013, 014           | Config in the repository, modern builds, opening the app afterwards                     |
| G     | Transports and GA        | 017, 018                | Transport visibility and the checks left before 1.0                                     |

Build order of the groups: B and C first (the gate makes every later build safe to share, and the diff helps judge conflicts), then D, A, E, F, G. 006 waits for the audit and 007 for the demo recording.

## Triage: what is relevant and buildable now

Not everything in the two source files is required. Each spec was checked on 2026-12-15 against three questions: is the problem real in the current code, can it be built without an owner decision, and can it be proven here with local mock servers (no SAP system is reachable from the build environment). Only parts that pass all three are built in this run. Nothing is written to `TEST-RESULTS.md` for behaviour that was only tested against mocks.

| #   | Verdict                            | Built in this run                                                                                                                                                                                                                            | Left out, and why                                                                                                                      |
| :-- | :--------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------- |
| 001 | Accept, rescoped                   | Publish script, accurate description, categories and keywords, repository links, PNG icon, internal documents kept out of the VSIX, legacy "(Simulation)" commands removed, changelog contradiction, public README with non-affiliation note | Publisher ID, licence, final display name, `private` flag, Open VSX: owner decisions. "Not in git yet" in the checklist is out of date |
| 002 | Accept, rescoped                   | The release gate: live deployment to a transportable package is refused until the live test is recorded; `$TMP`, Preview and baseline adoption are unaffected                                                                                | The 11 live scenarios: need SAP approval and a system                                                                                  |
| 003 | Accept                             | All of it                                                                                                                                                                                                                                    | Nothing                                                                                                                                |
| 004 | Accept                             | All of it                                                                                                                                                                                                                                    | Nothing                                                                                                                                |
| 005 | Accept, rescoped                   | Recognising a browser sign-in page, a redirect and a proxy that asks for authentication, with clear messages; stating the limits in the README and the connection wizard                                                                     | The four proxy cases: a manual test on a corporate network. No proxy code is written before that test                                  |
| 006 | Wait                               | Nothing yet                                                                                                                                                                                                                                  | Written from the audit, which runs after the build step                                                                                |
| 007 | Wait                               | Nothing yet                                                                                                                                                                                                                                  | Done in the demo step, after the features exist                                                                                        |
| 008 | Wait                               | Nothing                                                                                                                                                                                                                                      | Deletion is recorded as "never used"; needs the owner's approval and a live test of `DELETE`                                           |
| 009 | Accept                             | All of it                                                                                                                                                                                                                                    | Nothing                                                                                                                                |
| 010 | Accept, rescoped                   | Bounded parallel reads                                                                                                                                                                                                                       | Reusing digests by ETag: wrong if SAP ever keeps an ETag for changed content, so it waits for a live check                             |
| 011 | Later                              | Nothing                                                                                                                                                                                                                                      | Almost all of it is editor UI, which the gate cannot exercise; planned for v0.4                                                        |
| 012 | Accept, rescoped                   | Shared target settings in the project config, with credentials rejected                                                                                                                                                                      | Import from `ui5-deploy.yaml` and `.nwabaprc`: later, once the config format has been used                                             |
| 013 | Accept, rescoped                   | Launch options that match the app (standalone page or Launchpad) instead of a link that returns 404                                                                                                                                          | App index recalculation: unverified request, needs approval and a live check                                                           |
| 014 | Accept (owner request, 2026-12-15) | Choosing source files or build files when deploying, remembered per application; build files staged from the project's own UI5 build with the same safety rules                                                                              | Live check that a build-output deployment runs on a real system                                                                        |
| 015 | Later                              | Nothing                                                                                                                                                                                                                                      | Planned for v0.5; changes the URL guards and should follow the audit                                                                   |
| 016 | Wait                               | Nothing                                                                                                                                                                                                                                      | Each sign-in method must be confirmed on a real system first, and needs a security review                                              |
| 017 | Wait                               | Nothing                                                                                                                                                                                                                                      | Depends on the 002 live test                                                                                                           |
| 018 | Later                              | Nothing                                                                                                                                                                                                                                      | Planned for v1.0; supported SAP releases not decided                                                                                   |
| 019 | Accept (owner request, 2026-12-15) | Proposals for the target read from the generator's `ui5-deploy.yaml`, ranked below typed, remembered and `fdm.config.json` values; credentials in the file never used. Built and merged (two rounds).                                        |

Build queue for this run, in order: 002, 014, 003, 004, 005, 001, 013, 009, 010, 012. 014 was moved up at the owner's request and comes before the diff viewer so that later jobs are built knowing both sources.

## Status after the build run (2026-12-15)

All ten jobs of the queue are merged; the records are in `factory/jobs/<job>/`. Nothing below was run against a real SAP system or in a desktop VS Code: the evidence is `node:test` against local mock servers and a browser-hosted editor in Simulation.

| #   | State               | What ships, and what is held back                                                                                                |
| :-- | :------------------ | :------------------------------------------------------------------------------------------------------------------------------- |
| 002 | Built               | Built and switched on by owner decision (ADR of 2026-12-16), labelled experimental; the live test is still open                  |
| 014 | Built               | Source files or build files; `.ts` files in build output are left out and counted; no TypeScript project was run                 |
| 003 | Built               | Compare with SAP and Review Conflicts                                                                                            |
| 004 | Built               | Cancel, Continue Deployment; a retry without a baseline compares directly with SAP (ADR)                                         |
| 005 | Built, rescoped     | Clear messages for redirects, sign-in pages (reads only) and proxy 407; no proxy case tested                                     |
| 001 | Built, rescoped     | Mechanical listing items; owner decisions are listed in `PUBLISHING.md`                                                          |
| 013 | Built, rescoped     | Launch options; the Launchpad address and `sap-ui-debug=true` were never opened against a real system; no application index call |
| 009 | Built               | Pull one file or all conflicting files; Windows junctions not executed                                                           |
| 010 | Built, switched off | Parallel reads exist behind a constant; live reads stay one at a time until a live run is recorded                               |
| 012 | Built, rescoped     | Target settings in `fdm.config.json`, credential keys rejected; no import from other tools' files                                |

After the queue:

| #   | State           | What ships, and what is held back                                                                                                                                                                                                                 |
| :-- | :-------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 006 | Built           | Fixes for the audit in `docs/SECURITY-AUDIT.md` (factory job 006, three rounds); constitution principle V amended to 1.0.1 provisionally; the import/pull refusal and the amendment are owner decisions in `PUBLISHING.md`                        |
| 007 | Built, rescoped | Four short silent Simulation clips, one per main feature, cut from two takes in `docs/demo/`, shown in the README as GIF and recordable again with `docs/demo/record.sh`; relative links until the repository is public; no clip of a real system |
| 019 | Built           | Target proposals from `ui5-deploy.yaml` (factory job 019, two rounds); tried once in Simulation in a browser-hosted editor; connection list, transport prompt, remembered choice and retry not exercised; address spelling is strict              |

The listing was reviewed with the Elephant-Goldfish Model in two rounds: `docs/reviews/goldfish_review_report.md`. The extension was renamed FioriOps on 2026-12-15.

## Not planned

From `FEATURE-PLAN.md` section 5, recorded so they are not raised again: automatic or transactional rollback (a controlled restore is specs 043 and 044), CI or headless mode (not planned for v1.0); preview export, searchable history, branch and environment profiles, build reproducibility, multi-window SAP-backed locking (later).

## Open decisions

These block the specs named. They are the owner's to make.

- Publisher ID, licence, Marketplace or Open VSX or both (001); the display name is decided: FioriOps
- Who approves the transport test, and which BSP, package and user may be used (002)
- ~~Ship the first public release limited to `$TMP`, or wait for the transport test (002)~~ Decided 2026-12-16: transport deployment ships switched on, labelled experimental (ADR)
- Is remote deletion allowed at all (008)
- Which SAP releases will be listed as supported (018)
- Which SSO method the first users need (016)
