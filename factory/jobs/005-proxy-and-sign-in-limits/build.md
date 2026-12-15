STATUS: READY

# Build: Corporate Proxy Check and Clear Sign-In Limits

## Summary
- `SapSession` now reports a redirect, or an HTML page where SAP data is expected, as the SSO message, and HTTP 407 as "The proxy requires authentication.", on every request type.
- Such an answer is rejected before anything of it is kept: no Location, cookie, CSRF token or body; redirects are never followed.
- A deployed HTML file (`index.html`) is still read as a file: only callers that read a `*.html` file allow an HTML answer.
- The Add SAP Connection wizard, README, user guide, troubleshooting guide and changelog state the supported sign-in; proxies are described as not tested.
- Rescoped as in intake: no proxy code, no SSO, nothing in `TEST-RESULTS.md`. Evidence is loopback mocks only.

## Changes
- `src/session.ts`: constants `SSO` and `PROXY_AUTH`. `exchange()` classifies the answer first: 407 → `PROXY_AUTH`; every 3xx → `SSO`; both are drained and rejected before cookies, the CSRF token or headers are read. A 2xx with `content-type: text/html` and a non-empty body → `SSO` unless the caller passed `html = true`; its cookies and token are not absorbed. An empty answer labelled `text/html` stays valid, because the evidence files do not record the content type of successful filestore writes and SAP's ICF can label empty answers that way (tested: an empty `201 text/html` to a PUT resolves). Because this is in `exchange()`, it covers `get`, `read`, `write`, both CTS POSTs, the token pre-fetch and `probe()`. `read()` got a fourth optional parameter `html`. `message()` passes both texts.
- `src/filestore.ts`: `ByteReader.read` gets the optional `html` parameter; new `isHtml(rel)`; `readFile` passes it, so only a `*.html`/`*.htm` file may be answered as HTML.
- `src/diff.ts`, `src/sap.ts`: the other file-byte reads (`remote`, `digest`, `put`) pass `isHtml(name)` too.
- `src/extension.ts`: the first wizard prompt reads "Display name. Sign-in is by user name and password only; SSO and client certificates are not supported yet." `SHOWN` is unchanged: `shown()` falls through to `message()`, which now allows both texts, and `fail(e)` shows `shown(e)` plus, in the output channel, "Cause • " + `shown(cause)`; `probe()` uses `message()`.
- `test/session.test.cjs`: new loopback test (see below).
- `test/diff.test.cjs`, `test/filestore.test.cjs`: two existing assertions for an HTML answer to a `.js` read changed from "Unexpected document" / `/Unexpected/` to the exact SSO text. This is the intended change of FR-001 (these went through a real `SapSession`); the assertions are stricter than before, not weaker.
- `README.md` (new section "Sign-in and proxies"), `USER-GUIDE.md` (one sentence), `TROUBLESHOOTING.md` (two rows; the "401 or unexpected document" row no longer blames a login page), `CHANGELOG.md` (0.3.0 unreleased).

## Acceptance criteria
Story 1 (in scope)
1. [x] Redirect → SSO message on the connection test: `test/session.test.cjs`, modes `cross` (302 to another host) and `same` (302 to a path on the same host); `probe()` returns `"/sap/bc/adt/discovery " + SSO` and the same for `$metadata`.
2. [x] 200 with an HTML login page → SSO message: mode `login`, same assertions.
3. [x] 407 → "The proxy requires authentication.": mode `407`, same assertions.
4. [x] Not followed, address not kept, no credentials elsewhere: the other host is an HTTPS server with the same certificate and CA (a followed redirect would succeed); it counts 0 connections and 0 requests. Each call produces exactly one request on the SAP mock. The error's message equals the fixed text and has no `cause`. After all four modes, the next requests carry only the earlier `sid=abc` cookie and the earlier token `tok`, although every bad answer set `evil=1` and the login page set `x-csrf-token: leak`.
- Each mode is checked for: text GET, XML read, file-byte read of `app.js`, PUT (`write`), transport check POST, transport create POST, and `probe()`.
- Legitimate HTML file: `readFile(client, "ZAPP", "index.html")` returns `<html>app</html>` (new test); `diff.remote` of `index.html` still passes (existing test).

Story 2 (out of scope per intake): not done. No proxy was tested; nothing is recorded in `TEST-RESULTS.md`; README says proxies are not tested and that VS Code's proxy settings may or may not apply.

Story 3
1. [x] README states the supported sign-in and that proxies are untested (the listing is the README). "Which proxy setups work" cannot be stated until story 2 is run.
2. [x] Wizard hint: first prompt of Add/Edit connection. Not seen in an editor (none here); it is a prompt string only.
3. [x] Troubleshooting has a row for each message.

## Validation
- `cd <worktree> && bash factory/checks.sh` → `checks passed` (lint, tsc, 105 tests pass, 0 fail, VSIX packaging).
- `npx prettier --check TROUBLESHOOTING.md` → clean (only two rows added, table not re-padded).

## Notes for review
- Live risk, not testable here: the content type SAP puts on successful filestore PUT/POST and CTS answers is not in `evidence/` or `TEST-RESULTS.md`. If SAP ever answers a successful write with a non-empty `text/html` body, the write would be reported as a sign-in page (the upload stops as "Upload interrupted", nothing wrong is recorded as done). Empty answers are safe.
- An HTML sign-in page answered for a `*.html` file read cannot be told from the file by the session (shown in the test), and for such a read its cookies and token are absorbed like those of any SAP answer (same origin only). In practice the listing (XML) request before it already fails with the SSO message, and writes are verified by digest readback.
- During the upload loop a failing write is still shown as "Upload interrupted. Reconcile before retry." (existing behaviour of `core.ts`), with the SSO/proxy text as "Cause •" line in the output channel; the inventory before the first write shows the SSO/proxy message.
- A real proxy answers 407 to the `CONNECT`, which may not surface as an HTTP status in `node:https`. Only the mock's plain 407 is covered; the docs say "mocks only".
- `git status` shows `node_modules` untracked: the link the factory placed, not committed.

## Log
### Round 1
Read AGENTS.md, constitution, intake, spec, Feature 14. Implemented detection at the single choke point `exchange()`, opt-in for HTML files at the four file-byte call sites, wizard hint, tests and docs. Three commits: code and tests; docs; a sign-in page needs a non-empty body (after checking the evidence files for write content types). Gate passes.
