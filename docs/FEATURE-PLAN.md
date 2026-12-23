# Feature Completeness Plan (`v0.3` → `v1.0`)

Detailed engineering plan to evolve **Fiori Deploy Manager** from its `0.2.0` foundation into a complete, daily-driver VS Code extension for SAP Fiori / SAPUI5 ABAP deployment.

---

## 1. Architectural Guardrails (Preserved Across All Phases)

Every feature in this plan adheres to the design invariants established in `0.1.0`–`0.2.0`:

1. **Zero runtime npm dependencies**: All HTTP, TLS, XML tokenization (`src/xml.ts`), hashing, and concurrency primitives use Node.js built-ins. YAML parsing continues to resolve `js-yaml` from the target project's own `@ui5/cli` installation when needed.
2. **Headless, unit-testable engine**: `src/core.ts`, `src/build.ts`, `src/filestore.ts`, `src/sap.ts`, `src/cts.ts`, `src/session.ts`, `src/importer.ts`, and `src/config.ts` remain free of `vscode` imports so every protocol and planner behavior runs under `node --test` against loopback HTTPS mocks.
3. **Optimistic concurrency & explicit consent**: Every remote mutation requires explicit user confirmation, binds `corrNr` for transportable packages, uses real `If-Match` ETags (never `*`), and verifies state via readback.
4. **No silent destruction & no transport release**: Default deployments never delete remote files, and CTS transport requests/tasks are never released by the extension.
5. **Secrets only in `SecretStorage`**: Passwords, client certificate passphrases, OAuth secrets, and session tickets never touch `fdm.config.json`, `workspaceState`, `globalState`, or diagnostic logs.

---

## 2. Phased Delivery Roadmap

```mermaid
flowchart LR
  P1["Phase 1 (v0.3)<br/>Transport UAT, Diff, Pull, Safe Cancel,<br/>Proxy Check, Orphan Delete,<br/>App Index & FLP Launch"] --> P2["Phase 2 (v0.4)<br/>Parallel/ETag Inventory,<br/>Dirty Badge & Shareable Config"]
  P2 --> P3["Phase 3 (v0.5)<br/>TypeScript/dist Mode,<br/>Proxy Paths, Language & SSO/mTLS"]
  P3 --> P4["Phase 4 (v1.0)<br/>CTS Transport View,<br/>Migration & GA Polish"]
```

| Phase       | Target Release | Focus                                                                           | Features Included                                                                                                                                                                                                        |
| :---------- | :------------- | :------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase 1** | `v0.3.0`       | Prove transport deployment, then complete the core file sync & launch lifecycle | **#12** Live Transport UAT & Release Gate, **#1** Side-by-Side Diff, **#13** Safe Cancel, **#14** Corporate Proxy & Sign-In Limits, **#3** Opt-In Orphan Delete, **#2** Pull Remote Files, **#4** App Index & FLP Launch |
| **Phase 2** | `v0.4.0`       | Speed, live editor feedback & team config                                       | **#8** ETag-First & Parallel Inventory, **#9** Dirty-File Watcher & Badges, **#10** `fdm.config.json` v2 & Migration                                                                                                     |
| **Phase 3** | `v0.5.0`       | Modern UI5 builds & enterprise SAP networks                                     | **#5** TypeScript / `dist/` Build Mode, **#6** SSO / mTLS / BTP OAuth2, **#7** Proxy Base Paths & `sap-language`                                                                                                         |
| **Phase 4** | `v1.0.0`       | Transport visibility & enterprise GA                                            | **#11** CTS Transport Inspector View, transport UAT repeated on further SAP releases, GA release                                                                                                                         |

### First public release: the five priorities

These come from the Claude and Codex feature reviews of 0.2.0 (2026-12-15). They are the minimum for a first public release. The other Phase 1 features are useful but do not block it.

| Priority | What                                                                  | Why it matters                                                                          | Where                               |
| :------- | :-------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- | :---------------------------------- |
| 1        | Test transport deployment through the real UI                         | This is the main use for SAP teams, and live deployment has only been proven for `$TMP` | Feature 12                          |
| 2        | Local vs. SAP diff                                                    | Users are asked to overwrite SAP files without seeing what would be lost                | Feature 1                           |
| 3        | Safe cancel                                                           | A running deployment cannot be stopped without closing the window                       | Feature 13                          |
| 4        | Proxy and SSO: support them, or say clearly that they are unsupported | Otherwise corporate users only see a generic connection error                           | Feature 14 (now), Feature 6 (later) |
| 5        | Explicit deletion of old SAP files                                    | Renamed and removed files stay on SAP forever                                           | Feature 3                           |

---

## 3. Detailed Feature Specifications

---

### Feature 1: Side-by-Side Diff Viewer (Local vs. Live SAP)

#### Problem & User Value

Currently, clicking a file row in **Changes to Deploy** (`src/extension.ts:1111-1121`) executes `vscode.open` on the local `webapp/<file>` path. When a file is flagged under **Conflicts** (_"changed on SAP since your last deployment"_) or _"differs from SAP"_, developers have no way to see _what_ changed on the ABAP server without opening SAP GUI (`SE80`) or Eclipse.

#### Technical Design

1. **Read-Only Virtual Document Provider**:
   - Register `vscode.workspace.registerTextDocumentContentProvider("fdm-sap", provider)` in `src/extension.ts`.
   - URI format:
     `fdm-sap:/<profileId>/<enc(bsp)>/<webapp-relative-path>?client=<client>&ts=<previewTimestamp>`
   - Including `ts` (or cached ETag) ensures VS Code invalidates the virtual buffer whenever a new Preview runs.
2. **Content Fetching & Line-Ending Normalization**:
   - Use an in-memory LRU cache populated on demand via `readFile(session, bsp, relPath)` (`src/filestore.ts:118`), capped at `MAX_BYTES` (`16 MiB`).
   - Because SAP stores page fragments (`isBinary=false`) with `CRLF` while local Git repositories typically use `LF`, normalize remote text buffers in the virtual document to match the local document's EOL (or `LF`) so VS Code's diff editor highlights **real content differences** rather than flagging every line as modified.
3. **Binary & Generated File Handling**:
   - For binary assets (`!isText(rel, buf)`), keep `vscode.open` or show a byte-size / SHA-256 summary rather than opening binary garbage in a text diff.
   - For `Component-preload.js`, allow diffing the staged generated preload buffer against the remote preload if requested via context menu.
4. **UI Integration**:
   - Change the primary click command on `modified`, `differs from SAP`, and `Conflicts` text rows in `fdm2` (**Changes to Deploy**) to invoke `vscode.diff(remoteUri, localUri, "${bsp}:${path} (SAP ↔ Local)")`.
   - Keep an inline button (`$(go-to-file)`) to open the local file directly.

#### Files to Modify

- `src/extension.ts` (register `TextDocumentContentProvider`, add `fdm.diff` command, wire `fdm2` tree items)
- `package.json` (contribute `fdm.diff` command and `view/item/context` inline menu entry)

#### Verification

- **Unit / Host Test**: Mock remote file returning `CRLF` content with one edited line; execute `fdm.diff` and assert `vscode.diff` receives matching URIs and normalized text content.

#### Additional Requirements (Claude/Codex review)

- **Show when the preview is out of date.** Preview stores only SHA-256 digests, so the diff has to download the file again. Compare its `digest()` with the previewed `remoteIndex` value. If they differ, show _"SAP changed again since this preview. Run Preview again."_
- **Handle one-sided files.** A new file has no SAP version, and a **Kept on SAP** file has no local version. Open an empty document on the missing side instead of failing.
- **Offer the diff where the decision is made.** When a Full deployment would overwrite conflicts (`src/extension.ts:1329-1339`), the confirmation should include **Review Conflicts**, which cancels the deployment and opens **Changes to Deploy**.
- **Keep SAP source in memory only.** Do not write downloaded content to workspace state, history or logs. Clear the cache when a connection is removed.

#### Done When

- [ ] Every conflicting text file can be compared with SAP in one click.
- [ ] A file that differs only in LF/CRLF shows no differences.
- [ ] An expired session shows the normal sign-in error, not an empty SAP side that looks like a deleted file.

---

### Feature 2: Pull / Sync Individual Files from SAP into an Existing Project

#### Problem & User Value

`src/importer.ts` (`importBsp`) refuses non-empty folders (`absentOrEmpty`) and only imports entire BSP applications into brand-new directories. In real projects, teammates or production hotfixes occasionally modify a view or controller directly on SAP. Developers need to pull specific remote changes into their existing workspace to resolve conflicts cleanly.

#### Technical Design

1. **Commands**:
   - `fdm.pullFile` (_"Pull File from SAP"_): available on items in **Conflicts** and **Kept on SAP** (remote-only files).
   - `fdm.pullConflicts` (_"Pull All Conflicting Files from SAP"_): group-level action on **Conflicts**.
2. **Filesystem Safety Guards**:
   - Validate the remote relative path using `localSafe(rel)` (`src/importer.ts:19`) to reject path traversal (`..`), control characters, trailing dots/spaces, and Windows reserved device names (`CON`, `NUL`, `AUX`, `COM1`, etc.).
   - Before writing `<root>/webapp/<rel>`, walk every existing parent directory and the target file with `fs.lstat()` to verify **none is a symbolic link or Windows directory junction** (matching `snapshot()` link-rejection policy in `src/build.ts:65-71`).
   - Write atomically via a sibling temporary file + `fs.rename` (or direct write after confirmation) after showing a modal confirmation listing exact local paths to be overwritten/created.
3. **Selective Baseline Update**:
   - Fetch the remote file via `readFile(s, bsp, rel)` and compute `d = digest(body)`.
   - Update only `base.index[rel] = d` in `workspaceState` (`key(target, root)`), leaving other local uncommitted edits untouched, then re-run planning so the conflict disappears from **Changes to Deploy**.

#### Files to Modify

- `src/importer.ts` (extract and export `writeSafeWorkspaceFile(root, rel, bytes)` helper)
- `src/extension.ts` (add `fdm.pullFile` and `fdm.pullConflicts` flows + baseline patch)
- `package.json` (contribute commands and `view/item/context` entries for `conflict` and `remoteOnly` context values)

#### Verification

- **Unit Test**: Test `writeSafeWorkspaceFile` against traversal paths, Windows reserved names, symlinks/junctions, and valid overwrites; verify single-key baseline update clears conflict in `plan()`.

---

### Feature 3: Explicit, Opt-In Remote File Deletion (Orphan Cleanup)

#### Problem & User Value

By design, `src/filestore.ts` and `src/session.ts` currently forbid `DELETE` (`Kept on SAP — not in your project, never deleted`). While non-destructive defaults prevent accidental data loss, renamed or deleted local files remain in the ABAP BSP repository indefinitely, causing stale assets, confusion in `SE80`, and potential security exposure of deprecated code.

#### Technical Design

1. **Default Deployments Stay Non-Destructive**:
   - `Incremental` and `Full` deployments continue to perform **zero** `DELETE` requests.
   - Remote deletion is **only** reachable via an explicit context action (`fdm.deleteRemote`: _"Delete Orphaned File on SAP…"_) on rows inside the **Kept on SAP** group in **Changes to Deploy**.
2. **Guarded Transport & Session Layer**:
   - Keep `SapSession.write()` restricted to `POST | PUT`.
   - Add a dedicated `SapSession.deleteObject(path: string, ifMatch: string)` method in `src/session.ts`:
     - Enforces `path.startsWith(WRITE_PREFIX)` (`/sap/bc/adt/filestore/ui5-bsp/objects/`).
     - Explicitly **blocks root application deletion** (rejects `%20/content` and top-level `<enc(BSP)>/content` where no `/` sub-path exists inside the decoded object ID, so the entire BSP application can never be deleted from VS Code).
     - Requires a non-empty, non-wildcard `If-Match` ETag (`ifMatch !== "*"`).
3. **ADT Filestore Delete Contract (`src/filestore.ts`)**:
   - Pre-flight: run `bspPackage()` and `transportCheck()` (`src/cts.ts`) exactly like `FilestoreRepository.validate()` — if the BSP is in a transportable package, require an eligible/locked Workbench request and pass `corrNr=<request>`.
   - Re-read the remote file (`GET <contentUrl>`) immediately before deletion to confirm its digest still matches the previewed state and to obtain its current `ETag`.
   - Send `DELETE /sap/bc/adt/filestore/ui5-bsp/objects/<enc(BSP/rel)>/content?corrNr=<TR>` with `If-Match: <etag>`.
   - Readback verification: confirm subsequent `GET <contentUrl>` returns `404`.
   - Optional empty parent-folder cleanup: if `<BSP/parent>/content` Atom feed is now completely empty, offer or perform bottom-up folder deletion under the same `corrNr`.
4. **Journaling & Baseline Sync**:
   - Record a `"Delete"` entry in Deployment History (`completed` / `failed` / `uncertain`), and remove `rel` from `base.index`.

#### Files to Modify

- `src/session.ts` (`deleteObject` with root-BSP block and mandatory `If-Match`)
- `src/filestore.ts` (`deleteFile`, optional `deleteEmptyFolder`)
- `src/extension.ts` + `package.json` (`fdm.deleteRemote` command, modal warning showing system, client, BSP, package, transport request, and exact remote path)

#### Verification

- **Unit Test**: Assert root BSP deletion (`ZFDM_APP/content` or `%20/content`), wildcard `If-Match: *`, missing `corrNr` on transportable package, and stale ETag (`412`) are all rejected; verify valid file delete + `404` readback succeeds in loopback HTTPS mock.

#### Additional Requirements (Claude/Codex review)

- **Approval is needed first.** `docs/SAP-API-FEASIBILITY.md:29` records `DELETE` as _"Never used"_ and excluded. Record the change of decision in `docs/DECISION-LOG.md`, then update `docs/SECURITY.md` and `docs/THREAT-MODEL.md`.
- **The DELETE request above is an assumption.** It has not been tried on the target system. First confirm on a disposable BSP: the URL, `corrNr`, the success status, and whether a stale `If-Match` is rejected with `412`, as it is for `PUT`. If SAP ignores `If-Match` on `DELETE`, a small gap remains between the re-read and the delete. Decide whether that is acceptable before shipping.
- **Do not treat excluded files as orphans.** `plan()` lists every SAP file that is missing from the staged files (`src/core.ts:49-55`). That includes files left out through `exclude` in `fdm.config.json`. Label these _"excluded by fdm.config.json"_ and do not offer to delete them.
- **Delete only after a verified deployment.** The live `Component-preload.js` may still refer to the old file. Offer deletion only when the latest deployment for this target is **Verified** and nothing is waiting to be uploaded.
- **Delete selected files only.** Let the user tick files, with none ticked by default, and list every path in the confirmation. Do not add "delete all" in the first version. Leave empty folders in place until folder deletion has been tested separately.
- **There is no undo.** Say so in the confirmation, and offer to save a local copy of each file first.

#### Done When

- [ ] Incremental and Full deployments still send no `DELETE` requests (asserted by a test).
- [ ] A file changed on SAP after the preview is not deleted.
- [ ] If deletion stops partway, history shows which files were deleted, failed or uncertain.
- [ ] One delete in `$TMP` and one in a transportable package have been checked in SE80, and the second also in SE09.

---

### Feature 4: UI5 Application Index Recalculation & Smart Fiori Launchpad Launch

#### Problem & User Value

1. **Stale FLP Metadata**: Deploying updated `manifest.json` or `Component-preload.js` files to ABAP often fails to take effect in SAP Fiori Launchpad until the SAPUI5 Application Index is recalculated (`/UI5/APP_INDEX_CALCULATE`).
2. **404 on "Open in Browser"**: `src/extension.ts:1411-1417` always opens `/sap/bc/ui5_ui5/sap/<bsp>/index.html?sap-client=<client>`. Standard Fiori Launchpad apps only contain `Component.js` and `manifest.json` (no `index.html`), resulting in an immediate `404`.

#### Technical Design

1. **Application Index Recalculation**:
   - As observed on a development system (`docs/SAP-API-FEASIBILITY.md:50`), the root BSP Atom feed includes `<link rel="appindex" href="../appindex/<BSP>"/>` (resolving to `/sap/bc/adt/filestore/ui5-bsp/appindex/<enc(BSP)>`).
   - Update `parseListing` / root feed inspection in `src/filestore.ts` to capture the advertised `rel="appindex"` link when present.
   - Add a guarded `SapSession.recalculateAppIndex(appIndexPath)` method allowing `POST` strictly to `/sap/bc/adt/filestore/ui5-bsp/appindex/<enc(BSP)>`.
   - After a verified live deployment (when `"appIndex": true` in config or enabled by default when advertised): execute the `POST`. Treat `403`/`404`/`501` as a **non-fatal warning** in the Output channel (_"Deployed & verified, but UI5 Application Index recalculation was not permitted; run report /UI5/APP_INDEX_CALCULATE if Launchpad metadata is cached"_).
2. **Smart Post-Deploy Launch Options**:
   - Inspect staged files and `manifest.json` after deployment:
     - **Has `index.html`**: offer `"Open Standalone (index.html)"` → `<baseUrl>/sap/bc/ui5_ui5/sap/<bsp_lower>/index.html?sap-client=<client>`.
     - **Has `sap.app.crossNavigation.inbounds` in `manifest.json`**: extract the first inbound `<semanticObject>-<action>` (or `flpIntent` from `fdm.config.json`) and offer `"Open in Fiori Launchpad"` → `<baseUrl>/sap/bc/ui2/flp?sap-client=<client>#<semanticObject>-<action>`.
     - **Debug Launch**: offer `"Open in FLP (Debug Sources)"` appending `sap-ui-xx-componentPreload=off` so developers can step through individual page-fragment `.js` files immediately.

#### Files to Modify

- `src/filestore.ts` (extract `appindex` link from BSP feed)
- `src/session.ts` (`recalculateAppIndex` path-guarded `POST`)
- `src/extension.ts` (post-deploy appindex call + smart launch URL builder)

#### Verification

- **Unit Test**: Feed parser extracts `rel="appindex"`; `SapSession` blocks arbitrary paths outside `/sap/bc/adt/filestore/ui5-bsp/appindex/`; launch URL builder selects FLP vs `index.html` accurately based on `manifest.json` and file presence.

---

### Feature 5: TypeScript & Built-Output (`dist/`) Deployment Mode

#### Problem & User Value

`src/build.ts` currently stages raw files from `webapp/` and only uses `ui5 build` to harvest `Component-preload.js`. Modern UI5 projects written in **TypeScript** (`webapp/**/*.ts` with `ui5-tooling-transpile`), or apps bundling npm dependencies via `ui5-tooling-modules` / custom UI5 build tasks, cannot run raw `webapp/` files in a browser — they must deploy the transpiled/bundled `dist/` tree produced by `ui5 build`.

#### Technical Design

1. **Configurable Build Mode (`fdm.config.json`)**:
   - `"source": "webapp" | "dist"` (defaults to `"webapp"` so existing projects behave identically).
   - `"includeDebugSources": boolean` (defaults to `true` in `"dist"` mode: includes generated `*-dbg.js` files so developers retain readable source debugging in SAP via `sap-ui-debug=true`, while excluding `.map` files unless `"includeSourceMaps": true`).
2. **Pipeline Extension in `src/build.ts`**:
   - **`"webapp"` mode (current)**: Snapshot `webapp/` → run `ui5 build --dest <tmp>/output` → take `Component-preload.js` from `<tmp>/output` + raw files from `webapp/`.
   - **`"dist"` mode (new)**:
     1. Snapshot raw inputs (`webapp/`, `tsconfig.json`, `ui5.yaml`, `package.json`, lockfiles) to compute the deterministic pre-build `inputs()` fingerprint.
     2. Run `ui5 build --dest <tmp>/output` (with `--config <tmp>/ui5-fdm.yaml` if `preloadExclude` is set).
     3. Walk `<tmp>/output` recursively using the same `safe()` path validator, symlink rejection, dotfile/secret-extension filter (`.pem`, `.key`, `.p12`, `.env*`), and user `exclude` glob matcher.
     4. Verify `manifest.json`, `Component.js`, and `Component-preload.js` exist in `<tmp>/output` and that raw `.ts` files were not accidentally left uncompiled (unless explicitly allowed).
     5. Re-verify input hashes after the build completes so concurrent edits during `ui5 build` still abort cleanly.

#### Files to Modify

- `src/config.ts` (add `source`, `includeDebugSources`, `includeSourceMaps`)
- `src/build.ts` (support staging from `<tmp>/output` in `"dist"` mode and include `tsconfig.json` in build fingerprint)

#### Verification

- **Unit Test**: Add a `test/ts-app` fixture (or custom UI5 task fixture generating transpiled JS + `-dbg.js` + `resources/` module); verify `"dist"` mode stages compiled JS, `Component-preload.js`, and `-dbg.js` while excluding `.ts` sources and secrets, and produces 0 writes on a second unchanged incremental run.

---

### Feature 6: Enterprise SAP Authentication (Browser SSO / Reentrance Tickets, mTLS Client Certs, BTP OAuth2)

#### Problem & User Value

`src/session.ts` only supports HTTP Basic authentication (`auth: user + ":" + password`). Many corporate S/4HANA and NetWeaver landscapes disable Basic Auth in favor of **SAML 2.0 / Kerberos SSO**, **X.509 client certificates (mTLS)**, or **SAP BTP ABAP Environment (Steampunk) OAuth2 service keys**.

#### Technical Design

Extend `Profile` (`src/session.ts:10-19`) with `authType?: "basic" | "reentrance" | "cert" | "btp-oauth2"` (default `"basic"`):

1. **ADT Reentrance Ticket / Browser SSO (`"reentrance"`)**:
   - Standard SAP ADT mechanism (used by Eclipse ADT and `@sap-ux/axios-extension`) when ICM `Logon Ticket` / `Reentrance Ticket` is active:
     - Check `/sap/bc/adt/discovery` or open `<baseUrl>/sap/bc/adt/core/http/reentranceticket?sap-client=<client>` via `vscode.env.openExternal` (with a temporary localhost loopback listener on `127.0.0.1:<ephemeralPort>`, or browser-assisted session handshake) to receive the short-lived `MYSAPSSO2` reentrance ticket.
     - Exchange the one-time ticket immediately on `SapSession`'s first HTTPS request (` header: MYSAPSSO2` / `sap-ssolist`), capture the resulting `SAP_SESSIONID_*` cookies in `SapSession.cookies`, and discard the one-time ticket.
     - Automatically prompt to re-authenticate via browser when `401` or an HTML IdP login redirect is detected.
2. **Mutual TLS Client Certificates (`"cert"`)**:
   - Node's built-in `node:https` `request()` natively accepts `pfx: Buffer` + `passphrase: string` (or `cert: Buffer` + `key: Buffer`).
   - Store the `.p12`/`.pfx` file path in `Profile.pfx` and the passphrase in VS Code `SecretStorage`. Zero external dependencies required.
3. **SAP BTP ABAP Environment (`"btp-oauth2"`)**:
   - Accept a BTP ABAP Service Key JSON during **Add SAP Connection** (extracting `url`, `uaa.url`, `uaa.clientid`, `uaa.clientsecret` — never persisting the raw JSON file in globalState; secrets go straight to `SecretStorage`).
   - Implement OAuth2 Authorization Code + PKCE (via `vscode.env.openExternal` + ephemeral `127.0.0.1` callback) using `node:https`, storing refresh token in `SecretStorage` and sending `Authorization: Bearer <accessToken>` on ADT requests.

#### Files to Modify

- `src/session.ts` (pluggable `AuthStrategy` header/TLS injector on `https.request`)
- `src/extension.ts` (connection wizard auth-type selector + re-auth trigger on `401`)

#### Verification

- **Unit Test**: Loopback TLS server requiring client certificate (`requestCert: true`) verifies `"cert"` mode; loopback server issuing session cookie from `MYSAPSSO2` ticket verifies `"reentrance"` mode; loopback OAuth2 token endpoint verifies Bearer header injection and token refresh.

#### Additional Requirements (Claude/Codex review)

- **Not required for the first public release**, provided Feature 14 ships. Until then, the listing and the connection wizard must say that only Basic authentication is supported.
- **Confirm each sign-in flow on a real system before building it.** The reentrance-ticket endpoint and exchange described above have not been tested here.
- **Start with client certificates.** They need no browser flow. Choose between browser SSO and BTP OAuth2 next, based on what users ask for.
- **Get a security review** for this feature, including the localhost callback and the cookie handling that `docs/SECURITY.md` already says must be replaced before production.

---

### Feature 7: Reverse-Proxy Base Paths & Logon Language (`sap-language`)

#### Problem & User Value

1. **Reverse-Proxy Paths Blocked**: `validate(p)` in `src/session.ts:21-31` requires `u.origin === p.url`, rejecting corporate SAP Web Dispatchers, Azure Application Proxy, or API gateways that expose SAP under a path prefix (e.g., `https://sap.example.com/erp-dev`).
2. **Unspecified Master Language**: Requests currently omit `sap-language`. When creating a new BSP (`WAPA`) or Workbench transport request, SAP defaults to the user account's fallback language or system default, which can stamp objects with unexpected master languages (e.g. `DE` instead of `EN`) in `SE80`.

#### Technical Design

1. **Safe Base-Path Support**:
   - Allow `Profile.url` to include a normalized path prefix (`https://host[:port][/prefix]`) with no trailing slash, no query string (`u.search === ""`), no hash (`u.hash === ""`), no embedded credentials (`!u.username && !u.password`), and no `..` segments.
   - Resolve every ADT / OData relative path by joining `<normalizedPrefix> + <adtPath>` (e.g., `/erp-dev` + `/sap/bc/adt/discovery`) and assert in `exchange()` and `write()` that the resolved `pathname` begins with `<normalizedPrefix>/sap/bc/adt/filestore/ui5-bsp/objects/` for writes and shares the exact `origin` and `normalizedPrefix` for all requests.
2. **Logon Language (`sap-language`)**:
   - Add optional `language?: string` to `Profile` (validated against `/^([A-Z]{2})?$/`, e.g., `EN`, `DE`, `FR`).
   - When non-empty, set `u.searchParams.set("sap-language", this.p.language)` alongside `sap-client` in `SapSession.exchange()`.

#### Files to Modify

- `src/session.ts` (`Profile.language`, `validate()`, prefix-aware URL builder and `WRITE_PREFIX` guard)
- `src/extension.ts` (optional `Language (e.g. EN, or blank)` prompt in `manage()`, backward-compatible default `""`)

#### Verification

- **Unit Test**: Test `https://localhost:<port>/proxy/dev` with loopback server asserting all GET/POST/PUT URLs carry `/proxy/dev/sap/...` and `sap-language=EN`, while path-escape attempts (`/proxy/dev/../../other`) are blocked.

---

### Feature 8: Fast ETag-First Inventory & Bounded Parallel HTTP Reads

#### Problem & User Value

`inventory()` in `src/filestore.ts:132-148` and `importBsp()` in `src/importer.ts:83-93` fetch every remote file **strictly sequentially (`concurrency = 1`)**. Furthermore, a standard `Preview` followed by `Deploy` runs full remote inventories **three times** (Preview `inventory()` → `deploy()` pre-check `inventory()` → `deploy()` final verification `inventory()`). Over a 100 ms corporate VPN, a 200-file Fiori app spends ~20 seconds per inventory pass (~60 seconds total) downloading unchanged files.

#### Technical Design

1. **Zero-Dependency Bounded Concurrency Pool**:
   - Add a 15-line `mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]>` utility in `src/filestore.ts`.
   - Default read concurrency: **`6` parallel `GET` requests** (after an initial discovery/CSRF handshake completes so session cookies are established first).
   - **Writes stay strictly sequential**: Folder creation (`ensureFolders`), source file `POST`/`PUT`s, and final `Component-preload.js` upload remain sequential so CTS lock acquisition, journal checkpoints (`j.uncertain`), and preload-last ordering stay 100% deterministic.
2. **Conditional `If-None-Match` / ETag Digest Cache**:
   - Maintain a local cache `etagCache: Record<string, { etag: string; digest: string }>` keyed by `(system, client, bsp)` in `workspaceState`.
   - When reading a file during `inventory()`, if `etagCache[path]` exists, send `If-None-Match: <cachedEtag>` in `SapSession.read()`:
     - If SAP responds **`304 Not Modified`**, reuse `cached.digest` immediately with **0 body bytes transferred**.
     - If SAP responds **`200 OK`** (either file changed or older Gateway patch ignores `If-None-Match`), hash `r.body` and update `etagCache[path] = { etag: r.headers.etag, digest }` when a strong/valid ETag is present.
   - **Final deployment readback verification (`deploy()` line 117)** always performs an unconditional `GET` (no `If-None-Match`) on the newly uploaded files to guarantee genuine byte-for-byte / content verification on SAP.

#### Files to Modify

- `src/session.ts` (optional `ifNoneMatch` header in `read()`, allow `304` status)
- `src/filestore.ts` (`mapLimit` bounded concurrency for folder listings and file reads, optional `EtagCache` parameter on `inventory()`)
- `src/importer.ts` (use `mapLimit` with `concurrency = 6` and atomic progress reporting)

#### Verification

- **Unit Test**: Loopback HTTPS mock counting concurrent in-flight sockets (assert `maxActive <= 6`), verifying `304 Not Modified` cache hits, fallback on `200 OK`, and unconditional readback after `put()`.

---

### Feature 9: Instant Local Dirty-File Watcher, Activity Bar Badge & Explorer Context Actions

#### Problem & User Value

Today, the **Applications** view shows `"not previewed yet · click to preview"` until the user manually triggers a Preview (which spawns `ui5 build` and queries SAP). Developers get no ambient visual cue when local edits are waiting to be deployed, and cannot trigger deployments by right-clicking a project in VS Code's File Explorer.

#### Technical Design

1. **Debounced Local File Watcher (No Background `ui5 build`)**:
   - Create `vscode.workspace.createFileSystemWatcher("**/webapp/**")` and a watcher on `**/fdm.config.json` / `**/ui5.yaml`.
   - On file create/change/delete (debounced `400 ms`), run `snapshot(root)` (`src/build.ts:58` — pure local disk read & SHA-256, typically `< 30 ms` for 200 files, **never** spawning `ui5 build` or network calls).
   - Compare local source digests against the last saved `Base` (`state.get<Base>(k)`) for that app's selected target:
     - Update the application row description immediately: e.g., `"3 local files changed · ZMY_APP on DEV 100"`.
     - Set `treeView.badge = { value: totalChangedAppsOrFiles, tooltip: "Local changes not yet deployed" }` (`vscode.TreeView.badge`, supported since VS Code 1.66, well within `engines.vscode: ^1.96.0`) using `vscode.window.createTreeView` instead of `registerTreeDataProvider`.
2. **Explorer Context Menu Integration**:
   - Add `explorer/context` menu contributions when `explorerResourceIsFolder` or `resourceFilename == ui5.yaml` or `resourceFilename == manifest.json` to run **Preview Deployment** or **Deploy…** directly for the clicked project root.
3. **Optional Single-File Quick Sync for `$TMP` Dev Loop**:
   - Command `fdm.quickSyncFile` (_"Quick Upload Current File to `$TMP` (Skip Preload)"_):
     - Enabled **only** when the app's active target is a live `$TMP` package and a baseline exists.
     - Uploads just the active editor's `webapp/<rel>` file with ETag conflict check + readback verification in `< 1 second`, reminding the user to run with `sap-ui-xx-componentPreload=off` or run a full Incremental deploy when finished.

#### Files to Modify

- `src/extension.ts` (switch `registerTreeDataProvider` to `createTreeView` for `badge` support, add debounced `FileSystemWatcher`, Explorer `Uri` argument resolution, and `$TMP` single-file sync)
- `package.json` (`explorer/context` and `editor/context` menu items)

#### Verification

- **Host Test**: Edit `webapp/view/Main.view.xml` on disk, wait 500 ms, and assert `views[0]` row description and `TreeView.badge.value` update automatically without any SAP HTTP request.

---

### Feature 10: Shareable Project Config (`fdm.config.json` v2) & Migration from `ui5-deploy.yaml` / `.nwabaprc`

#### Problem & User Value

1. **Hidden Target State**: Target metadata (`bsp`, `pkg`) is only stored in local VS Code `workspaceState`. Every developer cloning a Git repo must manually re-type the BSP name and ABAP package, risking typos or deploying to the wrong BSP.
2. **Friction When Switching Tools**: Existing SAP Fiori projects already store deployment metadata in `ui5-deploy.yaml` (SAP Fiori tools) or `.nwabaprc` / `package.json` (`ui5-nwabap-deployer`).

#### Technical Design

1. **`fdm.config.json` v2 Schema (`src/config.ts`)**:
   ```json
   {
     "bsp": "ZFIORI_TRAVEL",
     "package": "ZFIORI_PKG",
     "description": "Travel Expense Approval",
     "client": "100",
     "language": "EN",
     "source": "webapp",
     "appIndex": true,
     "flpIntent": "TravelExpense-approve",
     "exclude": ["test/", "**/*.md"],
     "preloadExclude": ["libs/"]
   }
   ```
   - **Strict Secret Guard**: Explicitly check for forbidden keys (`password`, `passphrase`, `secret`, `token`, `user`, `username`, `auth`, `credentials`) and throw a descriptive error (`"Credentials must not be placed in fdm.config.json; use Add SAP Connection (SecretStorage)"`) so secrets are never committed to Git.
   - Pre-populate wizard defaults (`bsp`, `package`, `description`, matching connection profile by `client`/`sid`) from `fdm.config.json` when present.
2. **Zero-Config Importer (`fdm.importConfig`)**:
   - Detect `ui5-deploy.yaml` (extracting `builder.customTasks` → ` fiori-tools-deploy` / `abap-deploy-task` `app.name`, `app.package`, `app.description`, `target.client`, `exclude`) or `.nwabaprc` / `package.json` (`nwabap_deployer`).
   - Offer a one-click notification or command (_"Import deployment settings into fdm.config.json"_) that generates a clean `fdm.config.json` without modifying the existing files.

#### Files to Modify

- `src/config.ts` (expand validated schema + secret-key rejection + `detectLegacyDeployConfig(root)`)
- `src/extension.ts` (seed wizard defaults from `DeployConfig` + `fdm.importConfig` command)
- `docs/USER-GUIDE.md` (document new optional keys)

#### Verification

- **Unit Test**: Validate every v2 field, assert secret keys (`password`, `token`) throw immediately, and test parsing fixture `ui5-deploy.yaml` and `.nwabaprc` files into `DeployConfig`.

---

### Feature 11: Transport (CTS) Inspector View

#### Problem & User Value

Developers working across multiple Fiori apps frequently need to check which Workbench transport requests they own, which tasks are modifiable, and which transport currently locks a BSP application — without opening SAP GUI (`SE09` / `SE01`).

#### Technical Design

1. **Sidebar TreeView (`fdm4` — `"Transports"`)**:
   - Lists modifiable Workbench requests for the **active SAP connection** using read-only `GET /sap/bc/adt/cts/transportrequests?user=<user>&targets=true`.
   - Expand `src/cts.ts` linear XML parser (`tokens(xml)`) to parse structured `<tm:request>` and child `<tm:task>` / `<tm:abap_object>` nodes (request ID, description, target system, status, tasks, and any `WAPA` / UI5 BSP objects recorded under them).
   - Loaded lazily when the **Transports** view is expanded (never on startup), with a manual **Refresh** button.
2. **Safe Developer Actions**:
   - **Create Transport Request…**: launches the confirmed `createSapTransport` flow (`POST /sap/bc/adt/cts/transports`) for a chosen package.
   - **Copy Request Number**: copies `<SID>K9xxxxx` to clipboard.
   - **Check BSP Transport Lock…**: runs read-only `transportCheck` (`POST /sap/bc/adt/cts/transportchecks`) for a BSP name and reports its package and lock holder.
   - **No Release Action**: keeps the hard rule that transport release remains strictly in SAP (`SE09` / ADT) under change-management governance.

#### Files to Modify

- `src/cts.ts` (`parseTransportOrganizer(xml)` structured parser)
- `src/extension.ts` + `package.json` (`fdm4` TreeView, lazy `onDidChangeVisibility` loader, copy/create/check commands)

#### Verification

- **Unit Test**: Parse real-shaped ADT `transportorganizer.v1` XML fixtures (nested requests, tasks, `WAPA` object locks, hostile/oversized XML) and verify tree hierarchy + zero write calls on refresh.

---

### Feature 12: Live Transport Validation & Release Gate

#### Problem & User Value

Most SAP teams deploy to a transportable package, not `$TMP`. The code for this exists: it lists eligible requests, creates one after confirmation, and sends `corrNr` with every write. However, `docs/TEST-RESULTS.md` states that transport creation, selection and CTS recording were not exercised live, and that the wizard was not driven against SAP for deployment. A fault here could record changes in the wrong request or leave an application half updated.

#### Before Starting

- **Written approval.** The approved SAP scope so far is `ZDEMO` in `$TMP`. This test creates a transport request and changes objects in a transportable package, so it needs separate approval.
- **Agreed with Basis:** a disposable BSP name, an isolated package, a test user, a time window, and who cleans up afterwards.
- **An updated runbook.** `docs/SAP-UAT-GUIDE.md` still says that no live change has been made and that this VSIX cannot run phase C. Correct it and add the scenarios below.

#### Technical Design

1. **Release gate.** Until the scenarios pass, public builds should refuse live deployment to transportable packages. Put the check in `FilestoreRepository.validate()` (`src/sap.ts:51-59`), after `transportCheck()` reports a non-local package, so that every deployment command goes through it. Preview and baseline adoption are read-only and stay available.
2. **Controlled override.** The test build needs a way past the gate. Use a constant changed for that build, not a user setting that someone could switch on by accident.
3. **Remove the gate** only in the release whose `docs/TEST-RESULTS.md` contains the evidence, and name the SAP releases that were tested.

#### Test Scenarios (run through the VS Code UI)

| #   | Scenario                                                           | Expected result                                                                  |
| :-- | :----------------------------------------------------------------- | :------------------------------------------------------------------------------- |
| 1   | New BSP, create a new request in the wizard                        | Request and task exist in SE09, and the BSP is recorded there                    |
| 2   | Existing BSP, choose an existing request                           | Only changed files plus the preload are written, all under that request          |
| 3   | BSP already locked in the user's own request                       | The extension uses that request without asking                                   |
| 4   | BSP locked in another user's request                               | Clear message and no unexpected change. Record what SAP actually does            |
| 5   | Type in a released, unknown or unsuitable request                  | Rejected before the first write                                                  |
| 6   | Request released after preview, before deployment                  | Rejected before the first write                                                  |
| 7   | Request released during deployment                                 | Stops, is marked Interrupted, and can be retried with a new request              |
| 8   | User without the required authorization                            | Clear message naming the problem, and nothing is written                         |
| 9   | Network lost after several files, then Retry                       | Only the remaining files are written, and the result is Verified                 |
| 10  | New request created, then the deployment confirmation is cancelled | No files are written. The empty request remains, and the user is told its number |
| 11  | Deploy again with no changes                                       | Zero writes                                                                      |

For each scenario record the expected and actual result, the request contents in SE09, a sanitized log, and the SAP_BASIS and SAP_UI versions. The extension must never release a request.

#### Files to Modify

- `src/sap.ts` (release gate)
- `src/extension.ts` (messages for scenarios 4, 8 and 10, if testing shows they are unclear)
- `docs/SAP-UAT-GUIDE.md`, `docs/TEST-RESULTS.md`, `README.md`

#### Verification

- **Unit Test**: with the gate on, a transportable target is rejected with zero writes, while `$TMP` deployment and transportable Preview still work.
- **Live Test**: all 11 scenarios have recorded results, and every unexpected result has a fix or a documented limit.

---

### Feature 13: Safe Cancel During Deployment

#### Problem & User Value

The deployment notification shows progress but has no Cancel button (`src/extension.ts:1375-1387`). A user who notices a mistake halfway through can only wait or close the window, which may interrupt a write and leave its outcome unknown.

#### Technical Design

1. **Stop only between files.** Add an optional `isCancelled: () => boolean` argument to `deploy()` in `src/core.ts` and check it at the top of the upload loop, before `j.uncertain` is set. The engine stays free of `vscode` imports.
2. **Never abort a write in progress.** Let the current file finish uploading and be read back, then stop. Aborting the HTTP request would leave it unclear whether SAP saved the file.
3. **Record it separately.** Set the journal result to `"Cancelled"`, save it, and throw a dedicated error so the UI shows an information message instead of a failure.
4. **Keep Retry working.** **Retry Interrupted Deployment** accepts any result other than `"Verified"`, so it can resume a cancelled run. The baseline is not updated, and files already uploaded match the local content, so they do not appear as conflicts.
5. **Make slow reads cancellable too.** Building and reading from SAP happen before any write, so they can stop straight away. Check for cancellation between files in `inventory()`. Do not offer cancel during the final verification, because all files are already on SAP.
6. **Explain the result.** For example: _"Cancelled. 4 of 12 files were uploaded to ZMY_APP. The app may still run the previous Component-preload.js until you finish the deployment."_ Offer **Continue Deployment** and **Show Changes**.

Cancelling does not undo files that were already uploaded. The message and the user guide must say so.

#### Files to Modify

- `src/core.ts` (`isCancelled` check and `"Cancelled"` result)
- `src/filestore.ts` (cancellation check between reads)
- `src/extension.ts` (`cancellable: true`, message, history and application row labels)

#### Verification

- **Unit Test**: cancel before the first file (zero writes), after file N (exactly N writes and an empty `uncertain` list), and during a write (that file completes and is verified).
- **Unit Test**: retry after a cancel uploads only the remaining files and ends as Verified, for both an existing and a newly created BSP.
- **Host Test**: cancelling shows an information message, and the history entry reads `Cancelled`.

---

### Feature 14: Corporate Proxy Check & Clear Sign-In Limits

#### Problem & User Value

Many companies reach SAP through an outbound proxy or require SSO. The extension has no code for either. When the connection fails, users see messages such as _"Check SAP host and connectivity"_ or _"Unexpected HTTP 302"_, which do not tell them that their setup is unsupported. This is separate from Feature 7, which covers SAP published under a URL path by a reverse proxy.

#### Technical Design

1. **Test proxies before writing code.** VS Code can apply its own proxy settings (`http.proxy`, `http.proxySupport`) to requests made by extensions, so proxies may already work. `SapSession` uses `request` from `node:https` with its own `ca` option, so this has to be checked with:
   - a proxy without authentication
   - a proxy with authentication
   - a system reached directly through `http.noProxy`
   - a proxy together with a custom CA file
2. **Act on the result.**
   - If it works, document the settings and add no code.
   - If it fails, use VS Code's proxy settings rather than adding new connection fields. HTTPS through a proxy needs a `CONNECT` tunnel, so compare the cost of writing one with relaxing the rule against runtime dependencies.
   - Never turn off certificate checks to make a proxy work.
3. **Recognise unsupported sign-in.** In `SapSession`, detect a redirect or an HTML page where ADT data is expected, and report: _"This system asks for a browser sign-in (SSO). Only user name and password sign-in is supported at the moment."_ Report `407` as _"The proxy requires authentication."_ Never follow the redirect or log its URL.
4. **Say it up front.** State the supported sign-in method and proxy setups in the README, the Marketplace listing and the Add SAP Connection wizard.

#### Files to Modify

- `src/session.ts` (detect redirect, HTML login page and `407`; add the messages to the `message()` list)
- `src/extension.ts` (allow the new messages to be shown; wizard hint)
- `README.md`, `docs/TROUBLESHOOTING.md`

#### Verification

- **Unit Test**: a loopback server returning `302`, `200` with an HTML login page, and `407` produces the right message, and no credentials are sent to another host.
- **Manual Test**: record the four proxy cases in `docs/TEST-RESULTS.md`, run in stock VS Code and in Antigravity.

---

## 4. Recommended Implementation Order

The first public release needs steps 1 to 6. Steps 7 to 10 can follow in later releases.

1. **Marketplace blockers** (`docs/MARKETPLACE-CHECKLIST.md`): fix `vscode:prepublish`, repository and links, PNG icon, license, `.vscodeignore` and the public `README.md`.
2. **Transport release gate and live test (#12)**: add the gate first, because it is small and makes every later build safe to share. Ask for SAP approval at the same time, since that may take the longest.
3. **Diff viewer (#1)**: has no dependencies, and it helps users judge conflicts during the live test.
4. **Safe cancel (#13)**: changes the deployment loop, so finish it before the live test and include it in the interruption scenarios.
5. **Proxy check and sign-in messages (#14)**: mostly testing and documentation.
6. **Opt-in orphan delete (#3)**: last of the five, because it needs a decision change and its own live test. If approval is delayed, release without it and document that old files are kept.
7. **Pull file (#2), parallel and ETag inventory (#8), dirty-file badge (#9)**: faster daily work.
8. **`fdm.config.json` v2 and `ui5-deploy.yaml` migration (#10), FLP and App Index (#4)**: easier adoption for existing Fiori teams.
9. **TypeScript and `dist` mode (#5)**: support for modern UI5 projects.
10. **Reverse-proxy paths and `sap-language` (#7), enterprise sign-in (#6), CTS view (#11)**: stricter corporate and BTP systems for `v1.0`.

If the transport test is not approved or does not pass, the release can still go out with the gate on. The listing must then say that live deployment is limited to `$TMP`.

---

## 5. Other Codex Suggestions

Codex suggested these on 2026-12-15. They are listed so that nothing is lost.

| Suggestion                          | Decision                | Reason                                                                                                                                                                                                                               |
| :---------------------------------- | :---------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Multi-user and multi-window locking | Later                   | Conditional writes already refuse to overwrite a changed file, but they do not coordinate whole deployments. Start with a warning when a second VS Code window deploys the same target. SAP-backed locks need separate investigation |
| Recovery after restart              | Partly exists           | The journal is saved around every file and Retry works from it. Still to do: offer Retry at startup, and test an interrupted first creation of a BSP                                                                                 |
| Checks before and after deployment  | Mostly exists           | Package, lock and request are checked before upload, and every file is read back. Still to do: an optional check that the app URL responds                                                                                           |
| Progress and retry                  | Exists                  | Cancel is the missing part (#13)                                                                                                                                                                                                     |
| Preview export (JSON/HTML)          | Later                   | Useful for change approval, and simple to add because the plan data already exists                                                                                                                                                   |
| Searchable history view             | Later                   | History is shown in the sidebar and as JSON                                                                                                                                                                                          |
| Rollback                            | Not planned for v1.0    | Needs protected copies of earlier versions and a fresh transport. Git plus a new deployment covers most cases                                                                                                                        |
| CI / headless mode                  | Not planned for v1.0    | Existing SAP command-line deployers cover pipelines                                                                                                                                                                                  |
| Branch and environment profiles     | Later                   | Start with the shared config in #10                                                                                                                                                                                                  |
| Monorepos and custom source folders | Partly exists           | Several apps per workspace are found. Only `webapp/` is supported as the source folder                                                                                                                                               |
| Build reproducibility               | Later                   | `docs/ARCHITECTURE.md` lists what the build fingerprint does not cover                                                                                                                                                               |
| Large projects                      | Covered by #8           | Measure with a large app before doing more                                                                                                                                                                                           |
| Accessibility and keyboard check    | Before v1.0             | Test every view and dialog with keyboard only and with a screen reader                                                                                                                                                               |
| Security review, cookie handling    | Before v1.0             | `docs/SECURITY.md` already requires the cookie handling to be replaced before production                                                                                                                                             |
| Signing and update channel          | Through the Marketplace | Only needed separately if the VSIX is also distributed internally                                                                                                                                                                    |

---

## 6. Open Decisions

- [ ] Who approves the transport test, and which BSP, package and user may be used?
- [ ] Should the first public release wait for the transport test, or ship limited to `$TMP`?
- [ ] Is remote deletion allowed at all, given the current "never used" decision?
- [ ] Which SAP releases will be listed as supported?
- [ ] Which SSO method do the first users need?
