# Feature Specification: Security hardening

**Feature Branch**: `006-security-hardening`

**Created**: 2026-12-15

**Status**: Draft, to be completed from the security audit

**Input**: MARKETPLACE-CHECKLIST.md ("Get a security review of the SAP write path", "cookie jar hardening"), SECURITY.md ("Replace with a reviewed standards-compliant jar before production"), and the findings of the security audit that runs after the build step.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Session data stays with the system it came from (Priority: P1)

A developer signs in to an SAP system. Whatever the server, or something between the developer and the server, sends back, session data is only ever returned to that same system over HTTPS, and is forgotten when the session ends.

**Why this priority**: `SECURITY.md` already names the session cookie handling as the one part that must be replaced before production use.

**Independent Test**: Against a local test server that sends cookies with foreign domains, paths, expiry and oversized values, confirm which are stored and returned.

**Acceptance Scenarios**:

1. **Given** a server reply that sets a cookie for another domain, **When** the next request is made, **Then** that cookie is not sent.
2. **Given** a cookie that the server expires or deletes, **When** the next request is made, **Then** it is no longer sent.
3. **Given** more cookies or larger values than the documented limits, **When** they arrive, **Then** the extra ones are dropped and the session keeps working.

---

### User Story 2 - Audit findings are closed before publishing (Priority: P1)

The owner reads the audit report and sees, for every finding rated high or medium, either a fix with a test or a written reason why it is accepted.

**Why this priority**: The checklist asks for a security review of the SAP write path before publishing.

**Independent Test**: Compare the audit report's findings table with this spec's requirements and the changelog; none rated high is open.

**Acceptance Scenarios**:

1. **Given** the audit report, **When** a finding is rated high, **Then** it is fixed and covered by a test before the first public release.
2. **Given** a finding that is accepted and not fixed, **When** the release is prepared, **Then** `SECURITY.md` names it and the reason.

### Edge Cases

- A server that sends the same cookie name with different paths.
- A reply that both sets and deletes the same cookie.
- A finding whose fix would need a runtime dependency (not allowed without an ADR).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Session cookies MUST be stored and returned according to their domain, path, secure and expiry attributes, and never returned to another origin.
- **FR-002**: Cookie storage MUST have documented limits on count and size, and MUST be cleared when a connection is removed or re-authenticated.
- **FR-003**: Every audit finding rated high MUST be fixed and tested before publishing.
- **FR-004**: Every audit finding rated medium MUST be fixed or accepted in writing in `SECURITY.md`.
- **FR-005**: `SECURITY.md` and `THREAT-MODEL.md` MUST describe the extension as it is after these changes.
- **FR-006**: [NEEDS CLARIFICATION: further requirements are added from the audit findings table once the audit has run]

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: No open audit finding rated high at release.
- **SC-002**: Every cookie rule in FR-001 has a test that fails without the fix.
- **SC-003**: `SECURITY.md` no longer lists the cookie handling as something to replace before production.

## Assumptions

- The audit uses the Cloudflare security-audit skill and runs after the build step, so it covers the new code.
- No runtime dependency is added for cookie handling.
- A live SAP penetration test is out of scope.

## Implementation Notes

The audit report is `docs/SECURITY-AUDIT.md` once produced.
