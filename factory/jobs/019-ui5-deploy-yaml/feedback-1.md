# Feedback after round 1 (orchestrator)

Both reviews are PASS. Round 2 closes the low findings that are cheap and touch the spec; nothing else changes.

1. Security note 1 (`src/config.ts:509`, shown at `src/extension.ts:1110`): the host from `target.url` reaches the connection list's placeholder unchecked. Accept only a hostname charset in the reader (letters, digits, `.`, `-`, optional `:port`), or pass it through `plain(host, 80)`. Add a test.
2. Security note 2 (`src/ui5deploy.ts:347-350`): a value starting with `env:` is never proposed, for `app.description` as for the other keys (spec edge case). Add a test.
3. Security note 3 (`src/config.ts:182`): `RULES.description` refuses what `FORMAT` in `src/names.ts` refuses (U+2028/2029, U+061C, zero-width, lone surrogates). Add a test. Behaviour for an ordinary description must not change.
4. Code note 6: CHANGELOG and USER-GUIDE say "Not tried in an editor". Round 1's smoke (`round-1/ui-smoke.md`) tried it in Simulation in a browser-hosted editor; say exactly that, and that a desktop editor and a live system were not tried.
5. Code note 7 (`src/extension.ts:1041`): write the "proposals read from" log line only on a run that shows a proposal.

Not in this round: address normalisation (code note 1) stays strict, as the spec says; Windows `O_NOFOLLOW` (security note 4) is recorded as a known limit.
