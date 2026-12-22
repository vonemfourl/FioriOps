# A retry overwrites only what was approved

Date: 2026-12-17. Tested with SAP service mocks and Simulation only.

## Decision

- The history entry records, per file the user confirmed to overwrite, SAP's digest then (`before`) and the digest to be written (`intended`). Each later retry of the run keeps these approvals unchanged.
- With `r` on SAP and `l` in the project now, a retry skips the file when `r` equals `l`; uploads it, named in the question, when `l` is `intended` and `r` is `before`; leaves it on SAP when it is not in the project and `r` is `before`. Anything else is a conflict and blocks the retry before a transport request is chosen.
- An approved `Component-preload.js` is never moved to "replaced". A preload that changed only in the project blocks too.
- The same holds for approved files of a retry without a baseline.
- **Keep Local Version** on an approved file renews its approval for the versions compared then. The retry still asks before it overwrites.
- Entries written up to 0.3.6 hold only SAP's digests: their files return to review unless SAP already holds the project's file.

This amends "Continue a confirmed overwrite" of `2026-12-16-generated-preload-confirmed-overwrites-and-mixed-line-ends.md` and, for approved files only, `2026-12-15-retry-without-a-baseline-compares-directly-with-sap.md`.

## Why

- A colleague's reversion to the baseline version passed as "unchanged on SAP" and was overwritten without a conflict (review of 0.3.4, finding R3).
- A file changed in the project after the approval went up under the old one, and approvals were lost after one retry.

## Rejected

- **A special case for "SAP equals the baseline".** It misses files deleted or created on SAP.
- **A new question per file on retry.** Preview, Keep Local Version and Full already review changes.
- **Ignore the approvals of older entries.** Their files would be compared with the old baseline, which is the defect itself.
- **Raw hashes as `intended`.** SAP stores text with its own line ends, so they cannot be compared with SAP's.
