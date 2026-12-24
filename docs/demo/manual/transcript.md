# Deploy a Fiori app with Maya

[Return to the video manual](README.md)

## 00:00 · Getting started

**00:00** In this guide, we'll deploy a purchase orders app, resolve a competing edit and recover an earlier version.

**00:08** Open a trusted UI5 project in desktop VS Code. Select the infinity icon to see applications, connections and changes.

**00:17** Open the Command Palette and run Try the Interactive Demo. The sample uses Simulation and needs no credentials.

## 00:26 · Simulation

**00:26** I'm Maya. I work on a purchase order app. Today, I'm changing one message, and I'm using FioriOps in Simulation.

**00:36** I'll deploy all seven files once. That gives me a starting point for comparing my next change.

**00:45** Right now, the message says, Orders, three. I'd like it to read, three purchase orders. I'll change that line and save.

**00:55** A click on the app shows me exactly what changed. One controller, plus the regenerated preload.

**01:02** Those are the only two files I'll send. The other five stay where they are. Now I'll confirm and check the result.

**01:12** Let's bring in a teammate. I'll use the demo command to simulate another developer editing this same controller.

**01:20** Meanwhile, I need to add the word open. I save, click the app again, and this time, deployment is blocked.

**01:30** Before I overwrite anything, I'll open the controller and compare both versions side by side.

**01:36** On the left, my teammate added a refresh message. On the right, there's my wording change. We need both.

**01:44** My change is just one word, so I'll pull their controller. I check the filename before confirming, because this replaces my local copy.

**01:55** There's the new refresh message. Now I can put open back into the count, and save both changes together.

**02:03** I'll preview again. The conflict is gone, and the upload includes my updated controller and its preload.

**02:11** I confirm the two files. FioriOps reads them back, and the verified run appears in History.

**02:21** One last check. There's nothing left to upload. You can follow these steps yourself with Try the Interactive Demo.

## 02:29 · SAP connections

**02:29** Choose Add SAP Connection. Give each system a distinct name so you can recognize the destination before writing.

**02:37** Enter the HTTPS origin and port your administrator provided. Leave off the application path and trailing slash.

**02:46** Enter the three-digit client you log on to. The optional system ID helps you recognize this connection.

**02:54** Use your SAP user name and retain the default timeout unless your network needs more time.

**03:01** If your system uses a private certificate authority, provide its approved root certificate in PEM format.

**03:08** Enter your password in the masked field. FioriOps keeps it in VS Code secret storage, outside your project.

**03:16** Select the saved connection and test it. Successful sign-in alone cannot prove you can upload files.

**03:23** Manage SAP Connections lets you switch the default, edit a system, reauthenticate, refresh capabilities or remove it.

## 03:33 · Source, build and BSP

**03:33** For a local project, click its application row to preview. Choose your development connection or practice in Simulation.

**03:41** Choose webapp for source files. For TypeScript, choose build output and check what your project's UI5 build produces.

**03:49** Choose an existing BSP to update it. Only select New BSP when you intend to create a new application.

**03:58** Review the BSP name, even when FioriOps suggests one from deployment settings. Here we'll create ZAPP.

**04:06** Choose a transportable package for shared work. The local package, dollar TMP, skips transport selection.

**04:15** Preview lists the source, manifest and generated preload. Check the target and expand each group before deploying.

**04:23** Readiness shows applicable checks. Expand it to distinguish a confirmed result from an action that happens at deployment.

## 04:31 · Transport and deployment

**04:31** Choose a modifiable request or enter a number. Check the owner and destination before you proceed.

**04:38** If you need a separate workbench request, choose Create new transport request and enter a meaningful description.

**04:46** Creating a request is a separate operation. Cancelling the later upload does not undo this step.

**04:53** Check the client, BSP, package and request again. Full deployment can replace existing files. Confirm only after review.

**05:02** History now shows three verified files. FioriOps read them back. You'll still need to verify the transport and running app.

**05:11** When available, open index.html or a configured Launchpad intent. Debug Sources helps investigate stale bundles.

**05:21** Search by name or description, or enter a BSP directly. Import into a new folder to preserve your existing work.

## 05:30 · Incremental deployment

**05:30** We added a title to Component.js. The pencil shows a local edit. Preview again to compare with the server.

**05:39** One edit changed two files. The generated preload must travel with the source so UI5 loads the same version.

**05:48** Click a file to compare it. Open Local File takes you to the editable source instead of the comparison.

**05:57** SAP is on the left. The local copy is on the right. Check the added title along with any formatting differences.

**06:06** The previous write is timestamped. A different request owner warrants review. Check your task before confirming.

## 06:14 · Recovery snapshots

**06:14** Click Recovery to keep encrypted copies of files about to be overwritten. Check your organization's storage policy first.

**06:22** Choose a storage quota and retention period. New files have no previous content to restore.

**06:29** Check the storage folder. If a required snapshot cannot be saved, deployment stops before file uploads begin.

**06:37** Recovery now shows two files to back up. The same preview updates without downloading the application again.

**06:45** Run Deploy Changed Files. On Windows and Linux the default shortcut is Control, Alt, Shift and D.

**06:54** Review the remembered target, two changed files, transport and recovery setting. Use Compare if you need another look.

**07:02** The latest run verified two files. The unchanged manifest stayed out of the upload.

## 07:09 · Transport checks

**07:09** Check BSP Transport Lock shows the package, request and reported owner. FioriOps never releases the request.

**07:17** Refresh Transports to ask SAP for requests. Here that list is unavailable. Deployment history still shows the request we used.

**07:26** Right-click the request to inspect objects, copy its number or filter deployment history. Verify incomplete evidence in SE09 or SE10.

**07:37** An unknown result means the service could not confirm the object. Check the request and its tasks directly in SAP.

## 07:46 · Health and diagnostics

**07:46** Check Application Health is read-only. Choose a project for a local comparison or check only the BSP on SAP.

**07:55** Our repository matches, but served content and index status are unknown. Check the preload, application URL and Launchpad cache separately.

**08:05** Run SAP Diagnostics to identify available services. Review system and user information before sharing a report.

## 08:14 · Resolve competing edits

**08:14** Now a teammate and I changed the same title. FioriOps blocks deployment until we decide which version to use.

**08:23** My teammate chose Pending orders. My version says Priority orders. Review the difference before choosing a side.

**08:31** Pull File replaces the selected local file after confirmation. Save your work first. You can also pull several conflicts together.

**08:40** Enable Keep Common Versions before changes diverge. With a saved base, Merge with SAP opens a three-way draft.

**08:49** Remove conflict markers, save and accept the merge result to update your local file. Here we'll discard the draft.

**08:58** Choose Keep Local to preserve the local change without pulling. The Conflicts group also offers Keep All Local Versions.

**09:07** Keeping local records a decision. It sends nothing. Preview again to rebuild the preload and recheck the server.

**09:15** The confirmation names the overwrite. Check the current SAP version and transport before deploying your choice.

**09:22** The new upload is verified. Any later conflicting change requires a fresh review.

## 09:28 · History and restore

**09:28** Right-click a History entry to compare versions when copies are available, export a redacted report or restore earlier files.

**09:37** Restore checks for intervening changes. Review the proposed files and transport. This creates a new deployment.

**09:45** The restored files were verified. Your local code remains unchanged. New files and transport records are never rolled back.

## 09:54 · Selected files and pull

**09:54** When two source files have changed, right-click Upload and choose Preview Selected Files.

**10:00** Select the finished work. Unselected files need matching versions from Git or stored copies. Test dependencies before deploying.

**10:09** In a separate conflict, we'll take SAP's version. Check that the confirmation lists only the file you want to replace.

**10:18** Component.js now says All orders. Formatter.js is still pending. Run Preview again when you're ready to rebuild.

**10:26** Manage Stored Common Versions controls merge copies. They're separate from the recovery snapshots used by Restore.

**10:33** If only the generated preload differs on SAP, review the replacement action. It rebuilds and asks before overwriting.

## 10:42 · Troubleshooting

**10:42** After a cancellation or interruption, use Continue Deployment. It checks the original request and compares current files before retrying.

**10:51** Use SAP Version as Baseline records agreement without uploading. It requires matching content. Resolve differences first.

**11:00** Open the FioriOps log for the current operation, or show deployment history as JSON for a record of previous runs.

**11:09** Start Fresh forgets remembered destinations. Read the options carefully before clearing Simulation data.

**11:16** Refresh reloads the views. Use Refresh Changes on a preview to compare the same application with SAP again.

**11:24** Review the destination, compare changes and plan recovery. After deployment, verify the files, transport and running application.
