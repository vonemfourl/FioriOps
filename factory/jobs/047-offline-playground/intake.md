DECISION: ACCEPT
RISK: medium
SURFACES: code
RESCOPED: no

## Summary

- Build `specs/047-offline-playground/spec.md`; the recommended defaults of its open decisions. ADR `the-demo-is-known-by-its-place-and-uses-ready-made-bundles`.

## Differences from the spec

- The demo's target is the shipped one even when its `fdm.config.json` was edited: a file in the folder must not lead the demo anywhere else.
- `chooseApp()` needed no split: the demo's target is a remembered choice that is always there.
- Files selected in the preview are refused: no bundle exists for such a state.
- The tutorial opens by itself the first time the demo's window starts.
- The Transports view says that the demo uses Simulation only.
- The rules are in `src/demo.ts`, the commands in `src/playground.ts`.
- Found by the tripwire: every start read the secret storage for the clean-up of kept copies. It now asks only when a store exists.
