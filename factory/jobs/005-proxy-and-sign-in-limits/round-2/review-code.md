VERDICT: PASS

## Summary
- Round 2 is one commit (cc8eab0) and does exactly what `feedback-1.md` decided: in `exchange()` the 2xx `text/html` sign-in page check now also requires `method === "GET"`.
- The 3xx and 407 branch is untouched: it still sits before any cookie, token or header is read and rejects on every method; the test still checks PUT and both CTS POSTs in modes `cross`, `same` and `407`.
- The test changes follow `decision-1.md` item by item and are not weaker than the decision requires; the new `transportCheck` fails-closed case is there.
- `CHANGELOG.md` now matches the code (sign-in page reported on reads, writes judged by status, the "nothing kept" sentence narrowed); the `TROUBLESHOOTING.md` wording and the double JSDoc from round 1 are fixed.
- Round 1 had no findings; its observations 1 and 2 are removed by this change, 6 and 7 are fixed.

## Findings
None.

## Notes
Checked against `decision-1.md`:
- `src/session.ts`: `page` is `method === "GET" && !html && 2xx && text/html`. Nothing else in the logic changed. A 2xx answer to a PUT or POST resolves and absorbs same-origin cookies and token as before this job.
- `test/session.test.cjs`, mode `login`: the three GETs and `probe()` still reject with the exact SSO text and exactly one request each. For writes: the PUT resolves with 200 and the readback `readFile` rejects with the SSO text; `cts.transportCheck` rejects with "Unexpected transport check answer" (no usable result); `cts.createTransport` rejects with "Transport request was not created: unexpected answer". Both texts are covered by `SHOWN`.
- A `201 text/html` answer to a PUT resolves with a body and without (`app.js`, `empty.js`).
- Final assertion: later requests carry `sid=abc; w=1` and token `tok`. `evil=1` and `leak`, set by every redirect, 407 and sign-in page answered to a GET, are still not sent; `w=1` comes from the 200 answer to the PUT, as the decision expects.
- The other-host assertions (0 connections, 0 requests) are unchanged.
- `README.md` needed no change: it makes no claim about writes. `TEST-RESULTS.md`, `package.json` and the source files other than `src/session.ts` are untouched in this round. Gate passes on cc8eab0 with 105 tests.

Non-blocking observations:
1. The mock in mode `login` no longer sends `x-csrf-token` on the answer to a write, so the test does not show that a token from such an answer is absorbed. That is the behaviour before this job and what the decision accepts; the cookie `w=1` shows the same path.
2. Round 1 observations 3, 4, 5 and 8 still apply unchanged (upload-loop message, sign-in page for a `*.html` read, 407 on `CONNECT`, wizard hint not seen in an editor). All are recorded in `build.md`.
