RESULT: PASS

Run by the orchestrator on 23a4655: the packaged VSIX in code-server 4.150.0 (browser), Playwright, Simulation target.

- Deploy, cancel at 4 of 12, Continue Deployment: confirmation and "Deployed and verified 8 files" as before; notifications now pass through `guard()` from the engine and render unchanged.
- Pull a file listed under Kept on SAP: Cancel writes nothing; Continue recreates the file with the same bytes; "Pulled 1 file … Nothing on SAP was changed."

Not covered: import, a refused name in the editor, a desktop VS Code, Windows, macOS, any SAP system.
