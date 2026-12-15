# Feature Specification: Corporate Proxy Check and Clear Sign-In Limits

**Feature Branch**: `005-proxy-and-sign-in-limits`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "FEATURE-PLAN.md Feature 14: Corporate Proxy Check & Clear Sign-In Limits."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A clear message when the sign-in method is not supported (Priority: P1)

A developer adds a connection to an SAP system that requires browser sign-in (SSO), or sits behind a proxy that asks for authentication. Instead of a generic connection error, the extension says what the problem is.

**Why this priority**: Many companies require SSO or an outbound proxy. Today these users see "Check SAP host and connectivity" or "Unexpected HTTP 302", which does not tell them that their setup is unsupported, so they cannot tell a typo from a limit of the product.

**Independent Test**: Point a connection at a test server that answers with a redirect, with an HTML login page, and with a proxy-authentication response; read the message each time and check where requests were sent.

**Acceptance Scenarios**:

1. **Given** a system that answers with a redirect where SAP development data is expected, **When** the user tests the connection, **Then** the message is "This system asks for a browser sign-in (SSO). Only user name and password sign-in is supported at the moment."
2. **Given** a system that answers successfully but with an HTML login page, **When** the user tests the connection, **Then** the same SSO message is shown.
3. **Given** a proxy that answers that authentication is required, **When** the user tests the connection, **Then** the message is "The proxy requires authentication."
4. **Given** any of these answers, **When** the request log and network traffic are inspected, **Then** the redirect was not followed, its address is not in any log, and no credentials were sent to another host.

---

### User Story 2 - Know whether a corporate proxy works (Priority: P2)

A developer behind an outbound proxy can find out from the documentation which proxy setups work and which editor settings to use, based on recorded tests.

**Why this priority**: Proxies may already work through the editor's own proxy settings, but nobody has checked. Without a tested answer, neither the documentation nor any further work can be correct.

**Independent Test**: Run the four proxy cases in stock VS Code and in Antigravity and compare the recorded results with what the documentation says.

**Acceptance Scenarios**:

1. **Given** a proxy without authentication, **When** the connection test is run in both editors, **Then** the outcome is recorded in the test results.
2. **Given** a proxy with authentication, **When** the connection test is run in both editors, **Then** the outcome is recorded.
3. **Given** a proxy is configured but the SAP system is listed as reached directly, **When** the connection test is run in both editors, **Then** the outcome is recorded.
4. **Given** a proxy together with a custom CA file on the connection, **When** the connection test is run in both editors, **Then** the outcome is recorded.
5. **Given** the four results, **When** a case works, **Then** the settings needed are documented and no product change is made for it.

---

### User Story 3 - Limits are stated before the user starts (Priority: P3)

Before entering credentials, a developer can see which sign-in method and proxy setups are supported: in the README, on the marketplace listing and in the Add SAP Connection wizard.

**Why this priority**: It prevents wasted setup attempts, but it only restates what stories 1 and 2 establish.

**Independent Test**: Read the README, the listing and the wizard without connecting to anything and check that each states the supported sign-in method and proxy setups.

**Acceptance Scenarios**:

1. **Given** the README and the listing, **When** a user reads them, **Then** they state that only user name and password sign-in is supported and which proxy setups work.
2. **Given** the Add SAP Connection wizard, **When** the user starts it, **Then** a hint states the supported sign-in method.
3. **Given** the troubleshooting guide, **When** a user looks up the SSO or proxy-authentication message, **Then** it explains the cause and what the user can do.

---

### Edge Cases

- A redirect points to a different host: no credentials or cookies are sent there.
- A redirect points to the same host (for example a login path): it is still reported as an unsupported sign-in and not followed.
- An HTML page is returned for a reason other than sign-in (for example an error page from a gateway): the user must not be told the password is wrong.
- A proxy only works if certificate checks are switched off: this is recorded as unsupported; checks are not switched off.
- A proxy result differs between stock VS Code and Antigravity: both results are recorded and documented separately.
- A custom CA file is set on the connection and the proxy re-signs traffic: the outcome is recorded as part of the fourth proxy case.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: When a redirect or an HTML page is received where SAP development data is expected, the system MUST report: "This system asks for a browser sign-in (SSO). Only user name and password sign-in is supported at the moment."
- **FR-002**: When a proxy answers that authentication is required (HTTP 407), the system MUST report: "The proxy requires authentication."
- **FR-003**: The system MUST NEVER follow a redirect.
- **FR-004**: The system MUST NEVER log a redirect's target address.
- **FR-005**: Credentials MUST NOT be sent to any host other than the configured SAP system.
- **FR-006**: These messages MUST be shown to the user wherever a connection is used (connection test, Preview, deployment, import), not replaced by a generic connection error.
- **FR-007**: Four proxy cases MUST be tested and recorded in the test results, each in stock VS Code and in Antigravity: proxy without authentication; proxy with authentication; system reached directly through the editor's no-proxy list; proxy together with a custom CA file.
- **FR-008**: For each proxy case that works, the required editor settings MUST be documented and no product change made.
- **FR-009**: For a proxy case that fails, any fix MUST use the editor's existing proxy settings and MUST NOT add new proxy fields to connections. [NEEDS CLARIFICATION: if a fix is needed, build the tunnelling in-house or relax the no-runtime-dependency rule - the plan asks for the two costs to be compared and does not decide]
- **FR-010**: Certificate checks MUST NEVER be turned off to make a proxy work.
- **FR-011**: The README and the marketplace listing MUST state the supported sign-in method and the supported proxy setups.
- **FR-012**: The Add SAP Connection wizard MUST show a hint stating the supported sign-in method.
- **FR-013**: The troubleshooting guide MUST explain the SSO and proxy-authentication messages.
- **FR-014**: Detection of redirects, HTML login pages and proxy-authentication answers MUST be verifiable without VS Code and without a real SAP system.
- **FR-015**: Secrets MUST stay in the editor's secret storage only; no proxy or sign-in detail may add a secret to configuration, state or logs.

### Key Entities

- **Connection**: A saved SAP system profile (endpoint, user, optional CA file); its password is held only in secret storage.
- **Proxy case**: One of the four tested setups, with its outcome per editor.
- **Sign-in limit message**: The fixed texts shown for unsupported sign-in and for proxy authentication.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A redirect, an HTML login page and a proxy-authentication answer each produce the specified message in 100% of automated test runs.
- **SC-002**: Zero requests carrying credentials reach a host other than the configured system in those tests.
- **SC-003**: Zero redirect addresses appear in logs or diagnostic reports.
- **SC-004**: 8 of 8 proxy results are recorded (four cases in two editors).
- **SC-005**: The supported sign-in method is stated in three places: README, listing and wizard.
- **SC-006**: A user on an SSO-only system learns that the setup is unsupported from the first failed connection test, without contacting support.

## Assumptions

- It is not yet verified whether the editor's proxy settings apply to this extension's connections; the plan treats this as an open question that the four test cases answer.
- If all four cases work, this feature is documentation and messages only.
- Browser SSO, client certificates and OAuth are out of scope here and belong to FEATURE-PLAN.md Feature 6; which SSO method the first users need is undecided.
- SAP published under a URL path by a reverse proxy is a separate topic (FEATURE-PLAN.md Feature 7).
- Any relaxation of the no-runtime-dependency rule needs an explicit owner decision; the default is to keep it.
- A proxy test environment with and without authentication is available for the manual tests.

## Implementation Notes

Technical design is in FEATURE-PLAN.md, section "Feature 14: Corporate Proxy Check & Clear Sign-In Limits".
