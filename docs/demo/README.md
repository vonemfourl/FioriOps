# Demo clips

Silent clips of FioriOps in the editor, one feature each. All names, addresses and requests in them are made up (`sap.example.com`, `ZTRAVEL`, `DEVK9…`). They show version 0.3.x and are out of date: since 2026-12-23 they are neither in the README nor in the extension. The files stay because the published listing of 0.3.6 loads the `.gif` files from here; the `.mp4` files are the same clips in better quality.

| Clip                              | Shows                                                         |
| --------------------------------- | ------------------------------------------------------------- |
| `add-sap-connection`              | The eight boxes, and a wrong address caught while typing      |
| `preview-before-you-deploy`       | The list of files that would be uploaded                      |
| `deploy-and-verify`               | The confirmation, the upload and the readback                 |
| `only-what-changed`               | One edited file, and only that file and the preload to upload |
| `compare-with-sap`                | The local file next to the copy on SAP                        |
| `deploy-into-a-transport-request` | A new request, and a deployment that uses it                  |

## Recording tooling (Simulation, code-server on Linux)

The clips are made with the product-demo-agent-toolkit (`@chapterdev/product-demo-agent-toolkit`). `films/*.film.json` hold the steps of each clip, `films/look.json` the look (no sound, no music), `settings.json` the editor settings.

```sh
npm ci --ignore-scripts
npx -y @chapterdev/product-demo-agent-toolkit setup   # once: installs the command
product-demo-agent-toolkit init                       # once: browser and ffmpeg
CODE_SERVER=/path/to/code-server bash docs/demo/record.sh
```

`record.sh` packages the extension, starts code-server with a fresh copy of the sample project for every run, rehearses and shoots each film, cuts the whole take and then each feature clip as `.mp4`, and converts the feature clips to `.gif`. One film takes several minutes, and so does every cut. To record one film only, name it: `bash docs/demo/record.sh 02-deploy-only-what-changed`.

Notes for whoever changes a film:

- The editor keeps the extension's Simulation data in the browser, so every recording starts without history. The second film therefore deploys once at its start; those steps carry `"cut": true` and are not in the clip.
- `REUSE="<film>=<video id>"` cuts the feature clips again from a take that exists, without shooting.
- `__WS__` in a film stands for the folder of the sample project; `record.sh` fills it in.
- After a change to a view or a message, rehearse first (`product-demo-agent-toolkit rehearse <id>`) and look at the stills.
- Only Simulation can be recorded this way.
