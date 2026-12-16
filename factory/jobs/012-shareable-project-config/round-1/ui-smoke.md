RESULT: PASS

Run by the orchestrator on bca6afb: the packaged VSIX in code-server 4.150.0 (browser), driven with Playwright, Simulation target, sample `samples/fdm-dummy` copied as `travel-app`.

1. With `fdm.config.json` = `{"bsp":"zfiori_travel","package":"$TMP","description":"Travel Expense Approval"}`: the package list shows `$TMP` first with "from fdm.config.json"; the BSP list shows "New BSP · ZFIORI_TRAVEL from fdm.config.json"; the name box reads "… Proposed by fdm.config.json" and is prefilled with ZFIORI_TRAVEL; the description box is prefilled with "Travel Expense Approval". Every prompt still appeared and was answered with Enter. The preview shows "12 files to deploy · ZFIORI_TRAVEL on simulation", and the confirmation "Run the simulated deployment? Full deployment · ZFIORI_TRAVEL on simulation · $TMP" still appears before anything is uploaded.
2. With a file holding `"Password": "SENTINEL-9431"`: the preview stops with "Credentials must not be placed in fdm.config.json; use Add SAP Connection (SecretStorage)"; the value appears in no notification and in no file of the editor's user data folder (logs and state searched).
3. Without `fdm.config.json`: preview, deploy, cancel at 4 of 12 and Continue Deployment behave as before the job.

Not covered: the connection proposal by `client` and the live prompts (no saved connection and no SAP system here), the changed-file path after a remembered selection, a desktop VS Code.
