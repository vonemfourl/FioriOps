# Feedback 1: answer to the escalation

Decided by the orchestrator on the approver's recommendation; reported to the owner in the run summary. Reversible.

**Decision:** the sign-in page check for a 2xx `text/html` answer applies to GET only. Redirects (3xx) and 407 stay rejected on every method.

**Why:** the content type SAP gives a successful write is not in the evidence files, so the check on writes could stop every live deployment, and it adds nothing: write bodies are not used, and a sign-in page is still caught by the token fetch, the inventory and the readback, which are GETs.

**Build round 2:** make that change, adjust the tests and changelog as `decision.md` lists, and add a test that `transportCheck` fails closed on an HTML body.
