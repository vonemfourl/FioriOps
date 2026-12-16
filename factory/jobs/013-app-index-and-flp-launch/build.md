STATUS: READY

# Build: Launch options after deployment (spec 013, User Story 1 and 3, FR-001 to FR-006, FR-013)

## Summary
- After a verified live deployment the message offers only the launch options that apply: "Open Standalone (index.html)", "Open in Fiori Launchpad", "Open in FLP (Debug Sources)". None applies: the message has no button. Simulation: no links, as before.
- The decision and the addresses are in a new engine module, `src/launch.ts` (no `vscode` import, never throws), covered by 8 new `node:test` cases.
- New `fdm.config.json` key `flpIntent` (`SemanticObject-action`), strictly validated; an invalid value stops the run with "Invalid flpIntent in fdm.config.json. Use SemanticObject-action."
- No request to SAP was added. No application index code, no `appIndex` setting (FR-007 to FR-012 are out of scope per intake).
- Not run in an editor and not opened against a real system; the docs say the Launchpad address follows the standard pattern and is covered by unit tests only.

## Changes
- `src/launch.ts` (new): `launchOptions(files, config, { url, client, bsp })` returns `{ label, url }[]`.
  - Standalone only when the staged files hold a top-level `index.html`.
  - Launchpad target: `config.flpIntent` when set, otherwise the first usable inbound of `sap.app.crossNavigation.inbounds` in the staged `manifest.json`. An inbound whose `semanticObject` or `action` is not letters, digits and underscores (30 and 60 characters at most) is skipped and the next one is tried; nothing of it reaches an address.
  - Launchpad: `<base>/sap/bc/ui5_ui5/ui2/ushell/shells/abap/FioriLaunchpad.html?sap-client=<client>#<SemanticObject>-<action>`; debug sources: the same with `&sap-ui-debug=true` before the `#`.
  - The connection is checked again here (HTTPS origin without path, three-digit client, BSP name of `A-Z0-9_` segments); anything else returns no option. Client, BSP segments and intent parts go through `encodeURIComponent`.
  - A manifest that is not valid JSON, or has another shape, gives no Launchpad option and does not throw.
- `src/config.ts`: `flpIntent` in the key list, the type and the header comment; `FLP_INTENT` pattern exported and used by both the config check and `launch.ts`. The key stays absent when the file does not set it.
- `src/extension.ts`: `SHOWN` gets `Invalid flpIntent in`; at the end of a deployment the single "Open in Browser" button is replaced by the labels from `launchOptions(bundle.files, config, …)`. `run()` is not restructured (one block of about 20 lines changed). The opening mechanism (`env.openExternal(Uri.parse(url))`) is unchanged.
- `test/launch.test.cjs` (new): see below.
- `USER-GUIDE.md`: new section "Open the application after a deployment"; `flpIntent` in the `fdm.config.json` key list.
- `README.md`: feature bullet and a row in "What has been tested, and how" (unit tests only, not opened against a real system).
- `CHANGELOG.md`: entry under "## 0.3.0 • unreleased".
- `AGENTS.md` (project instructions, `CLAUDE.md` links to it) is not changed. Suggestion for the owner: add `launch.ts` to the list of engine files in its Layout section.
- Nothing in `TEST-RESULTS.md`. No protected file touched. `test/host.cjs` not touched.

## Decisions a reviewer should know
- **"Deployed files" = `bundle.files`**, everything staged for the BSP in either mode, not `p.upload`. An incremental run that does not upload `index.html` still offers the standalone link (no regression from today), and in build-files mode the manifest is the one the build wrote.
- **Address and debug parameter follow the builder brief, not FEATURE-PLAN.md.** The plan names `/sap/bc/ui2/flp` and `sap-ui-xx-componentPreload=off`; the brief names `/sap/bc/ui5_ui5/ui2/ushell/shells/abap/FioriLaunchpad.html` and `sap-ui-debug=true`. The docs name the parameter and do not promise what the browser loads.
- **Invalid first inbound**: skipped, the next usable one is taken ("ignored" read as "as if absent").
- **Document order**: the first inbound is the first key as `JSON.parse` lists them. That is document order, except that number-like keys (`"1"`, `"20"`) come first whatever their place in the file. Not solved with a JSON tokenizer; stated in a code comment and in the user guide, with `flpIntent` as the way out.
- **Namespaced BSP (`/NS/APP`)**: the old code produced `…/ui5_ui5/sap//ns/app/index.html`. `launch.ts` builds `…/ui5_ui5/ns/app/index.html`, the standard place of a namespaced BSP. For plain names the address is exactly as before. This is the one deviation from "standalone as today"; it is unit-tested, not checked on a system.
- **`flpIntent` in `launchOptions`** is checked again although `loadConfig` already rejects a bad value: an invalid one gives no Launchpad option and does not fall back to the manifest.
- `config` used for the links is the one read at the start of `run()`.

## Acceptance criteria
User Story 1
1. [x] `index.html` deployed → "Open Standalone (index.html)" offered, opens the start page for the deployed client: `launch.test.cjs` "launch options for the four combinations…" (exact URL `https://sap.example:44300/sap/bc/ui5_ui5/sap/zapp/index.html?sap-client=123`) and "real staging…" (real `prepare()` in source and build-files mode).
2. [x] Manifest with an inbound → "Open in Fiori Launchpad" at the first declared target for the deployed client: same tests, URL `…/FioriLaunchpad.html?sap-client=123#SalesOrder-display` with two inbounds declared.
3. [x] `flpIntent` set → configured target replaces the manifest's: "flpIntent replaces the manifest's inbound and is enough on its own".
4. [x] No `index.html` → standalone not offered: four-combinations test, and "real staging…" with the unchanged fixture in both modes; `test/index.html` and `Index.html` do not count.

User Story 3
1. [x] Launchpad option available → "Open in FLP (Debug Sources)" also offered: every test that expects the Launchpad label expects the debug label after it.
2. [~] Preload switched off in the browser: the address carries `sap-ui-debug=true` before the hash (asserted). What the browser loads was not observed; no browser and no SAP system here.

Requirements
- [x] FR-001: only applicable options, all four combinations asserted (SC-002); none → empty list → no button.
- [x] FR-002, FR-003, FR-004, FR-005: as above.
- [x] FR-006: "system, client and BSP are carried into every address" (other origin, client `001`, other BSP in all three URLs; an invalid connection gives no address).
- [x] FR-013: all of it runs under `node --test`; `package.json` has no `dependencies` (`test/package.test.cjs` still passes).
- [x] Brief: invalid inbound ignored (12 malformed inbounds, plus a hostile first inbound followed by a valid one); invalid `flpIntent` rejected by `loadConfig` with the exact message (13 values) and the message is in `SHOWN`; manifest not valid JSON → no option, no throw; index.html present/absent in source and build-files mode with real `prepare()` output.
- Not done by design: FR-007 to FR-012 (application index), User Story 2.

## Validation
- `cd <worktree> && bash factory/checks.sh` → exit 0, "checks passed": prettier check, `tsc --noEmit`, 120 tests pass / 0 fail, 8 of them new, VSIX packaging, no development files in the VSIX.
- `node --test test/launch.test.cjs` → 8 pass.
- `npx prettier --check README.md USER-GUIDE.md CHANGELOG.md` → clean before the edits and after the last one.
- `git status --porcelain` → only the untracked `node_modules` link that was there before.
- Not executed: `npm run host` / `test/host.cjs` (no desktop editor; the file was not changed). The notification with three buttons and `openExternal` on an address with a query and a `#` were not exercised in an editor. Nothing was opened against a real SAP system.

## Log
### Round 1
Read AGENTS.md, the constitution, intake, spec and FEATURE-PLAN Feature 4. Added `src/launch.ts`, the `flpIntent` key, the call site and `SHOWN` entry in `src/extension.ts`, the tests and the docs. Two commits on `factory/013-app-index-and-flp-launch`: "Offer launch options that fit the deployed app", "Document launch options and flpIntent". An edit to `AGENTS.md` was taken out again before the hand-over (the docs commit was amended). Compared `git diff --name-only e595429..HEAD` with `protected_paths`: no protected file changed. Gate rerun after the amend: passes.
