# Fiori Deploy Manager Constitution

## Core Principles

### I. Zero runtime dependencies
The extension ships no runtime npm packages. HTTP, TLS, XML tokenising, hashing and concurrency use Node.js built-ins. YAML parsing resolves `js-yaml` from the target project's own `@ui5/cli`. A feature that cannot be built this way needs an ADR before any dependency is added.

### II. Headless, testable engine
Only `src/extension.ts` imports `vscode`. Planner, build, filestore, CTS, session, importer and config code run under `node --test` against loopback HTTPS mocks. Every new protocol or planner behaviour arrives with such a test.

### III. Explicit consent and optimistic concurrency (NON-NEGOTIABLE)
Every change on SAP is confirmed by the user first, carries `corrNr` for transportable packages, uses the real `If-Match` ETag (never `*`), and is verified by reading it back. Anything not verified is recorded as uncertain, never as done.

### IV. No silent destruction, no transport release
Default deployments never delete files on SAP. Deletion, where a spec allows it, is a separate, explicit, per-file action. The extension never releases a transport request or task.

### V. Secrets only in SecretStorage
Passwords, certificate passphrases, OAuth secrets and session tickets never reach `fdm.config.json`, workspace or global state, history or logs. User-facing errors come from fixed allowlists; raw server output is never shown or logged. The message SAP gives for a refused request may be shown or logged only after it is reduced to one bounded line of plain text: no line breaks, no control or format characters, no link syntax.

### VI. Evidence before claims
A behaviour on a real SAP system is described as supported only when `docs/TEST-RESULTS.md` holds the evidence and names the SAP release. Behaviour covered only by mocks is labelled that way in the README and the listing, and risky paths stay behind a release gate until proven.

## Security Requirements

- HTTPS only, certificate checks always on, no redirects followed, credentials never sent to another origin.
- Writes are limited by path guards in the session layer; new write paths get their own guard and tests for the rejected cases.
- Workspaces must be trusted. Project-controlled input (config, file names, build output) and server-controlled input (XML, file names, headers) are treated as hostile and bounded in size.
- Each release is audited with the security-audit skill; high findings block publishing.

## Development Workflow

- Work starts from a spec in `specs/NNN-name/spec.md` (Spec Kit). `specs/README.md` holds the priority order and the feature groups.
- Specs are built by the software factory (`factory/README.md`): intake, build, gate (`factory/checks.sh`), reviews, approval. Each job leaves its record in `factory/jobs/`.
- The gate is lint, type check, unit tests and VSIX packaging. A job is not reviewed until the gate passes.
- Standing decisions go in `docs/adr/`.

## Governance

This constitution comes before plans, specs and habits. A change to it needs an ADR and an update to `AGENTS.md`. Reviews check each change against the principles above; a deviation is either removed or justified in the spec.

**Version**: 1.0.1 | **Ratified**: 2026-12-15 | **Last Amended**: 2026-12-15
