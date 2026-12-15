# Demo clips

Short silent clips for the listing page, one per feature. All were recorded in **Simulation** with the sample project `samples/fdm-dummy`, in a browser-hosted editor (code-server). No SAP system is shown or was used; the names in the clips (`ZTRAVEL_APP`, `$TMP`) are sample values.

| Clip                                     | Length | Shows                                                                                              |
| ---------------------------------------- | ------ | -------------------------------------------------------------------------------------------------- |
| `preview-before-you-deploy.gif` / `.mp4` | 26 s   | Choose Simulation, source files, `$TMP` and a new BSP application; the preview lists the 12 files. |
| `deploy-and-verify.gif` / `.mp4`         | 9 s    | One confirmation; ends on "Deployed and verified 12 files".                                        |
| `only-what-changed.gif` / `.mp4`         | 14 s   | After a deployment, edit one file; the preview lists the 2 files that differ and 10 unchanged.     |
| `compare-with-sap.gif` / `.mp4`          | 10 s   | Open a changed file next to its copy on the (simulated) system.                                    |
| `01-first-run-simulation.mp4`            | 44 s   | The whole first take: the first two clips in one piece.                                            |
| `02-deploy-only-what-changed.mp4`        | 45 s   | The whole second take: the last two clips, then the deployment of the 2 files.                     |

The `.gif` files are the inline clips for the README (960 pixels wide, 8 frames a second) and ship in the VSIX. The `.mp4` files are the same recordings at 1920×1080 for sites that play video. The feature clips are cut from the two takes; `films/clips.json` says which steps of a take make which clip.

## Record them again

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
- Only Simulation can be recorded this way. A clip of a real system would need a system that may be shown publicly.
