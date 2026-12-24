# FioriOps video manual · Deploy a Fiori app with Maya

[Play the narrated video](https://raw.githubusercontent.com/vonemfourl/FioriOps/demo/maya-user-manual/docs/demo/manual/FioriOps.mp4) · [Transcript](transcript.md) · [English subtitles](manual.srt) · [YouTube chapters](chapters.txt) · [Detailed user guide](../../USER-GUIDE.md)

Maya needs to change the wording on a purchase order screen. A teammate edits the same file. Follow her from the first preview through deciding what to keep, verifying the deployment and getting the previous version back.

The opening exercise uses **Simulation**. The connection and transport lessons use the FioriOps test server with fictional data in desktop VS Code. The URLs, package and request belong to the exercise. Use your own approved development system for real work. The recordings are edited for time.

## Follow along

| Start | What to try                                                                                                                   | What to check                                                                                                                          |
| ----- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 00:00 | Install `keivi.fioriops` and open a trusted UI5 workspace. Select the infinity icon.                                          | Press F1 and type FioriOps to find commands. Context actions appear on specific rows.                                                  |
| 00:26 | Run Try the Interactive Demo. Deploy once, change the count message, then simulate a teammate's change.                       | Compare both messages. Save a copy of your work before pulling. After deployment, preview again to check for remaining changes.        |
| 02:29 | Add a development connection and test it. Use Manage SAP Connections to edit or reauthenticate.                               | Check the HTTPS origin, client and user. A successful login leaves write access unproven until a write succeeds.                       |
| 03:33 | Preview a local project. Choose source or built output, then the BSP and package.                                             | Choose Existing BSP for updates. Review Readiness, exclusions, generated files and anything retained on SAP.                           |
| 04:31 | Select a suitable request, check its owner and confirm. For an existing BSP without local source, use Import in a new folder. | Wait for readback. Open the running app separately when a URL or Launchpad intent is available.                                        |
| 05:30 | Edit Component.js and compare the preview with SAP.                                                                           | A source edit can regenerate Component-preload.js. The diff shows SAP on the left and local on the right.                              |
| 06:14 | Enable Recovery with permission to store copies. Review the folder, quota and retention. Deploy Changed Files.                | The two uploads are the source and preload. An unchanged manifest stays out.                                                           |
| 07:09 | Check the BSP lock, refresh Transports and inspect the request.                                                               | History can identify a request even when SAP cannot list it. Confirm uncertain evidence in SE09 or SE10, including tasks.              |
| 07:46 | Run Check Application Health and select the last verified state.                                                              | Check the repository, served resources and index independently. Review diagnostic reports before sharing.                              |
| 08:14 | Compare Pending orders with Priority orders. Review the merge draft, then try Keep Local.                                     | Keeping local sends nothing. Preview, check the overwrite and explicitly confirm deployment.                                           |
| 09:28 | Choose the deployment in History that overwrote the desired files. Review the proposed restore.                               | Check for newer SAP edits and the transport. Restore creates a new verified run. Local source, new files and transport records remain. |
| 09:54 | Preview selected source files. In a separate conflict, pull just Component.js.                                                | Check that the title is All orders and Formatter.js is still pending. Preview when ready to rebuild.                                   |
| 10:42 | Find Continue Deployment, baseline, logs, reset and refresh tools.                                                            | After interruption inspect what reached SAP before retrying. Review every reset option.                                                |

## My teammate changed the same file. What do I do?

First save a separate copy or commit your work. Open **Changes to Deploy** and compare the exact file. Check the system, client and BSP before making a choice.

- **I want my version.** Right-click the conflicting source file and choose **Keep Local Version (Overwrite SAP)**. Confirm the version you reviewed. This records a decision for that file. Preview again, inspect the regenerated preload and confirm the upload. Recheck if SAP changed again. A full upload overwrites other files too.
- **I want their version.** Choose **Pull File from SAP** and verify the filename before confirming. This replaces that local file. Check other pending edits, then preview when ready. The group action affects multiple files.
- **We need both edits.** Enable `fdm.keepCommonVersions` before the versions diverge, subject to your storage policy. When a common copy exists for an eligible text file, open **Merge with SAP…**, edit the draft, remove markers, save and choose **Accept Merge Result**. This changes your local file. Test, preview and deploy separately. **Discard Merge Draft** drops the draft. If a base is missing, compare side by side and combine the changes manually.
- **Only the preload differs.** Review the generated file action. Rebuild it from the intended source and review the replacement before confirming. Never edit the bundle by hand.

Common versions support merging. Recovery snapshots preserve overwritten server files for a later restore. Each needs separate setup. Neither replaces source control.

## What does “verified” cover?

Readback checks the uploaded files. A successful write is evidence for that run. Permissions and locks can change. A working Launchpad tile, current application index and complete transport object list each need their own evidence. When the health report says **Unknown**, use the next check in that section. For a stale app compare the direct URL with Launchpad, inspect the loaded preload, then ask Basis about the index if needed.

See [SAP setup](../../SAP-CONFIGURATION-GUIDE.md), [troubleshooting](../../TROUBLESHOOTING.md) and [project settings](../../USER-GUIDE.md#project-settings-fdmconfigjson) for environment-specific steps.

## Command reference · FioriOps 1.0.0

Times point to the related lesson. Maya demonstrates the primary workflow and explains alternatives. Some actions, including bulk replacements, are reference options only.

| Lesson | Command                                  | When to use it                                                                                            |
| ------ | ---------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 00:26  | Try the Interactive Demo                 | Open a practice workspace without credentials.                                                            |
| 00:26  | Demo: Simulate a Teammate's Change       | Introduce a competing edit in the sample and preview the result.                                          |
| 00:26  | Demo: Reset the Sample                   | Restart the exercise. Save anything you want to keep first.                                               |
| 02:29  | Add SAP Connection                       | Save a named development system and client.                                                               |
| 02:29  | Test SAP Connection                      | Check authentication and connectivity before the first preview.                                           |
| 02:29  | Manage SAP Connections                   | Change the default, update credentials, refresh capabilities or remove an entry.                          |
| 03:33  | Deploy…                                  | Choose the project, destination and mode again when remembered choices are unsuitable.                    |
| 03:33  | Preview Deployment                       | Inspect planned writes before committing to a target.                                                     |
| 04:31  | Deploy All Files (Full)                  | Send the entire deployable set, including unchanged files. Review conflicts first.                        |
| 04:31  | Import BSP Application from SAP          | Search by name or description and import into a fresh folder.                                             |
| 05:30  | Compare with SAP                         | Review the server and local copies side by side.                                                          |
| 05:30  | Open Local File                          | Edit the actual source instead of the read-only comparison.                                               |
| 06:14  | Configure Recovery Snapshots             | Opt in before overwriting files and choose retention and disk limits.                                     |
| 06:14  | Deploy Changed Files (Incremental)       | Send changed files and necessary generated artifacts after checking the summary.                          |
| 07:09  | Check BSP Transport Lock                 | Check the BSP package and reported lock without releasing anything.                                       |
| 07:09  | Refresh Transport Requests               | Ask the system for available modifiable requests.                                                         |
| 07:09  | Inspect Objects                          | Check the BSP evidence on a request and confirm gaps with Basis.                                          |
| 07:09  | Copy Request Number                      | Copy the identifier for a handoff or SAP lookup.                                                          |
| 07:09  | View Deployment History                  | Filter local activity to the chosen request.                                                              |
| 07:46  | Check Application Health (Read-Only)     | Compare repository evidence with the last verified deployment or inspect SAP alone.                       |
| 07:46  | Run SAP Diagnostics (Read-Only)          | Check available services and discuss missing capabilities with Basis.                                     |
| 08:14  | Merge with SAP…                          | Open a three-way draft using an eligible stored common version.                                           |
| 08:14  | Accept Merge Result                      | Save a resolved draft and apply it locally. Deploy in a separate step.                                    |
| 08:14  | Discard Merge Draft                      | Remove the draft and keep your original source.                                                           |
| 08:14  | Keep Local Version (Overwrite SAP)       | Keep one edited source and review the planned overwrite in a fresh preview.                               |
| 08:14  | Keep All Local Versions (Overwrite SAP)  | Apply the local decision to eligible conflicts together. Check each file first.                           |
| 09:28  | Export Deployment Report                 | Save a redacted deployment record and check it before distribution.                                       |
| 09:28  | Compare Versions                         | Inspect saved differences when the required versions are available.                                       |
| 09:28  | Restore Previous Version                 | Preview a new deployment using the copies from before the selected run.                                   |
| 09:54  | Preview Selected Files…                  | Choose ready files under Upload. Verify that excluded changes can be reconstructed and test dependencies. |
| 09:54  | Pull File from SAP                       | Replace the selected local file with the reviewed SAP version.                                            |
| 09:54  | Pull All Conflicting Files from SAP      | Review the entire list before replacing multiple local files.                                             |
| 09:54  | Manage Stored Common Versions…           | Review or clear saved merge bases independently of recovery snapshots.                                    |
| 09:54  | Regenerate and Replace Preload on SAP…   | Review the generated bundle replacement when it alone conflicts.                                          |
| 10:42  | Continue Deployment                      | Retry an interrupted run against its original request after inspecting partial writes.                    |
| 10:42  | Use SAP Version as Baseline (No Upload)  | Establish a starting point only when local and remote content agree.                                      |
| 10:42  | Show FioriOps Log                        | Inspect current operation details and errors.                                                             |
| 10:42  | Show Deployment History as JSON          | Review structured records locally. Check sensitive fields before sharing.                                 |
| 10:42  | Start Fresh (Forget Remembered Choices)… | Forget saved targets. Read the separate Simulation cleanup option carefully.                              |
| 10:42  | Refresh                                  | Reload sidebar views. Use Refresh Changes for a fresh comparison.                                         |
| 10:42  | Refresh Changes                          | Compare the active preview with the target again.                                                         |
