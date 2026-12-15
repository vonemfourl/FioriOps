SMOKE: PASS

Browser-hosted editor (code-server), Simulation, sample project with a `ui5-deploy.yaml` as the generator writes it (name ZYAML_APP, package $TMP, description, target url and client, a credentials block with two sentinel values).

- Package list: `$TMP` first, marked "from ui5-deploy.yaml".
- BSP list: "New BSP · ZYAML_APP from ui5-deploy.yaml".
- New BSP name prompt: prefilled ZYAML_APP, "Proposed by ui5-deploy.yaml".
- Description prompt: prefilled "From the yaml file", "Proposed by ui5-deploy.yaml".
- Every prompt was still asked; the preview then showed "Deploy 12 files to ZYAML_APP on simulation · $TMP".
- The sentinel credential values were in no file of the editor's user data folder.

Not exercised: a live connection list ordered by the file's address and client, the transport prompt, a remembered choice, a retry.
