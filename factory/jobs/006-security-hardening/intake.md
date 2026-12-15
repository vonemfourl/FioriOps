DECISION: ACCEPT
RISK: high
SURFACES: security, filesystem, protocol
RESCOPED: no

## Summary
- Close the findings of `docs/SECURITY-AUDIT.md`: the high one (SA-01, with its sibling SA-03) is a release blocker; the medium and low ones are fixed or accepted in writing.
- Harden the session cookie handling as `SECURITY.md` asks (FR-001, FR-002).
- Correct the documentation notes the build run's reviews left open (FR-015).

## Scope
All requirements of `specs/006-security-hardening/spec.md`, in the fix order of section 8 of the audit report. Each fix gets a test that fails without it. Findings that are accepted and not fixed are named in `SECURITY.md` with the reason. `SECURITY.md` and `THREAT-MODEL.md` describe the extension as it is afterwards (they do not ship in the VSIX).

Not in scope: anything that needs a desktop editor, Windows or an SAP system to verify (section 7 of the report); these are listed in `PUBLISHING.md` as open before a first public release. No runtime dependency.

## Why
The constitution blocks publishing on a high finding: a hostile or compromised SAP system can make an import or a pull write `.git/`, `node_modules/` or a nested project into the workspace, which leads to code execution on the developer's machine.
