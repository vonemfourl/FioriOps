# The health check says only what it saw

Date: 2026-12-22. Status: accepted as the recommended default. The owner asked for all versions up to 1.0.0 to be built and will review each branch; merging this branch confirms the decision.

**Context.** "Is my change live?" depends on the repository, the served files, caches, the application index and the SAPUI5 runtime. FioriOps can read some of these, and SAP accepting a request says nothing about its effect.

**Decision.** **Check Application Health (Read-Only)** gives five separate findings with status, confidence and a next step. It sends only GET requests, to addresses built from the checked BSP name. An accepted index request is Unknown, never Pass. The SAPUI5 version of the system stays Unknown until a service that names it is confirmed on a live system. No build is run for the comparison.

**Consequences.** Most reports contain Unknown. A custom ICF path or a proxy base path shows as "not served at …", not as a failure.
