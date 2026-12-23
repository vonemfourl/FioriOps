# 052 · Keep retries and writes on the reviewed destination

1. A live retry with a recorded request can use only that request. If SAP reports another lock, no longer offers the request or changes the package to local, stop before creating a request or uploading. Name the original request, the conflicting lock if any, and the SE09/SE10 recovery step. Preserve the interrupted journal. Ordinary deployments can still select another request.
2. Check the saved profile after confirmation and at every mutating dispatch, including token retries, restore and index refresh. Stop on deletion or identity change. Preserve the outcome of earlier writes. A changed default alone cannot redirect the session.
3. Once a window sees another writer's newer marked choice, delayed echoes must never reinstate the superseded choice. Cover active and connections, including after the other window closes.
4. Validate with the fake editor, mock HTTPS service and factory gate. Live concurrency remains one until authorized qualification.
