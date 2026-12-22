# The preload alone is replaced only by an explicit command

Date: 2026-12-22. Tested with Simulation and SAP service mocks only. Spec: `specs/051-replace-only-the-preload/spec.md`.

## Decision

- When `Component-preload.js` is the only file that differs on SAP, it stays a conflict for Incremental and a retry. Its row offers **Regenerate and Replace Preload on SAP…**, which writes that one file after its own confirmation.
- The run that writes builds again, reads SAP again and proves the case itself: SAP still holds the preload of the comparison, the target is the same, every other file is equal in both directions, and SAP has no module the project lacks. Here a module counts however old it is and even if the project excludes it.
- Refused: a build with inputs FioriOps cannot list, build files, selected files, no deployment record, an unfinished deployment.
- Only the preload's entry of the deployment record moves.

This adds a way out to `2026-12-17-preload-replacement-needs-every-bundle-input.md`; its planner rule is unchanged.

## Why

- The only other way was Full, which writes every file, an entry in the transport request for each, to replace one generated file.

## Rejected

- **Replace it in Incremental.** Nobody would see that a teammate's bundle is overwritten.
- **Read SAP's preload and compare the modules in it.** A bundle is code, not a list; the equality of all files is evidence enough together with the user's confirmation.
- **Trust the preview.** SAP and the project may change between the preview and the click.
