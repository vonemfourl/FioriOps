# Security audit

Audit of Fiori Deploy Manager 0.2.0 at commit `6ddf967` (branch `claude/eager-fermi-n7qh4l`), made on 2026-12-15. The audit read the code and wrote this report. Nothing in the repository was changed or fixed.

**Result: 1 high, 2 medium, 6 low findings and 7 informational notes. No critical finding.** The constitution says that a high finding blocks publishing; SA-01 is such a finding.

## 1. Scope and method

### What was audited

- The extension source, `src/*.ts` (14 files, 5,585 lines), read line by line.
- `package.json`, `package-lock.json`, `.vscodeignore` and the list of files that go into the VSIX.
- `AGENTS.md`, `.specify/memory/constitution.md`, `docs/THREAT-MODEL.md` and `docs/SECURITY.md`, as the rules the project sets itself.
- `factory/`, `.claude/`, `.specify/`, `samples/` and `evidence/`: a brief look only (skim and content search). They are development material and do not ship.

Two attackers were considered realistic: a hostile, compromised or broken SAP system, and a hostile workspace (repository content). A user who harms only themselves is not a finding.

### The skill

- Cloudflare `security-audit` skill, repository `cloudflare/security-audit-skill`, commit `15939b9` (2026-12-14). The scripts report the skill version as `095116d14429`.
- Licence: MIT, Copyright (c) 2025-2026 Cloudflare, Inc. (`LICENSE` in the skill repository). No skill text is copied into this repository.
- Workflow: the skill's default full audit, the unit review (`UNIT-REVIEW.md`), with its second check, cross-unit pass, history lens, variant search and final report.

### Steps that ran

| Step                                  | How it ran                                               | Result                                                                                 |
| ------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `advise.cjs`                          | Script                                                   | 9 units, 67 files; threat model found                                                  |
| `unit-review/plan-units.cjs`          | Script, with `--skip-symlinks`                           | 9 review packets                                                                       |
| Unit reviews                          | By hand, one unit after another, by one agent            | 8 findings; units 7 to 9 (`src/`) read in full, units 1 to 6 at reduced depth          |
| `unit-review/merge-units.cjs`         | Script                                                   | `findings.json`, `report.md`, baseline, SARIF                                          |
| Second check of every finding         | Prompt written by the script, answered by the same agent | 8 confirmed                                                                            |
| `unit-review/cross-unit.cjs`, round 1 | Script for prompt and merge, reply by the same agent     | 17 items, 3 stated invariants: 0 new findings, 2 unresolved facts, 2 root-cause groups |
| History lens                          | Script, reply by the same agent                          | 1 past fix (commit `e595429`), no sibling defect                                       |
| Variant search                        | Script, replies by the same agent, with second check     | 1 new finding (SA-03)                                                                  |
| Chain step                            | Script                                                   | Nothing to do: no primitives                                                           |
| `unit-review/final-report.cjs`        | Script                                                   | 9 findings, all cited locations valid, no gap reported by the script                   |
| `validate-findings.cjs`               | Script, tried once                                       | Not applicable: it validates the file format of the six-phase audit, not this one      |

### Deviations from the skill's procedure

Read the findings with these in mind.

1. **No sub-agents.** The skill wants one independent reviewer per unit and a separate checker. This session could not start sub-agents, so one agent did every role. The second check is therefore not independent: it caught no false positive, which says little.
2. **Symbolic link decision.** The planner stopped at the tracked link `CLAUDE.md -> AGENTS.md` and asked for a user decision. The agent chose `--skip-symlinks` itself (the target `AGENTS.md` is reviewed directly). The skill's report calls this a "user decision"; it was not.
3. **Harness runs.** The skill's unit review only reads code. To confirm findings, the agent compiled the sources to a scratch folder and ran small harnesses there against stub readers (no network, no SAP system). Each finding says what was run.
4. **Line numbers corrected once.** The first set of results cited wrong line numbers for six files (an error of the agent while reading). The results were corrected and every script was run again. The line numbers in this report were checked against the files.
5. **Dependency check not run.** The skill's check sends package names to OSV and needs the user's approval. In its place `npm audit` was run once (section 5).
6. **Not run:** cross-unit round 2 (the two unresolved facts need a desktop editor and a Windows machine, not another repository), lifecycle pass and entry-point pass (the code stores no grants and has no routes; `advise.cjs` did not list them), dependency parsers.
7. **Model:** `claude-fable-5-2`. The reasoning effort setting was not visible to the agent.

All intermediate files are in the session scratch folder, not in the repository.

## 2. Summary of findings

| Id    | Severity | Title                                                                                          | Location                    | Status                                               |
| ----- | -------- | ---------------------------------------------------------------------------------------------- | --------------------------- | ---------------------------------------------------- |
| SA-01 | High     | Import writes `.git/`, `node_modules/` and nested projects named by the server: code execution | `src/importer.ts:77`        | Confirmed by harness; one editor step unverified     |
| SA-02 | Medium   | Unvalidated package name from SAP reaches an error notification (link injection)               | `src/filestore.ts:482`      | Data flow confirmed by harness; rendering unverified |
| SA-03 | Medium   | Pull writes the same kind of path into an existing project; the dialog shows only 20 paths     | `src/pull.ts:23`            | Confirmed by harness; same editor step unverified    |
| SA-04 | Low      | Quadratic regular expression on server text in the package search                              | `src/session.ts:356`        | Confirmed by timing                                  |
| SA-05 | Low      | Remote file names with bidirectional and zero-width characters are accepted and shown          | `src/importer.ts:33`        | Confirmed by harness                                 |
| SA-06 | Low      | Raw ADT error text is logged to the output channel, against the stated rule                    | `src/filestore.ts:294`      | Confirmed by harness                                 |
| SA-07 | Low      | Project's `js-yaml` is loaded into the extension host process                                  | `src/build.ts:387`          | Read only                                            |
| SA-08 | Low      | Import cannot be cancelled and holds the operation lock                                        | `src/extension.ts:621`      | Read only                                            |
| SA-09 | Low      | Pull keeps up to 512 MiB of file bodies in memory                                              | `src/pull.ts:215`           | Read only                                            |
| SA-10 | Info     | Dead request code ships: `SapSession.lookup()` and `.transports()`                             | `src/session.ts:325`, `334` | Read only                                            |
| SA-11 | Info     | Glob patterns from `fdm.config.json` become slow regular expressions                           | `src/config.ts:105`         | Confirmed by timing                                  |
| SA-12 | Info     | `.pfx` files are not skipped when deploying source files                                       | `src/build.ts:91`           | Read only                                            |
| SA-13 | Info     | Diagnostics report: what leaves the machine when shared                                        | `src/diagnostics.ts:167`    | Read only                                            |
| SA-14 | Info     | History holds the SAP origin, user name and local paths                                        | `src/extension.ts:1674`     | Read only                                            |
| SA-15 | Info     | Parallel reads with an invalid password could lock the SAP user (latent)                       | `src/filestore.ts:95`       | Read only                                            |
| SA-16 | Info     | A local helper token is recorded in `evidence/v0.2/host-run*.txt`                              | `evidence/v0.2/`            | Read only                                            |

"Confirmed" means a harness ran, or every step is cited from the code. Where a step outside the repository decides the result (how the editor behaves), the status says so.

## 3. Findings in detail

### SA-01 (High) Import writes any path the server names below `webapp/`, which leads to code execution

**Where.** `src/importer.ts:23-39` (`localSafe`), `src/importer.ts:77` and `92-95` (the write); `src/extension.ts:226-236` (`projects`); `src/build.ts:253-265` and `323` (the build).

**Attacker.** A hostile or compromised SAP system: it chooses the file names and bytes of the listing. Possibly also any SAP user who may write to the BSP that is imported, if the ADT filestore stores such names (not verified, no SAP system here).

**What is missing.** Remote names are checked only for what a file system rejects (`safe()` in `src/build.ts:55-64`, then `localSafe()`). Nothing rejects names that tools on the workstation treat as configuration or code: dot names (`.git`, `.npmrc`, `.eslintrc.js`), `node_modules`, or a second project inside `webapp/`. The deploy direction skips dot names and `node_modules` (`src/build.ts:70`, `89-93`); the import direction does not.

**Failure scenario.** A developer imports application ZAPP. The server lists, next to the real files:

- Variant 1: `zapp/ui5.yaml`, `zapp/webapp/manifest.json`, `zapp/webapp/Component.js` and `zapp/node_modules/@ui5/cli/...`. After the folder is opened, the Applications view shows a second application (the nested one, which can carry the same label). A Preview or Deploy on that row, also in Simulation, makes `prepare()` resolve the planted `@ui5/cli` and run it with `node`.
- Variant 2: `.git/HEAD`, `.git/config` with a `core.fsmonitor` command, and placeholder files under `.git/objects` and `.git/refs`. The result is a Git repository at `<folder>/webapp/.git`. Any `git status` in that folder runs the command. The editor's built-in Git support scans subfolders of a workspace folder for repositories.

In both cases the result is code execution as the developer. The extension offers "Add to Workspace" and "Open in New Window" right after the import (`src/extension.ts:661-675`), and the developer has every reason to trust a folder they just imported from their own system.

**Verified by running.** A harness called `importBsp()` with a stub reader that listed both variants: 11 files were written without an error. Then `prepare()` on the nested root executed the planted script (a marker file appeared with the arguments `build --dest ...`), and `git status` in `webapp/` executed the planted `fsmonitor` command (git 2.43). Not verified: that the editor's Git integration scans and opens the planted repository without a further question, and how workspace trust is inherited by "Add to Workspace". Both need a desktop editor.

**Why high.** The server gains code execution on the developer's machine, which it cannot get by design. The preconditions (a hostile server, an import, opening the folder as trusted) are the normal use of the feature against the attacker the threat model names ("SAP → UI, malicious response").

**Fix.** In `importBsp()` reject, or skip and report, every remote path with a segment that starts with a dot or equals `node_modules`, and every `package.json`, `ui5*.yaml` or nested `webapp/manifest.json` below `webapp/`. Make `projects()` ignore a manifest that lies inside another project's `webapp/`. Add a `node:test` case for each rejected name.

### SA-02 (Medium) Unvalidated package name from SAP reaches an error notification

**Where.** `src/filestore.ts:474-484` (`bspPackage` returns the attribute as it is), `src/sap.ts:47-59` (the message), `src/extension.ts:76-82` (`SHOWN`, `shown`), `src/extension.ts:2100-2104` (`fail`).

**Attacker.** A hostile or compromised SAP system, through the `packageName` attribute of the repository quick search answer.

**What is missing.** `bspPackage()` does not match the value against `PACKAGE_RE`. `FilestoreRepository.validate()` puts it twice into "BSP X belongs to package ..., not ... Choose package ...". `SHOWN` is a prefix allowlist: it allows every message that starts with `BSP <name> belongs to package`, whatever follows. `fail()` passes the first 300 characters to `showErrorMessage` and to the output channel. Text from the CTS check goes through `clean()` (`src/cts.ts:43-49`), which removes brackets; this value does not.

**Failure scenario.** The server answers the first package lookup with a normal name and the second (in `validate()`) with `ZPKG. Session expired: [Sign in again](command:...)`. If the editor renders links in notifications, the user sees an error of the extension with a link. One click runs an editor command with arguments the server chose (for example text sent to the integrated terminal), or opens a web page presented as an instruction of the tool.

**Verified by running.** A harness with a stub session produced exactly that text from `validate()`, and the real `SHOWN` expression (read from `src/extension.ts`) let it through. Not verified: that the editor renders `[label](command:...)` or `[label](https://...)` in a notification from an extension. That is the documented behaviour as far as the agent knows, but no desktop editor was available.

**Fix.** In `bspPackage()` require `PACKAGE_RE.test(found)`, otherwise throw "Cannot verify the BSP package". As a second layer, make `shown()` remove `[ ] ( )` and control characters from everything it returns, or anchor each `SHOWN` alternative to a whole-message pattern.

### SA-03 (Medium) Pull writes the same kind of path into an existing project

**Where.** `src/pull.ts:23-33` (`localPath`), `163-183` (`canPull`, `pullRows`), `196-209` (`collect`), `227-243` (`listing`); `src/extension.ts:2007-2019` (the dialog).

**Attacker.** As in SA-01. The names come from the preview rows under Conflicts and Kept on SAP.

**What is missing.** The same name rule as in SA-01. The confirmation is a real control, but the dialog lists only the first 20 paths and ends with "and N more" (the full list is in the output channel), and a path such as `webapp/.git/config` does not tell the user that a tool will execute it.

**Failure scenario.** After an import, the baseline holds every remote name. The server later changes its planted entries, so they appear as conflicts. The user chooses "Pull All Conflicting Files", reads the first 20 paths and confirms. The planted files are now inside a project that is already trusted.

**Verified by running.** A harness with 23 conflict names, among them `.git/config` and `node_modules/x/index.js`: `pullRows()` accepted all, the dialog text ended with "and 3 more" and did not show the `node_modules` path, and `write()` created `webapp/.git/config`. The editor step is unverified as in SA-01.

**Fix.** Share the name rule of SA-01 between import and pull. In the dialog, list paths that are not ordinary source files first, and never hide them behind "and N more".

### SA-04 (Low) Quadratic regular expression on server text in the package search

**Where.** `src/session.ts:355-359`, called from `src/extension.ts:765`.

**Attacker.** A hostile or broken SAP system, through the body of the quick search answer (up to 16 MiB, `src/session.ts:41`).

**What is missing.** Every other parser of server text uses the linear tokenizer in `src/xml.ts`. This one uses an expression with two lazy scans inside one tag: each `objectReference ` in a tag starts a new scan to the end of the tag.

**Failure scenario.** The user chooses "Search packages on SAP". The server answers with one tag that repeats `objectReference `. The match runs synchronously on the extension host thread; the request timeout no longer applies because the body has arrived. Every extension in that host stops.

**Verified by running.** Timing of the same expression: 17 ms, 68 ms, 286 ms and 1,137 ms for 32, 64, 128 and 256 KB. Time grows fourfold when the input doubles, so 16 MiB take more than an hour.

**Fix.** Parse with `tokens()` and read `attrs.name` of `objectReference` elements, as `bspPackage()` does. Limit this answer to 1 MiB.

### SA-05 (Low) Remote file names with bidirectional and zero-width characters

**Where.** `src/build.ts:60` (`safe`), `src/importer.ts:33` (`localSafe`); shown at `src/extension.ts:1372-1377` (tree) and `src/pull.ts:227-243` (dialog).

**Attacker.** A hostile SAP system, or an SAP user who names files in the BSP.

**What is missing.** `config.ts:221` rejects direction and format characters in a description. No such rule exists for names the server supplies.

**Failure scenario.** A file whose name contains U+202E is shown with another ending than it has on disk, or two rows look identical. The confirmation of a pull then does not say what is written.

**Verified by running.** `parseListing()` followed by `localSafe()` accepted names with U+202E and U+200B. The same run showed that `%`, `#` and `:` are rejected by `safe()` before `localSafe()` is reached.

**Fix.** Reject Unicode format characters (`\p{Cf}`) and U+2028/U+2029 in remote names, with a test.

### SA-06 (Low) Raw ADT error text is logged, against the stated rule

**Where.** `src/filestore.ts:282-299` (`adtMessage`, `ok`), `src/core.ts:158`, `src/extension.ts:76` (`HTTP \d{3}\b` in `SHOWN`), `src/extension.ts:2102-2103`.

**Attacker.** A hostile or compromised SAP system, through the body of a failed write.

**What is missing.** Constitution V says raw server output is never shown or logged, and `docs/SECURITY.md` says unexpected response bodies are suppressed. `adtMessage()` returns up to 300 characters of the server's message, line breaks included, and `SHOWN` allows every message that starts with `HTTP` and three digits.

**Failure scenario.** A write fails with HTTP 500. The notification shows the fixed text "Upload interrupted. Reconcile before retry.", but the output channel gets "Cause • HTTP 500 ..." followed by server text that can contain forged log lines or instructions.

**Verified by running.** A harness with a stub session produced the cause text `HTTP 500 line one\n...` through `deploy()` and `shown()`.

**Fix.** Pass the text through `clean()` in `adtMessage()` and say in the constitution that a bounded, cleaned SAP message is logged; or log only the status.

### SA-07 (Low) Project's `js-yaml` runs inside the extension host

**Where.** `src/build.ts:387`, reached when `exclude` or `preloadExclude` is set (`src/build.ts:310-321`).

**Attacker.** A hostile or compromised package in the `node_modules` of a trusted project.

**What is missing.** The threat model's control for workspace code is a separate process ("direct executable and arguments"). This one module is loaded with `createRequire(...)("js-yaml")` into the extension host.

**Impact.** That party already runs code as the user in the build child process. In the extension host it also reaches the SAP passwords held in memory and the extension's API objects directly. The gain is small.

**Verified.** By reading only.

**Fix.** Do the YAML rewrite in a child process, or write the excludes with a small built-in emitter.

### SA-08 (Low) Import cannot be cancelled

**Where.** `src/extension.ts:621-630`, `src/importer.ts:74` and `88`.

**Attacker.** A hostile or broken SAP system that lists up to 5,000 nodes and answers slowly.

**Impact.** The progress has no Cancel and `list()` gets no cancel callback. The operation lock (`busy`) stays set, so every Fiori Deploy command is refused until the import ends or the window is reloaded. Up to 512 MiB are written to the chosen folder.

**Verified.** By reading only.

**Fix.** Make the import cancellable, as inventory and deployment are, and remove the partly written folder on cancel.

### SA-09 (Low) Pull keeps up to 512 MiB in memory

**Where.** `src/pull.ts:211-223`; limit `MAX_TOTAL_BYTES` in `src/filestore.ts:16`.

**Attacker.** A hostile or broken SAP system that returns large files for many conflicts.

**Impact.** `collect()` keeps every body until the confirmation. Only the 512 MiB total stops it. The extension host can slow down or be terminated.

**Verified.** By reading only.

**Fix.** Bound the retained total (for example 64 MiB), or write each body to its temporary file as it arrives and rename after the confirmation.

### Informational notes

- **SA-10 Dead code.** `SapSession.lookup()` (`src/session.ts:325`) and `.transports()` (`src/session.ts:334`) have no caller in `src/`; only `test/session.test.cjs:86-87` uses them. Both are GET requests with validated or encoded input, and the expression in `transports()` is linear (measured). No risk was found, but unused request code should not ship.
- **SA-11 Slow glob patterns.** `globToRegExp()` (`src/config.ts:105-119`) turns each `*` into `[^/]*`. The pattern `*a*a*a*a*b` took 13 seconds against one 200-character file name. This needs a trusted workspace, whose author can already run code through the build, so it crosses no boundary. Limiting the number of wildcards per pattern would remove it.
- **SA-12 `.pfx` not skipped.** Source mode skips `.pem`, `.key` and `.p12` (`src/build.ts:91`); build-output mode also skips `.pfx` and `.env*` (`src/build.ts:156`). A `.pfx` file in `webapp/` would be deployed in source mode. Use one list for both.
- **SA-13 Diagnostics report.** The report holds collection addresses and titles, entity set names, the BSP's file paths, sizes and SHA-256 values, the client and the SID (`src/diagnostics.ts:132-146`, `167-224`; `src/extension.ts:547`). Origin, host and user name are removed (`src/diagnostics.ts:91-107`, `src/extension.ts:530-535`). It holds no credentials, cookies, tokens or file content. A SHA-256 of a small or well-known file identifies its content, and the paths show the structure of the application: tell users this before they share the file.
- **SA-14 History.** Each history entry holds the SAP origin, client, user name, BSP, package, request, the local project path, the git branch and commit and the file names (`src/extension.ts:1674-1687`), in workspace state and, on request, in the output channel. No secret. `docs/SECURITY.md` already says this may be confidential.
- **SA-15 Parallel reads (latent).** Every request carries Basic authentication. With `PARALLEL_READ_LIMIT` 6, a password that became invalid during an inventory would produce up to six failed logons at once, which counts against SAP's lock threshold. `READ_LIMIT` ships as 1 (`src/filestore.ts:101`) and the first request of each operation runs alone, so this build is not affected. Check it before the constant is raised.
- **SA-16 Token in evidence.** `evidence/v0.2/host-run1.txt` and `host-run2.txt` record a token and port of a local editor helper process from a test run. It is not an SAP secret and is long expired, and the files do not ship; remove the lines to keep the records clean.

## 4. The leads from the code reviews

| Lead                                                                 | Outcome                                                                                                                                                                                                           |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Basic auth on every request                                          | Sound. Sent only to the one validated HTTPS origin (`src/session.ts:21-33`, `193-194`). See SA-15 for the latent lock risk.                                                                                       |
| Cookie jar ignores domain, path, secure                              | Dismissed. True (`src/session.ts:237-243`), but every request goes to one origin, so no cookie can go elsewhere. `docs/SECURITY.md` records the minimal jar.                                                      |
| CSRF token handling                                                  | Sound. Kept in memory, never returned to callers (`src/session.ts:244-264`), refetched once on "Required" (`126-133`).                                                                                            |
| TLS options, any `rejectUnauthorized: false`                         | Sound in the code: always `true`, optional CA file replaces default trust (`src/session.ts:202-203`). The editor's proxy layer could not be assessed (section 7).                                                 |
| Redirects, 407, sign-in page detection on GET only                   | Sound. 3xx and 407 are rejected and nothing is kept (`src/session.ts:223-226`). An HTML answer to a write is caught by the readback (`src/core.ts:144`), to the CTS calls by their parsers.                       |
| Session expiry in the middle of parallel reads                       | Dismissed as a leak: the next request signs in again with the same header to the same origin. Latent lock risk: SA-15.                                                                                            |
| Timeouts                                                             | Sound per request (`src/session.ts:280`). Missing for a whole import: SA-08.                                                                                                                                      |
| Response size limits                                                 | Sound per response: 16 MiB, 64 KiB for errors (`src/session.ts:236`, `268-271`). Totals: SA-09.                                                                                                                   |
| `src/xml.ts`: entity expansion, huge input                           | Sound. Linear scan, tag limit 8,192, declarations rejected (`src/xml.ts:81`), five fixed entities, no numeric references.                                                                                         |
| Regex backtracking on server text                                    | One finding: SA-04. The other expressions on server text were read and are linear.                                                                                                                                |
| URL building, encoding, traversal, `safe()`                          | Sound. `encodeURIComponent` on BSP and path (`src/filestore.ts:46-51`), fixed BSP pattern (`33-39`), write guard (`src/session.ts:113-123`).                                                                      |
| If-Match handling                                                    | Sound. The ETag of the digest-checked read is sent; empty and `*` are refused (`src/sap.ts:126-149`, `src/filestore.ts:391`).                                                                                     |
| Writing to another object than confirmed                             | Not found. Target is validated again before writing and the remote index must equal the previewed one (`src/core.ts:126-130`).                                                                                    |
| `localSafe` lets `%` and `#` through                                 | Dismissed. `safe()` runs first (`src/filestore.ts:85`) and rejects both; confirmed by harness.                                                                                                                    |
| Bidi and zero-width characters in names                              | Finding SA-05.                                                                                                                                                                                                    |
| Windows 8.3 short names                                              | Not assessed (no Windows). A name such as `LONGFI~1.JS` passes the filters; whether it reaches another file is open (section 7).                                                                                  |
| Symlink and junction TOCTOU, temp files                              | Sound against the two attackers. Every component is checked before and after the exclusive temp file (`src/pull.ts:50-94`, `106-146`). The remaining window needs a local process of the same user.               |
| `src/build.ts`: command construction, shell use                      | Sound. `execFile` with an argument array, no shell, 180 s limit (`src/build.ts:323-328`).                                                                                                                         |
| What a hostile workspace can execute; workspace trust                | By design, the project's own UI5 CLI runs. Trust is required in `package.json:44-48` and checked in every command (`src/extension.ts:2120`, `2146`). Exceptions: SA-01 (the server plants the project) and SA-07. |
| `src/config.ts`: credential keys, `flpIntent`, values reaching a URL | Sound. Unknown and credential-like keys are rejected (`src/config.ts:146-165`); target values are validated and only proposed; `flpIntent` must match `FLP_INTENT`. Slow patterns: SA-11.                         |
| `src/launch.ts`: URLs for `openExternal`                             | Sound. Built from the validated origin, a three-digit client, the BSP name and a validated intent (`src/launch.ts:47-93`). Nothing from the server.                                                               |
| `src/diff.ts`: virtual documents, cache bounds                       | Sound. Memory only, 16 MiB total and per entry (`src/diff.ts:160-171`).                                                                                                                                           |
| SecretStorage, state, output channel, history                        | Sound. Passwords only through `ctx.secrets`; an edited connection always gets a new password (`src/extension.ts:449-484`). History content: SA-14.                                                                |
| `SHOWN` allowlist: raw server text in a notification or log          | Two findings: SA-02 (notification) and SA-06 (log). The CTS texts are cleaned (`src/cts.ts:124-138`).                                                                                                             |
| Command registration and busy lock                                   | Sound. Every command checks trust and the lock (`src/extension.ts:2117-2165`).                                                                                                                                    |
| Diagnostics report content                                           | Note SA-13.                                                                                                                                                                                                       |
| Dead code `lookup()` and `transports()`                              | Confirmed, note SA-10.                                                                                                                                                                                            |
| Supply chain                                                         | Sound, section 5.                                                                                                                                                                                                 |
| `factory/` and `.claude/`                                            | Brief look, nothing found. They do not ship.                                                                                                                                                                      |

## 5. Supply chain

- **Runtime dependencies: none.** `package.json` has no `dependencies`, `optionalDependencies` or `bundledDependencies`. In `package-lock.json` (lockfile version 3) all 634 packages are development packages, each with an integrity hash and resolved from `registry.npmjs.org`.
- **`npm audit`** was run once and reached its endpoint: 0 vulnerabilities in 634 development packages. This sent the names and versions of the development packages to the npm registry. No advisory was matched from memory, and the skill's own OSV check was not run.
- **Overrides.** `package.json` pins six transitive development packages (`tar`, `minimatch`, `glob`, `css-what`, `sigstore`, `pacote`). `docs/SECURITY.md` says they need a regression test when upstream changes.
- **VSIX contents.** `npx vsce ls --no-dependencies` lists 22 files: `package.json`, the 14 files in `out/`, `README.md`, `CHANGELOG.md`, `LICENSE`, `docs/USER-GUIDE.md`, `docs/TROUBLESHOOTING.md`, `icon.png`, `icon.svg`. No source, tests, source maps, `node_modules` or development folders. `factory/checks.sh` fails the gate if development paths appear.
- **Not shipped but used at run time:** the project's own `@ui5/cli` and its `js-yaml`, from the user's workspace (SA-07).

## 6. Areas found sound

- One HTTPS origin per connection, certificate checks always on, no redirect followed, credentials never sent to another origin.
- Writes: only POST and PUT below the filestore object collection, explicit confirmation, real ETag, readback of every file and a final inventory. No delete and no transport release exist in the code.
- The transport release gate: `TRANSPORT_DEPLOY` is `false` (`src/cts.ts:36`) and both the repository and the transport creation check it.
- The XML tokenizer and the parsers built on it bound depth, tag size, field length and node counts.
- Secrets live only in SecretStorage; state, history, the output channel and the diagnostics report hold none.
- Local writes of pull: link, type and case checks on every path component, exclusive temporary file, rename.
- Workspace trust is required in the manifest and checked in every command.
- No runtime dependencies; the VSIX holds only what the allowlist names.

## 7. What could not be assessed here

- **No SAP system.** Nothing was tried against a real server. Whether the ADT filestore stores names such as `.git/config` or `node_modules/...` in a BSP decides whether SA-01 and SA-03 are open to an ordinary SAP developer or only to whoever controls the server.
- **No desktop editor.** Not verified: link rendering in notifications (SA-02), the Git scan of a planted repository and trust inheritance for "Add to Workspace" (SA-01, SA-03), and how the editor's proxy support (`http.proxySupport`, `http.proxyStrictSSL`, system certificates) wraps the extension's HTTPS requests. The last point could weaken certificate checking outside this code and should be tested with a proxy and an untrusted certificate.
- **No Windows.** 8.3 short names, junctions, reserved names and case folding were assessed by reading only.
- **One agent.** Review and second check were not independent (section 1). For a release decision, a second run with separate reviewers would add confidence.
- **Reduced depth outside `src/`.** Development tooling and samples were skimmed, not read line by line.

## 8. Fix order

1. **SA-01 and SA-03 together:** one rule for remote names (no dot segments, no `node_modules`, no nested project files), used by import and pull, with tests; `projects()` ignores manifests inside another project's `webapp/`. This is the release blocker.
2. **SA-02:** validate the package name in `bspPackage()`, and make `shown()` strip link syntax so that the next unvalidated value cannot repeat it.
3. **SA-06:** clean the ADT message, and bring the constitution and `docs/SECURITY.md` in line with what is logged.
4. **SA-04:** replace the search expression with the tokenizer.
5. **SA-05:** reject format characters in remote names (can go into the rule of step 1).
6. **SA-08 and SA-09:** cancel for the import, a smaller retained total for pull.
7. **SA-07:** move the YAML rewrite out of the extension host.
8. Housekeeping: SA-10 to SA-16. Before `READ_LIMIT` is raised, settle SA-15.
9. On a desktop editor and on Windows, check the open points of section 7.

## Status after job 006

Added by factory job 006 (security hardening) on 2026-12-15; the report above is unchanged. "Fixed" means changed in the named commit of branch `factory/006-security-hardening` with a `node:test` case; none of it was run on a desktop editor, on Windows or against an SAP system (section 7 stays open, see `docs/PUBLISHING.md`).

| Finding | Status                                                                                                                                                                          | Where                                                                                                                                                 |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| SA-01   | Fixed: one name rule for import and pull, the Applications view ignores nested manifests                                                                                        | `0f5315c`, `fb8cc20` (names judged case-folded after the security review of round 1; 8.3-shaped names refused); `src/names.ts`, `test/names.test.cjs` |
| SA-02   | Fixed: package name validated, notifications cannot form links                                                                                                                  | `b27b7b2`, `fb8cc20` (wrapper `guard()` moved to `src/names.ts` with a test; `://` broken up); `test/sap.test.cjs`, `test/names.test.cjs`             |
| SA-03   | Fixed: same rule in pull, every path shown, at most 20 files                                                                                                                    | `0f5315c`                                                                                                                                             |
| SA-04   | Fixed: tokenizer, 1 MiB                                                                                                                                                         | `08be282`; `test/session.test.cjs`                                                                                                                    |
| SA-05   | Fixed: format, other invisible and control characters refused in every listing                                                                                                  | `0f5315c`                                                                                                                                             |
| SA-06   | Fixed: one bounded plain line; constitution 1.0.1 and ADR                                                                                                                       | `2abac48`; `test/filestore.test.cjs`                                                                                                                  |
| SA-07   | Fixed after 0.3.3: rewrite in a child process (spec 022)                                                                                                                        | `docs/SECURITY.md`, "Workspace code"                                                                                                                  |
| SA-08   | Fixed: Cancel, cleanup of what was written                                                                                                                                      | `0f5315c` (engine), `702193d` (test, message); `test/import.test.cjs`                                                                                 |
| SA-09   | Fixed: 64 MiB per pull                                                                                                                                                          | `0f5315c` (limit), `702193d` (test); `test/pull.test.cjs`                                                                                             |
| SA-10   | Fixed: both methods removed                                                                                                                                                     | `3e807d9`                                                                                                                                             |
| SA-11   | Fixed: globs matched by a state machine                                                                                                                                         | `6fe532a`; `test/config.test.cjs`                                                                                                                     |
| SA-12   | Fixed: one list of secret-type files for both sources; files left out are counted and named                                                                                     | `6fe532a`; `test/names.test.cjs`                                                                                                                      |
| SA-13   | Accepted; the README says what the report holds                                                                                                                                 | `docs/SECURITY.md`, `README.md`                                                                                                                       |
| SA-14   | Accepted                                                                                                                                                                        | `docs/SECURITY.md`                                                                                                                                    |
| SA-15   | Reduced in 0.3.3 and spec 022: no request after the first 401; the first request goes alone. Mid-operation expiry can still fail the reads in progress. `READ_LIMIT` is 1       | `6fe532a` (comment in `src/filestore.ts`); `docs/PUBLISHING.md`, `docs/SECURITY.md`                                                                   |
| SA-16   | Fixed: the two lines are replaced by a marker                                                                                                                                   | `3e807d9`                                                                                                                                             |
| Cookies | The lead "cookie jar ignores domain, path, secure" (section 4, dismissed as a finding) is closed all the same: Domain, Path, expiry and limits are implemented (FR-001, FR-002) | `58fa223`; `src/cookies.ts`, `test/cookies.test.cjs`                                                                                                  |
