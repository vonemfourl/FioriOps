# Feature Specification: UI5 Application Index Recalculation and Launch Options After Deployment

**Feature Branch**: `013-app-index-and-flp-launch`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "FEATURE-PLAN.md Feature 4: UI5 Application Index recalculation and smart Fiori Launchpad launch."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Open the deployed application the right way (Priority: P1)

After a deployment the developer wants to open the application in a browser. Today the extension always opens the application's `index.html`. Standard Fiori Launchpad applications have no `index.html`, so the browser shows a 404 error. With this feature the extension offers the launch options that fit the application: standalone when an `index.html` exists, and in the Fiori Launchpad when the application declares a launchpad navigation target.

**Why this priority**: The current action fails for the most common kind of Fiori application. Fixing it needs no new request to SAP and no approval.

**Independent Test**: Deploy one application with an `index.html` and one without but with a navigation target in its manifest, and check which launch options are offered and that each opens a working page.

**Acceptance Scenarios**:

1. **Given** the deployed files include `index.html`, **When** the deployment finishes, **Then** "Open Standalone (index.html)" is offered and opens the application's start page for the deployed client.
2. **Given** the application's `manifest.json` declares at least one inbound navigation target, **When** the deployment finishes, **Then** "Open in Fiori Launchpad" is offered and opens the launchpad for the deployed client at the first declared target (semantic object and action).
3. **Given** `fdm.config.json` sets `flpIntent`, **When** the launchpad option is used, **Then** the configured target is opened in place of the first one from the manifest.
4. **Given** the application has no `index.html`, **When** the deployment finishes, **Then** the standalone option is not offered.

---

### User Story 2 - Launchpad shows the new version without a manual SAP report (Priority: P2)

A developer deploys a changed `manifest.json` or preload. The Fiori Launchpad keeps using cached metadata until the SAPUI5 Application Index is recalculated, which today means asking someone to run the report `/UI5/APP_INDEX_CALCULATE`. With this feature the extension asks SAP to recalculate the index for the deployed application after a verified deployment, when the system offers this.

**Why this priority**: It removes a confusing "my change is not there" situation, but it is a new kind of request to SAP that is not yet approved or tested on the target system.

**Independent Test**: Deploy a manifest change to a system that offers recalculation and check that the launchpad shows the change without the report being run by hand.

**Acceptance Scenarios**:

1. **Given** SAP advertises an application index link for the BSP application and recalculation is enabled, **When** a live deployment ends as Verified, **Then** the extension requests recalculation for that application once.
2. **Given** SAP answers the request with "forbidden", "not found" or "not implemented", **When** the deployment result is shown, **Then** the deployment still counts as Verified and the output log shows the warning "Deployed & verified, but UI5 Application Index recalculation was not permitted; run report /UI5/APP_INDEX_CALCULATE if Launchpad metadata is cached".
3. **Given** SAP does not advertise the link, or `appIndex` is set to `false` in `fdm.config.json`, **When** a deployment ends, **Then** no recalculation is requested.
4. **Given** a deployment did not end as Verified, or it was a simulation, **When** it ends, **Then** no recalculation is requested.

---

### User Story 3 - Open in the launchpad with readable sources (Priority: P3)

A developer wants to debug the deployed application and step through the individual source files, not the bundled preload.

**Why this priority**: A convenience for debugging that builds on story 1.

**Independent Test**: Use the debug option and check in the browser's network view that individual source files are loaded.

**Acceptance Scenarios**:

1. **Given** the launchpad option is available, **When** the deployment finishes, **Then** "Open in FLP (Debug Sources)" is also offered.
2. **Given** the developer chooses it, **When** the application opens, **Then** the component preload is switched off for that browser session so that individual source files are loaded.

---

### Edge Cases

- The application has neither an `index.html` nor an inbound navigation target and no `flpIntent`: no launch option applies. [NEEDS CLARIFICATION: the plan does not say what is offered in this case.]
- The manifest declares several inbound targets: the first one is used unless `flpIntent` is set.
- `flpIntent` is not in the form semantic object, hyphen, action: the configuration is rejected when it is read.
- The recalculation request fails for another reason (timeout, server error): [NEEDS CLARIFICATION: the plan names only "forbidden", "not found" and "not implemented" as non-fatal. It is assumed here that no recalculation failure changes a Verified result.]
- The session expires between verification and recalculation: the deployment stays Verified and the warning is shown.
- The link advertised by SAP points anywhere other than the application index of the deployed application: no request is sent.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: After a deployment the system MUST offer only the launch options that apply to the deployed application.
- **FR-002**: "Open Standalone (index.html)" MUST be offered when, and only when, the deployed files include `index.html`.
- **FR-003**: "Open in Fiori Launchpad" MUST be offered when the application's manifest declares an inbound navigation target or `flpIntent` is configured.
- **FR-004**: The launchpad target MUST be the configured `flpIntent` when present, otherwise the first inbound target declared in the manifest.
- **FR-005**: "Open in FLP (Debug Sources)" MUST open the same launchpad target with the component preload switched off.
- **FR-006**: Every launch option MUST open the system and client that the deployment used.
- **FR-007**: The system MUST recognise the application index link that SAP advertises for a BSP application, when present.
- **FR-008**: Recalculation MUST be requested only after a live deployment that ended as Verified, only when the link is advertised, and only when not disabled by `appIndex` in `fdm.config.json`.
- **FR-009**: The recalculation request MUST be possible only for the application index of the deployed BSP application. Any other address MUST be refused.
- **FR-010**: A "forbidden", "not found" or "not implemented" answer to the recalculation request MUST be reported as a warning in the output log with the text given in User Story 2, and MUST NOT change the deployment result.
- **FR-011**: The deployment confirmation MUST state that the application index will be recalculated afterwards when that is the case, so that this remote action is covered by the user's explicit consent.
- **FR-012**: The recalculation MUST NOT release, create or change transport requests and MUST NOT delete anything.
- **FR-013**: The choice of launch options, the recognition of the advertised link and the address restriction MUST be verifiable by automated tests without VS Code. The feature MUST add no runtime dependencies.

### Key Entities

- **Launch option**: A way to open the deployed application in the browser (standalone, launchpad, launchpad with debug sources), derived from the deployed files, the manifest and the project configuration.
- **Launchpad target**: A semantic object and an action that identify the application in the Fiori Launchpad.
- **Application index link**: The address SAP advertises for recalculating the SAPUI5 Application Index of one BSP application.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For an application without `index.html`, no launch option offered by the extension leads to a 404 page.
- **SC-002**: In automated tests, the offered launch options are correct for all four combinations of "has `index.html`" and "has inbound target".
- **SC-003**: In automated tests, 100% of recalculation requests to an address other than the deployed application's index are refused.
- **SC-004**: A refused recalculation ("forbidden", "not found", "not implemented") leaves the deployment result as Verified in 100% of cases and produces exactly one warning.
- **SC-005**: On a system that permits recalculation, a deployed manifest change is visible in the Fiori Launchpad without running `/UI5/APP_INDEX_CALCULATE` by hand.

## Assumptions

- The reference system (a development system) advertises the application index link per application, but the recalculation request itself is known only from a community tool and has not been tried on the target system. The project's evidence document says it is not used without approval. Approval and a live test are needed before story 2 ships; stories 1 and 3 do not depend on it.
- The plan says recalculation runs "when `appIndex` is true in config or enabled by default when advertised". This is read as: on by default when SAP advertises the link, and `appIndex: false` switches it off.
- The plan does not mention a separate confirmation for recalculation. It is covered by the deployment confirmation (FR-011) to keep the rule that every remote change is confirmed.
- The plan names `flpIntent` only as an alternative source of the launchpad target next to the manifest. Offering the launchpad option when only `flpIntent` is set (FR-003) is a reading of the plan and needs review.
- Rejecting a malformed `flpIntent` and keeping the Verified result when the session expires before recalculation are not stated in the plan; they are proposed here and need review.
- The launchpad is reachable at its standard address on the same system as the deployment.
- The `appIndex` and `flpIntent` keys are provided by the shareable project configuration feature (`012-shareable-project-config`).
- The plan defines no "Additional Requirements" or "Done When" list for this feature. The acceptance scenarios are derived from its technical design and verification section.

## Implementation Notes

Technical design: see FEATURE-PLAN.md, "Feature 4: UI5 Application Index Recalculation & Smart Fiori Launchpad Launch".
