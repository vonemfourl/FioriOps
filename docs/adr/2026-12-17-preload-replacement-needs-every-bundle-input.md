# A preload is replaced only when the project holds every module it may contain

Date: 2026-12-17. Tested with SAP service mocks and the real UI5 build only.

Amended by `2026-12-22-pulling-the-added-modules-settles-the-preload.md`: pulling the modules a teammate added is enough.

## Decision

- Before Incremental replaces a `Component-preload.js` that changed on SAP, it looks for modules that are on SAP but not in the project and that are new or changed there since the last deployment. If there is one, the preload stays a conflict and the modules are listed with it.
- Beside other conflicting sources the modules are listed from the start, so that Pull All is enough. A preload that changed on SAP alone stays a conflict by itself, as before: pulling an unrelated file does not unlock it.
- A module is a `.js`, `.xml`, `.json` or `.properties` file that a deployment from this project could bundle (`bundleInput()` in `src/build.ts`).
- Each baseline records SAP's digests of the files outside the project (`kept`). A baseline without them counts every such module as new. Such a baseline is completed by the next deployment, not by a blocked plan.
- Pull or Git brings the module in; Full overwrites. **Keep Local Version** is not offered for it, because there is no local version.

This narrows "a generated preload may be replaced" of `2026-12-16-generated-preload-confirmed-overwrites-and-mixed-line-ends.md`.

## Why

- A teammate's new controller was listed under Kept on SAP only. The preload built without it replaced theirs (review of 0.3.4, finding R5).

## Rejected

- **Block for any file only on SAP.** Images and debug copies would push developers to Full.
- **Compare with the baseline's index only.** Every old file left on SAP would block forever.
- **Read SAP's preload and look for names.** An extra large read, and the module's absence from the project already decides.
- **A warning beside Kept on SAP.** It offers no way out; a conflict does.
