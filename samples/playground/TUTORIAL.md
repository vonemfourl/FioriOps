# FioriOps demo: Purchase Orders

Deploy a small SAPUI5 application, change it, and meet a teammate's change. Everything happens in Simulation in this folder: no SAP system, no sign-in, nothing is sent anywhere.

Keep this folder in its own window. If VS Code asks, choose **Yes, I trust the authors**: FioriOps runs only in trusted folders.

## 1. Look at the application

Open the **FioriOps** view in the activity bar. **Applications** lists `zpurchase`, marked **Simulation · sample**.

## 2. Preview and deploy

1. Click `zpurchase`. **Changes to Deploy** lists every file, because nothing is deployed yet.
2. Choose **Deploy**, read the confirmation and choose **Continue**.

You see: "Deployed and verified". **History** has one entry.

## 3. Change one line

Open `webapp/controller/Main.controller.js`. Replace

```js
MessageToast.show("Orders: " + count);
```

with

```js
MessageToast.show(count + " purchase orders");
```

and save. **Changes to Deploy** shows one changed file.

## 4. Deploy only what changed

1. Run **Deploy Changed Files (Incremental)** from the Command Palette. Check the list and choose **Deploy**.
2. FioriOps uploads two files: the controller, and `Component-preload.js`, the bundle that SAPUI5 loads first.
3. Run it again: there is nothing to upload.

## 5. A teammate changes the same file

1. Run **Demo: Simulate a Teammate's Change**. In the simulated system, somebody else has now changed the controller too.
2. In your controller, replace

   ```js
   MessageToast.show(count + " purchase orders");
   ```

   with

   ```js
   MessageToast.show(count + " open purchase orders");
   ```

   and save.

3. Click `zpurchase` to preview. FioriOps reports a conflict instead of overwriting the teammate's work.

## 6. Keep both changes

1. On the conflict, choose **Compare with SAP** to see both versions.
2. Choose **Pull File from SAP**. Your file now holds the teammate's version.
3. Make the change of step 5 again in that file and save.
4. Run **Deploy Changed Files (Incremental)** and choose **Deploy**.

In your own project, **Merge with SAP** can do this for you.

## 7. Look back

1. In **History**, right-click the newest run and choose **Compare Versions**. It lists the files of the run with their checksums before and after. The content itself is kept only when recovery snapshots are on.
2. Point at the run: it says "No recovery content". In your own project, **Configure Recovery Snapshots** keeps SAP's previous files, and **Restore Previous Version** can write them back.

## What next?

- **Demo: Reset the Sample** starts the tutorial again.
- Open your own SAPUI5 project and run **Add SAP Connection**.

The demo ships ready-made bundles for exactly these edits, so it needs no UI5 tooling. For any other change, use your own project.
