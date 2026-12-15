# Feature Specification: Build Output (dist) Deployment Mode

**Feature Branch**: `014-dist-build-mode`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "FEATURE-PLAN.md Feature 5: deploy the output of the UI5 build for TypeScript projects and projects with custom build tasks, instead of the raw source folder."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Deploy a TypeScript app from its build output (Priority: P1)

A developer has a UI5 app written in TypeScript, or an app that bundles npm modules through custom UI5 build tasks. The raw source files cannot run in a browser. The developer sets the project's deployment source to "build output". Preview and deployment then use the files produced by the UI5 build, so the app that reaches SAP is the one that runs.

**Why this priority**: Without this, such projects cannot be deployed with the extension at all. Today only raw source files plus a generated component preload are deployed.

**Independent Test**: Take a TypeScript sample app, set the deployment source to build output, run a preview and a simulated deployment, and check that the staged files are the compiled JavaScript, the component preload and the other build results, with no TypeScript sources.

**Acceptance Scenarios**:

1. **Given** a TypeScript project whose deployment source is set to build output, **When** the developer runs Preview, **Then** the list of changes is made from the UI5 build result and contains compiled JavaScript, the application manifest, the component and the component preload.
2. **Given** the same project, **When** the developer runs Preview, **Then** no TypeScript source file appears in the list of files to upload.
3. **Given** a project that has been deployed from build output and has not changed since, **When** the developer runs an incremental deployment again, **Then** nothing is written to SAP.
4. **Given** a project with preload exclusions configured, **When** it is built in build output mode, **Then** the exclusions are applied to the build as they are in source mode.

---

### User Story 4 - Choose source files or build files when deploying (Priority: P1)

A developer starts a deployment and is asked what to deploy: the source files from the project's source folder, or the build files that the project's UI5 build produces. The choice is remembered for that application and can be changed at the next deployment. A team that always wants one of them sets it in the project deployment configuration and is not asked.

**Why this priority**: Added at the owner's request on 2026-12-15: today only source files can be deployed, and some teams deploy build files. Choosing in the deployment dialog makes the option visible without editing a configuration file.

**Independent Test**: Deploy the sample project twice in simulation, once choosing source files and once choosing build files, and compare the file lists shown in the preview.

**Acceptance Scenarios**:

1. **Given** an application with no deployment source set in its configuration, **When** the developer starts a preview or deployment from the dialog, **Then** they are asked to choose between source files and build files, and each option says in a few words what is uploaded.
2. **Given** the developer chose build files last time, **When** they deploy the same application again with the row buttons, **Then** the same choice is used and the confirmation names it.
3. **Given** the project configuration sets the deployment source, **When** the developer deploys, **Then** that setting is used, they are not asked, and the confirmation names it.
4. **Given** an application last deployed from source files, **When** the developer switches to build files for the same target, **Then** the preview shows which files would be uploaded and which source-only files stay on SAP, and nothing is uploaded without confirmation.

---

### User Story 2 - Existing projects keep working unchanged (Priority: P2)

A developer with a plain JavaScript project that has no deployment source setting upgrades the extension. Preview and deployment behave exactly as before: raw source files plus the generated component preload.

**Why this priority**: The new mode must not change what existing users deploy. A silent change of the deployed file set would cause unexpected uploads and conflicts.

**Independent Test**: Run the existing test suite and an existing sample project without the new setting, and compare the staged file list with the one from the previous version.

**Acceptance Scenarios**:

1. **Given** a project with no deployment source setting, **When** the developer runs Preview, **Then** the staged files are the same as before this feature.
2. **Given** a project whose deployment source is explicitly set to source folder, **When** the developer runs Preview, **Then** the result is the same as with no setting.
3. **Given** a project with an unknown value for the deployment source, **When** the developer runs Preview, **Then** the run stops with a message naming the invalid setting, before any build or SAP request.

---

### User Story 3 - Control debug sources and source maps (Priority: P3)

A developer deploying from build output wants readable code when debugging on SAP, but does not want source maps uploaded unless the team has decided to. By default the generated debug copies of the JavaScript files are deployed and source maps are not. Each can be switched with its own setting.

**Why this priority**: Useful defaults for debugging and for keeping the deployed file set small, but the mode is usable without changing them.

**Independent Test**: Build a sample whose output contains debug copies and source maps, and check the staged file list for each combination of the two settings.

**Acceptance Scenarios**:

1. **Given** build output mode with default settings, **When** the developer runs Preview, **Then** generated debug copies are included and source maps are not.
2. **Given** build output mode with debug sources switched off, **When** the developer runs Preview, **Then** generated debug copies are not included.
3. **Given** build output mode with source maps switched on, **When** the developer runs Preview, **Then** source maps are included.

---

### Edge Cases

- The build finishes but the output has no application manifest, no component or no component preload: the run stops before anything is planned or uploaded.
- The build output still contains raw TypeScript source files: they are never staged, the run continues, and the preview summary and the log say how many were left out.
- A source file, the TypeScript configuration, the UI5 configuration, the package manifest or a lockfile changes while the build is running: the run stops and asks the developer to preview again.
- The build output contains a symbolic link, a path that escapes the output folder, a hidden file, or a file with a secret-type extension such as a private key, a certificate store or an environment file: such files are never staged. Links and unsafe paths stop the run, as they do in source mode.
- A file matching the project's own exclude patterns is produced by the build: it is not staged.
- A project that was deployed in source mode is switched to build output mode: the first preview shows the real differences, and files that exist only on SAP are kept and never deleted.
- The UI5 build fails or the UI5 command line is missing from the project: the run stops with the existing build error message and nothing is uploaded.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The project deployment configuration MUST accept a deployment source setting with two values: source folder and build output.
- **FR-002**: When the setting is absent, the system MUST use source folder mode, and source folder mode MUST produce the same staged files as before this feature.
- **FR-003**: In build output mode the system MUST stage the files produced by the project's own UI5 build, not the raw source files.
- **FR-004**: In build output mode the system MUST apply the same file safety rules to the build output as it applies to the source folder: path validation, rejection of symbolic links, exclusion of hidden files and secret-type files, and the project's exclude patterns.
- **FR-005**: In build output mode the system MUST stop before planning if the application manifest, the component or the component preload is missing from the build output.
- **FR-006**: In build output mode the system MUST NOT stage TypeScript source or declaration files that remain in the build output. The run continues, and the preview summary and the log MUST say how many were left out. (Changed on 2026-12-15 from "stop the run": a default TypeScript build setup keeps its source files in the build output, and stopping would refuse those projects.)
- **FR-007**: The system MUST record the state of the build inputs before the build and check it again after the build. Inputs are the source folder, the TypeScript configuration, the UI5 configuration, the package manifest and lockfiles. If any input changed, the run MUST stop without planning or uploading.
- **FR-008**: The project deployment configuration MUST accept a setting for including generated debug sources. In build output mode its default MUST be on.
- **FR-009**: The project deployment configuration MUST accept a setting for including source maps. Its default MUST be off, so source maps are excluded unless the setting is on.
- **FR-010**: Preload exclusions configured for the project MUST apply to the build in build output mode.
- **FR-011**: Planning, conflict detection, confirmation, upload order, readback verification, history and retry MUST work the same in both modes. Every remote change MUST still be confirmed by the user, and files that exist only on SAP MUST NOT be deleted.
- **FR-012**: A second incremental deployment of an unchanged project in build output mode MUST result in zero writes to SAP.
- **FR-014**: When the configuration does not set the deployment source, the system MUST let the user choose between source files and build files when starting a preview or deployment, MUST remember the choice per application, and MUST name the chosen source in the confirmation, the preview summary and the deployment history.
- **FR-015**: Switching the deployment source for a target MUST NOT delete anything on SAP and MUST go through the normal preview and confirmation.
- **FR-013**: The feature MUST NOT add a runtime npm dependency to the extension, and the staging logic MUST be testable without VS Code.

### Key Entities

- **Deployment source setting**: Per-project choice between source folder and build output. Defaults to source folder.
- **Staged file set**: The files compared with SAP and offered for upload. In build output mode it is taken from the build result after the safety rules and exclusions.
- **Build input fingerprint**: A record of the inputs that determine the build result, taken before the build and compared after it.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A sample app whose build output differs from its sources can be previewed and deployed in simulation from its build output with one configuration setting and no other project change. A real TypeScript project is not part of the evidence for this feature; it is still to be run.
- **SC-002**: In build output mode, 0 TypeScript source files and 0 secret-type files appear in the staged file set of the test samples.
- **SC-003**: A second unchanged incremental run in build output mode performs 0 writes.
- **SC-004**: All tests that existed before this feature pass without modification for projects that do not use the new setting.
- **SC-005**: Each stop condition in Edge Cases is covered by an automated test that shows 0 writes.

## Assumptions

- The project has its own UI5 command line installation and its build produces a component preload. The extension does not install or configure TypeScript tooling.
- The build runs with the developer's privileges, as it does today. Reviewing custom build tasks stays the developer's responsibility.
- The plan defines the debug sources default only for build output mode. This spec assumes the debug sources and source map settings have no effect in source folder mode.
- The source folder that feeds the build is still the standard web application folder. Custom source folder locations are not part of this feature.
- The plan lists no live SAP test for this feature. Verification is by automated tests with a JavaScript sample whose build output differs from its sources, and with TypeScript files placed in that sample's build output; no TypeScript project is built, because that would add the TypeScript build tooling to the development dependencies. A live check on SAP is assumed to follow the normal release testing.
- Out of scope: generating a build configuration for the project, and any change to how files are stored on SAP.

## Implementation Notes

Technical design: see FEATURE-PLAN.md, section 3, "Feature 5: TypeScript & Built-Output (`dist/`) Deployment Mode".
