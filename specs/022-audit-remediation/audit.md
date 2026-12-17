# FioriOps v0.3.3 — Full Forensic Engineering Breakdown

**Target:** `vonemfourl/FioriOps` (`v0.3.3`, 24 TypeScript modules / 8,126 LOC in `src/`, 19 test & harness files / 10,663 LOC in `test/`)  
**Scope:** End-to-end forensic audit of trust boundaries, SAP ADT protocol assumptions, runtime performance, code architecture, test-suite validity, and a 3-phase stabilization roadmap.

> [!CAUTION]
> **Executive Verdict:** FioriOps exhibits unusually disciplined surface hygiene (strict TypeScript, linear XML tokenizing, symlink-aware `pull.ts`, candid documentation), **masking severe architectural and operational hazards underneath**. It currently ships write-enabled CTS transport deployments (`TRANSPORT_DEPLOY = true`) to public marketplaces with **zero verified live SAP runs in the verification record**, relies on community-reverse-engineered NetWeaver 7.x endpoints without transactional rollback or SAP enqueue locks, executes untrusted workspace `js-yaml` directly inside the privileged VS Code Extension Host, blocks its own log viewer during active runs, and requires **~1,667 to ~2,225 sequential HTTP requests** (3–4 full remote file-body downloads of the entire application) to deploy a 1-line edit in a 500-file app.

---

## 1. Security & Trust-Boundary Flaws

### 1.1 Workspace Code Execution Inside the Privileged Extension Host (`SA-07` Misclassified as Low)
- **Evidence:** [`preloadConfig()`](../../src/build.ts#L403-L431) in [build.ts](../../src/build.ts#L409), contrasted with [ui5deploy.ts](../../src/ui5deploy.ts#L15-L17) and [SECURITY.md](../../SECURITY.md#L41).
- **Mechanism:** Whenever `exclude` or `preloadExclude` is non-empty in `fdm.config.json`, [`preloadConfig()`](../../src/build.ts#L409) calls `createRequire(cliPackage)("js-yaml")` **inside the VS Code Extension Host process**.
- **Why the current risk acceptance is wrong:** [SECURITY.md](../../SECURITY.md#L41) argues that the workspace's `@ui5/cli` already runs as the OS user in a child process (`execFile`), so loading `js-yaml` in-process only exposes the active run's password in RAM. That understates the privilege boundary:
  1. A child `node` process **cannot** read OS keychain items scoped to VS Code's `SecretStorage` API without triggering OS keychain prompts or binary inspection. Code executing inside the **Extension Host** shares the V8 isolate with [`ExtensionContext.secrets`](../../src/extension.ts#L427) and can silently exfiltrate **every stored SAP password across all configured profiles** (`PROD`, `QAS`, `DEV`), plus tokens from other active VS Code extensions.
  2. Ironically, [ui5deploy.ts](../../src/ui5deploy.ts#L15-L17) wrote 415 lines of custom YAML parsing specifically *"so that reading the file runs nothing from the project"*—only for [build.ts](../../src/build.ts#L409) to violate that exact boundary moments later.

### 1.2 Synchronous Arbitrary Local File Read & Extension-Host Freeze via Unvalidated `Profile.ca`
- **Evidence:** [`Profile`](../../src/session.ts#L13-L22), [`validate()`](../../src/session.ts#L30-L40), [`fieldError()`](../../src/session.ts#L42-L63), and [`SapSession.exchange()`](../../src/session.ts#L256) in [session.ts](../../src/session.ts).
- **Mechanism:**
  1. [`validate()`](../../src/session.ts#L30-L40) validates `url`, `client`, `user`, and `timeout`, performing **zero validation** on `p.ca`. In [`step()`](../../src/connections.ts#L116-L118), [`fieldError("ca", x)`](../../src/session.ts#L62) accepts any non-empty string.
  2. On **every single HTTP request**, [`SapSession.exchange()`](../../src/session.ts#L256) executes `readFileSync(this.p.ca)` synchronously on the Extension Host main thread **before** the request timeout timer ([line 331](../../src/session.ts#L331)) is even armed:
     - No `lstat` regular-file check, no byte-size cap, and no PEM header check (`-----BEGIN CERTIFICATE-----`). Pointing `ca` at a FIFO/named pipe (`/dev/stdin`, `\\.\pipe\...`), network share stall, or multi-gigabyte file **permanently deadlocks or OOM-crashes the entire VS Code Extension Host**.
     - Passing `ca` to `https.request` **replaces** Node's default Mozilla root store rather than augmenting it, breaking connections when an enterprise proxy or intermediate chains to a standard root CA.
     - If `readFileSync` throws (`ENOENT`/`EACCES`), [`message()`](../../src/session.ts#L404-L412) swallows the cause and displays `"Operation failed. Check profile, project, UI5 tooling and permissions."`, giving the user zero indication that the CA path failed to load.

### 1.3 Incomplete Denylist on Import/Pull (`toolName()`) vs. Self-Inflicted Round-Trip Denial
- **Evidence:** [`toolName()`](../../src/names.ts#L99-L110) and [`projectName()`](../../src/names.ts#L119-L127) in [names.ts](../../src/names.ts), plus [SECURITY.md](../../SECURITY.md#L45).
- **Mechanism:** After audit findings `SA-01`/`SA-03`, FioriOps added a filename denylist (`dot-segments`, `node_modules`, `package.json`, `ui5*.yaml`, `*.config.{js,cjs,mjs,ts,cts,mts}`, nested `webapp/manifest.json`) enforced on `import` and `pull`. This denylist fails in **both** directions:
  - **Bypass vector (`tsconfig.json` / `jsconfig.json`):** [SECURITY.md](../../SECURITY.md#L45) claims `tsconfig.json` and `jsconfig.json` *"take effect only when the developer runs that tool in the imported folder."* That is **false in VS Code**: opening any `.js` or `.ts` file inside an imported workspace causes VS Code's built-in TypeScript language server (`tsserver`) to automatically parse `webapp/jsconfig.json` or `webapp/tsconfig.json`, where `compilerOptions.plugins` can trigger module loading up parent directories.
  - **Self-bricking round-trip:** [`projectName()`](../../src/names.ts#L119-L127) deliberately **allows** deploying `model/app.config.js` or nested `webapp/manifest.json` to SAP, while [`refuseToolNames()`](../../src/names.ts#L144-L160) **aborts the entire import or multi-file pull with no skip option** if SAP holds that exact file. FioriOps can deploy an application that FioriOps itself refuses to ever import or pull again.

### 1.4 Preemptive Basic Auth on Every Request & SAP Account Lockout Amplification (`SA-15`)
- **Evidence:** [`SapSession.exchange()`](../../src/session.ts#L254) and [`READ_LIMIT` / `PARALLEL_READ_LIMIT`](../../src/filestore.ts#L101-L111).
- **Mechanism:** Every HTTP request transmits `Authorization: Basic ...`, even after SAP has issued a stateful `SAP_SESSIONID_<SID>_<CLIENT>` cookie in [`CookieJar`](../../src/cookies.ts#L33-L104). Furthermore, every UI action (`preview`, `diff`, `pull`, `deploy`) instantiates a brand-new [`SapSession`](../../src/connections.ts#L197-L201), discarding session cookies and forcing fresh ABAP logon evaluations repeatedly.
- **Latent Lockout Trap:** [`SapSession.refused`](../../src/session.ts#L99) only halts requests queued *after* the first `401` response arrives. When `READ_LIMIT` is raised to `PARALLEL_READ_LIMIT = 6` (as planned in [PUBLISHING.md](../../PUBLISHING.md#L30-L36)), 6 in-flight requests carrying an expired/rotated password hit SAP simultaneously—immediately tripping standard enterprise `login/fails_to_user_lock` thresholds (commonly `3` or `5`) and locking the user's SAP account in a single operation.

### 1.5 Case-Sensitive Diagnostics Redaction Bypass & Unanchored Error Prefix Allowlisting
- **Evidence:** [`scrub()`](../../src/diagnostics.ts#L91-L107), [`deepDiagnostics()`](../../src/connections.ts#L235), [`adtMessage()`](../../src/filestore.ts#L312-L325), and [`SHOWN`](../../src/extension.ts#L29-L30).
- **Mechanism:**
  - [`scrub()`](../../src/diagnostics.ts#L92-L96) filters out secrets shorter than 3 chars (`x.length >= 3`) and performs **case-sensitive** exact `s.split(w).join("<redacted>")`. If a user configures `p.user = "devuser"` in lowercase, SAP ABAP uppercases it to `"DEVUSER"` in XML feeds/headers, completely bypassing redaction in the exported JSON diagnostic report. URL-encoded variants of the host also bypass `split(w)`.
  - [`SHOWN`](../../src/extension.ts#L29-L30) is an **unanchored prefix regex** (`/^...|HTTP \d{3}\b/`). Combined with [`adtMessage()`](../../src/filestore.ts#L312-L325) (introduced via an unapproved provisional self-amendment of Constitution Principle V, noted in [PUBLISHING.md](../../PUBLISHING.md#L18)), up to 200 characters of raw SAP `<message>` exception text—which frequently embeds internal ABAP hostnames, SIDs, usernames, and object keys—are written to logs and error toasts.

---

## 2. Wrong Design Choices

```mermaid
flowchart LR
  subgraph Official["SAP Standard (@sap-ux / ABAP_REPOSITORY_SRV)"]
    Z1["Single ZIP Archive"] --> Z2["1 HTTP POST/PUT"]
    Z2 --> Z3["ABAP Enqueue Lock + Atomic LUW"]
    Z3 --> Z4["Commit All or Rollback All"]
  end
  subgraph FioriOps["FioriOps File-by-File (ADT filestore)"]
    F1["N Files"] --> F2["Inventory #1 + #2 (2N GETs)"]
    F2 --> F3["M × (GET ETag + PUT + GET Readback)"]
    F3 --> F4["No Enqueue Lock · No Rollback"]
    F4 --> F5["Cancel / Error = Torn Live BSP State"]
  end
```

### 2.1 Shipping Unverified CTS Transport Writes (`TRANSPORT_DEPLOY = true`) Over Unproven Endpoints
- **Evidence:** [`TRANSPORT_DEPLOY = true`](../../src/cts.ts#L34), [TEST-RESULTS.md](../../TEST-RESULTS.md#L5-L7), [SAP-API-FEASIBILITY.md](../../SAP-API-FEASIBILITY.md#L20-L24), and [goldfish_review_report.md](../../docs/reviews/goldfish_review_report.md#L19).
- **Flaw:** All four write calls ([`createApp`](../../src/filestore.ts#L335), [`createFolder`](../../src/filestore.ts#L360), [`createFile`](../../src/filestore.ts#L383), [`updateFile`](../../src/filestore.ts#L410)) are modeled on a community NetWeaver 7.x library (`ui5-nwabap-deployer-core 1.0.23`, marked **"C only"** in [SAP-API-FEASIBILITY.md](../../SAP-API-FEASIBILITY.md#L20-L24)), **not** SAP's maintained `@sap-ux/axios-extension`.
- **Critical Concurrency Doubt:** [goldfish_review_report.md](../../docs/reviews/goldfish_review_report.md#L19) reveals that in an earlier 0.2.0 probe, **SAP accepted a stale `If-Match` update on a text-mode file rather than rejecting it with `412`**. Because FioriOps uploads all `.js`, `.xml`, `.json`, `.html`, and `.properties` files in text mode (`isBinary=false`), if SAP's ADT filestore does not strictly enforce `If-Match` on 14-digit timestamp ETags for page fragments, Constitution Principle III's optimistic concurrency guarantee is illusory on real systems.

### 2.2 Non-Atomic File-by-File Mutation Without Enqueue Locks or Rollback
- **Evidence:** [`deploy()`](../../src/core.ts#L161-L235) and [`cancelText()`](../../src/core.ts#L240-L265).
- **Flaw:** Rejecting `/UI5/ABAP_REPOSITORY_SRV` archive deployment means FioriOps mutates live BSP applications one file at a time with **no server-side ABAP enqueue lock** and **no rollback**. Uploading `Component-preload.js` last does **not** make partial uploads safe:
  - `manifest.json`, `index.html`, `i18n_*.properties`, files in `preloadExclude`, and `sap-ui-debug=true` sessions are loaded **directly** outside `Component-preload.js`. An interrupted or cancelled deploy leaves a torn hybrid of v2 `manifest.json` + v1 `Component-preload.js` live on SAP.
  - On a **new** BSP, cancelling after file 1 leaves an incomplete, broken BSP object permanently recorded inside the user's Workbench transport request.

### 2.3 Permanent Orphan Drift ("Never Delete" Without an Orphan-Cleanup Path)
- **Evidence:** [`plan()`](../../src/core.ts#L79-L85) and [specs/008-orphan-delete/spec.md](../../specs/008-orphan-delete/spec.md).
- **Flaw:** Refusing automatic deletion during normal deploys is defensible, but offering **no explicit delete capability at all** breaks real development lifecycles: renamed controllers/views, deleted fragments, old hashed build assets from `dist` mode, or accidental Switching between `webapp` and `dist` remain served by SAP ICF (`/sap/bc/ui5_ui5/...`) and indexed by `/UI5/APP_INDEX_CALCULATE` forever unless manually deleted in SAP GUI `SE80`.

### 2.4 Guessing SAP Storage Mode by Regex-Matching Opaque HTTP `ETag` Strings
- **Evidence:** [`storedAsBinary()`](../../src/filestore.ts#L294-L299) and [`updateFile()`](../../src/filestore.ts#L423-L424).
- **Flaw:** [`storedAsBinary()`](../../src/filestore.ts#L294-L299) inspects the `ETag` header: `/^\d{14}$/` is assumed to mean `isBinary=false` (BSP page fragment) and `/^[0-9A-F]{32}$/i` to mean `isBinary=true` (MIME object). HTTP `ETag`s are opaque per RFC 9110; any reverse proxy, SAP Web Dispatcher, Cloud Connector, or S/4HANA kernel patch that alters ETag formatting returns `undefined`, falling back to local `mode()` and risking SAP HTTP 500 `EU 275 ("Use '_' as a separator")`.

### 2.5 Reinventing Fragile Parsers Under "Zero Runtime Dependencies"
- **Evidence:** [ui5deploy.ts](../../src/ui5deploy.ts#L67), [xml.ts](../../src/xml.ts#L17-L26), [cookies.ts](../../src/cookies.ts#L53-L60), [config.ts](../../src/config.ts#L118-L169).
- **Concrete Parser Defects:**
  - **YAML `---` rejection:** [`scan()`](../../src/ui5deploy.ts#L67) explicitly aborts on `---` (`if (!indent && /^(---|\.\.\.)( |$)/.test(rest)) fail(n + 1)`). Standard SAP Fiori Tools / Yeoman generators and YAML formatters routinely emit leading `---` document markers, causing FioriOps to **silently ignore valid `ui5-deploy.yaml` files**!
  - **Missing XML numeric entity decoding:** [`decode()`](../../src/xml.ts#L24-L26) only decodes `&amp;`, `&lt;`, `&gt;`, `&quot;`, and `&apos;`. Any numeric character reference (`&#38;`, `&#x2F;`, umlauts/non-ASCII encoded as `&#x...;`) in SAP Atom `<title>`, `<summary>`, or `<message>` elements is left un-decoded as literal `&#...;` characters, corrupting path comparisons or descriptions.

### 2.6 Global `busy` Boolean Blocks Read-Only Commands—Including `Show FioriOps Log`!
- **Evidence:** [`activate()`](../../src/extension.ts#L398) and the command registration loop at [extension.ts](../../src/extension.ts#L493-L516).
- **Flaw:** A single window-wide `let busy = false` blocks **every contributed command** outside `fdm.open`—including [`fdm.logs`](../../src/extension.ts#L440) (*Show FioriOps Log*), [`fdm.history`](../../src/extension.ts#L442), and [`fdm.refresh`](../../src/extension.ts#L441). When a deployment or `ui5 build` takes 45 seconds, clicking the output icon in the `Changes to Deploy` title bar to watch the live log fails with `"Another FioriOps operation is still running."`

### 2.7 SQLite `Memento` (`workspaceState`) Abuse & Dangling State on Connection Delete
- **Evidence:** [`Simulator`](../../src/core.ts#L296-L358), [`record()`](../../src/deployment.ts#L1493-L1503), and [`manage()`](../../src/connections.ts#L50-L58).
- **Flaws:**
  - Simulation persists up to **4 MiB of base64 file bodies per simulated BSP** inside VS Code's `workspaceState` (`state.vscdb`), rewriting the entire multi-megabyte map **twice per file** during simulated deploys.
  - Deleting a connection in [`manage()`](../../src/connections.ts#L50-L58) **never clears `g.get("active")`** (leaving a dangling UUID as the active connection) and **never purges** associated `"pkgs" + p.id`, `"req" + p.id + pkg`, `"bsp" + p.id + root`, or `"sel" + root` entries.
  - During `activate()`, [`dropOldHandoffs()`](../../src/extension.ts#L325-L332) fires un-awaited `void g.update(k, undefined)` mutations concurrently with `refresh: refresh()` ([line 519](../../src/extension.ts#L519)), racing with early `globalState` writes in [`test/host.cjs`](../../test/host.cjs#L62-L78)—contributing to the unexplained CI `Delete` persistence flakes documented in [TEST-RESULTS.md](../../TEST-RESULTS.md#L32).

---

## 3. Performance & Bottlenecks

### 3.1 The $O(3N)$ to $O(4N)$ Sequential Full-Body HTTP Waterfall
- **Evidence:** [`READ_LIMIT = 1`](../../src/filestore.ts#L111), [`inventory()`](../../src/filestore.ts#L228-L252), [`planStage()`](../../src/deployment.ts#L1015), [`run()`](../../src/deployment.ts#L557), and [`deploy()`](../../src/core.ts#L187-L230).
- **Root Cause:** [`inventory()`](../../src/filestore.ts#L238-L248) downloads **every raw file body in the entire remote BSP** one by one (`READ_LIMIT = 1`) to compute SHA-256 digests.
- **How bad is the waterfall in the standard `Preview → Click Deploy` workflow?**
  1. **User clicks Preview:** Runs `ui5 build` #1 + **Full Inventory #1** ($N$ file GETs + $F$ folder GETs).
  2. **User clicks "Deploy 2 files" on the Preview notification:** [`run()`](../../src/deployment.ts#L557) does **not** reuse the preview's build or inventory—it runs `ui5 build` #2 + **Full Inventory #2** ($N + F$ GETs) just to evaluate `reviewMismatch()`!
  3. **User confirms modal:** [`deploy()`](../../src/core.ts#L187) immediately runs **Full Inventory #3** ($N + F$ GETs) before writing byte one!
  4. **Upload loop:** For each uploaded file $M$, [`FilestoreRepository.put()`](../../src/sap.ts#L148) GETs the file body again for its ETag, PUTs the payload, and [`deploy()`](../../src/core.ts#L204) GETs the full file body back (`repo.digest(n)`).
  5. **Post-write check:** [`deploy()`](../../src/core.ts#L227) runs **Full Inventory #4** ($N + F$ GETs)—**without passing `isCancelled`**, making the final 500-file download completely uncancellable!

| App Size ($N$ files, $F \approx N/10$ folders) | Workflow | Total Sequential HTTP Requests (1 edited file + preload) | Mock Time (`20 ms` loopback) | Realistic Corporate VPN / WAN (`150 ms` RTT) |
| --- | --- | --- | --- | --- |
| **100 files** | Direct Incremental | ~347 requests | ~7.3 s | **~52 s** |
| **100 files** | Preview → Click Deploy | ~460 requests | ~9.5 s | **~69 s** |
| **500 files** | Direct Incremental | ~1,667 requests | ~34.7 s | **~4 min 10 s** |
| **500 files** | Preview → Click Deploy | **~2,225 requests** | ~46.0 s | **~5 min 34 s** |

### 3.2 Missing Per-Session `https.Agent` Keep-Alive & Per-Request Disk Sync I/O
- **Evidence:** [`SapSession.exchange()`](../../src/session.ts#L250-L269).
- **Bottleneck:** `SapSession` does not instantiate a dedicated `new https.Agent({ keepAlive: true, maxSockets: 6 })`. When `this.p.ca` is configured, `readFileSync(this.p.ca)` executes synchronously on disk **1,667 to 2,225 times per deployment**, and passing fresh `Buffer` instances in per-request TLS options defeats clean connection pooling and leaks idle sockets into `https.globalAgent`.

### 3.3 Redundant Subprocesses, Lockfile Hashing & Main-Thread V8 Compilation in `prepare()`
- **Evidence:** [`prepare()`](../../src/build.ts#L286-L373) and [`chooseWriter()`](../../src/deployment.ts#L1431).
- **Bottlenecks:**
  1. Spawns `node --version` via `execFile` ([build.ts](../../src/build.ts#L315-L317)) on **every** preview/deploy instead of caching per binary path.
  2. Spawns a full `@ui5/cli build` even in `"webapp"` mode when no source files changed, and runs a **second** full `ui5 build` when deploying from an already-computed Preview.
  3. [`inputs()`](../../src/build.ts#L286-L312) and [`verify()`](../../src/build.ts#L319-L325) read and SHA-256 hash `package-lock.json` / `yarn.lock` / `pnpm-lock.yaml` (frequently 10–30 MiB) plus **every file under `webapp/`** **three times per deployment** (initial read, end of `prepare()`, and post-confirmation `bundle.verify()`).
  4. [`new Script(data.toString())`](../../src/build.ts#L357) parses the entire `Component-preload.js` synchronously on the Extension Host event loop.
  5. [`newJournal()`](../../src/deployment.ts#L1439-L1453) spawns two sequential `git rev-parse` child processes with **no `timeout` option**, risking an indefinite hang on slow networked/FUSE mounts.

### 3.4 Triple-Allocation Buffer Churn & $O(N^2)$ State Writes
- **Evidence:** [`digest()`](../../src/build.ts#L41-L45), [`body()`](../../src/filestore.ts#L278-L287), [`Simulator.put()`](../../src/core.ts#L353-L355), and [`Preview.files`](../../src/deployment.ts#L1196).
- **Bottlenecks:**
  - [`digest()`](../../src/build.ts#L41-L45) decodes the entire buffer via `TextDecoder` in `textContent()`, converts it to a UTF-8 JS string again, runs `.replace(/\r\n/g, "\n")`, allocates a new `Buffer.from(...)`, and hashes it—allocating ~3× file size on every local file and every remote file across 3–4 inventories.
  - [`body()`](../../src/filestore.ts#L278-L287) re-encodes `Buffer.from(s).equals(bytes)` to test UTF-8 validity right after `isText()` already ran `TextDecoder("utf-8", { fatal: true })`.
  - [`c.preview.files`](../../src/deployment.ts#L1196) retains **100% of staged application `Buffer`s in Extension Host RAM** indefinitely until replaced by another preview.
  - [`showRows()`](../../src/extension.ts#L220) re-runs `vscode.workspace.findFiles("**/webapp/manifest.json")` across the workspace after **every** command (`fdm.logs`, `fdm.history`, `fdm.test` included).

---

## 4. Code Quality & Testing Illusions

### 4.1 AST Line-Counter Gaming: A 1,664-Line Procedural Monolith Disguised as 15 Functions
- **Evidence:** [factory/lengths.cjs](../../factory/lengths.cjs#L6-L35) and [`Before` / `Planned` / `Shown`](../../src/deployment.ts#L489-L501) in [deployment.ts](../../src/deployment.ts) (1,664 lines).
- **Flaw:** To satisfy `node factory/lengths.cjs 150`, the former 1,170-line `run()` closure was sliced horizontally into 15 procedural stage functions passing a 30+ field god-context assembled via nested object-spread intersections (`{ c, tx, op, root, canon, ...r, ...sys, ...app, ...keys, ...pl }`). Implicit `Awaited<ReturnType<typeof ...>>` couplings mean changing a return property in `chooseSystem` or `planStage` ripples across a 30-field flat namespace where duplicate keys silently clobber prior stage values.

### 4.2 Self-Swallowing Exceptions in `prepare()` & Stringly-Typed Error Routing
- **Evidence:** [`prepare()`](../../src/build.ts#L372-L392) and [`SHOWN`](../../src/extension.ts#L29-L30).
- **Confirmed Bug in `build.ts`:** Inside [`prepare()`](../../src/build.ts#L342-L392), `await verify()` ([line 372](../../src/build.ts#L372)), `stage()` ([line 349](../../src/build.ts#L349)), and `"Invalid preload"` ([line 360](../../src/build.ts#L360)) execute inside the inner `try` block, whose `catch (e)` ([lines 382–392](../../src/build.ts#L382-L392)) **discards every error** unless `e.message` matches `/^(Preload exclusion|Build output)/`—without even attaching `{ cause: e }`! Consequently:
  - `"Sources or tooling changed. Preview again."` ([line 324](../../src/build.ts#L324)),
  - `"Linked build output file"` ([line 151](../../src/build.ts#L151)), and
  - `"Unsafe file path"` ([line 63](../../src/build.ts#L63))
  are **all swallowed** during `prepare()` and misreported as `"Preload build or source validation failed. Check local UI5 CLI, namespace and configuration."`
- **Fragile `Memento` Key Concatenation:** Workspace and global state keys concatenate raw strings without separators or schema versions (`"bsp" + p.id + root`, `"req" + live.p.id + pkg`, `"sel" + root`, `"src" + k`) and cast `state.get<T>()` with zero runtime shape validation.

### 4.3 The Testing Illusions (Why 243 Passing Tests & 95% Coverage Overstate Safety)

| Test Layer | Claimed Assurance | Actual Forensic Reality |
| --- | --- | --- |
| **[fake-sap.cjs](../../test/fake-sap.cjs)** | *"Verified filestore and transport behaviour of SAP"* | Hardcodes `"ZAPP"` via `full.slice(5)` ([line 19](../../test/fake-sap.cjs#L19) — breaks on any namespaced `/NS/APP` or other length!), checks **neither `Authorization` nor `Cookie` headers**, returns `"x-csrf-token": "T"` unconditionally on every response ([line 206](../../test/fake-sap.cjs#L206)) instead of binding CSRF tokens to `SAP_SESSIONID` cookies, omits XML namespaces on feeds, and **assumes** text-mode ETags return `412` despite contrary 0.2.0 live evidence. |
| **[vscode-fake.cjs](../../test/vscode-fake.cjs)** | Full command-level coverage of VS Code flows | [`showInputBox`](../../test/vscode-fake.cjs#L129) **never calls `opts.validateInput`**; [`withProgress`](../../test/vscode-fake.cjs#L145) makes `onCancellationRequested()` a **no-op** (never testing `AbortController` build cancellation at [deployment.ts:1003](../../src/deployment.ts#L1003)); [`Uri.file`](../../test/vscode-fake.cjs#L27-L29) assigns OS backslashes to `Uri.path` on Windows. |
| **[host.cjs](../../test/host.cjs)** | Real desktop VS Code integration test | Calls [`api.inject()`](../../test/host.cjs#L33-L46) to monkey-patch `vscode.window` away; its [`showQuickPick` stub](../../test/host.cjs#L35-L39) forgets `await items` (so any Promise-based picker like `importflow.ts` breaks immediately); runs **Simulation only**; and **flakes ~20% of the time in CI** ([TEST-RESULTS.md:32](../../TEST-RESULTS.md#L32)). |
| **[package.test.cjs](../../test/package.test.cjs)** | Proves every contributed command is handled | Literally slices `.ts` source files with `indexOf("async function run(op: string")` and scrapes `/\bop === "(\w+)"/g` ([lines 44–58](../../test/package.test.cjs#L44-L58))—a brittle text-layout assertion rather than behavioral dispatch testing. |
| **[trace.cjs](../../test/trace.cjs) (`test/traces/*.json`)** | 28 golden end-to-end traces | Snapshots exact wording and exact 3×-inventory HTTP request sequences; encourages `UPDATE_TRACES=1` rubber-stamping while cementing protocol inefficiency into the test suite. |

---

## 5. 3-Phase Stabilization Roadmap

```mermaid
flowchart TD
  P1["Phase 1: Containment & Trust-Boundary Hardening (Days 1-5)"] --> G1{"Gate 1: Zero Ext-Host RCE, Safe Gates, Live Contract Proof"}
  G1 --> P2["Phase 2: Protocol Efficiency, State & De-Monolithing (Weeks 2-3)"]
  P2 --> G2{"Gate 2: <30 HTTP Reqs Incremental, Clean State, 0 CI Flakes"}
  G2 --> P3["Phase 3: Transactionality, Enterprise Auth & Contract Suite (Weeks 4-6)"]
```

### Phase 1: Immediate Containment, Security & Data-Safety Hardening (Days 1–5 · P0)
1. **Gate Unverified Write Paths:** Flip [`TRANSPORT_DEPLOY`](../../src/cts.ts#L34) back to `false` (applying [close-transport-gate.patch](../../specs/020-reliability-0.3.3/close-transport-gate.patch) or gating behind an explicit off-by-default experimental setting) until live SAP `SE09`/`SE10` recording and text-mode `If-Match` `412` rejection are proven and recorded in [TEST-RESULTS.md](../../TEST-RESULTS.md).
2. **Eliminate Extension-Host Workspace Execution (`SA-07`):** Remove `createRequire(cliPackage)("js-yaml")` from [`preloadConfig()`](../../src/build.ts#L409). Either run the YAML rewrite inside the child `node` wrapper script that launches `@ui5/cli` or pass preload excludes without evaluating workspace code in the Extension Host.
3. **Harden `Profile.ca` & TLS Agent Lifecycle:** Validate `p.ca` via `fs.lstat` (regular file only, `<= 1 MiB`, valid PEM header), load asynchronously **once** per [`SapSession`](../../src/session.ts#L89), optionally merge with `tls.rootCertificates`, and surface a dedicated allowlisted `"Cannot read CA certificate file"` error.
4. **Close Security & Redaction Gaps:**
   - Block `tsconfig.json` and `jsconfig.json` inside `webapp/` in [`toolName()`](../../src/names.ts#L99), while adding an explicit **Skip & Report** choice on import/pull so apps containing `model/app.config.js` aren't permanently un-importable.
   - Make [`scrub()`](../../src/diagnostics.ts#L91) case-insensitive and URL-encoding-aware; formally settle Constitution Principle V regarding [`adtMessage()`](../../src/filestore.ts#L312).
   - Send `Authorization: Basic` only on initial session establishment (and explicit `401` re-auth), relying on the established `SAP_SESSIONID_*` cookie for subsequent requests in the same session to eliminate multi-request account lockout risk (`SA-15`).
5. **Unblock Read-Only UI & Fix Swallowed Build Errors:**
   - Exempt read-only commands (`fdm.logs`, `fdm.history`, `fdm.refresh`) from the `busy` write lock in [`activate()`](../../src/extension.ts#L493-L516).
   - Move `await verify()` and staging validation outside the error-swallowing `catch` in [`prepare()`](../../src/build.ts#L372-L392), and pass `{ cause: e }`.
   - Fix [`xml.ts`](../../src/xml.ts#L24-L26) numeric entity decoding (`&#...;`, `&#x...;`) and [`ui5deploy.ts`](../../src/ui5deploy.ts#L67) `---` YAML document-marker handling.

### Phase 2: Protocol Validation, Performance Architecture & State De-Monolithing (Weeks 2–3 · P1)
1. **Execute Live SAP Contract Suite ([live-test-prompt.md](../../docs/live-test-prompt.md)):** Verify text-mode timestamp ETag `412` behavior, `SE80` page-fragment/MIME classification, CTS lock/task recording, and replace fragile ETag-regex storage-mode guessing ([`storedAsBinary()`](../../src/filestore.ts#L294)) with deterministic response headers/feed metadata.
2. **Collapse the $O(4N)$ HTTP Waterfall by >95%:**
   - Attach a per-session `https.Agent({ keepAlive: true, maxSockets: 6 })` to [`SapSession`](../../src/session.ts#L89) and dispose it when the operation finishes.
   - Reuse the preview's build output and remote index when clicking `Deploy` from a fresh Preview (verifying local file hashes without spawning a second `ui5 build`).
   - Implement ADR Options B & C ([2026-12-16-fewer-reads-per-deployment.md](../../docs/adr/2026-12-16-fewer-reads-per-deployment.md)): replace full-body downloads in pre-write Inventory #2 and post-write Inventory #3 with lightweight Atom folder listings + per-file `If-Match` / readbacks, and pass `isCancelled` to post-write verification.
   - Enable bounded parallel reads (`READ_LIMIT = 4..6`) after session-cookie handshake completes; cache `node --version`; add a `5000 ms` timeout to `git rev-parse` in [`newJournal()`](../../src/deployment.ts#L1440).
3. **Eliminate `Memento` Abuse & Fix the CI `Delete` Flake:**
   - Move Simulation file bodies out of `workspaceState` into `ExtensionContext.storageUri` files; evict `Preview.files` buffers once uploaded or superseded; stream single-pass CRLF normalization into `crypto.Hash` in [`digest()`](../../src/build.ts#L41).
   - Introduce a versioned, namespaced `StateStore` (`v1:conn:<id>`, `v1:base:<hash>`) that awaits activation cleanup before registering commands and purges `active`, `sel`, `bsp`, `pkgs`, and `req` keys on connection deletion.
4. **Decompose [deployment.ts](../../src/deployment.ts) & [`SHOWN`](../../src/extension.ts#L29-L30):**
   - Replace the 1,664-line spread-intersection pipeline (`Before & Planned & Shown`) with explicit, cohesive domain modules (`TargetResolver`, `BuildCache`, `DeploymentPlanner`, `TransportCoordinator`, `DeployExecutor`) with narrow typed interfaces.
   - Replace string-prefix error matching (`SHOWN`) with a typed `FioriOpsError(code, userMessage, cause)` hierarchy enforced by the compiler.

### Phase 3: Transactional Integrity, Enterprise Auth & Contract-Faithful Testing (Weeks 4–6 · P2)
1. **Transactional Deployment & Controlled Orphan Cleanup:**
   - Evaluate SAP's `/UI5/ABAP_REPOSITORY_SRV` atomic archive endpoint (or add an automatic pre-deploy local rollback snapshot + one-click *"Restore Previous Version"* action) to eliminate torn mid-deploy BSP states.
   - Implement explicit, user-confirmed per-file orphan deletion ([specs/008-orphan-delete/spec.md](../../specs/008-orphan-delete/spec.md)) with `If-Match` ETag checks so renamed/removed files and stale `dist` artifacts can be cleaned safely without `SE80`.
2. **Enterprise Authentication & Proxy Support ([specs/016-enterprise-sign-in/spec.md](../../specs/016-enterprise-sign-in/spec.md)):**
   - Add SAP reentrance tickets, SAML/SSO / X.509 client-certificate support, and corporate HTTPS proxy tunneling (`http.proxySupport` / `PROXY_AUTH`)—unlocking adoption in production SAP landscapes where Basic Auth is disabled by Basis policy.
3. **Replace Testing Illusions with Contract-Faithful Harnesses:**
   - Upgrade [fake-sap.cjs](../../test/fake-sap.cjs) using sanitized wire fixtures captured from a real SAP ABAP system: support arbitrary/namespaced BSPs (`/NS/APP`), enforce `SAP_SESSIONID`-bound CSRF tokens, emit real XML namespaces, and mirror actual SAP text-mode vs. binary-mode ETag behavior.
   - Fix [vscode-fake.cjs](../../test/vscode-fake.cjs) to execute `validateInput`, fire `onCancellationRequested`, and normalize Windows `Uri.path`; expand [host.cjs](../../test/host.cjs) to test loopback HTTPS mocks without broken `showQuickPick` Promise stubs; replace source-scraping regexes in [package.test.cjs](../../test/package.test.cjs) with behavioral dispatch tests.
