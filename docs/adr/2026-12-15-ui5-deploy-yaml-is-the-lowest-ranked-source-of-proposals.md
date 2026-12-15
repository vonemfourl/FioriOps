# ui5-deploy.yaml is the lowest-ranked source of proposals

## Decision

- The target that `ui5-deploy.yaml` names (first `deploy-to-abap` task: `target.url`, `target.client`, `app.name`, `app.package`, `app.description`, `app.transport`) is read when a preview or deployment starts and used as proposals only.
- Order of values: what the user types or picks now, the choice remembered for the application, `fdm.config.json`, `ui5-deploy.yaml`, the defaults. The rule between a remembered choice and `fdm.config.json` (see the ADR on the changed project file) is unchanged.
- The values are kept apart from `DeployConfig` and `Shared`. They are not stored with a remembered selection, so a changed `ui5-deploy.yaml` never makes the dialog ask again, never replaces a remembered choice and never changes the target of a retry. A target that differs from it is not named in the summary.
- `app.transport` marks a request that SAP lists, or fills the number box. It is never passed as the previous request, which could answer the question without asking.
- The file is read by a reader in `src/ui5deploy.ts` for a subset of YAML. A file with anything outside the subset is ignored as a whole. The values of credential keys and `destination` are dropped while parsing; notes for the log hold key names and line numbers only.

## Why

- The file is written by a generator for another tool. It often names a development system and a transport request of the person who created the project; it is weaker evidence of what this user wants than their own last choice or the file the team wrote for this extension.
- Asking again after a change, as for `fdm.config.json`, would give a file of another tool the power to interrupt every run and to put its target first.
- A partial reading of YAML the reader does not know could propose a value the file does not mean (an alias, a merged mapping). A proposal that is missing costs a few typed characters; a wrong one can end in a deployment to the wrong application.

## Rejected

- **The js-yaml of the project's UI5 CLI**, as the preload build uses it: it loads code from the project before anything was asked, and it is absent in a project without installed dependencies. The constitution's sentence on YAML parsing is about that build.
- **A one-time import into `fdm.config.json`**: writes a file the user did not ask for, and the two files drift apart.
- **Ranking it above a remembered choice once after a change**: see Why.
