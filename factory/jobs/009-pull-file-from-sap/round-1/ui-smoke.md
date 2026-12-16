RESULT: PASS

Run by the orchestrator on 8d27db5: the packaged VSIX in code-server 4.150.0 (browser), driven with Playwright, Simulation target, sample `samples/fdm-dummy` copied as `travel-app`.

1. Deployed 12 files, then deleted `webapp/i18n/i18n_de.properties` locally and ran Preview: the file is listed under "Kept on SAP (1)".
2. Right-click on the row: the menu holds "Compare with SAP" and "Pull File from SAP".
3. Confirmation: "Pull i18n/i18n_de.properties from simulated SAP? … Nothing on SAP is changed. 1 file will be created:" followed by the full local path. Cancel: the file does not exist afterwards.
4. Again, Continue: the file exists with the same bytes as before the deletion, no temporary file is left in the folder, the message reads "Pulled 1 file from ZTRAVEL_APP in Simulation into travel-app. Nothing on SAP was changed.", and the new preview shows "Up to date", "Unchanged (11)".

Not covered: a conflict row and "Pull All Conflicting Files from SAP" (the simulated SAP cannot be changed from outside the extension), a desktop VS Code, Windows, any SAP system.
