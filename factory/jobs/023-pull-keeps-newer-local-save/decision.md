DECISION: APPROVE

- Job 035-A (R1): a local save, edit or deletion while the Pull confirmation is open is never overwritten. Raw SHA-256 and length are recorded before the question and checked before the temporary file and again just before the rename; editor dirty state and version too. In a batch, only files written before the refusal keep their pull and advance the baseline.
- Two commits: a behaviour-preserving extraction (pull() 133 to under 100 lines, traces unchanged) and the fix; review fixes in a third.
- Not verified: Windows (no O_NOFOLLOW), a desktop VS Code (`npm run host`), a real SAP system (a pull only reads from SAP).
