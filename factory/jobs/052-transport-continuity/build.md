## Changes

- Keep a retry on its journal request. Replace the released-request picker test with a stricter assertion that neither a picker nor an upload occurs.
- Verify the saved connection before creating a transport and at HTTP dispatch, including subsequent mutations. Preserve the partial journal and report the actual reason for interruption.
- Adopt a newer marked connection choice during the existing bounded repair window. Retire repair for unmarked or inconsistent changes.

## Evidence

The initial three regression scenarios failed against the original compiled code. All three passed after the changes, along with the released-request and between-writes scenarios. The session test checks the read-only CTS exception and refusals of writes, creation and index refresh. All observations are from a fake editor and loopback HTTPS. Real multi-window and SAP qualification remain outstanding. See the branch's checks workflow for the full gate. No independent approval or merge is recorded here.
