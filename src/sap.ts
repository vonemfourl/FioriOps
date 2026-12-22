// RepositoryAdapter for a BSP application in the ADT UI5 filestore.
// Expected behaviour (see SAP-API-FEASIBILITY), modelled in the tests:
// - byte-exact uploads (isBinary=true), exact SHA-256 readback;
// - PUT requires If-Match; a stale ETag is rejected with 412.
// Every put re-reads the remote file and compares its digest with the
// planned expectation before writing, and the write carries the ETag of
// that same read, so a concurrent change fails instead of being lost.
import { check, ensure, digest } from "./build";
import type { IsCancelled } from "./build";
import type { Layout, Index, RepositoryAdapter, Target } from "./core";
import * as fsx from "./filestore";
import {
  REQUEST_RE,
  TRANSPORT_DEPLOY,
  TransportChecker,
  gated,
  transportCheck,
} from "./cts";
import type { TransportCheck } from "./cts";

/**
 * SAP's answers that one deployment reads once and shares between its
 * repositories: the BSP's package, and the transport check made while
 * planning. The writing repository still asks for its own transport check.
 */
export type Lookups = {
  pkg?: Promise<string | undefined>;
  check?: Promise<TransportCheck>;
};

export class FilestoreRepository implements RepositoryAdapter {
  private folders?: Set<string>;
  private exists?: boolean;
  private read?: Layout;
  /** Where the application is in the BSP (fsx.appFolder), from inventory(). */
  folder = "";
  constructor(
    private s: fsx.ByteWriter & TransportChecker,
    readonly bsp: string,
    private at: fsx.Placement,
    /** Description used only when the application has to be created. */
    private description = "",
    /** Preview and baseline adoption: reads only, no transport request. */
    private readOnly = false,
    /** Release gate: writes that need a transport request are allowed. */
    private transportable = TRANSPORT_DEPLOY,
    /** Release gate: reads in progress at once during an inventory. */
    private readLimit = fsx.READ_LIMIT,
    /** Answers shared with the other repositories of the same deployment. */
    private seen?: Lookups,
  ) {
    fsx.bspName(bsp);
  }
  async validate(t: Target) {
    ensure(t.bsp === this.bsp, "Target BSP mismatch");
    ensure(t.pkg === this.at.pkg, "Package mismatch");
    ensure(
      (t.request ?? "") === (this.at.request ?? ""),
      "Transport request mismatch",
    );
    // The chosen package must be the BSP's real package on SAP, so an
    // application is never changed under the wrong package or transport.
    // Shared answers serve the first check only: the next one, made by
    // deploy() right before the first write, asks SAP again.
    const seen = this.seen;
    this.seen = undefined;
    const actual = await (seen
      ? (seen.pkg ??= fsx.bspPackage(this.s, this.bsp))
      : fsx.bspPackage(this.s, this.bsp));
    ensure(
      actual === undefined || actual === t.pkg,
      "BSP " +
        this.bsp +
        " belongs to package " +
        actual +
        ", not " +
        t.pkg +
        ". Choose package " +
        actual +
        ".",
    );
    // SAP's transport check decides whether a request is needed and which
    // ones may record the change. Nothing is written before it agrees: the
    // writer asks again, after the request was chosen; planning asks once.
    const c = await (seen && this.readOnly
      ? (seen.check ??= transportCheck(this.s, t.pkg, this.bsp))
      : transportCheck(this.s, t.pkg, this.bsp));
    if (this.readOnly && !t.request) return;
    if (c.local) {
      ensure(
        !t.request,
        "Package " + t.pkg + " is local: no transport request is used.",
      );
      return;
    }
    ensure(this.readOnly || this.transportable, gated(t.pkg));
    ensure(
      REQUEST_RE.test(t.request),
      "Transport request required for package " + t.pkg + ".",
    );
    if (c.locked)
      ensure(
        c.locked.number === t.request,
        "BSP " +
          this.bsp +
          " is locked in transport request " +
          c.locked.number +
          ". Use that request.",
      );
    else
      ensure(
        c.requests.some((r) => r.number === t.request),
        "Transport request " +
          t.request +
          " cannot record changes in package " +
          t.pkg +
          ". Choose one of your modifiable requests for this package.",
      );
  }
  async inventory(isCancelled?: IsCancelled): Promise<Index> {
    const inv = await fsx.inventory(
      this.s,
      this.bsp,
      true,
      isCancelled,
      this.readLimit,
    );
    this.exists = inv.exists;
    this.folder = inv.dir;
    this.folders = new Set(inv.folders);
    const { sizes, folders, beyond } = inv;
    this.read = { sizes, folders, beyond };
    return inv.index;
  }
  layout() {
    check(this.read, "Inventory not read");
    return this.read!;
  }
  async digest(name: string) {
    const r = await this.s.read(
      fsx.contentUrl(this.bsp, this.folder + name),
      "application/octet-stream",
      undefined,
      fsx.isHtml(name),
    );
    return r.status === 404 ? undefined : digest(r.body);
  }
  async put(name: string, bytes: Buffer, expected: string | undefined) {
    ensure(!this.readOnly, "Preview only: nothing is uploaded");
    ensure(this.transportable || !this.at.request, gated(this.at.pkg));
    if (this.exists === undefined) await this.inventory();
    if (!this.exists) {
      ensure(this.description.trim(), "BSP description required");
      await fsx.createApp(this.s, this.bsp, this.description, this.at);
      this.exists = true;
      this.folders = new Set();
    }
    const current = await this.s.read(
      fsx.contentUrl(this.bsp, this.folder + name),
      "application/octet-stream",
      undefined,
      fsx.isHtml(name),
    );
    if (expected === undefined) {
      ensure(current.status === 404, "Remote conflict");
      await this.ensureFolders(name);
      await fsx.createFile(
        this.s,
        this.bsp,
        this.folder + name,
        bytes,
        this.at,
      );
      return;
    }
    ensure(
      current.status === 200 && digest(current.body) === expected,
      "Remote conflict",
    );
    await fsx.updateFile(
      this.s,
      this.bsp,
      this.folder + name,
      bytes,
      this.at,
      current.headers.etag ?? "",
    );
  }
  private async ensureFolders(name: string) {
    const parts = name.split("/");
    for (let i = 1; i < parts.length; i++) {
      const folder = parts.slice(0, i).join("/");
      if (this.folders!.has(folder)) continue;
      await fsx.createFolder(this.s, this.bsp, this.folder + folder, this.at);
      this.folders!.add(folder);
    }
  }
}
