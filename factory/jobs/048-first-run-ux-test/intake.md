DECISION: ACCEPT
RISK: low
SURFACES: code
RESCOPED: no

## Summary

- Build `specs/048-first-run-ux-test/spec.md`; the recommended defaults of its open decisions.

## Differences from the spec

- An installed extension runs in production mode and has no test API. The packaged run therefore unpacks the VSIX and starts the editor on those files.
- The window has a multi-root workspace with one empty folder: a demo folder can be added to it without a restart of the extension host.
- The packaged run ends with a connection test to a reserved name, to show that the watch sees a request.
- A row in a group with one icon for all may leave the status to the group's label.
- The watch on secrets counts calls inside the extension, in an editor started for tests only.
