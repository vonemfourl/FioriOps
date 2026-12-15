# Feature Specification: Deployment target detected from ui5-deploy.yaml

**Feature Branch**: `019-ui5-deploy-yaml`
**Created**: 2026-12-15
**Status**: Draft
**Input**: Owner request: "Does this plugin use ui5-deploy.yaml to auto detect deployment configuration, which is generated while creating a project? If not add it." Continues the part of spec 012 that was left out (FR-008 to FR-011), as detection instead of a one-time import.

## User Scenarios & Testing

### User Story 1 - The dialog proposes the target the project already names (Priority: P1)

A project created with the SAP Fiori generator holds a `ui5-deploy.yaml` with a `deploy-to-abap` task. The developer starts a preview or a deployment. The dialog proposes the BSP application, package and description from that file and lists the connections that match its system address and client first. Nothing is skipped: every question and every confirmation stays.

**Independent Test**: A project with `ui5-deploy.yaml` and without target keys in `fdm.config.json`: the dialog shows the file's values as defaults and names the file as their source.

**Acceptance Scenarios**:

1. **Given** `ui5-deploy.yaml` with `app.name`, `app.package`, `app.description`, **When** the dialog asks for these values, **Then** each is proposed and the proposal names `ui5-deploy.yaml`.
2. **Given** `target.url` and `target.client` in the file, **When** the dialog lists connections, **Then** connections with that address and client come first; no connection is created or changed.
3. **Given** `fdm.config.json` names a value too, **Then** `fdm.config.json` wins for that value.
4. **Given** no `ui5-deploy.yaml`, **Then** everything behaves as before.

### Edge Cases

- The file is malformed, larger than the limit, a link, or has no `deploy-to-abap` task: it is ignored with one log line; the operation continues.
- A value fails the rules the dialog applies to typed values: that value is ignored and the log says which key.
- The file holds credentials (`credentials`, `username`, `password`, `env:` references) or a `destination`: never read into state, never logged, never shown.
- `app.transport`: read and shown as a proposal only where the dialog already asks for a transport request; transportable deployment stays switched off.
- Several `deploy-to-abap` tasks: the first is used and the log says so.

## Requirements

- **FR-001**: The system MUST read `ui5-deploy.yaml` at the project root when a preview or deployment starts, without any runtime dependency and without executing anything from the project.
- **FR-002**: It MUST take from the first `deploy-to-abap` custom task only: `configuration.target.url`, `configuration.target.client`, `configuration.app.name`, `configuration.app.package`, `configuration.app.description`, `configuration.app.transport`.
- **FR-003**: Each value MUST pass the same validation as a typed value; an invalid value is dropped and named in the log by key, not by content.
- **FR-004**: The values are defaults only. `fdm.config.json` outranks them, a remembered choice keeps its present rank relative to `fdm.config.json`, and no prompt or confirmation that guards a change on SAP is skipped.
- **FR-005**: Credentials and destinations in the file MUST never be read into memory beyond parsing, stored, logged or shown.
- **FR-006**: Reading and mapping MUST be testable without VS Code, including malformed input, size limit, anchors/aliases and other YAML the reader does not support (ignored as a whole, never guessed).
- **FR-007**: The user guide, README and change log MUST say what is read, what is ignored, the precedence, and that nothing from the file is tested against a real system.

## Success Criteria

- **SC-001**: For the file the SAP Fiori generator writes (sample in the tests), all six values are detected.
- **SC-002**: With the file present, no deployment needs fewer confirmations than without it.
