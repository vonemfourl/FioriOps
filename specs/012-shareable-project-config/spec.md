# Feature Specification: Shareable Project Configuration and Import of Existing Deployment Settings

**Feature Branch**: `012-shareable-project-config`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "FEATURE-PLAN.md Feature 10: fdm.config.json v2 and migration from ui5-deploy.yaml and .nwabaprc."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Deployment target travels with the repository (Priority: P1)

A team keeps the deployment target of an application (BSP application name, ABAP package, description and related options) in `fdm.config.json`, which is committed to Git. A developer who clones the repository starts a deployment and finds these values already filled in. Today the BSP name and package exist only in each developer's local VS Code state, so everyone types them again and may deploy to the wrong application through a typo.

**Why this priority**: It removes a repeated manual step and a real source of wrong-target deployments. The other stories build on this file format.

**Independent Test**: Put a version 2 `fdm.config.json` into a project that was never deployed from this machine, start **Deploy…**, and check that the wizard proposes the configured values.

**Acceptance Scenarios**:

1. **Given** `fdm.config.json` contains `bsp`, `package` and `description`, **When** the developer starts the deployment wizard, **Then** those values are proposed as defaults and the developer can still change them.
2. **Given** `fdm.config.json` contains `client`, **When** the wizard asks for the SAP connection, **Then** a saved connection that matches is proposed.
3. **Given** an existing `fdm.config.json` that contains only `exclude` and `preloadExclude`, **When** the project is previewed or deployed, **Then** it behaves exactly as before.
4. **Given** values come from `fdm.config.json`, **When** a deployment would change SAP, **Then** the usual confirmation is still required.

---

### User Story 2 - Credentials cannot be put into the shared file (Priority: P2)

A developer adds a password or user name to `fdm.config.json` by mistake. The extension refuses to use the file and explains where credentials belong.

**Why this priority**: The file is meant to be committed. Accepting credentials in it would lead to secrets in Git, which the product must prevent. It ships together with story 1.

**Independent Test**: Add each forbidden key to the file in turn and check that Preview and Deploy stop with the stated message.

**Acceptance Scenarios**:

1. **Given** `fdm.config.json` contains any of the keys `password`, `passphrase`, `secret`, `token`, `user`, `username`, `auth` or `credentials`, **When** the file is read, **Then** it is rejected with the message "Credentials must not be placed in fdm.config.json; use Add SAP Connection (SecretStorage)".
2. **Given** the file was rejected, **When** the developer looks at logs and history, **Then** the value of the forbidden key does not appear anywhere.

---

### User Story 3 - Take over settings from another deployment tool (Priority: P3)

A project already has deployment settings for SAP Fiori tools (`ui5-deploy.yaml`) or for the community deployer (`.nwabaprc`, or its section in `package.json`). The developer imports them into `fdm.config.json` with one action instead of retyping them.

**Why this priority**: It lowers the effort of trying the extension on an existing project, but teams can also write the file by hand.

**Independent Test**: Open a project that has a `ui5-deploy.yaml` and no `fdm.config.json`, run the import, and compare the generated file with the source values.

**Acceptance Scenarios**:

1. **Given** a project with a `ui5-deploy.yaml` that defines a deployment task, **When** the developer runs "Import deployment settings into fdm.config.json", **Then** a `fdm.config.json` is created with the application name, package, description, client and exclude list from that file.
2. **Given** a project with a `.nwabaprc` or deployer settings in `package.json`, **When** the developer runs the import, **Then** a `fdm.config.json` is created from the corresponding values.
3. **Given** such a file is detected, **When** the project is opened, **Then** the import is offered through a notification or is available as a command, and nothing is written until the developer chooses it.
4. **Given** the import ran, **When** the original files are compared with their state before, **Then** they are unchanged.
5. **Given** the source file contains a user name or password, **When** the import runs, **Then** the generated `fdm.config.json` contains no credentials.

---

### Edge Cases

- A key has the wrong type or an invalid value (for example a BSP name that SAP would not accept, or a client that is not three digits): the file is rejected with a message naming the key.
- The file is not valid JSON: it is rejected with a clear message; no deployment proceeds on partial settings.
- The file contains a key that is neither a known setting nor a forbidden key: it is rejected, as unknown keys are today.
- Both `ui5-deploy.yaml` and `.nwabaprc` exist: [NEEDS CLARIFICATION: the plan does not say which source takes precedence or whether the user chooses].
- `fdm.config.json` already exists when the import is run: [NEEDS CLARIFICATION: the plan does not say whether the import merges, asks before overwriting, or refuses].
- The YAML file cannot be read because the project's own UI5 tooling is not installed: the import reports that it cannot read the file and writes nothing.
- The configured `client` matches no saved connection: the wizard proposes no connection and the developer chooses one as today.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `fdm.config.json` MUST accept these optional keys in addition to the existing `exclude` and `preloadExclude`: `bsp`, `package`, `description`, `client`, `language`, `source`, `appIndex`, `flpIntent`.
- **FR-002**: Every key MUST be validated when the file is read. An invalid value MUST stop the operation with a message that names the key.
- **FR-003**: The file MUST be rejected when it contains any of the keys `password`, `passphrase`, `secret`, `token`, `user`, `username`, `auth` or `credentials`, with the message "Credentials must not be placed in fdm.config.json; use Add SAP Connection (SecretStorage)".
- **FR-004**: The deployment wizard MUST propose `bsp`, `package` and `description` from the file as defaults when they are present.
- **FR-005**: The wizard MUST propose a saved SAP connection that matches the configuration (by client and system ID, as far as these are known).
- **FR-006**: Values from the file are defaults only. The user MUST be able to change them, and every remote change MUST still be confirmed.
- **FR-007**: A file that uses only the existing keys MUST keep its current behaviour.
- **FR-008**: The system MUST detect existing deployment settings in `ui5-deploy.yaml` and in `.nwabaprc` or the deployer section of `package.json`.
- **FR-009**: The system MUST offer an import, by notification or command, that creates `fdm.config.json` from the detected settings: application name, package, description, target client and exclude list where present.
- **FR-010**: The import MUST NOT modify the files it reads.
- **FR-011**: The import MUST NOT copy credentials or connection secrets into `fdm.config.json`.
- **FR-012**: The user guide MUST document the new optional keys.
- **FR-013**: Reading, validating and importing configuration MUST be verifiable by automated tests without VS Code, including every version 2 key, the forbidden keys, and sample `ui5-deploy.yaml` and `.nwabaprc` files.
- **FR-014**: The feature MUST add no runtime dependencies. Reading YAML relies on the tooling already installed in the user's project.

### Key Entities

- **Project configuration**: The content of `fdm.config.json` for one application: target identity (`bsp`, `package`, `description`, `client`, `language`), build and launch options (`source`, `appIndex`, `flpIntent`) and file filters (`exclude`, `preloadExclude`). It never contains credentials.
- **Legacy deployment settings**: Settings found in files of other deployment tools, read once as the source of an import.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A developer who clones a repository with a version 2 configuration reaches the deployment confirmation without typing the BSP application name, package or description.
- **SC-002**: In automated tests, 100% of the eight forbidden keys cause the file to be rejected before any other processing.
- **SC-003**: For the sample `ui5-deploy.yaml` and `.nwabaprc` files, the import produces a configuration whose values equal the source values for every mapped field.
- **SC-004**: After an import, the source files are byte-identical to their state before.
- **SC-005**: Projects with a version 1 file produce the same deployment plan before and after this feature.

## Assumptions

- The keys `language`, `source`, `appIndex` and `flpIntent` are validated and stored by this feature. What they do is defined by the features that use them (logon language, built-output mode, application index and launchpad launch).
- The example in the plan has no key for the system ID, although the plan says connections are matched "by client/sid". Matching uses `client` and whatever system ID is otherwise known; adding a key for it needs a decision.
- The configuration names a target; it does not name or contain a connection. Connections and their secrets stay in each developer's VS Code.
- Only the fields listed in the plan are imported from other tools. Other settings in those files are ignored.
- The plan defines no "Additional Requirements" or "Done When" list for this feature. The acceptance scenarios are derived from its technical design and verification section.

## Implementation Notes

Technical design: see FEATURE-PLAN.md, "Feature 10: Shareable Project Config (`fdm.config.json` v2) & Migration from `ui5-deploy.yaml` / `.nwabaprc`".
