# ui5.yaml's layout is read by the built-in reader

Date: 2026-12-17. Tested with the real UI5 CLI and Simulation.

## Decision

- The source folder (`resources.configuration.paths.webapp`) and the keys that decide reuse (`kind`, `type`, `builder.customTasks`) are read from `ui5.yaml` by the YAML subset reader in `src/yaml.ts`, moved there from `src/ui5deploy.ts`. A file with several documents is split at its markers and each part is read the same way.
- A file outside the subset is not guessed: the build is not reused, and the source folder is `webapp/` as before.
- A preview's build is deployed without a new build only when FioriOps can list its inputs: one application document, no custom tasks, no `ui5-workspace.yaml`, no `tsconfig.json` that extends another file.
- The project's `js-yaml` stays limited to the preload rewrite, in a child process.

## Why

- A preview's build was reused while its real source folder had changed (review of 0.3.4, finding R10).
- Reading the folder must not load project code into the extension host (SA-07). A test compares the folder read here with the one `js-yaml` reads.

## Rejected

- **The project's `js-yaml` in a child process.** A process per check, and it cannot tell what a custom task reads either.
- **Never reuse a build.** Standard projects would build twice for nothing.
- **A fingerprint of every project file.** A task can read files outside the project, and notes or editor settings would refuse deployments.
- **Ask the UI5 CLI which files it read.** It has no such output.
