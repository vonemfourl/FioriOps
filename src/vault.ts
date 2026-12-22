// Authenticated encryption for the copies FioriOps keeps on this computer at
// the user's request (src/content.ts, src/snapshots.ts). The key is in the
// editor's secret storage only: the folder alone, copied or backed up, tells
// nothing but counts, sizes and dates.
import * as fs from "node:fs/promises";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Secrets } from "./connections";
import { ensure } from "./build";

const MAGIC = Buffer.from("FOS1"),
  IV = 12,
  TAG = 16,
  KEY = 32;
const DAMAGED = "A stored copy is damaged or its key is gone.";
/** magic, IV, tag, ciphertext. `aad` binds the bytes to their place. */
export function seal(key: Buffer, aad: string, plain: Buffer) {
  const iv = randomBytes(IV);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(aad));
  const text = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([MAGIC, iv, c.getAuthTag(), text]);
}
export function unseal(key: Buffer, aad: string, sealed: Buffer) {
  const head = MAGIC.length + IV + TAG;
  ensure(
    sealed.length >= head && sealed.subarray(0, MAGIC.length).equals(MAGIC),
    DAMAGED,
  );
  const at = MAGIC.length + IV;
  try {
    const d = createDecipheriv(
      "aes-256-gcm",
      key,
      sealed.subarray(MAGIC.length, at),
      { authTagLength: TAG },
    );
    d.setAAD(Buffer.from(aad));
    d.setAuthTag(sealed.subarray(at, head));
    return Buffer.concat([d.update(sealed.subarray(head)), d.final()]);
  } catch {
    // Never the reason: it says nothing a user could act on.
    ensure(false, DAMAGED);
    throw undefined;
  }
}
/** The key of one purpose; made when `create`, and `created` then. */
export async function keyOf(secrets: Secrets, name: string, create: boolean) {
  const held = Buffer.from((await secrets.get(name)) ?? "", "base64");
  if (held.length === KEY) return { key: held, created: false };
  if (!create) return undefined;
  const key = randomBytes(KEY);
  await secrets.store(name, key.toString("base64"));
  return { key, created: true };
}
/** A regular file's bytes; a link in its place is refused. */
export async function readRegular(file: string) {
  const h = await fs.open(
    file,
    fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0),
  );
  try {
    if (!(await h.stat()).isFile() || (await fs.lstat(file)).isSymbolicLink())
      throw Error("Not a regular file");
    return await h.readFile();
  } finally {
    await h.close();
  }
}
