## Red run on 034
- `test/core.test.cjs` 1 of 4 new cases (drift), `test/flow.test.cjs` 1, `test/live.test.cjs` 1. The other three core cases pin what already held.
- `test/parallel.test.cjs`: the eight failure cases passed at once: reads at 6 already fail as at 1. They stay as guards.

## SAP changes
- No request added: the final check already read everything.

## Not run
- Any real SAP system; the full benchmark matrix.
