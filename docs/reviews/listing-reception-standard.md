# Listing reception standard

A review standard for the Elephant-Goldfish Model review loop (`google/elephant-goldfish-model`, custom standard by path). It defines the quality bar for the documents a developer reads before installing Fiori Deploy Manager: `README.md` (which is the marketplace listing), `USER-GUIDE.md`, `TROUBLESHOOTING.md` and `CHANGELOG.md`.

## Core principle

The documents pass if an SAP Fiori or UI5 developer who has never heard of this extension can decide, from the listing alone and within a few minutes, whether it fits their system, what it will do to that system, and whether to trust it. Every claim must be true to the code and to the recorded evidence, and every limit must be found before it is hit.

Review as that developer. You have used SAP's own tooling (the Fiori tools deployment, `nwabap-ui5uploader`, or the SE80 upload report) and you are deciding whether to switch or to add this one.

## 0. Prerequisite: can the reader tell what this is

- Within the first screen the reader must learn what the extension does, to which kind of system, and what state it is in (released, preview, internal).
- If the reader cannot say in one sentence why they would use this instead of the tooling they have, the review fails with that as a blocker.

## 1. Fit: is this for my system

- Requirements are stated and checkable: editor version, SAP release or component level, services that must be active, authorisations the user needs.
- Supported and unsupported sign-in methods, networks (proxy, VPN) and package types are named before the setup steps, not after.
- What has been run against a real system is separated from what is covered by tests against mock servers or a simulation only. A reader must be able to tell which features they would be the first to try on a real system.

## 2. Trust: what will it do to my system and my machine

- The reader learns exactly what is written to SAP, when, after which confirmation, and what is never done (deletion, transport release).
- The reader learns where credentials are stored, what is logged, and what leaves the machine.
- Publisher, licence, source location, how to report a problem and how to report a security problem are present. Missing or placeholder values are blockers for a public listing.
- The relationship to SAP is stated plainly (not an SAP product).

## 3. First ten minutes

- A new user can go from install to a first safe result (a preview or a simulated run) by following the steps in order, without a real system and without reading another file.
- Each step names the command as it appears in the editor.
- The first thing that can go wrong at each step has a pointer to the fix.

## 4. Honesty and tone

- No claim exceeds the evidence. Words such as "safe", "verified", "fast" and "supports" are checked against the code and the evidence the documents cite.
- Limits and known gaps are stated as plainly as features. A limit that is disclosed is not a finding; a limit that a reader would hit without warning is.
- No internal vocabulary: job numbers, spec numbers, names of internal documents that do not ship, or history of how the project was built have no place in the listing.
- The amount of caution is proportionate. Flag text so hedged that a reader cannot tell whether a feature works at all.

## 5. Comparison and reason to adopt

- The listing says what this extension does that the common alternatives do not, and what they do that this one does not. A reader should not have to install it to find out that it lacks something they rely on.

## 6. Shape of a listing

- The order follows the reader's questions: what, why, does it fit, how to start, how it behaves, limits, support.
- Length and density suit a marketplace page; reference detail lives in the guides it links to, and every link resolves to something that ships.
- There is at least a description of what the reader will see (screens or clips, or a statement that they follow).

## Severity

- Blocker: a reader would be misled about what the extension does to an SAP system or to their machine, could not tell whether it fits, or would stop at the listing for lack of a basic trust signal.
- Major: a reader would probably give up or misjudge a limit, but nothing is misstated.
- Nit: wording, order, polish.
