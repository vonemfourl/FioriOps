# Feature Specification: Reverse-Proxy Base Paths and Logon Language

**Feature Branch**: `015-base-path-and-language`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "FEATURE-PLAN.md Feature 7: connect to SAP systems published under a URL path prefix by a reverse proxy, and send an optional logon language with requests."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Connect to SAP behind a path prefix (Priority: P1)

A developer's company publishes SAP through a web dispatcher, application proxy or API gateway under a path, for example `https://sap.corp.example/erp-dev`. Today the extension accepts only a bare origin and rejects this address. The developer enters the address with its path prefix when adding the connection. Testing the connection, previewing, deploying and importing then work as they do for a directly reachable system.

**Why this priority**: Without it, these users cannot connect at all. The language setting is of no use to them until the connection works.

**Independent Test**: Run a local test server that serves SAP responses only under a path prefix, add a connection with that prefix, and run connection test, preview and a deployment against it. Check that every request the server receives starts with the prefix.

**Acceptance Scenarios**:

1. **Given** a connection whose address has a path prefix, **When** the developer tests the connection, **Then** every request goes to the same origin and starts with that prefix.
2. **Given** such a connection, **When** the developer previews and deploys, **Then** all reads and writes carry the prefix, and the deployment ends as Verified.
3. **Given** an existing connection without a path prefix, **When** the developer upgrades the extension, **Then** the connection works as before with no change needed.
4. **Given** the Add SAP Connection wizard, **When** the developer enters an address with a query string, a fragment, embedded user name or password, or a `..` path segment, **Then** the address is rejected with a message before anything is saved or sent.

---

### User Story 2 - Writes stay inside the approved area (Priority: P1)

A security reviewer needs assurance that allowing a path prefix does not widen what the extension can change. Writes are still possible only to the UI5 application repository area of the configured system, now located under the prefix. A crafted path cannot leave the prefix or reach another host.

**Why this priority**: The write restriction is a core safety property of the extension. The prefix feature must not ship without it.

**Independent Test**: With a prefixed connection on a local test server, attempt requests whose paths try to escape the prefix or target another area, and check that each is blocked before it is sent.

**Acceptance Scenarios**:

1. **Given** a prefixed connection, **When** a write is attempted to any path outside the UI5 application repository area under that prefix, **Then** it is blocked and no request is sent.
2. **Given** a prefixed connection, **When** a request path would resolve outside the prefix, for example through `..` segments, **Then** it is blocked and no request is sent.
3. **Given** a prefixed connection, **When** any request is made, **Then** its origin is exactly the origin of the connection address.

---

### User Story 3 - Set the logon language (Priority: P2)

A developer creates a new BSP application or a new transport request from the extension. Without a language, SAP uses the user's or the system's default, and the new object can get an unexpected original language, for example German instead of English. The developer enters a two-letter language in the connection. From then on the extension sends it with its requests, so new objects are created in that language.

**Why this priority**: It prevents wrong original languages on new objects, but existing connections work without it.

**Independent Test**: Set the language of a connection to EN on a local test server and check that every request carries it next to the client. Clear it and check that no language is sent.

**Acceptance Scenarios**:

1. **Given** a connection with language EN, **When** the extension sends requests, **Then** each carries the logon language EN together with the client.
2. **Given** a connection with a blank language, **When** the extension sends requests, **Then** no logon language is sent and behaviour is the same as before this feature.
3. **Given** the connection dialog, **When** the developer enters a value that is not blank and not exactly two letters A to Z, **Then** the value is rejected with a message.
4. **Given** a connection created before this feature, **When** it is used, **Then** its language is treated as blank.

---

### Edge Cases

- The address is entered with a trailing slash after the prefix. The stored address has no trailing slash. [NEEDS CLARIFICATION: the plan requires "no trailing slash" but does not say whether a trailing slash is removed on entry or rejected.]
- The prefix has several segments, for example `/proxy/dev`: all segments are kept and used.
- The proxy answers with a redirect or an HTML sign-in page instead of SAP data: this is reported by the existing sign-in limit messages; redirects are not followed.
- The address includes a port: the port is part of the origin and is kept.
- A language is entered in lower case. [NEEDS CLARIFICATION: the plan validates two upper-case letters; it does not say whether lower-case input is converted or rejected.]
- The user edits a connection and changes only the prefix or language: as today, editing a connection requires the secret to be entered again.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The connection address MUST accept the form scheme, host, optional port and optional path prefix. HTTPS remains required.
- **FR-002**: The system MUST reject an address that contains a query string, a fragment, an embedded user name or password, or a `..` path segment.
- **FR-003**: The stored path prefix MUST be normalized and MUST NOT end with a slash.
- **FR-004**: Every request to SAP MUST be sent to the connection's exact origin with the stored prefix placed before the SAP path.
- **FR-005**: The system MUST block any request whose resolved path does not start with the stored prefix.
- **FR-006**: The system MUST block any write whose resolved path is not inside the UI5 application repository area under the stored prefix.
- **FR-007**: A connection without a prefix MUST behave exactly as before this feature.
- **FR-008**: A connection MUST have an optional logon language that is either blank or exactly two letters A to Z.
- **FR-009**: When the language is not blank, the system MUST send it as the logon language on its requests to SAP, together with the client.
- **FR-010**: When the language is blank, the system MUST NOT send a logon language.
- **FR-011**: The connection dialog MUST offer the language as an optional entry with blank as default, and connections saved before this feature MUST be read with a blank language.
- **FR-012**: The address and language MUST be stored as connection metadata. No secret may be stored with them; secrets stay in SecretStorage only.
- **FR-013**: The rules that redirects are not followed and certificate checks are never switched off MUST continue to apply to prefixed connections.
- **FR-014**: The address validation and request path rules MUST be testable without VS Code, and the feature MUST NOT add a runtime npm dependency.
- **FR-015**: Links that the extension opens in the browser for a deployed app MUST [NEEDS CLARIFICATION: the plan covers only the extension's own requests; it does not say whether browser links also carry the prefix and language.]

### Key Entities

- **Connection address**: Origin plus optional normalized path prefix under which the SAP system is published.
- **Logon language**: Optional two-letter language of a connection, sent with requests when set.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Against a test server published under a two-segment prefix, 100% of read, create and update requests carry the prefix, and a full deployment ends as Verified.
- **SC-002**: 100% of tested escape attempts (paths leaving the prefix, writes outside the repository area, other origins) are blocked with 0 requests sent.
- **SC-003**: With language EN set, 100% of requests carry the language; with blank, 0 requests carry one.
- **SC-004**: All tests that existed before this feature pass unchanged for connections without prefix and language.
- **SC-005**: Each invalid address form in FR-002 is rejected in the wizard before a secret is requested or a request is sent.

## Assumptions

- This feature covers SAP published under a path by a reverse proxy. Outbound corporate proxies and unsupported sign-in detection are a separate feature (FEATURE-PLAN.md Feature 14) and are not changed here.
- The reverse proxy passes SAP paths through unchanged after the prefix and does not rewrite response content that the extension depends on. The plan lists only a local test server for verification; behaviour with specific proxy products is unverified until tried on a real landscape.
- The language is a property of the connection. How it relates to a language value in a shared project configuration (FEATURE-PLAN.md Feature 10) is not defined in the plan and is not decided here.
- The plan does not say that the language is validated against the languages installed on the SAP system. An unknown language is assumed to be handled by SAP's own response.
- Out of scope: host name rewriting, several prefixes per connection, and automatic detection of the prefix.

## Implementation Notes

Technical design: see FEATURE-PLAN.md, section 3, "Feature 7: Reverse-Proxy Base Paths & Logon Language (`sap-language`)".
