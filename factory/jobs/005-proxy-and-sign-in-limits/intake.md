DECISION: ACCEPT
RISK: medium
SURFACES: security
RESCOPED: yes

## Summary
- Build the part that needs no corporate network: recognise a browser sign-in page, a redirect and a proxy that asks for authentication, and say so in plain words.
- State the supported sign-in method and what is not supported in the README, the troubleshooting guide and the Add SAP Connection wizard.
- Left out: the four proxy cases (manual test on a corporate network) and any proxy code, which the plan says to write only if that test fails.

## Scope
The requirements of `specs/005-proxy-and-sign-in-limits/spec.md` about detection and messages: a redirect, or an HTML page where ADT data is expected, is reported as "This system asks for a browser sign-in (SSO). Only user name and password sign-in is supported at the moment."; HTTP 407 as "The proxy requires authentication."; redirects are never followed and their address is never logged or shown; credentials are never sent to another host. The wizard and the documents state the limits up front. Not in scope: testing or supporting outbound proxies, SSO itself, anything written to `TEST-RESULTS.md`.

## Why
`SapSession` reports these situations as "Unexpected HTTP 302" or "Check SAP host and connectivity", which does not tell a corporate user that their setup is unsupported. The security review of this change happens in the audit step that follows the build queue.
