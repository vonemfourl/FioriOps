DECISION: ACCEPT
RISK: low
SURFACES: ui
RESCOPED: yes

## Summary
- Build the launch options of `specs/013-app-index-and-flp-launch/spec.md` (User Story 1, FR-001 to FR-006, FR-013): after a deployment, offer only the ways to open the app that apply to it.
- Left out: the application index recalculation (FR-007 to FR-012). It is a request to SAP that has not been verified on a real system and needs the owner's approval and a live check first.

## Scope
- "Open Standalone (index.html)" only when the deployed files include `index.html`.
- "Open in Fiori Launchpad" when the manifest declares an inbound navigation target or `flpIntent` is set in `fdm.config.json`; the target is `flpIntent` when present, otherwise the first inbound in the manifest.
- "Open in FLP (Debug Sources)": the same target with the component preload switched off.
- Every option opens the system and client the deployment used. No request is sent to SAP by this job: the options only build an address and hand it to the browser.
- The choice of options and the addresses are decided in an engine module and tested with `node:test`. The Launchpad address pattern is the documented standard one; it has not been opened against a real system here, and the docs say so.
- Not in scope: the application index link, the `appIndex` setting, any POST.

## Why
Today the only link after a deployment goes to `index.html`, which returns 404 for an app that has none (the usual case for Launchpad apps).
