# FioriOps video guide

Follow a purchase orders project through FioriOps 1.0.0 in desktop VS Code. The training connection uses the repository's [loopback SAP mock](../../test/fake-sap.cjs). All systems, requests and users in the examples are fictitious. These recordings illustrate the UI. They do not establish compatibility with a particular SAP release.

## Complete walkthrough

[Watch or download the 1080p guide](https://raw.githubusercontent.com/vonemfourl/FioriOps/main/docs/demo/FioriOps-guide.mp4) · [Subtitles](guide.srt) · [Narration](narration.txt) · [YouTube chapters](chapters.txt)

This 9 minute 26 second silent guide uses 71 captioned editor captures. It demonstrates the central workflow, including preview, first and repeat deployments, recovery, comparison, conflict resolution and pulling one file. Some features are explained at their menu or confirmation, including operations that need another SAP service. The [written user guide](../USER-GUIDE.md) covers prerequisites and alternatives.

| Start | Topic                                                           |
| ----- | --------------------------------------------------------------- |
| 00:00 | Try the built-in Simulation                                     |
| 00:48 | Add, test and manage connections, import a BSP                  |
| 01:58 | Preview source or build output, check the destination           |
| 02:53 | Choose or create a transport and verify the deployment          |
| 03:39 | Compare files, enable recovery and deploy selected changes      |
| 05:30 | Compare competing edits, inspect a merge draft or keep local    |
| 06:43 | Review history, restore previous content and pull a single file |
| 07:32 | Check transport evidence, application health and the preload    |
| 08:39 | Resume an interrupted deployment, review logs and reset choices |

## Optional ElevenLabs narration

Copy `FioriOps-guide.mp4`, `guide.json` and `narrate.mjs` into a private working folder outside the extension. Use Node.js 24 with FFmpeg and ffprobe on your PATH. Run these commands from that folder.

```sh
npm install --ignore-scripts --no-save @chapterdev/product-demo-agent-toolkit@0.4.0
node narrate.mjs --check
```

The offline check renders three short slides with a silent audio track. To narrate, set `ELEVENLABS_API_KEY` privately in your environment. Optionally set `ELEVENLABS_VOICE_ID` to a voice available in your account. The default is Jessica. The following command sends the scripted text to ElevenLabs and uses paid credits. The toolkit can cache generated audio locally. Keep keys out of project files and source control.

```sh
node narrate.mjs --speak
```

Use `guide-narrated/guide.mp4`, `guide-narrated/guide.srt` and `guide-narrated/chapters.txt` together. Each captured screen stays up until its narration finishes. Review the timing and pronunciation before publishing. The six short clips remain silent.

## Six silent walkthroughs

| Video                                                          | Watch for                                                                                          |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [Add and test a connection](add-sap-connection.mp4)            | Enter the HTTPS origin, client and SAP identity. Use your corporate root certificate if needed.    |
| [Preview a deployment](preview-before-you-deploy.mp4)          | Choose source or build output. Check the BSP, package, file list and Readiness.                    |
| [Deploy and verify](deploy-and-verify.mp4)                     | Check the destination and request before confirming. Readback verifies the uploaded files.         |
| [Deploy only what changed](only-what-changed.mp4)              | One source change also updates the generated preload.                                              |
| [Compare with SAP](compare-with-sap.mp4)                       | Read SAP on the left and the local version on the right.                                           |
| [Deploy with a transport](deploy-into-a-transport-request.mp4) | Confirm creation separately and check the lock. Verify the objects in SE09 or SE10 before release. |

For hands-on practice without credentials, run **FioriOps: Try the Interactive Demo**. It uses the built-in Simulation. For setup, keyboard commands, troubleshooting and recovery, see the [user guide](../USER-GUIDE.md).

## Recording notes

The 1.0.0 recordings use the packaged extension from revision `e5e6525`, VS Code 1.151.1, a disposable profile, the freestyle test project and a local HTTPS fixture. They are edited sequences of actual editor captures with instructional captions. They omit idle time. The product-demo-agent-toolkit 0.4.0 timeline API prepares the desktop frames. Sharp renders the step captions and FFmpeg encodes H.264 without sound. The Marketplace README references the GIFs over HTTPS so the videos do not increase the extension download.

The older `record.sh`, `films/` and `settings.json` target the 0.3.x code-server Simulation interface. Running them against the current listing could replace the new recordings. Use a disposable checkout for historical reproductions.
