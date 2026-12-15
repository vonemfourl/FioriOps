# Feedback 1: answer to the escalation

Decided by the orchestrator while the owner is away; reported to the owner in the run summary. Reversible by changing one constant.

**Decision:** option (b). The limit that ships for live reads is 1, as proven by the recorded runs. The parallel reads stay in the code and in the tests, behind one build-time constant, the same way job 002 holds transportable packages back. The constant goes to 6 after one recorded live run (Preview and an incremental `$TMP` deployment of an app with 50 or more files: requests accepted, no 401/429/5xx, no timeout, plan equal to a sequential run).

**Why:** the constitution keeps unproven paths behind a release gate, the live `$TMP` evidence describes sequential reads, and the owner cannot be asked now. Choosing (a) would change the one live-proven path on the owner's behalf; (b) changes nothing a user can meet and loses only speed that was never measured on a real system.

**Build round 2:** one constant for the shipped limit (1) next to the tested limit (6), the tests keep exercising 6 explicitly, docs and changelog say parallel reads are built but switched off until the live run is recorded, and `PUBLISHING.md` lists that run with what to change afterwards.
