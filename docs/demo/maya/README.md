# Maya's purchase order change

[Watch Maya’s narrated walkthrough](https://raw.githubusercontent.com/vonemfourl/FioriOps/demo/maya-purchase-orders/docs/demo/maya/Maya.mp4) · [Subtitles](Maya.srt) · [YouTube chapters](chapters.txt)

[Watch the silent screen recording](live.mp4) · [Read the voice script](story.json)

Maya is a fictional Fiori developer. She needs to update an order count without losing a teammate's refresh notification. The recording follows one run through the extension's built-in **Simulation** in desktop VS Code. No corporate system or credentials are used on screen.

| Time  | Action                                                                      |
| ----- | --------------------------------------------------------------------------- |
| 00:00 | Preview the sample and deploy its seven files                               |
| 00:19 | Reword the count in the controller, preview, and send the two changed files |
| 00:46 | Simulate a teammate editing the same file, then add “open” to the count     |
| 01:04 | Compare the two versions side by side                                       |
| 01:18 | Pull the controller and reapply the one-word change                         |
| 01:37 | Check readiness, deploy and confirm that nothing remains to upload          |

To try it in VS Code, run **FioriOps: Try the Interactive Demo** and follow the tutorial in the new window. Before pulling a file, preserve any local work you need. Pull replaces the local copy.

The source is a recorded editor session with a named pointer. The Chapter toolkit prepares the timed action tracks, and FFmpeg composites the pointer and encodes the video. The narration job uses the toolkit's ElevenLabs provider to fit each line to its scene. It copies the video stream so the original motion stays intact. The six silent Marketplace clips and longer reference guide are separate.

This branch is for review. In **Actions → Narrate FioriOps guide**, choose `demo/maya-purchase-orders` and select the full narration option to render new audio using credits. The artifact includes the video, subtitles, and chapter list. The bundled `live.mp4` is silent.
