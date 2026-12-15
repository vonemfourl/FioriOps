# Feature Specification: Marketplace Readiness

**Feature Branch**: `001-marketplace-readiness`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "MARKETPLACE-CHECKLIST.md: everything needed to publish Fiori Deploy Manager 0.2.0 as a public extension."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The extension can be published under a real identity (Priority: P1)

The project owner publishes the extension from a clean checkout. The package carries a real publisher, a final licence, a listing icon and working links, and the publish step builds the extension itself instead of failing or shipping stale output.

**Why this priority**: Publication is blocked today. The package is marked private, uses a placeholder publisher, has an internal-evaluation licence, has no listing icon, and the publish command fails on a clean tree and on the README's relative links.

**Independent Test**: From a fresh checkout with no build output, run the standard publish command in dry-run or packaging mode with no bypass flags. It succeeds, and the resulting package shows the final publisher, licence, icon and links.

**Acceptance Scenarios**:

1. **Given** a clean checkout with no build output, **When** the owner runs the standard publish command, **Then** the extension is built first and the published package contains current compiled code.
2. **Given** the packaged extension, **When** its manifest is inspected, **Then** the publisher is the owner's registered publisher, the package is not marked private, and the licence field matches the licence text shipped with it.
3. **Given** the packaged extension, **When** its listing metadata is inspected, **Then** it has a PNG icon of at least 128x128 pixels and non-empty source, support and home page links.
4. **Given** the packaging command, **When** it runs without any flag that tolerates a missing repository or unrewritten relative links, **Then** it exits successfully and every README link resolves on the listing.

---

### User Story 2 - A new user understands the listing and is not misled (Priority: P2)

A developer finds the extension on a marketplace. The name does not look like an official SAP product, the description says what the extension does today, and the README explains features, requirements, setup, credential storage and known limits.

**Why this priority**: The current name leads with "SAP", the description still says SAP access is read-only and deployments are simulated, and the README is an internal handover. Each of these misleads a public user or creates a trademark risk.

**Independent Test**: Read the listing as someone who has never seen the project. Check the name, description, README and search tags against the requirements below without installing anything.

**Acceptance Scenarios**:

1. **Given** the listing, **When** a user reads the display name and README, **Then** the name does not start with "SAP" and the README states that the extension is not affiliated with or endorsed by SAP SE.
2. **Given** the listing description, **When** a user reads it, **Then** it describes live deployment to SAP and does not describe SAP access as read-only or deployments as simulated.
3. **Given** the README, **When** a new user follows it, **Then** it covers features, screenshots, requirements, setup, where credentials are stored and known limits, and it uses the command names "Deploy All Files (Full)" and "Deploy Changed Files (Incremental)".
4. **Given** a marketplace search for sap, fiori, ui5, abap, bsp, deploy or adt, **When** results are filtered by tag, **Then** the extension is tagged with each of these keywords and has at least one category.

---

### User Story 3 - The installed package contains only what users need (Priority: P3)

A user installs the extension. The package holds no internal handover documents, the Keyboard Shortcuts list shows no leftover "(Simulation)" commands, and the change log does not contradict the product.

**Why this priority**: The package currently ships internal documents that expose evaluation details (system levels, client number, test application name, sign-off notes) and contain statements that are no longer true. Hidden legacy commands and a wrong change log entry confuse users, but they do not block publication.

**Independent Test**: List the files in the built package and open the Keyboard Shortcuts editor in a clean profile with the package installed.

**Acceptance Scenarios**:

1. **Given** the built package, **When** its file list is inspected, **Then** the only documents are the README, the change log, the licence and user guides that the README links to.
2. **Given** the installed extension, **When** a user searches Keyboard Shortcuts for "Simulation", **Then** no command of this extension appears, and no remaining command says that live transport creation is disabled.
3. **Given** the change log, **When** a user reads the 0.2.0 entry, **Then** the "Package guard" item no longer says that applications outside `$TMP` are refused or that transportable packages are unsupported.

---

### User Story 4 - Users of VS Code-compatible editors can install it (Priority: P4)

A developer who uses an editor that reads Open VSX by default finds and installs the same version there.

**Why this priority**: It widens reach but depends on an owner decision and on a separate account and namespace.

**Independent Test**: Search Open VSX for the extension and install it in an editor that uses Open VSX.

**Acceptance Scenarios**:

1. **Given** the owner has chosen to publish on Open VSX, **When** a release is published, **Then** the same version is available on Open VSX under the owner's namespace.

---

### Edge Cases

- The repository is not public when the listing goes live: README links and images must still resolve, through absolute URLs or another public home.
- A user guide that the README links to is excluded from the package by mistake: the link must be caught before publishing.
- The transport release gate (spec 002) is still on at publication: the listing must say that live deployment is limited to `$TMP`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The package MUST be published under a registered publisher, not the placeholder. [NEEDS CLARIFICATION: publisher ID to be created and chosen by the owner]
- **FR-002**: The package MUST NOT be marked private, and the distributable MUST be rebuilt under the final identifier.
- **FR-003**: The package MUST ship a final licence text and a matching licence field in place of the internal-evaluation notice. [NEEDS CLARIFICATION: licence choice - open source (MIT, Apache-2.0) or a proprietary EULA]
- **FR-004**: The listing MUST have a PNG icon of at least 128x128 pixels (256x256 preferred). The existing SVG MUST remain the activity bar icon.
- **FR-005**: The package MUST declare repository, home page and issue-tracker links. [NEEDS CLARIFICATION: public repository URL, or another public home for documentation and support]
- **FR-006**: Packaging and publishing MUST succeed without flags that tolerate a missing repository or unrewritten relative links; README links MUST work on the listing.
- **FR-007**: The display name MUST NOT read as an official SAP product, and the README MUST carry a "not affiliated with or endorsed by SAP SE" note. [NEEDS CLARIFICATION: final display name - "Fiori Deploy Manager for SAP ABAP" is the candidate; SAP trademark guidelines to be checked]
- **FR-008**: The README MUST be written for new users and cover features, screenshots, requirements, setup, credential storage and known limits, and MUST use the current command names.
- **FR-009**: The listing description MUST describe live deployment and MUST NOT describe SAP access as read-only or deployments as simulated.
- **FR-010**: The package MUST declare at least one category and the keywords sap, fiori, ui5, abap, bsp, deploy and adt.
- **FR-011**: The standard publish command MUST build the extension before publishing (a prepublish build step), so that a clean checkout cannot publish missing or stale code, and MUST NOT bundle runtime dependencies.
- **FR-012**: The package MUST exclude internal documents. Only the README, change log, licence and user guides linked from the README may ship.
- **FR-013**: The legacy "(Simulation)" commands for package, application and transport selection and transport creation MUST be removed so that they no longer appear in Keyboard Shortcuts or remain invocable, and no message may state that live transport creation is disabled.
- **FR-014**: The change log's "Package guard" entry MUST be corrected so that it agrees with the transport support described in the same release.
- **FR-015**: The extension MUST be published to the chosen marketplaces; Open VSX publication requires an Eclipse account and a namespace. [NEEDS CLARIFICATION: where to publish - VS Code Marketplace, Open VSX, or both]
- **FR-016**: Before publishing, the lint, unit and editor-host test suites MUST pass, the package file list MUST be reviewed, and the package MUST be installed and tried in a clean editor profile.
- **FR-017**: No change in this feature may add a runtime dependency, store a secret outside the editor's secret storage, or place credentials or connection details in the package.

### Key Entities

- **Listing**: What a marketplace shows: display name, description, icon, categories, keywords, links, README and change log.
- **Package**: The installable file and its contents; must hold compiled code, the listing documents and nothing internal.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Publishing from a clean checkout succeeds on the first attempt with zero bypass flags.
- **SC-002**: The package contains zero internal documents (down from 18 or more markdown files) and zero occurrences of the reference system's client number, test application name or sign-off notes.
- **SC-003**: The listing shows an icon, at least one category, all seven keywords and three working links (source, support, home page), and every README link on the listing returns a page.
- **SC-004**: Zero commands containing "(Simulation)" appear in Keyboard Shortcuts after installation.
- **SC-005**: A reviewer who has not seen the project can install the extension and add an SAP connection using only the README.
- **SC-006**: All four owner decisions (publisher ID, licence, final name, publication targets) are recorded before the first submission.

## Assumptions

- Marketplace rules in the checklist come from general knowledge and one tool version; the current publishing documentation is checked before submission.
- The checklist says the project is not in git; it is now a git repository, but whether that repository is public is an owner decision (FR-005).
- Items the checklist lists but that are not required to submit are tracked elsewhere: live transport validation (spec 002), the security review of the SAP write path, replacement of the minimal cookie handling, host testing on stock VS Code at the minimum supported version, the unresponsive extension host seen after host tests, and single-file bundling. FEATURE-PLAN.md section 5 schedules the security and cookie work before v1.0.
- If the transport test has not passed at publication, the release ships with the gate on and the listing says live deployment is limited to `$TMP`.

## Implementation Notes

Technical detail and verified findings are in MARKETPLACE-CHECKLIST.md (all sections) and FEATURE-PLAN.md section 4, step 1.
