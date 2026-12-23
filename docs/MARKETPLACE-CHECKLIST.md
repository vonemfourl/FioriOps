# Marketplace publishing checklist

Review of version 0.2.0, 2026-12-15. The items ticked below were done by factory job 001 (0.3.0, unreleased); the Codex and Antigravity findings further down are kept as written. The open owner decisions and the publishing steps are in `docs/PUBLISHING.md`. Marketplace rules are from general knowledge, so check the current publishing docs before submitting.

## Decisions needed first

- [ ] Publisher ID
- [ ] Licence: open source (MIT, Apache-2.0) or a proprietary EULA
- [ ] Public repository URL, or another public home for docs and support
- [ ] Final display name
- [ ] Where to publish: VS Code Marketplace, Open VSX, or both

## Must do before publishing

- [x] **Publisher.** `keivi`, named by the owner on 2026-12-15; the extension ID is `keivi.fioriops`.
- [x] **Licence.** MIT since 2026-12-15 (confirmed by the owner).
- [x] **Icon.** Add a PNG of at least 128x128 (256x256 preferred) and an `icon` field. SVG is not accepted for the listing. Keep `icon.svg` for the activity bar.
- [x] **Links.** Add `repository`, `homepage` and `bugs`. The project is not in git yet. Then drop `--allow-missing-repository --no-rewrite-relative-links` from the `package` script, or use absolute URLs; otherwise the README's relative links will not work on the listing. (Done; the links work on the listing only once the repository is public.)
- [ ] **Name.** "SAP Fiori Deploy Manager" can read as an official SAP product. Consider "Fiori Deploy Manager for SAP ABAP", check SAP's trademark guidelines, and add a "not affiliated with or endorsed by SAP SE" note. (The note is in the README; the name is an open owner decision.)
- [x] **README.** It is written as an internal handover. Rewrite it for new users: features, screenshots, requirements, setup, credential storage, known limits. (Done except screenshots: spec 007.)
- [x] **README command names.** Replace "Full Source Deployment" with "Deploy All Files (Full)" and "Incremental Deployment" with "Deploy Changed Files (Incremental)".
- [x] **Description.** `package.json` still describes SAP access as read-only and deployments as simulated. Live deployment now exists.

## Should do

- [x] Add `categories` and `keywords` (sap, fiori, ui5, abap, bsp, deploy, adt).
- [x] Fix the "Package guard" entry in `CHANGELOG.md`. It says applications outside `$TMP` are refused, which contradicts the transport support described above it.
- [x] Exclude internal docs from the VSIX. It currently ships 18 markdown files. Keep README, CHANGELOG and any user guides the README links to.
- [ ] Remove `"private": true` from `package.json`.
- [ ] Look into the extension host being reported unresponsive after the host tests exit (seen 2026-12-14; tests passed 2/2).
- [ ] Record a transport-bound deployment on a real system with its SAP release. The owner reported such runs on 2026-12-21, without the release (`docs/TEST-RESULTS.md`).
- [ ] Get a security review of the SAP write path.

## Codex

Findings from the Codex adversarial review of 0.2.0, 2026-12-15. Verdict: needs attention, no-ship. Some items overlap with the lists above.

- [ ] **[high] Package identity** (`package.json:4-16`). The package is marked `private` and uses the placeholder publisher `internal-tools`. Create the Marketplace publisher, set the final publisher ID, remove `private: true`, and rebuild the VSIX under the final identifier.
- [ ] **[high] Marketplace metadata and legal terms** (`package.json:14-18`). There is no PNG `icon`, `repository`, `homepage`, `bugs`, `categories` or `keywords`, and the licence is an internal evaluation notice. Add the metadata and publish a final licence.
- [ ] **[high] Transport-bound deployment not validated on a real system** (as found then; shipped switched on in 0.3.1 by owner decision, and reported live by the owner on 2026-12-21, see the ADR of 2026-12-16) (`src/sap.ts:27-76`). Transport creation, selection, CTS recording and the SAP UI flow were not exercised. Block transportable deployment behind a feature or release gate until it is tested on the target SAP versions, including CTS inspection, interruption and retry, and the extension UI. Otherwise ship only the validated `$TMP` and read-only scope.
- [ ] **[medium] Description does not match the extension** (`package.json:15-38`). It says SAP access is read-only and deployments are simulated, but live SAP writes exist. Rewrite it to describe live deployment.
- [ ] **[medium] Internal documents shipped to users** (`README.md:1-3`). The VSIX includes the architecture, threat model, UAT, implementation plan and other handover documents. Write a public README and exclude internal documents from the VSIX.

Two Codex claims were checked and need no action:

- The `fdm.deploy` title is not corrupted. `package.json` correctly contains `Deploy…`.
- "The tree is entirely untracked" came from the temporary Git copy used for the review. The project itself is still not in git (see Links above).

## Antigravity

Findings from the Antigravity review of 0.2.0 (verified against `@vscode/vsce` 4.1.1 and the generated `extension.vsixmanifest`), 2026-12-15. Verdict: blocked for public Marketplace submission until packaging, metadata, licensing and documentation gaps are resolved.

- [ ] **[high] Missing `vscode:prepublish` build hook** (`package.json:27-33`). `vsce publish` runs `npm run vscode:prepublish`, not `npm run build`. Without `"vscode:prepublish": "npm run build"`, running `npx vsce publish` from a clean tree fails with `Extension entrypoint(s) missing: extension/out/extension.js` (or publishes stale compiled JS in `out/`). Add `vscode:prepublish` (and `"vsce": { "dependencies": false }` or pass `--no-dependencies` on publish), or publish a pre-built VSIX with `vsce publish -i`.
- [ ] **[high] `vsce publish` hard-fails on relative README links and lacks `--no-rewrite-relative-links`** (`package.json:32`, `README.md:11-14`). Verified by running `vsce package --no-dependencies` without bypass flags: `vsce` exits with code 1 (`Couldn't detect the repository where this extension is published. The link 'docs/INSTALLATION-GUIDE.md' will be broken in README.md.`). Unlike `vsce package`, `vsce publish` does not have a `--no-rewrite-relative-links` flag. Provide a public GitHub/GitLab `repository` URL (or `--baseContentUrl` / `--baseImagesUrl`), or remove relative `.md` links from `README.md`.
- [ ] **[high] Legal, publisher, icon and trademark blockers confirmed** (`package.json:4,14-17`, `LICENSE:1`). Confirmed placeholder `"publisher": "internal-tools"`, `"private": true`, internal-only `LICENSE` text, missing top-level PNG `"icon"` (`vsce` explicitly throws `SVGs can't be used as icons` if `icon.svg` is used), and SAP trademark/impersonation risk from leading `displayName` with `"SAP ..."`.
- [ ] **[medium] Internal handover docs (and `docs/MARKETPLACE-CHECKLIST.md` itself) ship inside the VSIX** (`.vscodeignore:1-17`). Confirmed via `vsce ls`: all root `.md` files (now 20 markdown files including `docs/MARKETPLACE-CHECKLIST.md`, `docs/TEST-RESULTS.md`, `docs/SAP-API-FEASIBILITY.md`, `docs/THREAT-MODEL.md`, `docs/PRD.md`, etc.) are bundled into `extension/`. Several expose internal evaluation context (target SP levels, client `100`, test BSP `ZDEMO`, Basis sign-off notes) and contain contradictory statements (`docs/SAP-API-FEASIBILITY.md:3` and `CHANGELOG.md:9,26,35` still state writes are disabled, all uploads use `isBinary=true`, or packages outside `$TMP` are refused). Exclude internal `.md` files in `.vscodeignore`.
- [ ] **[medium] Hidden legacy/simulation commands remain registered and misleading** (`package.json:77-95,236-253`, `src/extension.ts:674-703,880-883`). `fdm.package`, `fdm.bsp`, `fdm.create` and `fdm.transport` are hidden from the Command Palette (`"when": "false"`), but still appear in VS Code's Keyboard Shortcuts UI and remain invocable; `fdm.create` still warns `"Live transport creation is disabled."` even though live CTS transport creation is implemented in `chooseRequest`.
- [ ] **[medium] Live CTS verification, stock VS Code host testing and cookie jar hardening** (`docs/TEST-RESULTS.md:3,12,44`, `docs/SECURITY.md:5`, `src/session.ts:207-213`). Live SAP writes only exercised `$TMP` (transport-bound deployments were not verified end-to-end against SAP); host automation ran on Antigravity IDE (`1.107.0` base) rather than stock VS Code `1.96.0` (the minimum in `engines.vscode`, with one unexplained profile-delete persistence failure); and `docs/SECURITY.md` explicitly calls for replacing the minimal `SapSession` cookie cache with a standards-compliant cookie jar before production.
- [ ] **[low] Empty VSIX gallery tags/links and optional JS bundling** (`package.json:15,21`). Confirmed `extension.vsixmanifest` in `fiori-deploy-manager-0.2.0.vsix` has empty `<Categories>` and `<Tags>`, no `Source`/`Support`/`Learn` links (`repository`, `bugs`, `homepage`), an outdated `0.1.0` `description`, and 11 unbundled `out/*.js` files (passes `vsce`'s 100-JS-file threshold thanks to zero runtime dependencies, though single-file `esbuild` bundling is still recommended for activation speed).

## Open VSX

Antigravity uses Open VSX by default, not the Microsoft Marketplace. To be listed there, also publish with `npx ovsx publish`. This needs an Eclipse account and a namespace.

## Checked and fine

- No third-party runtime imports, so `--no-dependencies` is correct.
- `.env` is excluded from git and is not in the VSIX. Its URL, hostname, user and password do not appear in the markdown files, `package.json` or `out/*.js`.
- `engines.vscode` matches the `@types/vscode` version.
- `activationEvents` can be omitted, because VS Code generates them from the contributed commands and views.
- Untrusted workspaces are declared unsupported.

## Final steps

1. Run `npm run lint`, `npm test` and `npm run host`.
2. Run `npm run package` and check the file list with `npx vsce ls --no-dependencies`.
3. Install the VSIX in a clean VS Code profile and try it.
4. Publish with `npx vsce publish`, and `npx ovsx publish` if using Open VSX.
