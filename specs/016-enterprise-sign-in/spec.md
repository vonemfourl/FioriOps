# Feature Specification: Enterprise Sign-In

**Feature Branch**: `016-enterprise-sign-in`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "FEATURE-PLAN.md Feature 6: sign in to SAP with client certificates first, then browser single sign-on or SAP BTP OAuth2, in addition to user name and password."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sign in with a client certificate (Priority: P1)

A developer works on an SAP system that does not accept user name and password and requires an X.509 client certificate. When adding a connection the developer chooses the certificate sign-in method, selects the certificate file and enters its passphrase. Connection test, preview and deployment then work as they do with a password.

**Why this priority**: The plan puts client certificates first because they need no browser flow, which makes them the smallest and best understood addition.

**Independent Test**: Run a local test server that requires a client certificate. Add a connection with the matching certificate and check that connection test and a deployment succeed; repeat with no certificate and with a wrong passphrase and check the error messages.

**Acceptance Scenarios**:

1. **Given** a system that requires a client certificate, **When** the developer adds a connection with a valid certificate file and passphrase, **Then** the connection test succeeds and preview and deployment work.
2. **Given** such a connection, **When** it is saved, **Then** the passphrase is in SecretStorage only, and only the path of the certificate file is kept in the connection metadata.
3. **Given** a wrong passphrase, a missing file or a certificate the server rejects, **When** the developer tests the connection, **Then** a clear message names the problem and no passphrase or certificate content appears in logs or diagnostics.
4. **Given** a connection created before this feature, **When** it is used, **Then** it signs in with user name and password as before.

---

### User Story 2 - Sign in through the browser (single sign-on) (Priority: P2)

A developer's company uses SAML or Kerberos single sign-on. The developer chooses browser sign-in for the connection. The extension opens the system's sign-in page in the default browser, the developer signs in there as usual, and the extension receives a short-lived, one-time ticket and uses it to start its session. When the session ends, the extension asks the developer to sign in through the browser again.

**Why this priority**: Many corporate systems have password sign-in switched off. It follows certificates because it needs a browser hand-over and a live confirmation of the SAP mechanism.

**Independent Test**: Run a local test server that issues a session from a one-time ticket. Complete the sign-in, check that requests succeed, then expire the session and check that the developer is asked to sign in again.

**Acceptance Scenarios**:

1. **Given** a browser sign-in connection, **When** the developer completes sign-in in the browser, **Then** the extension starts a session and the connection test succeeds.
2. **Given** a ticket has been received, **When** the first request has used it, **Then** the ticket is discarded and is not stored anywhere.
3. **Given** an active session, **When** SAP answers that the user is not signed in or returns a sign-in page, **Then** the extension asks the developer to sign in again through the browser and does not report a generic error.
4. **Given** sign-in is started, **When** the developer closes the browser or does nothing, **Then** the attempt ends with a clear message and the temporary local listener is closed.

---

### User Story 3 - Connect to SAP BTP ABAP environment (Priority: P3)

A developer deploys to an SAP BTP ABAP environment. When adding a connection the developer provides the service key of the instance. The extension takes the system address and sign-in details from it, the developer signs in once in the browser, and later sessions are renewed without a new sign-in until the renewal credential expires.

**Why this priority**: Needed only for BTP systems. The plan leaves the order between this story and browser single sign-on open, to be decided by what users ask for.

**Independent Test**: Run a local test token service. Add a connection from a sample service key, complete the sign-in, check that requests carry the access credential, then expire it and check that it is renewed without a prompt.

**Acceptance Scenarios**:

1. **Given** a valid service key, **When** the developer adds the connection, **Then** the address is taken from the key, the secrets in the key go directly to SecretStorage, and the service key itself is not saved by the extension.
2. **Given** a signed-in BTP connection, **When** the access credential expires, **Then** it is renewed without asking the developer, and the renewal credential is kept in SecretStorage only.
3. **Given** the renewal credential is rejected, **When** the next request is made, **Then** the developer is asked to sign in again.

---

### Edge Cases

- A system offers several sign-in methods: the developer chooses one per connection; the extension does not switch methods on its own.
- The certificate file is moved or deleted after the connection was saved: the next use reports that the file cannot be read.
- Another local program tries to deliver a response to the temporary sign-in listener: only a response that belongs to the sign-in attempt in progress is accepted. [NEEDS CLARIFICATION: how the response is bound to the attempt is to be defined in the security review.]
- Sign-in is needed in the middle of a deployment: the running deployment follows the existing interrupted-deployment handling and can be retried after sign-in.
- A connection is removed: all secrets stored for it are removed too.
- The service key is malformed or lacks the expected entries: the wizard rejects it and stores nothing.
- A custom certificate authority is configured for the connection: it continues to apply with every sign-in method, and certificate checks are never switched off.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Each connection MUST have one sign-in method: user name and password, client certificate, browser single sign-on, or BTP OAuth2. The default MUST be user name and password, and existing connections MUST keep working unchanged.
- **FR-002**: The Add SAP Connection wizard MUST let the user choose the sign-in method.
- **FR-003**: For client certificate sign-in the system MUST accept a certificate file with passphrase, store only the file path in connection metadata and the passphrase in SecretStorage.
- **FR-004**: For browser single sign-on the system MUST open the sign-in page in the user's browser and receive the result on a temporary listener that is bound to the local loopback address on a temporary port and closed when the attempt ends.
- **FR-005**: The one-time ticket MUST be used once to start the session and then discarded. It MUST NOT be written to any storage.
- **FR-006**: The system MUST detect a lost session (not-signed-in answer or a sign-in page where SAP data is expected) and offer to sign in again.
- **FR-007**: For BTP OAuth2 the system MUST accept a service key during Add SAP Connection, MUST NOT persist the service key, and MUST store its secrets and any renewal credential in SecretStorage only.
- **FR-008**: For BTP OAuth2 the system MUST sign the user in through the browser with a temporary loopback listener, and MUST renew the access credential without user action while the renewal credential is valid.
- **FR-009**: Passwords, passphrases, tickets, session cookies, OAuth secrets and tokens MUST NOT appear in project configuration, workspace or global state, history, logs or diagnostic reports.
- **FR-010**: Until a sign-in method has shipped, the Marketplace listing and the connection wizard MUST state that only user name and password sign-in is supported. After a method ships, both MUST list exactly the supported methods.
- **FR-011**: Each sign-in method MUST be confirmed on a real system before it is built. Results MUST be recorded with the SAP release tested.
- **FR-012**: Client certificate sign-in MUST be delivered first. The second method MUST be chosen between browser single sign-on and BTP OAuth2. [NEEDS CLARIFICATION: open decision in the plan, "Which SSO method do the first users need?"]
- **FR-013**: The feature MUST pass a security review before release. The review MUST cover the local sign-in listener and the session cookie handling, which the project's security assessment already requires to be replaced before production use.
- **FR-014**: All sign-in methods MUST work without a runtime npm dependency, and the sign-in logic MUST be testable without VS Code against local test servers.
- **FR-015**: The sign-in method MUST NOT change deployment rules: every remote change is confirmed by the user, nothing is deleted silently, and transports are never released.

### Key Entities

- **Connection**: Gains a sign-in method and, for certificates, the path of the certificate file.
- **Secret**: Password, passphrase, OAuth client secret or renewal credential, held in SecretStorage under the connection.
- **Session**: Short-lived signed-in state held in memory only.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On a system that requires client certificates, a developer can add a connection and complete a verified deployment without using another tool.
- **SC-002**: A search of saved state, history, logs and diagnostic reports after using each method finds 0 secrets, tickets or tokens.
- **SC-003**: For each shipped method, the test record names at least one real SAP system and release on which sign-in was confirmed.
- **SC-004**: The security review is recorded with no open high-severity finding at release.
- **SC-005**: After a session expires, the developer can continue working after one sign-in, without re-entering connection details.
- **SC-006**: All tests for user name and password sign-in pass unchanged.

## Assumptions

- This feature is not required for the first public release, provided the sign-in limit messages (FEATURE-PLAN.md Feature 14) ship first.
- The browser single sign-on mechanism described in the plan (one-time ticket obtained through the browser and exchanged for a session) has not been tested on a real system. Its design is provisional until FR-011 is done; if the mechanism is not available on the target systems, User Story 2 is redesigned or dropped.
- The BTP OAuth2 flow is likewise unverified on a real instance.
- Client certificates are supplied as a passphrase-protected certificate file that the user manages. Certificates from an operating system store or a smart card are out of scope.
- Written approval and a test system for each sign-in method are arranged before live confirmation, as for earlier live tests.
- Out of scope: Kerberos handled by the extension itself, storing sessions across restarts, and outbound proxy support.

## Implementation Notes

Technical design: see FEATURE-PLAN.md, section 3, "Feature 6: Enterprise SAP Authentication (Browser SSO / Reentrance Tickets, mTLS Client Certs, BTP OAuth2)".
