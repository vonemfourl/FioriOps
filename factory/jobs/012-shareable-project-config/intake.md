DECISION: ACCEPT
RISK: medium
SURFACES: ui, config
RESCOPED: yes

## Summary
- Build the shared target settings of `specs/012-shareable-project-config/spec.md`: FR-001 to FR-007, FR-012, FR-014 and the matching part of FR-013.
- Left out: importing settings from `ui5-deploy.yaml`, `.nwabaprc` or `package.json` (FR-008 to FR-011). It follows once the config format has been used.

## Scope
- `fdm.config.json` accepts the optional keys `bsp`, `package`, `description`, `client` and `language` next to the existing ones (`exclude`, `preloadExclude`, `source`, `includeDebugSources`, `includeSourceMaps`, `flpIntent`). `appIndex` is not added: nothing reads it (job 013 left the application index out).
- Every key is validated when the file is read, with the same rules the wizard applies to typed values; an invalid value stops the operation with a message that names the key.
- A file that holds any of `password`, `passphrase`, `secret`, `token`, `user`, `username`, `auth` or `credentials` (any letter case, at the top level) is rejected with "Credentials must not be placed in fdm.config.json; use Add SAP Connection (SecretStorage)". The value is never read, logged or shown.
- The wizard proposes `bsp`, `package` and `description` as defaults and proposes a saved connection whose client matches `client`. They are defaults only: the user can change each, a remembered choice for the app still applies as today where the file is silent, and every change on SAP is confirmed exactly as before. A config value never skips a prompt that guards a remote change.
- `language`: validated and documented; state plainly what it affects today. If nothing in the code uses a language yet, accept and validate the key, do not invent behaviour, and say so in the docs.
- A file with only the existing keys behaves as before.

## Why
A team cannot share the target of an app through the repository today: each developer answers the same prompts and can pick a different BSP or package by mistake.
