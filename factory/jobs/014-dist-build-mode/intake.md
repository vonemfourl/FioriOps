DECISION: ACCEPT
RISK: high
SURFACES: ui
RESCOPED: no

## Summary
- Requested by the owner on 2026-12-15: let people deploy build files as well as source files, chosen when deploying.
- The whole spec is built: the choice in the deployment dialog (User Story 4), build-output staging with the existing safety rules, debug-source and source-map settings.
- Proven with unit tests and a fixture project; a deployment of build files to a real system is not claimed.

## Scope
All user stories and requirements of `specs/014-dist-build-mode/spec.md`. The deployment source can be set in the project configuration; when it is not set, the user chooses between source files and build files when starting a preview or deployment, and the choice is remembered per application. The default with no choice made and no configuration stays source files, so existing projects and tests behave as before. For FR-006, raw TypeScript files left in the build output stop the deployment; no opt-out is built. Not in scope: any live SAP claim.

## Why
`src/build.ts` stages raw files from `webapp/` only and uses the UI5 build just for the preload, so TypeScript projects and projects with custom build tasks cannot be deployed. The owner asked for the choice at deployment time.
