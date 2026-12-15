VERDICT: PASS

## Summary
- `exchange()` in `src/session.ts` rejects every 3xx and 407 before any cookie, CSRF token or header is read, and a 2xx `text/html` answer with a body unless the caller opted in; nothing is followed and `Location` reaches no error, cause, log or state.
- `exchange()` is the only network egress in `src` (one `request(` from `node:https`), so the detection covers `get`, `read`, `write`, both CTS POSTs, the token pre-fetch and `probe()`.
- The `html` opt-in is passed by exactly the four file-byte reads (`readFile`, `diff.remote`, `sap.ts` `digest` and `put`), each with `isHtml(name)`; no listing, discovery, search or CTS call passes it.
- The two changed assertions are not weaker: exact text to exact text in `test/diff.test.cjs`, a loose regex to an exact message in `test/filestore.test.cjs`.
- Docs state that only user name and password sign-in is supported, that proxies are untested and that coverage is mocks only; `TEST-RESULTS.md`, `package.json` and the lock file are untouched.

## Findings
None.

## Notes
Checked and found sound:
- No code relies on a 3xx status. There is no conditional GET (`If-None-Match` is never sent), so a 304 cannot occur legitimately. Before this change a 3xx gave "Unexpected HTTP 302" on reads and "HTTP 302" on writes.
- The existing 401, 403, 404 and 5xx handling is unchanged, including for error answers with an HTML body: `page` is only set for 2xx. The CSRF "Required" 403 retry is unchanged.
- `ByteReader.read` has one implementer (`SapSession.read`) and no wrapper that could drop the fourth argument. `importer.ts` and `diagnostics.ts` read files through `readFile`, so they inherit the opt-in.
- `evidence/v0.2/*.json` shows `text/html` only for `index.html`; no other file is served with that type, so `digest` and `put` in `sap.ts` (which had no content-type check before) are not newly misreporting a recorded case.
- Both texts are exact as in the spec, live as constants in `session.ts`, and reach the user only through `message()`; `shown()` falls through to it. `SHOWN` is unchanged. The rejected errors have no `cause`.
- The leak test is meaningful: the other host shares the certificate and CA, so a followed redirect would connect; it counts 0 connections and 0 requests. Each call makes exactly one request on the SAP mock, and the requests after all four modes carry only `sid=abc` and `tok`, although every bad answer set `evil=1` and the sign-in page sent `x-csrf-token: leak`.
- No runtime dependency was added and no engine file imports `vscode`.

Non-blocking observations:
1. `src/session.ts:229-248` decides `page` from the headers, before the body length is known. An empty 2xx `text/html` answer therefore resolves as valid, but its `Set-Cookie` and `x-csrf-token` headers are now dropped, which they were not before. If SAP labels an empty successful write that way and rotates a cookie on it, the session keeps the old one. Not seen in the evidence files; worth a look when the live test is run.
2. Live risk that the builder also names: the content type of a successful filestore PUT/POST or CTS answer is not recorded in `evidence/`. A non-empty 2xx `text/html` answer to a write would be rejected with the SSO text. `core.ts:146-158` then reads the file back: if the digest matches, the file is still journalled as completed, and the run stops with "Upload interrupted. Reconcile before retry." So nothing wrong is recorded, but every deployment would stop after the first file. `build.md` describes this as "nothing wrong is recorded as done", which is accurate.
3. FR-006 during the upload loop: a write that fails with the SSO or proxy text is shown as "Upload interrupted. Reconcile before retry.", with the specific text only as the "Cause" line in the output channel. This is existing behaviour of `core.ts` and the inventory before the first write shows the specific message, so it only matters when sign-in changes mid-run.
4. A sign-in page answered for a `*.html` read is accepted by the session and its cookies and token are absorbed (same origin). The code before this change did the same, and the listing request before it fails with the SSO text. The test documents this case.
5. A real proxy answers 407 to `CONNECT`, which `node:https` may not surface as a status. Only a plain 407 from the mock is covered; README and CHANGELOG say "mocks only".
6. `TROUBLESHOOTING.md`, row "401 or unexpected document": "A login page now has its own message (next row)" is changelog wording in a reference table; "A login page has its own message (next row)" reads better.
7. `src/session.ts:74-82`: two JSDoc blocks sit in front of `read()`; they could be one. The first was already there.
8. The wizard hint is part of the "Display name" prompt, so it also appears when a connection is edited. It was not seen in an editor (none here), and `build.md` says so.
