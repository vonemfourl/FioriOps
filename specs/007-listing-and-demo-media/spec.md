# Feature Specification: Listing material and demo videos

**Feature Branch**: `007-listing-and-demo-media`

**Created**: 2026-12-15

**Status**: Draft

**Input**: MARKETPLACE-CHECKLIST.md ("README", "Should do") and the owner's request for short silent demo videos on the details page, like other extensions have.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See how the extension works before installing (Priority: P1)

A developer opens the extension's details page in the Marketplace or in the Extensions view. Without reading much, they watch short silent clips that show the main tasks: previewing a deployment, deploying changed files, and reviewing what differs on SAP.

**Why this priority**: Most extensions with real adoption show their main flow in a clip at the top of the page. Without one, a visitor has to install the extension to learn what it does.

**Independent Test**: Open the packaged extension's details page in a clean editor profile. The clips play without sound and without any further click, and each one ends on the result of the task.

**Acceptance Scenarios**:

1. **Given** the details page is open, **When** the page loads, **Then** at least one clip showing preview and deployment is visible in the first screen.
2. **Given** a clip is playing, **When** it ends, **Then** its last frame shows the result of the task (for example "Deployed and verified"), not a spinner or a prompt.
3. **Given** the page is opened in the Marketplace and in Open VSX, **When** the README is rendered, **Then** every clip and image loads from an absolute HTTPS address.

---

### User Story 2 - Understand limits before trying (Priority: P2)

A visitor reads, next to the clips, which sign-in methods and SAP setups are supported and which are not, so they do not install the extension for a system it cannot reach.

**Why this priority**: A clip that shows a smooth flow raises expectations. Stating the limits beside it avoids bad first reviews.

**Independent Test**: Read the README from top to "Requirements". The supported sign-in method, the `$TMP` or transport scope, and the non-affiliation note are all present.

**Acceptance Scenarios**:

1. **Given** the README, **When** a reader reaches the requirements section, **Then** it states the supported sign-in method and whether transportable packages are enabled in this release.
2. **Given** any clip, **When** it shows a deployment, **Then** its caption says whether it was recorded in simulation or on a real system.

---

### User Story 3 - Regenerate the clips after a UI change (Priority: P3)

A maintainer changes a view or a message. They rerun the recording and get updated clips without rewriting the steps by hand.

**Why this priority**: Clips that no longer match the product mislead. A repeatable recording keeps them current at low cost.

**Independent Test**: Run the documented recording command on a clean checkout. It produces the same set of clips with the current UI.

**Acceptance Scenarios**:

1. **Given** a clean checkout with dependencies installed, **When** the maintainer runs the recording steps in the docs, **Then** each clip is produced again without manual editing.

### Edge Cases

- The Marketplace renders animated images in the README but does not play embedded video files; clips must be delivered in a format the page plays inline.
- Large files slow the details page; each clip must stay small enough to start quickly on a slow connection.
- Clips must not show a real host name, user name, client, transport number or customer BSP name.
- A clip recorded in simulation must not suggest a live system was used.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The details page MUST show short silent clips for these tasks: preview a deployment; deploy changed files and see them verified; review a file that differs on SAP.
- **FR-002**: Each clip MUST run 10 to 45 seconds, have no audio, and need no interaction to play.
- **FR-003**: Each clip MUST play inline on the VS Code Marketplace, Open VSX and the Extensions view.
- **FR-004**: Every clip and image in the README MUST be referenced by an absolute HTTPS address once the repository is public.
- **FR-005**: Each clip MUST carry a one-line caption that names the task and says whether it shows simulation or a real system.
- **FR-006**: Clips MUST show only sample data: the sample project, the simulated system, and placeholder names.
- **FR-007**: The recording steps MUST be documented in the repository and repeatable from a clean checkout.
- **FR-008**: Each clip MUST be under 5 MB. A higher-quality video file of the same recording MAY be kept alongside it for use on other sites.
- **FR-009**: The README MUST state the supported sign-in method, the supported deployment scope, and that the extension is not affiliated with or endorsed by SAP SE.

### Key Entities

- **Clip**: one task shown from start to result; has a title, a caption, an inline animated file and an optional video file.
- **Recording script**: the ordered steps that produce a clip from the sample project.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A first-time visitor can name the extension's main task after watching one clip, without reading the README text.
- **SC-002**: All clips together add less than 15 MB to what the details page loads.
- **SC-003**: A maintainer can regenerate every clip in under 30 minutes on a clean checkout.
- **SC-004**: No clip contains a real system, user or transport identifier (checked by review before each release).

## Assumptions

- Clips are recorded in Simulation mode with the sample project, because no SAP system may be shown publicly.
- The repository will be public before publishing; until then the README refers to the clips by relative path.
- The recording drives a browser-hosted VS Code, because the recording toolkit films web pages. The extension runs unchanged there.
- Voice-over and music are out of scope.

## Implementation Notes

Recording uses the product-demo-agent-toolkit against a browser-hosted VS Code; steps are in `docs/demo/README.md`.
