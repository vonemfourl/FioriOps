# A change on SAP outside the preload does not block

Date: 2026-12-22. Status: accepted as the recommended default. The owner asked for all versions up to 1.0.0 to be built and will review each branch; merging this branch confirms the decision.

## Decision

- A file that only SAP changed is a **remote change**, not a conflict. Incremental and a retry neither upload it nor create it again, and the final check expects what SAP held at the plan. The baseline keeps the version last deployed from here, so it stays listed.
- It still blocks when the file goes into `Component-preload.js` (the preload built here would hold the old version), when SAP's preload changed too (somebody deployed the whole application), and when the project's build has inputs FioriOps cannot list.
- A file new on SAP is listed as a remote change until the next deployment, which records it as kept on SAP. Only a baseline that recorded such files (after 0.3.6) can tell new from old.
- Full uploads every file, as before.

## Why

- Every edit by a teammate, an image included, stopped the developer's own unrelated work and led to Full, the one choice that overwrites the teammate.
- Alternative, labels only: the files would be named "remote" and block all the same.
