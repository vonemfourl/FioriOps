RESULT: PASS

Run by the orchestrator on 462d151: the packaged VSIX in code-server 4.150.0 (browser), driven with Playwright, Simulation target, sample `samples/fdm-dummy` copied as `travel-app`.

- Preview, deploy, cancel at 4 of 12, Continue Deployment: "Deployed and verified 8 files on ZTRAVEL_APP on simulation · $TMP." Simulation behaves as before the job.

Not covered: the parallel reads themselves (Simulation does not use the live filestore reader; they are covered by loopback mocks only), a desktop VS Code, any SAP system.
