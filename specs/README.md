# Spec list

Prioritized and grouped list of the Spec Kit specifications for Fiori Deploy Manager. Sources: `FEATURE-PLAN.md` (features 1 to 14 and the Codex suggestions) and `MARKETPLACE-CHECKLIST.md`, both reviewed on 2026-12-15.

Each spec is `specs/NNN-name/spec.md`. The number is the priority: lower is built first. Run `/speckit-plan` and `/speckit-tasks` on a spec to get its plan and task list; the factory (`factory/README.md`) builds from the spec.

## How the order was set

1. Anything that blocks publishing at all comes first (001).
2. Then the five first-release priorities from `FEATURE-PLAN.md`, in the order section 4 of that plan recommends: gate before anything is shared, then diff, cancel, sign-in limits, delete.
3. Security hardening and the listing material come before the first public release, after the code they describe exists.
4. The rest follows the plan's phases (v0.4, v0.5, v1.0), cheapest and most-used first.

## Priority list

| # | Spec | Source | Release | Group | Needs before it can be built |
| :-- | :-- | :-- | :-- | :-- | :-- |
| 001 | [Marketplace readiness](001-marketplace-readiness/spec.md) | Checklist | v0.3 | A | Owner decisions: publisher ID, licence, final name, where to publish |
| 002 | [Transport release gate and live test](002-transport-release-gate/spec.md) | Feature 12 | v0.3 | B | Gate: nothing. Live test: SAP approval, disposable BSP and package |
| 003 | [Local vs. SAP diff viewer](003-sap-diff-viewer/spec.md) | Feature 1 | v0.3 | C | Nothing |
| 004 | [Safe cancel during deployment](004-safe-cancel/spec.md) | Feature 13 | v0.3 | B | Nothing |
| 005 | [Proxy check and clear sign-in limits](005-proxy-and-sign-in-limits/spec.md) | Feature 14 | v0.3 | D | Messages: nothing. Proxy cases: a manual test on a corporate network |
| 006 | [Security hardening](006-security-hardening/spec.md) | Checklist, `SECURITY.md`, audit | v0.3 | A | The security audit (runs after the build step) |
| 007 | [Listing material and demo videos](007-listing-and-demo-media/spec.md) | Checklist | v0.3 | A | 001 and the features being shown |
| 008 | [Opt-in deletion of old SAP files](008-orphan-delete/spec.md) | Feature 3 | v0.3 if approved | B | Decision change (deletion is "never used" today) and a live test of `DELETE` |
| 009 | [Pull files from SAP](009-pull-file-from-sap/spec.md) | Feature 2 | v0.3 | C | 003 |
| 010 | [Fast inventory](010-fast-inventory/spec.md) | Feature 8 | v0.4 | E | Nothing |
| 011 | [Local change badge and Explorer actions](011-dirty-file-badge/spec.md) | Feature 9 | v0.4 | E | Nothing |
| 012 | [Shareable project config](012-shareable-project-config/spec.md) | Feature 10 | v0.4 | F | Nothing |
| 013 | [App index and Launchpad launch](013-app-index-and-flp-launch/spec.md) | Feature 4 | v0.3 or v0.4 | F | Launch links: nothing. App index call: a live check |
| 014 | [TypeScript and dist build mode](014-dist-build-mode/spec.md) | Feature 5 | v0.5 | F | 012 |
| 015 | [Reverse-proxy base paths and logon language](015-base-path-and-language/spec.md) | Feature 7 | v0.5 | D | Nothing |
| 016 | [Enterprise sign-in](016-enterprise-sign-in/spec.md) | Feature 6 | v0.5 to v1.0 | D | A real system per sign-in method, and a security review |
| 017 | [Transport inspector view](017-transport-inspector/spec.md) | Feature 11 | v1.0 | G | 002 live test |
| 018 | [GA polish](018-ga-polish/spec.md) | Codex suggestions, Phase 4 | v1.0 | G | Supported SAP releases decided |

## Groups

The factory builds one group after another, in this order. Inside a group, jobs that touch different files run side by side.

| Group | Theme | Specs | Why they belong together |
| :-- | :-- | :-- | :-- |
| A | Release readiness | 001, 006, 007 | What a stranger sees and trusts before installing: identity, licence, listing, security |
| B | Safe deployment | 002, 004, 008 | Everything that changes or stops a write on SAP |
| C | Review and sync | 003, 009 | Seeing what differs on SAP and bringing it into the project |
| D | Connectivity and sign-in | 005, 015, 016 | Reaching SAP on corporate networks |
| E | Speed and feedback | 010, 011 | Faster previews and knowing when there is something to deploy |
| F | Project setup and launch | 012, 013, 014 | Config in the repository, modern builds, opening the app afterwards |
| G | Transports and GA | 017, 018 | Transport visibility and the checks left before 1.0 |

Build order of the groups: B and C first (the gate makes every later build safe to share, and the diff helps judge conflicts), then D, A, E, F, G. Group A's code job (001) can start at any time; 006 waits for the audit and 007 for the demo recording.

## Not planned

From `FEATURE-PLAN.md` section 5, recorded so they are not raised again: rollback, CI or headless mode (not planned for v1.0); preview export, searchable history, branch and environment profiles, build reproducibility, multi-window SAP-backed locking (later).

## Open decisions

These block the specs named. They are the owner's to make.

- Publisher ID, licence, final display name, Marketplace or Open VSX or both (001)
- Who approves the transport test, and which BSP, package and user may be used (002)
- Ship the first public release limited to `$TMP`, or wait for the transport test (002)
- Is remote deletion allowed at all (008)
- Which SAP releases will be listed as supported (018)
- Which SSO method the first users need (016)
