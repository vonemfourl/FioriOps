DECISION: ESCALATE

## Summary
- The build meets the in-scope criteria (stories 1 and 3) on mocks, the gate passes with 105 tests, and the code review is PASS with no findings.
- One part goes further than the spec needs: a 2xx answer with a non-empty `text/html` body is rejected as a sign-in page on writes too (filestore PUT/POST, both CTS POSTs), not only on reads.
- The content type SAP puts on a successful write is not recorded anywhere in `evidence/` or `TEST-RESULTS.md`. If a real system labels it `text/html` with a body, every live deployment stops after its first file.
- The write-side check protects nothing that the read-side check and the digest readback do not already protect, so the risk buys nothing.
- Recommendation: apply the 2xx-HTML check to GET only; keep 3xx and 407 rejected on every method. One more build round, then approve.

## Why
The change is otherwise one I would merge. But it adds a way for every live deployment to fail on a path that cannot be tested here, in exchange for no added protection, and the narrowing that removes the risk is a one-condition change. That is a change request, so it is not an approval with a condition.

## Reviewer observations 1 and 2, weighed

What the write-side check costs, if SAP answers a successful write with a non-empty `text/html` body:
- `exchange()` rejects the PUT/POST with the SSO text (`src/session.ts`, `page && size`).
- `core.ts:146-158` catches it, reads the file back, finds the digest matches, journals the file as completed, and throws "Upload interrupted. Reconcile before retry." Nothing wrong is recorded, but a deployment of N files needs N runs. For a new BSP it fails earlier: `createApp` and `createFolder` are writes too.
- `repo.validate` calls `transportCheck` (a CTS POST) on every live deployment and preview, `$TMP` included (`src/sap.ts:60`). If that answer were labelled `text/html`, no live deployment would start at all.
- This would be a regression against today's behaviour: before this change a write resolved on any 2xx and `ok()` in `src/filestore.ts:224` looked at the status only.

How likely: unknown. `evidence/v0.2/sap-deploy-dummy.json` records `status`, `etag` and `location` for each write, and `contentType` only for the readback GETs and runtime GETs. The builder's third commit exists because SAP's ICF can label empty answers `text/html`; that is the same uncertainty, one step away. I think a non-empty HTML body on a successful ADT write is unlikely, but nothing here shows it.

What the write-side check buys: nothing I can find.
- The success body of a filestore write is never used; only its status is.
- A sign-in page answered to a write is still caught without it: the token pre-fetch before a write is a GET, the inventory before the first write is a GET (so the SSO text is shown there, which is what FR-006 needs for deployment), and the readback after each write is a GET. With reads-only detection that readback rejects with the SSO text, the file is not journalled as completed, and the run stops as "Upload interrupted" with the SSO text as the cause line: the same outcome as now.
- For CTS, `createTransport` fails closed on anything that is not the one expected line (`parseCreated`, `src/cts.ts:213`), and `transportCheck` parses the body as XML. An HTML page there gives a less specific message, not a wrong result.
- The spec does not ask for it. Acceptance scenarios 1 to 3 are all "when the user tests the connection" (GETs), and FR-001 says "where SAP development data is expected".

Observation 1 (cookies and CSRF token of an empty 2xx `text/html` write answer are now dropped, because `page` is decided from the headers before the body length is known) is the same cause and goes away with the same narrowing: for writes the session would absorb same-origin cookies and tokens exactly as it did before this change.

So: a low but unmeasured chance of breaking every live deployment, against no benefit. Not acceptable as built when the fix is this small.

## Acceptance criteria
Story 1
1. Redirect gives the SSO message on the connection test: met, mocks only. `test/session.test.cjs` modes `cross` and `same`, including `probe()`.
2. 200 with an HTML sign-in page gives the SSO message: met, mocks only. Mode `login`.
3. 407 gives "The proxy requires authentication.": met, mocks only. A real proxy answers 407 to `CONNECT`, which may not surface as a status; README and changelog say "mocks only".
4. Not followed, address not kept, no credentials elsewhere: met. Spot-checked in the diff: the 3xx/407 branch in `exchange()` calls `res.resume()` and rejects with a fixed text before `set-cookie`, `x-csrf-token` or any header is read, and the error has no `cause`; `exchange()` still checks `u.origin === this.p.url` before any request. The test's other host shares the certificate and counts 0 connections.

Story 2 (four proxy cases): not done. Out of scope by intake's rescope; the docs say proxies are untested. Not a failure of this job.

Story 3
1. README states the supported sign-in: met. "Which proxy setups work" cannot be stated until story 2 is run; the README says they are untested.
2. Wizard hint: met as a prompt string. Not seen in an editor (none here); it also appears when a connection is edited.
3. Troubleshooting explains both messages: met.

Gate and review: `GATE: PASS` on e4baf12, code review `VERDICT: PASS`. Scope: inside intake's Scope; `TEST-RESULTS.md`, `package.json` and the lock file are untouched.

## For the human
The decision: should the 2xx-HTML sign-in detection in `exchange()` (`src/session.ts`, the `page` constant, about lines 229 to 248) apply to GET requests only, with 3xx and 407 still rejected on every method?

My recommendation: yes. Send the job back for one build round with exactly this change:
- `page` is true only when `method === "GET"` (and the caller did not pass `html`).
- `test/session.test.cjs`: in mode `login`, the PUT and the two CTS POSTs no longer reject with the SSO text. Assert what they do instead: the PUT resolves with its status, `cts.createTransport` rejects with "Transport request was not created: unexpected answer", and add an assertion for what `cts.transportCheck` does with an HTML body (it must not return a usable result). Add a case that a `201 text/html` with a non-empty body to a PUT resolves.
- The final assertion that only `sid=abc` and `tok` are sent afterwards needs adjusting: a 2xx HTML answer to a write would be absorbed again (same origin only, as before this change). Narrow the sentence "no cookie or token from such an answer is kept" in `CHANGELOG.md` to redirects, 407 and sign-in pages answered to reads.
- While there, reviewer observation 6: "A login page now has its own message" in `TROUBLESHOOTING.md` should read "A login page has its own message".

The alternative, if you prefer to keep it as built: do not release 0.3.0 until a live run has recorded the content type and body length of a successful filestore POST, PUT and both CTS POSTs in `TEST-RESULTS.md`.

Files to look at: `src/session.ts` (`exchange()`), `src/core.ts:133-160`, `src/sap.ts:60`, `src/cts.ts:172-239`, `evidence/v0.2/sap-deploy-dummy.json` (write records have no `contentType`), `round-1/review-code.md` observations 1 and 2.
