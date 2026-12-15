DECISION: APPROVE

## Summary
- Round 2 is one commit (31074f1) and does what `feedback-1.md` decided: the 2xx `text/html` sign-in page check in `exchange()` now applies to GET only.
- Redirects (3xx) and 407 are still rejected on every method, before any cookie, token or header is read.
- The tests and the changelog were adjusted as `decision-1.md` listed, including the new case that `transportCheck` fails closed on an HTML body.
- Gate passes on 31074f1 (105 tests), code review is PASS with no findings.
- Evidence is loopback mocks only; README and changelog say so, and `TEST-RESULTS.md` is untouched.

## Why
The one risk I escalated, a successful write labelled `text/html` being reported as a sign-in page on a path that cannot be tested here, is gone: a write is judged by its status as before this job. What remains is inside intake's Scope, meets the in-scope criteria, and is a change I would merge. The security review is left to the audit step that follows the build queue, as intake says.

## Round 2 against decision-1.md
- `src/session.ts`: `page` requires `method === "GET"`; nothing else in the logic changed. This also restores the earlier handling of cookies and token on write answers (round 1 observation 1). Met.
- Mode `login` in `test/session.test.cjs`: the PUT resolves with its status and the readback rejects with the SSO text; `cts.createTransport` rejects with "Transport request was not created: unexpected answer"; `cts.transportCheck` rejects with "Unexpected transport check answer". Met. The last one closes the point I had not confirmed in round 1.
- A `201 text/html` answer to a PUT resolves, with a body and without. Met.
- Final assertion: later requests carry `sid=abc; w=1` and `tok`; `evil=1` and `leak` from redirects, 407 and sign-in pages answered to GETs are not sent. Met.
- `CHANGELOG.md` narrowed to "from a redirect, from a 407 or from a sign-in page answered to a read", and says a write is judged by its status. Met.
- `TROUBLESHOOTING.md` wording fixed. Met.
- The PUT and both CTS POSTs are still checked for `cross`, `same` and `407`, so the test is not weaker where the behaviour stayed.

## Acceptance criteria
Story 1
1. Redirect gives the SSO message on the connection test: met, mocks only (modes `cross`, `same`, including `probe()`).
2. 200 with an HTML sign-in page gives the SSO message: met, mocks only (mode `login`, the three GETs and `probe()`).
3. 407 gives "The proxy requires authentication.": met, mocks only. A real proxy answers 407 to `CONNECT`, which may not surface as a status; the docs say "mocks only".
4. Not followed, address not kept, no credentials elsewhere: met. Spot-checked in the code: the 3xx/407 branch rejects with a fixed text before any header is read, the error has no `cause`, and `exchange()` checks the origin before any request; the test's other host counts 0 connections.

Story 2 (four proxy cases): not done, out of scope by intake's rescope. The docs say proxies are untested.

Story 3
1. README states the supported sign-in: met. Which proxy setups work cannot be stated until story 2 is run; the README says they are untested.
2. Wizard hint: met as a prompt string; not seen in an editor (none here).
3. Troubleshooting explains both messages: met.

## Left open, none blocking
- Not run against a live SSO system, a real proxy or a desktop editor.
- During the upload loop the SSO or proxy text appears only as the "Cause" line under "Upload interrupted. Reconcile before retry." (existing behaviour of `core.ts`).
- A sign-in page answered for a `*.html` file read cannot be told from the file by the session; the listing request before it fails with the SSO text.
- Story 2 and FR-007 to FR-009 remain for a later job with a proxy test environment.
