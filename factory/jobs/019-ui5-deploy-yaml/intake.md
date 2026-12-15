DECISION: ACCEPT
RISK: medium
SURFACES: ui, config
RESCOPED: no

## Summary
- Build `specs/019-ui5-deploy-yaml/spec.md`: detect the deployment target from `ui5-deploy.yaml` and propose it in the dialog.

## Scope
- A small reader for the YAML subset the SAP Fiori generator writes (block mappings, block sequences, plain and quoted scalars, comments), in a new engine file without `vscode` and without dependencies. Anything outside the subset (anchors, aliases, tags, flow collections beyond simple `[a, b]`, multi-documents, tabs) makes the file "not understood": ignored as a whole with one log line. Never guess.
- Size limit 64 KiB, regular file only (lstat, no link), read once per operation.
- Mapping per FR-002; validation with the existing rules (`src/config.ts`, BSP and package name rules, client three digits, description length, HTTPS origin rule of `src/session.ts`, transport request pattern of `src/cts.ts`).
- Reuse the mechanism of job 012 (`settle`, `hint`, `shared`, `byClient`, `leading` in `src/config.ts`): `ui5-deploy.yaml` is a third, lowest-ranked source of proposals. The hint names the file. Connections matching `target.url` (same origin) and client are listed first.
- The credential keys and `destination` of the YAML are dropped by the reader before anything leaves it; a test proves a sentinel value appears in no return value, log line or error.
- Docs: USER-GUIDE.md (section for the shared target), README.md (feature entry and the "does not read ui5-deploy.yaml" sentence in "Why use it"), CHANGELOG.md, TROUBLESHOOTING.md if a message is added. New messages go through the allowlist (`SHOWN`).
- The product is named FioriOps; the package name is `fioriops`.

## Out of scope
- `.nwabaprc`, the deployer section of `package.json`, writing or converting files, creating connections from the file, exclude patterns of the YAML, switching on transportable deployment.

## Acceptance
- The spec's scenarios and FR-001 to FR-007, as `node:test` cases, with a sample file as the generator writes it.
- `bash factory/checks.sh` passes.
