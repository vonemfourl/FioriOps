# The Transports view reads and never changes

Date: 2026-12-22. Status: accepted as the recommended default. The owner asked for all versions up to 1.0.0 to be built and will review each branch; merging this branch confirms the decision.

**Context.** Spec 017 planned a Transports view with a Create action. A request number sent with an upload proves only that it was sent.

**Decision.** The view is read-only: list, inspect, copy, lock check. Creating a request stays in the deployment, where its purpose is known. An application counts as recorded only when SAP's own list names it as `R3TR WAPA` in the request or a task; parts (`LIMU`), a list not read whole or a task without objects are partial evidence; anything not listed is unknown and points to SE09 or SE10. The list is read only when the view is opened or refreshed. After a deployment the view says "Deployed since loading" and sends nothing.

**Consequences.** The list service follows open-source ADT clients and stays labelled "not live-tested" until `docs/TEST-RESULTS.md` records a live answer.
