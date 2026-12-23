# FioriOps video guide

Follow a purchase orders project through FioriOps 1.0.0 in desktop VS Code. The training connection uses the repository's [loopback SAP mock](../../test/fake-sap.cjs). All systems, requests and users in the examples are fictitious. These recordings illustrate the UI. They do not establish compatibility with a particular SAP release.

## Six silent walkthroughs

| Video | Watch for |
| --- | --- |
| [Add and test a connection](add-sap-connection.mp4) | Enter the HTTPS origin, client and SAP identity. Use your corporate root certificate if needed. |
| [Preview a deployment](preview-before-you-deploy.mp4) | Choose source or build output. Check the BSP, package, file list and Readiness. |
| [Deploy and verify](deploy-and-verify.mp4) | Check the destination and request before confirming. Readback verifies the uploaded files. |
| [Deploy only what changed](only-what-changed.mp4) | One source change also updates the generated preload. |
| [Compare with SAP](compare-with-sap.mp4) | Read SAP on the left and the local version on the right. |
| [Deploy with a transport](deploy-into-a-transport-request.mp4) | Confirm creation separately and check the lock. Verify the objects in SE09 or SE10 before release. |

For hands-on practice without credentials, run **FioriOps: Try the Interactive Demo**. It uses the built-in Simulation. For setup, keyboard commands, troubleshooting and recovery, see the [user guide](../USER-GUIDE.md).

## Recording notes

The 1.0.0 recordings use the packaged extension from revision `e5e6525`, VS Code 1.151.1, a disposable profile, the freestyle test project and a local HTTPS fixture. They are edited sequences of actual editor captures with instructional captions. They omit idle time. The product-demo-agent-toolkit 0.4.0 timeline API prepares the desktop frames. Sharp renders the step captions and FFmpeg encodes H.264 without sound. The Marketplace README references the GIFs over HTTPS so the videos do not increase the extension download.

The older `record.sh`, `films/` and `settings.json` target the 0.3.x code-server Simulation interface. Running them against the current listing could replace the new recordings. Use a disposable checkout for historical reproductions.
