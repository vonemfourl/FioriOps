# Pulling the modules a teammate added settles their preload

Date: 2026-12-22. Decided by the owner. Tested with SAP service mocks only.

## Decision

- When only `Component-preload.js` and new modules changed on SAP, pulling every one of those modules allows an Incremental deployment. The preload built from the project then replaces the one on SAP and is named in the confirmation.
- A module that is still missing keeps the preload a conflict. So does a preload that changed on SAP again after the pull.
- Pulling a file that is not part of the preload, such as an image, settles nothing.
- While modules are missing, the message names them and says to pull them or use Git. Full stays available: build files and files Pull refuses need another way.

## Why

- The same modules brought in through Git already allowed it. A pull in FioriOps ended in Full, which uploads every file.

## Rejected

- **Allow it after any pull.** An image says nothing about what the preload holds.
