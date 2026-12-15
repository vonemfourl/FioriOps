# Demo clips

Short silent clips for the listing page. Both were recorded in **Simulation** with the sample project `samples/fdm-dummy`, in a browser-hosted editor (code-server). No SAP system is shown or was used; the names in the clips (`ZTRAVEL_APP`, `$TMP`) are sample values.

| Clip                                       | Shows                                                                                                                                                            |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `01-first-run-simulation.gif` / `.mp4`     | First run: choose Simulation, source files, `$TMP` and a new BSP application; the preview lists the 12 files; one confirmation; ends on "Deployed 12 files".     |
| `02-deploy-only-what-changed.gif` / `.mp4` | After a first deployment (cut out of the clip): edit one file, preview lists the 2 files that differ, compare the file with its copy on SAP, deploy the 2 files. |

The `.gif` files are the inline clips for the README (960 pixels wide, 8 frames a second). The `.mp4` files are the same recordings at 1920×1080 for sites that play video.

## Record them again

The clips are made with the product-demo-agent-toolkit (`@chapterdev/product-demo-agent-toolkit`). `films/*.film.json` hold the steps of each clip, `films/look.json` the look (no sound, no music), `settings.json` the editor settings.

```sh
npm ci --ignore-scripts
npx -y @chapterdev/product-demo-agent-toolkit setup   # once: installs the command
product-demo-agent-toolkit init                       # once: browser and ffmpeg
CODE_SERVER=/path/to/code-server bash docs/demo/record.sh
```

`record.sh` packages the extension, starts code-server with a fresh copy of the sample project for every run, rehearses and shoots each film, cuts the `.mp4` and converts it to the `.gif`. One clip takes several minutes. To record one clip only, name it: `bash docs/demo/record.sh 02-deploy-only-what-changed`.

Notes for whoever changes a film:

- The editor keeps the extension's Simulation data in the browser, so every recording starts without history. The second film therefore deploys once at its start; those steps carry `"cut": true` and are not in the clip.
- `__WS__` in a film stands for the folder of the sample project; `record.sh` fills it in.
- After a change to a view or a message, rehearse first (`product-demo-agent-toolkit rehearse <id>`) and look at the stills.
- Only Simulation can be recorded this way. A clip of a real system would need a system that may be shown publicly.
