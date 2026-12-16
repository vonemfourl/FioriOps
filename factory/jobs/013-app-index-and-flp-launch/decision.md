DECISION: APPROVE

## Summary
- The branch (2 commits, 7 files) replaces the single "Open in Browser" button with the launch options that apply: index.html, Fiori Launchpad, Launchpad with `sap-ui-debug=true`. It adds the `flpIntent` key to `fdm.config.json`.
- It stays inside the rescoped intake: no application index code, no `appIndex` setting, no request to SAP. The new engine module `src/launch.ts` only builds addresses.
- Gate passes on 8d8b270 (120 tests, 0 fail), the code review is PASS with no findings, and the UI smoke run of the deploy flow in Simulation passes.
- Not verified anywhere, and the docs say so: the Launchpad address was never opened on a real system, and the launch buttons were never seen in an editor (they appear only after a live deployment).

## Why
The change is small, sends nothing to SAP, adds no dependency and touches no protected file (`factory/checks.sh`, `factory/config.json`, the constitution). Only validated values reach an address (connection origin, three-digit client, BSP name, intent pattern), so a wrong assumption about the Launchpad address costs at most a link that does not open, where the old button ended in a 404 for every app without `index.html`. README, USER-GUIDE and CHANGELOG mark the feature as covered by unit tests only, and `TEST-RESULTS.md` is untouched, which meets rule 7.

## Acceptance criteria
In scope per intake: User Story 1 and 3, FR-001 to FR-006, FR-013.

1. US1.1, `index.html` deployed → "Open Standalone (index.html)" for the deployed client: met. `test/launch.test.cjs` asserts the exact address, also with real `prepare()` output in source and build-files mode.
2. US1.2, manifest inbound → "Open in Fiori Launchpad" at the first declared target: met. Exact address asserted with two inbounds declared.
3. US1.3, `flpIntent` replaces the manifest target: met. Asserted with a manifest that has inbounds, one that has none and one that is not valid JSON.
4. US1.4, no `index.html` → no standalone option: met. Asserted; `test/index.html` and `Index.html` do not count.
5. US3.1, debug option offered with the Launchpad option: met. Every test that expects the Launchpad label expects the debug label after it.
6. US3.2, preload switched off in the browser: address asserted (`sap-ui-debug=true` before the `#`); the effect in the browser was not observed, as build.md marks it. Accepted because no SAP system exists in this setup and the docs name the parameter and promise nothing more.
7. FR-001 to FR-005: met, all four combinations of index.html and inbound asserted; none applies → empty list → message without a button.
8. FR-006, system and client of the deployment: met. Asserted with another origin, client and BSP; an invalid connection gives no address.
9. FR-013, testable without VS Code, no runtime dependency: met. `src/launch.ts` imports only `./build` and `./config`; `package.json` has no `dependencies`.
10. FR-007 to FR-012, User Story 2 (application index): not built, as intake decided.

Spot checks of my own, in the diff and the worktree:
- The call site in `src/extension.ts` passes `bundle.files`, the `config` read at the start of `run()` and `live.p.url` / `live.p.client`; with no `live` (Simulation) the list is empty. The message is still shown with an empty list.
- In a live run `bsp` is the name from `liveTarget()`, and every filestore call of the deployment (`list`, create, `bspPackage`) checks it with `bspName()` (`/^(\/[A-Z0-9_]{1,10}\/)?[A-Z0-9_]{1,15}$/`). The pattern in `launch.ts` accepts every such name, so a verified deployment cannot silently lose its options.
- `Invalid flpIntent in` is in `SHOWN`, and `loadConfig` and `launchOptions` share the one exported `FLP_INTENT` pattern.

## Escalation triggers
None applies: no sign-in, permission or secret handling changed, no CI, packaging or factory config changed, no dependency added, nothing written to SAP. The spec Assumptions marked "needs review" are technical readings, not product decisions: the Launchpad option on `flpIntent` alone is named in intake's Scope, a malformed `flpIntent` is rejected the same way as every other config key, and the open edge case "no option applies" is resolved as a message without a button.

## Notes for the owner (not conditions)
None of these blocks the merge; they are for a later job or a look at the reference system.
- Launchpad address: the build uses `/sap/bc/ui5_ui5/ui2/ushell/shells/abap/FioriLaunchpad.html`, FEATURE-PLAN.md names `/sap/bc/ui2/flp`. Parameter: `sap-ui-debug=true`, the plan names `sap-ui-xx-componentPreload=off`. The reviewer finds both choices right for the reference system; one look on a real system settles it.
- Namespaced BSP (`/NS/APP`): the standalone address is now `…/ui5_ui5/ns/app/index.html` (before: `…/sap//ns/app/…`, which was wrong). Unit-tested, not opened on a system, and not mentioned in USER-GUIDE.md or CHANGELOG.md.
- `AGENTS.md` Layout does not list `launch.ts` among the engine files.
- A namespaced semantic object cannot be used as a target, also not through `flpIntent`. Documented limit.
