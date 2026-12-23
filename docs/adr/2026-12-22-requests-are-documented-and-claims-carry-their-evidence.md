# Every SAP request is documented, and every claim carries its evidence

Date: 2026-12-22. Status: accepted as the recommended default. The owner asked for all versions up to 1.0.0 to be built and will review each branch; merging this branch confirms the decision.

## Decision

- `docs/OPERATIONS.md` lists every request with method, path, purpose, start, effect and the access it needs as a capability. It names no authorization objects: they depend on the release and the roles, and nothing in the repository proves them. The SAP administrator confirms them.
- `docs/TEST-RESULTS.md` holds one row per capability and kind of test. A capability without a passed live row is labelled in the README or the user guide as tested with mocks or Simulation only.
- The security and UX reviews of 1.0 are made by separate review sessions that did not write the code, and say so. A person reviews before publication.
- The oldest supported editor stays VS Code 1.96, as long as the host test passes on it.
- The state of earlier releases in the upgrade tests is recorded by running those releases (`test/upgrade-fixtures.cjs`), not written by hand.

## Consequences

- A new request to SAP fails the tests until it is in `docs/OPERATIONS.md`.
- Live rows older than a change to that capability stay, with the version they were made with.
